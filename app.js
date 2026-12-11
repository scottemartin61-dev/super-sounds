/* Super Sounds — game logic. Plain JavaScript, no build step. */
(() => {
  "use strict";

  const SOUNDS = window.SOUNDS;
  const THEMES = window.THEMES;
  // "My words" (added by a grown-up, kept on this iPad only) show up as an extra
  // level on any sound that has some.
  const MY_LEVEL = "my";
  const myItemsFor = (k) => data.myWords.filter((x) => x.sound === k);
  const levelsOf = (k) => {
    const mine = myItemsFor(k);
    return mine.length
      ? SOUNDS[k].levels.concat([{ id: MY_LEVEL, name: "⭐ My words", hint: "words from his own life", items: mine }])
      : SOUNDS[k].levels;
  };
  const findLevel = (k, id) => levelsOf(k).find((l) => l.id === id);
  const defaultLevel = (k) => (SOUNDS[k].levels.some((l) => l.id === SOUNDS[k].level) ? SOUNDS[k].level : SOUNDS[k].levels[0].id);
  const app = document.getElementById("app");
  const toastEl = document.getElementById("toast");

  const MAX_TRIES = 3;          // after this many "Again" taps, move on gently
  const RECORD_SECONDS = 4;     // recording stops by itself after this
  const LISTEN_SECONDS = 6;     // hands-free: stop listening if he says nothing
  const QUIET_MS = 1000;        // hands-free: stop once he's been quiet this long
  const VOICE_START = 0.022;    // hands-free: how loud (RMS) counts as him starting to talk
  const HOLD_MS = 2000;         // hold time for the Grown-ups button

  // =================================================================
  //  Saved data (kept only on this device)
  // =================================================================
  const KEY = "superSounds.v1";
  const DEFAULT_SETTINGS = {
    name: "",
    theme: "animals",
    perRound: 5,
    rate: 0.75,
    autoSay: true,
    mic: true,
    sfx: true,
    voiceMeter: true,
    voiceLevel: "medium",
    useMyVoice: true,   // play a grown-up's recording instead of the iPad voice when there is one
    recVoice: true,     // 🎧 play the app's recorded voice files (voices/) for words, app lines and the robot
    mixMine: true,      // mix "My words" into normal rounds
    handsFree: true,    // start listening by itself after the word is said (on by default)
    realSounds: true,   // recorded animal / vehicle / flush sounds
    sessionMins: 15,    // Practice time length (5 / 10 / 15)
    sessionBtn: true,   // show the Practice time button on the home screen
    sessionPicks: [],   // sounds picked last time for Practice time
    warnWords: 2,       // Practice time: words of warning before each change ("2 more, then 🎈"); 0 = off
    quiet: false,       // Quiet mode: no sound effects or animations, softer voice
    fxVol: 1,           // sound effects volume (0.35 / 0.65 / 1)
    greatFx: "every",   // sound on ⭐ Great: every / third / none
    kidStop: true,      // show his own ✋ Break and 👋 All done buttons
    robot: true,        // 🤖 Robot buddy on the card
    robotPop: true,     // offer 💥 Pop as one of the robot's full-power choices
    autoHear: true,     // play his voice back by itself after each try
    triesGoal: 0,       // tries per Practice time to aim for (0 = no goal)
    buildBtn: true,     // show the 🔧 Build-it button on the home screen
    buildLevel: "want", // how he asks in Build-it: word / want / iwant / please
    buildModel: "first",// Build-it: say the phrase for him straight away ("first") or wait 5 seconds ("wait")
    saveTries: false,   // Voice report: keep his tries (anonymous) on this device until a grown-up exports them
    starClips: false,   // Star clips: video of his tries; the ⭐ Great ones are kept on this device
    starPrompt: "button", // how a star clip is used as the example: "button" (🎬 Watch me), "auto" (instead of the iPad voice), "off"
    callRing: false,    // 📹 let a grown-up with the call link ring this iPad while the app is open (off until a grown-up turns it on)
    goalSounds: [],     // 🎯 sounds in the goal from his school plan (word checks are scored against it)
    goalPct: 70,        // goal: right at least this % of the time…
    goalRow: 2,         // …in this many word checks in a row
    goalHelp: true,     // count "Right with help" as right
    checkN: 10,         // words for each sound in a word check
    smash: false,       // 💥 play his rounds as Word Smash
    rpBtn: false,       // 🤖 show the Robot control panel button on his home screen (off until a grown-up turns it on)
    rpN: 20,            // Robot: moves in each game (10 / 20 / 30)
    rpModel: "first",   // Robot: say the word first ("first") or wait 3 seconds, then say it ("wait"). It always says it.
    rpPhrases: false,   // Robot: show the Phrases tab
    rpRest: true,       // Robot: a button rests after 3 goes, so he tries more words
    rpTab: "",          // Robot: the tab he was on last time
    probe: false,       // 🧪 keep 5 words of each sound out of practice, for word checks only
    talkMins: 5,        // 🗣️ talk count length in minutes (5 / 10)
  };
  // How loud (RMS) counts as a "big voice" for each meter setting.
  const VOICE_THRESHOLDS = { easy: 0.035, medium: 0.065, hard: 0.11 };

  function loadData() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { d = {}; }
    const s = d.settings || {};
    d.settings = Object.assign({}, DEFAULT_SETTINGS, s);
    d.myWords = (Array.isArray(d.myWords) ? d.myWords : [])
      .filter((x) => x && typeof x.w === "string" && x.w && SOUNDS[x.sound])
      .map((x) => Object.assign(x, { mine: true }));
    d.settings.sounds = {};
    for (const k of Object.keys(SOUNDS)) {
      const saved = (s.sounds || {})[k] || {};
      const okLevel = SOUNDS[k].levels.some((l) => l.id === saved.level) ||
        (saved.level === MY_LEVEL && d.myWords.some((x) => x.sound === k));
      const level = okLevel ? saved.level : defaultLevel(k);
      d.settings.sounds[k] = { on: typeof saved.on === "boolean" ? saved.on : !!SOUNDS[k].on, level };
    }
    if (!VOICE_THRESHOLDS[d.settings.voiceLevel]) d.settings.voiceLevel = "medium";
    if (!THEMES[d.settings.theme]) d.settings.theme = "animals";
    d.stickers = d.stickers || {};   // theme -> [collected stickers]
    d.stars = d.stars || 0;
    d.stats = d.stats || {};         // "R|start|rabbit" -> { t: tries, g: greats, s: greats in a row, at: last try }
    d.days = d.days || {};           // "2026-11-17" -> rounds finished
    d.sessions = Array.isArray(d.sessions) ? d.sessions : [];   // finished Practice times
    if (!Array.isArray(d.settings.sessionPicks)) d.settings.sessionPicks = [];
    const oneOf = (k, list) => { if (!list.includes(d.settings[k])) d.settings[k] = DEFAULT_SETTINGS[k]; };
    oneOf("warnWords", [0, 1, 2, 3]);
    oneOf("fxVol", [0.35, 0.65, 1]);
    oneOf("greatFx", ["every", "third", "none"]);
    oneOf("triesGoal", [0, 50, 75, 100]);
    oneOf("buildLevel", ["word", "want", "iwant", "please"]);
    oneOf("buildModel", ["first", "wait"]);
    oneOf("starPrompt", ["button", "auto", "off"]);
    oneOf("goalPct", [50, 60, 70, 80, 90]);
    oneOf("goalRow", [1, 2, 3]);
    oneOf("checkN", [10, 20]);
    oneOf("rpN", [10, 20, 30]);
    oneOf("rpModel", ["first", "wait"]);
    oneOf("talkMins", [5, 10]);
    d.settings.probe = d.settings.probe === true;
    if (typeof d.settings.rpTab !== "string") d.settings.rpTab = "";
    d.settings.goalSounds = (Array.isArray(d.settings.goalSounds) ? d.settings.goalSounds : []).filter((k) => SOUNDS[k]);
    d.settings.goalHelp = d.settings.goalHelp !== false;
    d.checks = Array.isArray(d.checks) ? d.checks : [];   // 📋 word checks: [{d, sound, n, own, help, miss, pos, hard}]
    d.daily = d.daily && typeof d.daily === "object" ? d.daily : {};   // "2026-12-02" -> { L: [tries, greats] }
    d.starClips = Array.isArray(d.starClips) ? d.starClips : [];   // [{id, sound, w, hl, pic, day, type}] (videos in IndexedDB)
    d.builds = Array.isArray(d.builds) ? d.builds : [];   // finished Build-it games
    d.tries = d.tries || {};         // "2026-11-17" -> tries (Great or Again taps) that day
    d.robotPicks = d.robotPicks && typeof d.robotPicks === "object" ? d.robotPicks : {};   // { pop: n, fly: n, dance: n }
    // 🤖 Robot control panel: one line per word [{d, w, k, pos, m: own|help|miss, c: cues, mf: robot said it first}]
    d.robotTries = (Array.isArray(d.robotTries) ? d.robotTries : [])
      .filter((t) => t && typeof t.d === "number" && typeof t.w === "string" && ["own", "help", "miss"].includes(t.m)).slice(-2000);
    d.robotGames = Array.isArray(d.robotGames) ? d.robotGames : [];   // finished Robot games
    // 🧪 words he never practises, per sound: { L: ["lamp", ...] } (lower case)
    d.probe = d.probe && typeof d.probe === "object" && !Array.isArray(d.probe) ? d.probe : {};
    // 🗣️ talk counts away from the app: [{d, mins, where, own1, own2, copy}]
    d.talks = (Array.isArray(d.talks) ? d.talks : [])
      .filter((t) => t && typeof t.d === "number" && typeof t.mins === "number" &&
        [t.own1, t.own2, t.copy].every((v) => Number.isInteger(v) && v >= 0)).slice(-300);
    return d;
  }

  const data = loadData();
  const S = () => data.settings;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* private mode etc. */ }
  }

  // ---------- Bigger things (grown-up recordings, photos) live in IndexedDB on this device ----------
  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error("No storage")); return; }
        const req = indexedDB.open("superSounds", 3);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains("audio")) d.createObjectStore("audio");
          if (!d.objectStoreNames.contains("photos")) d.createObjectStore("photos");
          if (!d.objectStoreNames.contains("tries")) d.createObjectStore("tries");   // Voice report clips
          if (!d.objectStoreNames.contains("stars")) d.createObjectStore("stars");   // ⭐ Star clips (video)
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
  }
  function idb(store, mode, fn) {
    return db().then((d) => new Promise((resolve, reject) => {
      const tx = d.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error);
    }));
  }
  const idbGet = (store, key) => idb(store, "readonly", (s) => s.get(key));
  const idbPut = (store, key, val) => idb(store, "readwrite", (s) => s.put(val, key));
  const idbDel = (store, key) => idb(store, "readwrite", (s) => s.delete(key));
  const idbKeys = (store) => idb(store, "readonly", (s) => s.getAllKeys());
  const idbClear = (store) => idb(store, "readwrite", (s) => s.clear());

  // Ask the browser not to clear our saved recordings and photos when space is low.
  function persistStorage() {
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {}
  }

  // =================================================================
  //  Small helpers
  // =================================================================
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function highlight(text, re) {
    const r = new RegExp(re.source, "gi");
    let out = "", last = 0, m;
    while ((m = r.exec(text))) {
      out += esc(text.slice(last, m.index)) + "<mark>" + esc(m[0]) + "</mark>";
      last = m.index + m[0].length;
      if (!m[0]) r.lastIndex++;
    }
    return out + esc(text.slice(last));
  }

  // Highlights the final consonant(s) — the word's "tail" — of chosen words.
  // words: list of words to mark (lower case), or null = mark the last word.
  function highlightEndings(text, words) {
    const tokens = text.match(/[A-Za-z']+|[^A-Za-z']+/g) || [];
    const wordIdx = tokens.map((t, i) => (/^[A-Za-z']+$/.test(t) ? i : -1)).filter((i) => i >= 0);
    const lastWord = wordIdx[wordIdx.length - 1];
    return tokens.map((t, i) => {
      const target = words ? words.includes(t.toLowerCase()) : i === lastWord;
      const m = target && t.match(/[bcdfghjklmnpqrstvxz]+e?$/i);
      if (!m) return esc(t);
      return esc(t.slice(0, m.index)) + "<mark>" + esc(m[0]) + "</mark>";
    }).join("");
  }

  function highlightItem(soundKey, item) {
    const h = SOUNDS[soundKey].highlight;
    if (h === "ending") return highlightEndings(item.w, item.hl || null);
    return highlight(item.w, h);
  }

  function dayKey(date = new Date()) {
    const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"),
      d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let toastTimer;
  function toast(msg, ms = 3200) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
  }

  const theme = () => THEMES[S().theme];
  const collected = () => (data.stickers[S().theme] = data.stickers[S().theme] || []);
  const soundVars = (k) => `--c:${SOUNDS[k].color};--d:${SOUNDS[k].dark}`;

  // =================================================================
  //  Voice (text-to-speech)
  // =================================================================
  const canSpeak = "speechSynthesis" in window;
  let voice = null;

  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    voice =
      vs.find((v) => /samantha/i.test(v.name)) ||
      vs.find((v) => /en[-_]US/i.test(v.lang) && v.localService) ||
      vs.find((v) => /en[-_]US/i.test(v.lang)) ||
      vs[0] || null;
  }
  if (canSpeak) {
    pickVoice();
    speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
  }

  function say(text, onEnd, rate, pitch) {
    if (voices.src) { try { voices.src.onended = null; voices.src.stop(); } catch (e) {} voices.src = null; }
    if (!canSpeak) { onEnd && onEnd(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : "en-US";
    u.rate = rate || S().rate;
    u.pitch = pitch || 1.05;
    u.volume = S().quiet ? 0.6 : 1;
    if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
    speechSynthesis.speak(u);
  }

  function stopSpeaking() {
    voices.token++;
    stopStar();
    if (voices.src) {
      try { voices.src.onended = null; voices.src.stop(); } catch (e) {}
      voices.src = null;
    }
    if (canSpeak) speechSynthesis.cancel();
  }

  // =================================================================
  //  Gentle sound effects (generated, no files)
  // =================================================================
  let actx = null;
  function audioCtx() {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === "suspended") actx.resume();
    return actx;
  }

  // All sound effects go through one volume control, and Quiet mode turns them off.
  const fxOn = () => S().sfx && !S().quiet;
  let fxNode = null;
  function fxOut(ctx) {
    if (!fxNode || fxNode.context !== ctx) { fxNode = ctx.createGain(); fxNode.connect(ctx.destination); }
    fxNode.gain.value = Number(S().fxVol) || 1;
    return fxNode;
  }

  function chime(kind = "small") {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const notes = kind === "big" ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 987.77];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t = ctx.currentTime + i * 0.13;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g).connect(fxOut(ctx));
      o.start(t);
      o.stop(t + 0.75);
    });
  }

  // A short noise buffer, shared by the toilet-theme sounds.
  function noiseBuffer(ctx, seconds) {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Toilet theme: a gentle cartoon flush (swirling water, then a few bubbles).
  function flush() {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 1.3);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.exponentialRampToValueAtTime(260, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.12);
    g.gain.setValueAtTime(0.22, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    src.connect(bp).connect(g).connect(fxOut(ctx));
    src.start(t);
    src.stop(t + 1.3);
    // bubbles
    [0.95, 1.1, 1.22].forEach((dt, i) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      const s = t + dt;
      o.type = "sine";
      o.frequency.setValueAtTime(300 + i * 90, s);
      o.frequency.exponentialRampToValueAtTime(700 + i * 120, s + 0.08);
      og.gain.setValueAtTime(0, s);
      og.gain.linearRampToValueAtTime(0.12, s + 0.01);
      og.gain.exponentialRampToValueAtTime(0.001, s + 0.1);
      o.connect(og).connect(fxOut(ctx));
      o.start(s);
      o.stop(s + 0.12);
    });
  }

  // Toilet theme: a quick whoosh when the present opens.
  function whoosh() {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.6);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 2;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    src.connect(f).connect(g).connect(fxOut(ctx));
    src.start(t);
    src.stop(t + 0.6);
  }

  // ---------- Recorded sound effects (sounds/*.mp3) ----------
  const SFX = window.SFX || {};
  const STICKER_SFX = window.STICKER_SFX || {};
  const sfxBufs = new Map();    // name -> AudioBuffer (or a Promise while loading)
  const realOn = () => fxOn() && S().realSounds;
  const stickerSfx = (emoji) => STICKER_SFX[String(emoji).replace(/\uFE0F/g, "")] || null;

  function loadSfx(name) {
    if (!SFX[name]) return Promise.resolve(null);
    const have = sfxBufs.get(name);
    if (have) return Promise.resolve(have);
    const ctx = audioCtx();
    if (!ctx) return Promise.resolve(null);
    const p = fetch(`sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => decodeAudio(ctx, ab))
      .then((buf) => { sfxBufs.set(name, buf); return buf; })
      .catch(() => { sfxBufs.delete(name); return null; });
    sfxBufs.set(name, p);
    return p;
  }

  // Plays a recorded sound (quietly). Returns false if it can't, so callers can fall back.
  function playSfx(name, force = false) {
    if (!name || !SFX[name] || (!force && !realOn())) return false;
    const ctx = audioCtx();
    if (!ctx) return false;
    const go = (buf) => {
      if (!buf || !(buf instanceof AudioBuffer)) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      g.gain.value = 0.7;
      src.connect(g).connect(fxOut(ctx));
      src.start();
    };
    const have = sfxBufs.get(name);
    if (have instanceof AudioBuffer) go(have); else loadSfx(name).then(go);
    return true;
  }

  // Load them all in the background after the first tap (about 240 KB, and kept offline).
  function preloadSfx() { Object.keys(SFX).forEach((n) => loadSfx(n)); }

  // The "well done" sound for the current sticker theme: every Great, every 3rd, or none.
  // Returns true if it played.
  let greatN = 0;
  function greatSound() {
    greatN++;
    const g = S().greatFx;
    if (!fxOn() || g === "none" || (g === "third" && greatN % 3)) return false;
    if (theme().sfx === "flush") { if (!playSfx("flush")) flush(); }
    else chime("small");
    return true;
  }

  // Quiet mode also stops the bouncing and pulsing.
  function applyQuiet() { document.body.classList.toggle("quiet", !!S().quiet); }

  // iOS only allows sound after the first touch — unlock both on first tap.
  document.addEventListener("pointerdown", function unlock() {
    audioCtx();
    setTimeout(preloadSfx, 300);
    if (canSpeak) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    }
    document.removeEventListener("pointerdown", unlock);
  });

  // =================================================================
  //  Grown-up voice: recordings of a familiar grown-up saying the words.
  //  Saved on this device only. Played instead of the iPad voice when there is one.
  // =================================================================
  const voices = { keys: new Set(), buffers: new Map(), src: null, token: 0 };
  // The same word shares one recording everywhere it appears ("toe" in two levels, etc).
  const voiceKey = (text) => String(text).toLowerCase()
    .replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  const hasVoice = (text) => voices.keys.has(voiceKey(text));

  // ---------- 🎧 Recorded voice: one file per word, app line and robot line (voices/index.json) ----------
  // A text plays its file when there is one; anything else (his own words, new lines) uses the iPad voice.
  // w = words and app lines, s = the same words said slowly (for help), r = the robot's lines.
  // Each file is kept for offline use the first time it plays.
  const vfiles = { w: {}, s: {}, r: {}, ready: false };
  fetch("voices/index.json").then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (j && j.w) Object.assign(vfiles, { w: j.w, s: j.s || {}, r: j.r || {}, ready: true });
  }).catch(() => {});
  const recOn = () => S().recVoice !== false && vfiles.ready;
  const fileFor = (text, kind) => (recOn() && text ? vfiles[kind][voiceKey(text)] || null : null);
  const timeout = (p, ms) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
  async function loadFile(path) {
    const key = "f:" + path;
    if (voices.buffers.has(key)) return voices.buffers.get(key);
    const ctx = audioCtx();
    if (!ctx) return null;
    const res = await fetch("voices/" + path);
    if (!res.ok) return null;
    const buf = tidyClip(ctx, await decodeAudio(ctx, await res.arrayBuffer()));
    voices.buffers.set(key, buf);
    if (voices.buffers.size > 300) voices.buffers.delete(voices.buffers.keys().next().value);
    return buf;
  }
  // Fetch the next words early so they play straight away.
  function preloadFiles(texts) {
    if (!recOn()) return;
    texts.slice(0, 24).forEach((t) => { const f = fileFor(t, "w"); if (f) loadFile(f).catch(() => {}); });
  }
  // Play one file, or fall back (the iPad voice) if it can't load within 2.5 s.
  function playFileOr(path, onEnd, fallback) {
    stopSpeaking();
    const token = voices.token;
    timeout(loadFile(path), 2500)
      .then((buf) => { if (token !== voices.token) return; buf ? playVoiceBuffer(buf, onEnd) : fallback(); })
      .catch(() => { if (token === voices.token) fallback(); });
  }

  idbKeys("audio").then((keys) => {
    keys.forEach((k) => voices.keys.add(k));
    refreshVoiceBox();
  }).catch(() => {});

  function decodeAudio(ctx, arrayBuffer) {
    return new Promise((resolve, reject) => ctx.decodeAudioData(arrayBuffer, resolve, reject));
  }

  // Cut the silence before and after the word, and even out the loudness.
  // Keeps a generous tail so final sounds ("toaD") aren't clipped.
  function tidyClip(ctx, buf) {
    const ch = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
    if (peak < 0.002) return buf;
    const th = Math.max(0.008, peak * 0.05);
    let s = 0;
    while (s < ch.length && Math.abs(ch[s]) < th) s++;
    let e = ch.length - 1;
    while (e > s && Math.abs(ch[e]) < th) e--;
    // Always start with 0.12 s of quiet (added if the clip has none), so an iPad or Bluetooth speaker that's
    // waking up doesn't cut off the first sound of the word.
    const pre = Math.floor(buf.sampleRate * 0.12);
    const lead = Math.max(0, pre - s);
    s = Math.max(0, s - pre);
    e = Math.min(ch.length, e + Math.floor(buf.sampleRate * 0.3));
    const len = Math.max(1, e - s);
    const gain = Math.min(6, 0.85 / peak);
    const out = ctx.createBuffer(1, len + lead, buf.sampleRate);
    const o = out.getChannelData(0);
    for (let i = 0; i < len; i++) o[lead + i] = ch[s + i] * gain;
    return out;
  }

  async function loadVoice(key) {
    if (voices.buffers.has(key)) return voices.buffers.get(key);
    const saved = await idbGet("audio", key);
    const ctx = audioCtx();
    if (!saved || !ctx) return null;
    const buf = tidyClip(ctx, await decodeAudio(ctx, saved.buf.slice(0)));
    voices.buffers.set(key, buf);
    return buf;
  }

  function playVoiceBuffer(buf, onEnd) {
    const ctx = audioCtx();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = S().quiet ? 0.6 : 1;
    src.connect(g).connect(ctx.destination);
    src.onended = () => { if (voices.src === src) voices.src = null; onEnd && onEnd(); };
    voices.src = src;
    src.start();
  }

  // Say a list of parts ([{text, say}]) one after another, using a grown-up
  // recording for any part that has one and the iPad voice for the rest.
  // rate (optional) slows the iPad voice down; grown-up recordings play as recorded.
  function speak(parts, onEnd, rate) {
    // Slow (help) or the "Slow" talking speed: the slow file when there is one.
    const slow = !!rate || S().rate <= 0.6;
    const src = (p) => {
      if (S().useMyVoice && hasVoice(p.text)) return { rec: voiceKey(p.text) };
      const f = (slow && fileFor(p.text, "s")) || fileFor(p.text, "w");
      return f ? { file: f } : null;
    };
    if (!parts.some(src)) {
      say(parts.map((p) => p.say || p.text).join(" ... "), onEnd, rate);
      return;
    }
    stopSpeaking();
    const token = voices.token;
    const next = (i) => {
      if (token !== voices.token) return;
      if (i >= parts.length) { onEnd && onEnd(); return; }
      const p = parts[i];
      const done = () => setTimeout(() => next(i + 1), i < parts.length - 1 ? 500 : 0);
      const tts = () => { if (token === voices.token) say(p.say || p.text, done, rate); };
      const s = src(p);
      if (!s) { tts(); return; }
      timeout(s.rec ? loadVoice(s.rec) : loadFile(s.file), 2500)
        .then((buf) => { if (token !== voices.token) return; buf ? playVoiceBuffer(buf, done) : tts(); })
        .catch(tts);
    };
    next(0);
  }

  // ---------- Recording a grown-up (from the Grown-ups area) ----------
  const GROWN_RECORD_SECONDS = 8;
  const gRec = { key: null, mr: null, stream: null, chunks: [], timer: null };
  const pickAudioType = () => ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(
    (t) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));

  async function startGrownRecord(key) {
    if (!canRecord()) { toast("Recording isn't available on this device."); return; }
    stopSpeaking();
    gRec.key = key;
    refreshVoiceList();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      gRec.key = null;
      refreshVoiceList();
      toast("The microphone is blocked. Allow it in the iPad's Settings → Safari → Microphone.", 5000);
      return;
    }
    if (gRec.key !== key || screen !== "grown") { stream.getTracks().forEach((t) => t.stop()); return; }
    const type = pickAudioType();
    let mr;
    try { mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined); } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      gRec.key = null;
      refreshVoiceList();
      toast("Recording isn't available on this device.");
      return;
    }
    gRec.stream = stream;
    gRec.mr = mr;
    gRec.chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) gRec.chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(gRec.chunks, { type: mr.mimeType || type || "audio/mp4" });
      const k = gRec.key;
      gRec.mr = gRec.stream = gRec.key = null;
      refreshVoiceList();
      if (!k || !blob.size) return;
      try {
        await idbPut("audio", k, { type: blob.type, buf: await blob.arrayBuffer(), t: Date.now() });
        voices.keys.add(k);
        voices.buffers.delete(k);
        persistStorage();
        refreshVoiceBox();
        previewVoice(k);
      } catch (e) {
        toast("Couldn't save that recording.");
      }
    };
    mr.start();
    gRec.timer = setTimeout(stopGrownRecord, GROWN_RECORD_SECONDS * 1000);
    refreshVoiceList();
  }

  function stopGrownRecord() {
    clearTimeout(gRec.timer);
    if (gRec.mr && gRec.mr.state === "recording") gRec.mr.stop();
    else if (gRec.key && !gRec.mr) { gRec.key = null; refreshVoiceList(); }
  }

  function previewVoice(key) {
    stopSpeaking();
    loadVoice(key).then((buf) => buf && playVoiceBuffer(buf))
      .catch(() => toast("Couldn't play that recording."));
  }

  async function deleteVoice(key) {
    try { await idbDel("audio", key); } catch (e) {}
    voices.keys.delete(key);
    voices.buffers.delete(key);
    refreshVoiceBox();
  }

  // =================================================================
  //  Recording (kept in memory only, thrown away after each word)
  // =================================================================
  // state: idle | starting | listening (hands-free, waiting for him) | recording | done
  const rec = { mr: null, stream: null, chunks: [], url: null, clip: null, timer: null, state: "idle", token: 0,
    hands: false, heard: false, manual: false, vad: 0 };
  const handsFreeOn = () => S().mic && S().handsFree && canRecord();
  const player = new Audio();
  player.setAttribute("playsinline", "");

  const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

  // hands = true: hands-free. Listen first, keep the word once he starts talking,
  // and stop by itself when he goes quiet.
  async function startRecording(hands = false) {
    if (!canRecord()) { toast("Recording isn't available on this device."); return; }
    if (!hands && round) round.sayTok++;   // a tap cancels any hands-free listen that's about to start
    stopSpeaking();
    player.pause();
    const token = ++rec.token;
    rec.hands = hands;
    rec.heard = !hands;
    rec.manual = !hands;
    rec.state = "starting";
    updateKidRow();
    if (S().starClips) await ensureStarCam();
    let stream;
    try {
      stream = await micStream();
    } catch (e) {
      rec.state = rec.url ? "done" : "idle";
      updateKidRow();
      toast("The microphone is blocked. A grown-up can allow it in the iPad's Settings → Safari → Microphone.", 5000);
      return;
    }
    if (token !== rec.token) { stream.getTracks().forEach((t) => t.stop()); return; } // left the screen
    rec.stream = stream;
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(
      (t) => window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    rec.chunks = [];
    try {
      rec.mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    } catch (e) {
      stopStream();
      rec.state = "idle";
      updateKidRow();
      toast("Recording isn't available on this device.");
      return;
    }
    rec.mr.ondataavailable = (e) => { if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.mr.onstop = () => {
      stopVideoRec();
      stopVad();
      const peak = stopMeter();
      stopStream();
      if (token !== rec.token) return;
      if (hands && !rec.heard) {
        // He didn't say anything: stop quietly, no "wrong" sound.
        rec.videoP = null;
        rec.state = rec.url ? "done" : "idle";
        updateKidRow();
        const m = app.querySelector(".meter");
        if (m) m.classList.add("hidden");
        setMsg("Tap 🎤 when you're ready");
        return;
      }
      if (meterOn() && peak !== null) {
        setMsg(peak >= voiceThreshold() ? "Big voice! 📣" : "Try your BIG voice! 📣");
      }
      if (rec.url) URL.revokeObjectURL(rec.url);
      const blob = new Blob(rec.chunks, { type: (rec.mr && rec.mr.mimeType) || type || "audio/mp4" });
      rec.url = blob.size ? URL.createObjectURL(blob) : null;
      rec.blob = blob.size ? blob : null;
      rec.blobSaved = false;
      rec.clip = null;
      rec.state = rec.url ? "done" : "idle";
      updateKidRow();
      if (!rec.url) return;
      // Trim the silence before he spoke so "Hear me" starts right at his word.
      const ctx = audioCtx();
      if (!ctx || !blob.arrayBuffer) { if (S().autoHear) playBack(); return; }
      blob.arrayBuffer()
        .then((ab) => decodeAudio(ctx, ab))
        .then((b) => { if (token === rec.token) rec.clip = tidyClip(ctx, b); })
        .catch(() => {})
        .then(() => { if (token === rec.token && rec.url && S().autoHear) playBack(); });
    };
    try { rec.mr.start(); }
    catch (e) {   // the mic went away while starting (e.g. leaving the screen): stop quietly
      rec.mr = null;
      stopStream();
      rec.state = rec.url ? "done" : "idle";
      updateKidRow();
      return;
    }
    if (!hands) startVideoRec(token);   // hands-free: the video starts once he starts talking
    rec.state = hands ? "listening" : "recording";
    updateKidRow();
    startMeter(stream);
    if (hands) {
      if (!watchVoice(stream, token)) { rec.heard = true; rec.manual = true; rec.state = "recording"; startVideoRec(token); updateKidRow(); }
      rec.timer = setTimeout(stopRecording, (rec.manual ? RECORD_SECONDS : LISTEN_SECONDS + RECORD_SECONDS) * 1000);
    } else {
      rec.timer = setTimeout(stopRecording, RECORD_SECONDS * 1000);
    }
  }

  // Hands-free: tapping My turn while it's listening means "I'm talking now".
  function switchToManual() {
    rec.heard = true;
    rec.manual = true;
    startVideoRec(rec.token);
    rec.state = "recording";
    clearTimeout(rec.timer);
    rec.timer = setTimeout(stopRecording, RECORD_SECONDS * 1000);
    setMsg("");
    updateKidRow();
  }

  // Hands-free: notice when he starts talking and when he stops.
  // The first quarter-second sets the room's noise level so a noisy room doesn't trigger it.
  function watchVoice(stream, token) {
    const ctx = audioCtx();
    if (!ctx) return false;
    let src, an;
    try {
      src = ctx.createMediaStreamSource(stream);
      an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
    } catch (e) { return false; }
    const buf = new Float32Array(an.fftSize);
    const t0 = performance.now();
    let noise = 0, loud = 0, th = VOICE_START, quietSince = 0;
    stopVad();
    rec.vadSrc = src;
    rec.vad = setInterval(() => {
      if (token !== rec.token || !rec.mr || rec.mr.state !== "recording") { stopVad(); return; }
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      if (rec.manual) return;                       // grown-up/kid took over with a tap
      if (!rec.heard) {
        if (now - t0 < 250) { noise = Math.max(noise, rms); return; }
        th = Math.max(VOICE_START, Math.min(noise * 2.5, voiceThreshold()));
        loud = rms >= th ? loud + 1 : 0;
        if (loud >= 2) {
          rec.heard = true;
          rec.state = "recording";
          startVideoRec(token);
          clearTimeout(rec.timer);
          rec.timer = setTimeout(stopRecording, RECORD_SECONDS * 1000);
          setMsg("");
          updateKidRow();
        } else if (now - t0 > LISTEN_SECONDS * 1000) {
          stopRecording();
        }
      } else if (rms >= th * 0.5) {
        quietSince = 0;
      } else if (!quietSince) {
        quietSince = now;
      } else if (now - quietSince > QUIET_MS) {
        stopRecording();
      }
    }, 40);
    return true;
  }

  function stopVad() {
    clearInterval(rec.vad);
    rec.vad = 0;
    try { if (rec.vadSrc) rec.vadSrc.disconnect(); } catch (e) {}
    rec.vadSrc = null;
  }

  // Hands-free: after the word has been said, start listening for him.
  function maybeListen() {
    if (!handsFreeOn() || screen !== "play" || !round || round.busy) return;
    const tok = round.sayTok;
    setTimeout(() => {   // short pause so the mic doesn't hear the iPad's own voice
      if (screen !== "play" || !round || round.busy || tok !== round.sayTok) return;
      if (rec.state !== "idle" && rec.state !== "done") return;
      startRecording(true);
    }, 300);
  }

  function stopRecording() {
    clearTimeout(rec.timer);
    if (rec.mr && rec.mr.state === "recording") rec.mr.stop();
  }

  function stopStream() {
    if (rec.stream) { rec.stream.getTracks().forEach((t) => t.stop()); rec.stream = null; }
  }

  // Throw away the recording (new word, or leaving the game).
  function resetRecording() {
    rec.token++;
    stopVideoRec();
    rec.videoP = null;
    clearTimeout(rec.timer);
    stopVad();
    rec.clip = null;
    if (rec.mr && rec.mr.state === "recording") { try { rec.mr.stop(); } catch (e) {} }
    rec.mr = null;
    stopMeter();
    const m = app.querySelector(".meter");
    if (m) m.classList.add("hidden");
    stopStream();
    player.pause();
    player.removeAttribute("src");
    if (rec.url) URL.revokeObjectURL(rec.url);
    rec.url = null;
    rec.blob = null;
    rec.state = "idle";
  }

  // ---------- Big-voice meter (encourages talking out loud, not whispering) ----------
  const meter = { src: null, an: null, raf: 0, peak: 0 };
  const meterOn = () => S().mic && S().voiceMeter;
  const voiceThreshold = () => VOICE_THRESHOLDS[S().voiceLevel] || VOICE_THRESHOLDS.medium;

  function startMeter(stream) {
    if (!meterOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    try {
      meter.src = ctx.createMediaStreamSource(stream);
      meter.an = ctx.createAnalyser();
      meter.an.fftSize = 1024;
      meter.src.connect(meter.an);
    } catch (e) { meter.src = meter.an = null; return; }
    const buf = new Float32Array(meter.an.fftSize);
    const el = app.querySelector(".meter");
    const fill = el && el.querySelector(".meter-fill");
    if (el) el.classList.remove("hidden", "full");
    meter.peak = 0;
    let shown = 0;
    const tick = () => {
      if (!meter.an) return;
      meter.an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      meter.peak = Math.max(meter.peak, rms);
      shown = Math.max(rms, shown * 0.92);
      if (fill) fill.style.width = Math.min(100, (shown / voiceThreshold()) * 100) + "%";
      if (el) el.classList.toggle("full", meter.peak >= voiceThreshold());
      meter.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  // Stops the meter; returns the loudest level heard (or null if it wasn't running).
  function stopMeter() {
    cancelAnimationFrame(meter.raf);
    const ran = !!meter.an;
    try { if (meter.src) meter.src.disconnect(); } catch (e) {}
    meter.src = meter.an = null;
    const fill = app.querySelector(".meter-fill");
    if (fill && ran) fill.style.width = Math.min(100, (meter.peak / voiceThreshold()) * 100) + "%";
    return ran ? meter.peak : null;
  }

  function playBack() {
    if (!rec.url) return;
    stopSpeaking();
    player.pause();
    const hear = app.querySelector('[data-act="hear"]');
    const off = () => hear && hear.classList.remove("active");
    hear && hear.classList.add("active");
    if (rec.clip && audioCtx()) { playVoiceBuffer(rec.clip, off); return; }
    player.src = rec.url;
    player.onended = player.onpause = off;
    player.play().catch(off);
  }

  // =================================================================
  //  My words: words from his own life, with an emoji or a photo
  // =================================================================
  const photoURLs = new Map();   // word id -> object URL of its photo
  let pendingPhoto = null;       // photo picked in the add-word form, not saved yet
  let mwLastSound = null;        // keep the same sound picked when adding several words

  Promise.all(data.myWords.filter((x) => x.photo).map((x) =>
    idbGet("photos", x.id).then((r) => {
      if (r) photoURLs.set(x.id, URL.createObjectURL(new Blob([r.buf], { type: r.type })));
    }).catch(() => {})
  )).then(() => { if (screen === "play") render(); else if (screen === "grown") refreshMyList(); });

  function picHTML(item) {
    const url = item.photo && photoURLs.get(item.id);
    if (url) return `<img class="photo" src="${url}" alt="">`;
    return item.p || "⭐";
  }

  // Square-crop and shrink a photo so it stays small on the iPad.
  function shrinkPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h), size = Math.min(480, side);
        const c = document.createElement("canvas");
        c.width = c.height = size;
        c.getContext("2d").drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.82);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("photo")); };
      img.src = url;
    });
  }

  async function onPhotoPicked(input) {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    try { pendingPhoto = await shrinkPhoto(file); } catch (e) { toast("Couldn't use that photo."); return; }
    const pv = document.getElementById("mw-preview");
    if (pv) {
      if (pv.dataset.url) URL.revokeObjectURL(pv.dataset.url);
      pv.dataset.url = URL.createObjectURL(pendingPhoto);
      pv.innerHTML = `<img src="${pv.dataset.url}" alt="Chosen photo">
        <button class="mini" data-act="mw-clear-photo" aria-label="Remove photo">✕</button>`;
    }
  }

  function clearPendingPhoto() {
    pendingPhoto = null;
    const pv = document.getElementById("mw-preview");
    if (pv) { if (pv.dataset.url) URL.revokeObjectURL(pv.dataset.url); pv.dataset.url = ""; pv.innerHTML = ""; }
  }

  async function addMyWord() {
    const wordEl = document.getElementById("mw-word");
    const w = wordEl.value.replace(/[|<>]/g, "").replace(/\s+/g, " ").trim();
    if (!w) { toast("Type a word first."); wordEl.focus(); return; }
    const sound = document.getElementById("mw-sound").value;
    const emoji = document.getElementById("mw-emoji").value.trim().slice(0, 12);
    if (data.myWords.some((x) => x.sound === sound && x.w.toLowerCase() === w.toLowerCase())) {
      toast(`"${w}" is already in My words for ${SOUNDS[sound].label}.`);
      return;
    }
    const id = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const item = { id, w, sound, p: emoji, mine: true };
    if (pendingPhoto) {
      try {
        await idbPut("photos", id, { type: pendingPhoto.type, buf: await pendingPhoto.arrayBuffer() });
        item.photo = true;
        photoURLs.set(id, URL.createObjectURL(pendingPhoto));
        persistStorage();
      } catch (e) {
        toast("Couldn't save the photo, so the word was added without it.");
      }
    }
    data.myWords.push(item);
    mwLastSound = sound;
    save();
    const h = SOUNDS[sound].highlight;
    const hasSound = h === "ending" || new RegExp(h.source, "i").test(w);
    toast(hasSound ? `Added "${w}" to ${SOUNDS[sound].label}.`
      : `Added "${w}". Heads up: it doesn't seem to have the ${SOUNDS[sound].label} sound in it.`, hasSound ? 3000 : 6000);
    pendingPhoto = null;
    rerenderGrown();
  }

  function deleteMyWord(id) {
    const item = data.myWords.find((x) => x.id === id);
    if (!item || !confirm(`Remove "${item.w}" from My words?`)) return;
    data.myWords = data.myWords.filter((x) => x.id !== id);
    if (item.photo) {
      idbDel("photos", id).catch(() => {});
      if (photoURLs.has(id)) URL.revokeObjectURL(photoURLs.get(id));
      photoURLs.delete(id);
    }
    const k = item.sound;
    if (!myItemsFor(k).length) {
      if (S().sounds[k].level === MY_LEVEL) S().sounds[k].level = defaultLevel(k);
      if (voicePick && voicePick.sound === k && voicePick.level === MY_LEVEL) voicePick.level = S().sounds[k].level;
    }
    save();
    rerenderGrown();
  }

  // =================================================================
  //  Screens
  // =================================================================
  let screen = "home";
  let round = null;      // the current practice round
  let reward = null;     // the sticker just earned

  function show(name) {
    if (screen === "play" && name !== "play") { resetRecording(); stopSpeaking(); stopMirror(); stopStarCam(); }
    if (screen === "stars" && name !== "stars") closeStarView();
    if (screen === "grown" && name !== "grown") { stopGrownRecord(); stopSpeaking(); clearPendingPhoto(); }
    if (screen === "check" && name !== "check") { stopSpeaking(); check = null; }
    if (screen === "talk" && name !== "talk") { if (talk) clearInterval(talk.timer); talk = null; talkWake(false); }
    if (screen === "smash" && name !== "smash") { stopSpeaking(); if (round && round.smash) round.smash.tok++; }
    if (name === "grown" && screen !== "grown" && screen !== "report" && screen !== "check" && screen !== "talk") gPage = null;
    if (name === "grown" && screen === "sounds") { screen = name; render(); scrollToId("g-tiles"); return; }
    if ((screen === "warm" || screen === "brk") && name !== screen) { if (session) session.tok++; stopSpeaking(); }
    if (screen === "robot" && name !== "robot") {
      if (rp) { clearTimeout(rp.timer); rp.tok++; }
      rp = null;
      stopSpeaking();
    }
    if (screen === "build" && name !== "build") {
      stopBuildRec(true);
      if (build) { clearTimeout(build.timer); build.tok++; }
      build = null;
      stopSpeaking();
    }
    screen = name;
    render();
    window.scrollTo(0, 0);
  }

  function scrollToId(id) {
    const el = document.getElementById(id);
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12);
  }

  function render() {
    if (screen === "grown") setTimeout(refreshTriesCount, 0);
    ({ home: renderHome, play: renderPlay, reward: renderReward, book: renderBook, grown: renderGrown, sounds: renderSounds,
      spick: renderSessionPick, warm: renderWarm, brk: renderBreak, bpick: renderBuildPick, build: renderBuild, stars: renderStars,
      check: renderCheck, report: renderReport, smash: renderSmash, robot: renderRobot, talk: renderTalk })[screen]();
    hideTip();
    if (screen === "grown" || screen === "sounds" || screen === "report") addTips(app);
    sendState();
  }

  // ---------- Home ----------
  function renderHome() {
    const th = theme();
    const name = S().name.trim();
    const on = Object.keys(SOUNDS).filter((k) => S().sounds[k].on);
    const tiles = on.map((k) => {
      const s = SOUNDS[k];
      return `<button class="tile" style="${soundVars(k)}" data-act="start" data-sound="${k}"
          aria-label="Practise the ${esc(s.label)} sound">
          <span class="tile-cue">${s.cue}</span>
          <span class="tile-letter ${s.label.length > 2 ? "long" : ""}">${esc(s.label)}</span>
          <span class="tile-text">${esc(s.cueText)}</span>
        </button>`;
    }).join("");

    app.innerHTML = `
      <div class="screen home ${on.length > 3 ? "many" : ""} ${on.length > 5 ? "lots" : ""}">
        <header class="home-top">
          <span class="counter" aria-label="${data.stars} stars">⭐ ${data.stars}</span>
          <span class="counter" aria-label="${collected().length} stickers">📖 ${collected().length}</span>
        </header>
        <div class="hello">
          <div class="mascot bob" aria-hidden="true">${th.mascot}</div>
          <h1>Hi${name ? ", " + esc(name) : " there"}!</h1>
          <p>Which sound today?</p>
        </div>
        ${on.length
          ? `<div class="tiles">${tiles}</div>`
          : `<p class="empty-note">A grown-up needs to turn on a sound in the Grown-ups area.</p>`}
        <footer class="home-bottom">
          <button class="pill" data-act="book">📖<span class="wide-only"> Sticker</span> book</button>
          ${S().buildBtn ? `<button class="pill" data-act="b-open" aria-label="Build-it game">🔧 Build</button>` : ""}
          ${S().rpBtn ? `<button class="pill" data-act="rp-open" aria-label="Robot game">🤖 Robot</button>` : ""}
          ${S().sessionBtn && on.length ? `<button class="pill main session-btn" data-act="s-open"
            aria-label="Practice time, ${sessionMins()} minutes">⏱️ ${sessionMins()} min<span class="wide-only"> practice</span></button>` : ""}
          <button class="pill hold" data-hold="grown" aria-label="Grown-ups: press and hold for 2 seconds">
            <span>🔒 Grown-ups<small>press &amp; hold</small></span>
          </button>
        </footer>
      </div>`;
  }

  // ---------- Starting a round ----------
  // My words always count under the "My words" level, even when mixed into another level.
  function statKey(sound, level, item) { return `${sound}|${item.mine ? MY_LEVEL : level}|${item.w}`; }

  // Pick words for a round. Words he finds tricky come up a bit more often.
  function pickWords(sound, level, n) {
    const lv = findLevel(sound, level);
    let pool = lv ? lv.items : [];
    if (!pool.length) return [];
    const held = probeHeld(sound);
    if (held) { const kept = pool.filter((it) => !held(it)); if (kept.length) pool = kept; }
    // Which words come first: ones he hasn't had lately, new ones, and tricky ones (missed over half the time).
    // Words he's said well 3 times in a row ("got it") fill only about 1 in 5 places, as easy wins.
    const now = Date.now();
    const score = (item) => {
      const st = data.stats[statKey(sound, level, item)];
      let w = Math.random();
      if (!st || !st.t) w += 0.3;
      else {
        if (st.t >= 2 && st.g / st.t < 0.5) w += 0.5;
        const ago = st.at ? now - st.at : Infinity;
        if (ago < 3 * 3600e3) w -= 1;          // had it in the last 3 hours
        else if (ago < 24 * 3600e3) w -= 0.4;  // had it today
      }
      return w;
    };
    const weighted = (list) => list.map((item) => ({ item, w: score(item) })).sort((a, b) => b.w - a.w).map((x) => x.item);
    const gotIt = (item) => { const st = data.stats[statKey(sound, level, item)]; return !!st && (st.s || 0) >= 3; };
    const easy = weighted(pool.filter(gotIt)), rest = weighted(pool.filter((it) => !gotIt(it)));
    const nEasy = Math.min(easy.length, Math.max(n - rest.length, Math.round(n / 5)));
    const first = shuffle([...rest.slice(0, n - nEasy), ...easy.slice(0, nEasy)]);
    // Start with an easy win when there is one.
    const e0 = first.findIndex(gotIt);
    if (e0 > 0) first.unshift(...first.splice(e0, 1));
    const out = first.slice();
    while (out.length < n) {   // a short level: go round again, never the same word twice in a row
      const more = shuffle(pool.slice());
      if (more.length > 1 && more[0] === out[out.length - 1]) more.push(more.shift());
      out.push(...more);
    }
    out.length = n;
    // Mix in about a third of his own words (not into the just-the-sound level).
    const mine = held ? myItemsFor(sound).filter((it) => !held(it)) : myItemsFor(sound);
    if (S().mixMine && level !== MY_LEVEL && level !== "syllables" && mine.length) {
      const picks = weighted(mine).slice(0, Math.min(mine.length, Math.max(1, Math.round(n / 3))));   // tricky + not-recent first
      shuffle([...Array(n).keys()]).slice(0, picks.length).forEach((pos, i) => { out[pos] = picks[i]; });
    }
    preloadFiles(out.map((it) => it.w));
    return out;
  }

  function startRound(sound) {
    newTrySession();
    const level = S().sounds[sound].level;
    if (S().smash) {
      const sm = pickWords(sound, level, S().perRound * 3).filter(smashable).slice(0, S().perRound);
      if (sm.length) { botCharge = 0; startSmash(sound, level, sm); return; }
    }
    const items = pickWords(sound, level, S().perRound);
    if (!items.length) { toast("No words for this level yet."); return; }
    round = { sound, level, items, paused: false, idx: 0, tries: 0, greats: 0, busy: false, sayTok: 0, coach: 0 };
    botCharge = 0;
    show("play");
    if (S().autoSay) sayCurrent(); // called inside the tap so iOS allows it
  }

  const currentItem = () => round.items[round.idx];

  // ---------- Coaching after a miss ----------
  // round.coach: 0 = normal, 1 = slower + "how to" card, 2 = the sound on its own, then the word.
  const coachOf = (k) => SOUNDS[k].coach || { pic: SOUNDS[k].cue, how: SOUNDS[k].cueText, hint: "" };
  const slowRate = () => Math.max(0.45, S().rate * 0.7);

  function coachHTML() {
    const c = coachOf(round.sound);
    return `<div class="coach-pic" aria-hidden="true">${c.pic}</div>
      <div class="coach-text"><b>${esc(c.how)}</b>${c.hint ? `<span>${esc(c.hint)}</span>` : ""}</div>
      <div class="coach-btns">
        <button class="pill" data-act="coach-say">🔊 ${c.model ? "Just the sound" : "Slowly"}</button>
        <button class="pill ${mirror.stream ? "on" : ""}" data-act="mirror">🪞 ${mirror.stream ? "Close mirror" : "Mirror"}</button>
      </div>`;
  }

  function showCoach() {
    const el = document.getElementById("coach");
    if (!el) return;
    el.innerHTML = coachHTML();
    el.hidden = false;
  }

  function sayModel() {
    const item = currentItem();
    const c = coachOf(round.sound);
    stopSpeaking();
    speak([c.model ? { text: c.model, say: c.modelSay } : { text: item.w, say: item.say }], null, slowRate());
  }

  // ---------- Mirror: the front camera, so he can watch his mouth. Nothing is recorded. ----------
  const mirror = { stream: null, token: 0 };

  async function toggleMirror() {
    if (mirror.stream) { stopMirror(); return; }
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { toast("There's no camera on this device."); return; }
    const tok = ++mirror.token;
    let s;
    try {
      s = await camStream();
    } catch (e) {
      toast("The camera is blocked. A grown-up can allow it in the iPad's Settings → Safari → Camera.", 5000);
      return;
    }
    if (tok !== mirror.token || screen !== "play") { s.getTracks().forEach((t) => t.stop()); return; }
    mirror.stream = s;
    updateMirror();
  }

  function stopMirror() {
    mirror.token++;
    if (mirror.stream) mirror.stream.getTracks().forEach((t) => t.stop());
    mirror.stream = null;
    updateMirror();
  }

  function updateMirror() {
    if (screen !== "play") return;
    const card = app.querySelector(".card");
    const v = document.getElementById("mirror-video");
    if (card) card.classList.toggle("mirroring", !!mirror.stream);
    if (v) {
      if (mirror.stream && v.srcObject !== mirror.stream) { v.srcObject = mirror.stream; v.play().catch(() => {}); }
      if (!mirror.stream) v.srcObject = null;
    }
    const b = app.querySelector('[data-act="mirror"]');
    if (b) { b.textContent = mirror.stream ? "🪞 Close mirror" : "🪞 Mirror"; b.classList.toggle("on", !!mirror.stream); }
  }

  function sayCurrent() {
    if (round.session && (!session || session.paused)) return;
    if (roundPaused()) return;
    const item = currentItem();
    const btn = app.querySelector('[data-act="listen"]');
    btn && btn.classList.add("active");
    const step = round.coach || 0;
    // His own ⭐ clip as the example, instead of the iPad voice (Grown-ups → Star clips).
    const star = S().starPrompt === "auto" && starPromptOn() && step === 0 && !item.pair ? starFor(round.sound, item) : null;
    if (star) {
      const tok = ++round.sayTok;
      const intro = round.intro;
      round.intro = null;
      const done = () => { btn && btn.classList.remove("active"); if (round && tok === round.sayTok) maybeListen(); };
      const go = () => { if (round && tok === round.sayTok) playStar(star, done, () => speak([{ text: item.w, say: item.say }], done)); };
      if (intro) speak([{ text: intro }], go); else go();
      return;
    }
    const c = coachOf(round.sound);
    const parts = [];
    if (step >= 2) parts.push(c.model ? { text: c.model, say: c.modelSay } : { text: item.w, say: item.say });
    else if (item.pair) parts.push({ text: item.pair });
    parts.push({ text: item.w, say: item.say });
    if (round.intro) { parts.unshift({ text: round.intro }); round.intro = null; }
    const tok = ++round.sayTok;
    speak(parts, () => {
      btn && btn.classList.remove("active");
      if (round && tok === round.sayTok) maybeListen();
    }, step >= 1 ? slowRate() : undefined);
  }

  // ---------- Play ----------
  function renderPlay() {
    const s = SOUNDS[round.sound];
    const item = currentItem();
    const lvl = findLevel(round.sound, round.level);
    const dots = round.items.map((_, i) =>
      `<span class="dot ${i < round.idx ? "done" : i === round.idx ? "now" : ""}"></span>`).join("");
    const long = item.w.length > 12;
    const mic = S().mic;

    app.innerHTML = `
      <div class="screen play" style="${soundVars(round.sound)}">
        ${round.session ? sessionTopHTML() : `<header class="topbar">
          <button class="icon-btn" data-act="home" aria-label="Stop and go home">🏠</button>
          <div class="dots" aria-label="Word ${round.idx + 1} of ${round.items.length}">${dots}</div>
          <div class="stars" aria-label="${data.stars} stars">⭐ ${data.stars}</div>
        </header>`}
        <div class="cue">${s.cue} ${esc(s.label)} · ${esc(s.cueText)}</div>
        <main class="card ${item.pair ? "has-pair" : ""} ${mic && S().voiceMeter ? "has-meter" : ""}" aria-label="${esc(lvl ? lvl.name : "")}">
          ${item.pair ? `<div class="pair"><span aria-hidden="true">${item.pp}</span> ${esc(item.pair)} <span class="arrow">➜</span></div>` : ""}
          <div class="pic" aria-hidden="true">${picHTML(item)}</div>
          <video class="mirror-video" id="mirror-video" playsinline muted autoplay aria-label="Mirror"></video>
          <video class="star-video" id="star-video" playsinline muted aria-label="Watch yourself"></video>
          ${starPromptOn() && starFor(round.sound, item) ? `<button class="star-btn" data-act="star-play" aria-label="Watch yourself say it">🎬<small>Watch me</small></button>` : ""}
          <div class="word ${long ? "long" : ""}">${highlightItem(round.sound, item)}</div>
          ${mic && S().voiceMeter ? `<div class="meter hidden" aria-hidden="true">
            <span>🔈</span><div class="meter-track"><div class="meter-fill"></div></div><span>📣</span></div>` : ""}
          <div class="msg" id="msg" aria-live="polite"></div>
          ${kidStopHTML()}
          ${botMiniHTML()}
        </main>
        <section class="coach" id="coach" aria-label="How to make the sound" ${round.coach ? "" : "hidden"}>${round.coach ? coachHTML() : ""}</section>
        <section class="kid-row ${mic ? "" : "two"}">
          <button class="big-btn" data-act="listen"><span class="ico">🔊</span>Listen</button>
          ${mic ? `
          <button class="big-btn" data-act="record"><span class="ico">🎤</span><span class="lbl">My turn</span></button>
          <button class="big-btn" data-act="hear" disabled><span class="ico">👂</span>Hear me</button>` : ""}
        </section>
        <section class="grown-row" aria-label="Grown-up buttons">
          <span class="label">Grown-up${round.session ? ` · <span id="tries-n">${triesText()}</span>` : ""}:</span>
          <button class="judge great" data-act="great">⭐ Great!</button>
          <button class="judge again" data-act="again">🔁 Again</button>
          <button class="judge skip" data-act="skip">Skip ➜</button>
        </section>
        ${pauseHTML()}
      </div>`;
    updateKidRow();
    updateMirror();
  }

  function updateKidRow() {
    sendState();
    if (screen !== "play") return;
    const recBtn = app.querySelector('[data-act="record"]');
    const hear = app.querySelector('[data-act="hear"]');
    if (!recBtn) return;
    const lbl = recBtn.querySelector(".lbl");
    recBtn.classList.toggle("rec", rec.state === "recording");
    recBtn.classList.toggle("listening", rec.state === "listening");
    recBtn.disabled = rec.state === "starting";
    lbl.textContent = rec.state === "recording" ? "Stop" : rec.state === "listening" ? "Listening…" : "My turn";
    hear.disabled = !rec.url || rec.state === "recording" || rec.state === "listening";
  }

  function setMsg(text) {
    const m = document.getElementById("msg");
    if (m) m.textContent = text;
  }

  function setJudgeDisabled(on) {
    app.querySelectorAll(".judge").forEach((b) => (b.disabled = on));
  }

  function record(item, great) {
    const k = statKey(round.sound, round.level, item);
    const st = (data.stats[k] = data.stats[k] || { t: 0, g: 0 });
    st.t++;
    if (great) st.g++;
    st.s = great ? (st.s || 0) + 1 : 0;
    st.at = Date.now();
    if (round.session && session) {
      session.tries++;
      if (great) session.greats++;
      const n = document.getElementById("tries-n");
      if (n) n.textContent = triesText();
    }
    const dk = dayKey();
    data.tries[dk] = (data.tries[dk] || 0) + 1;
    const dd = (data.daily[dk] = data.daily[dk] || {});
    const ds = (dd[round.sound] = dd[round.sound] || [0, 0]);
    ds[0]++;
    if (great) ds[1]++;
    save();
    if (great && S().starClips && rec.videoP) {
      const p = rec.videoP;
      rec.videoP = null;
      const meta = { sound: round.sound, w: item.w, hl: item.hl || null, pic: item.photo ? null : item.p, photo: item.photo ? item.id : null };
      p.then((b) => { if (b) saveStar(b, meta); });
    }
    if (S().saveTries && rec.blob && !rec.blobSaved && !item.mine) {
      rec.blobSaved = true;
      saveTry(rec.blob, { game: round.session ? "practice" : "round", sound: round.sound, level: round.level,
        soundName: SOUNDS[round.sound].label, levelName: (findLevel(round.sound, round.level) || {}).name || round.level,
        target: item.w, pair: item.pair || null, mark: great ? "great" : "again", help: round.coach || 0 });
    }
  }

  function onGreat() {
    if (round.busy) return;
    round.busy = true;
    setJudgeDisabled(true);
    if (rec.state === "listening") { resetRecording(); updateKidRow(); }
    record(currentItem(), true);
    round.greats++;
    data.stars++;
    save();
    const starsEl = app.querySelector(".stars");
    if (starsEl) starsEl.textContent = `⭐ ${data.stars}`;
    const card = app.querySelector(".card");
    const b = document.createElement("span");
    b.className = "burst";
    b.textContent = "⭐";
    card.appendChild(b);
    setMsg(["Great job!", "You did it!", "Super sound!", "Wow!", "Nice!"][Math.floor(Math.random() * 5)]);
    sendState();
    const played = greatSound();
    const flushing = played && theme().sfx === "flush";
    if (botOn()) {
      // The robot cheers with a short line, then on to the next word.
      botFace("happy");
      const go = once(wordDone);
      setTimeout(() => {
        if (screen !== "play" || !round) { go(); return; }
        botSay(BOT_LINES[botLineN++ % BOT_LINES.length], () => setTimeout(go, 200));
      }, flushing ? 1200 : 350);
      setTimeout(go, 5000);   // in case the voice never finishes
    } else setTimeout(wordDone, flushing ? 1400 : 1100);   // let the flush finish first
  }

  function onAgain() {
    if (round.busy) return;
    record(currentItem(), false);
    round.tries++;
    resetRecording();
    updateKidRow();
    if (round.tries >= MAX_TRIES) {
      round.busy = true;
      setJudgeDisabled(true);
      setMsg("Good trying! Let's try a new one.");
      if (botOn()) { botFace("think"); botBubble("Good trying!"); }
      setTimeout(wordDone, 1500);
    } else {
      round.coach = round.tries;   // 1: slower + how-to card, 2: the sound on its own first
      showCoach();
      if (botOn()) { botFace("think"); botBubble("You can do it!"); }
      sendState();
      setMsg(round.coach === 1 ? "Good trying! Let's go slow 🐢" : "Sound first, then the word 👂");
      setTimeout(() => { if (screen === "play") sayCurrent(); }, 500);
    }
  }

  function onSkip() {
    if (round.busy) return;
    round.busy = true;
    if (rec.state === "listening") { resetRecording(); updateKidRow(); }
    wordDone();
  }

  function nextWord() {
    if (screen !== "play") return;
    if (round.session && session && session.paused) { session.resumeNext = true; return; }
    if (roundPaused()) { round.resumeNext = true; return; }
    resetRecording();
    round.idx++;
    round.tries = 0;
    round.coach = 0;
    stopMirror();
    round.busy = false;
    if (round.session) {
      if (!session) return;
      // When time's up he gets a warning first: "Two more, then break time!" (Grown-ups → Practice time).
      if (session.left != null) {
        session.left--;
        if (session.left <= 0) { nextBlock(); return; }
        if (session.left === 1) round.intro = `Last one, then ${nextName()}!`;
      } else if (blockDone()) {
        if (!warnN()) { nextBlock(); return; }
        session.left = warnN();
        round.intro = session.left === 1 ? `Last one, then ${nextName()}!` : `${NUM[session.left]} more, then ${nextName()}!`;
      }
      if (round.idx >= round.items.length) {
        const more = sessionItems(block().sounds, 10);
        round.meta.push(...more);
        round.items.push(...more.map((x) => x.item));
      }
      round.sound = round.meta[round.idx].k;
      round.level = round.meta[round.idx].lv;
    } else if (round.idx >= round.items.length) { finishRound(); return; }
    render();
    if (round.session && session && session.left != null)
      setMsg(`${session.left === 1 ? "Last one" : session.left + " more"}, then ${nextIcon()}`);
    if (S().autoSay) setTimeout(() => { if (screen === "play") sayCurrent(); }, 350);
  }

  // =================================================================
  //  🤖 Robot buddy: a friendly robot in the corner of the card. Every word charges its core (tries
  //  count, not just ⭐), and ⭐ Great makes it say a short line full of sounds he practises.
  //  When the core is full he picks what it does: 💥 Pop (its parts spring off and snap back),
  //  🚀 Fly or 💃 Dance. It never breaks for good, catches fire or gets taken away.
  // =================================================================
  const BOT_LINES = ["Let's go!", "Ten out of ten!", "Whoa!", "Super!", "Level up!", "Yes!", "Go go go!",
    "Beep boop!", "Five stars!", "Very cool!"];
  const BOT_FACES = { idle: "◕‿◕", happy: "^‿^", wow: "°o°", think: "•‿•" };
  const BOT_DO = {
    pop: { e: "💥", name: "Pop it", line: "Whoa! Pop!" },
    fly: { e: "🚀", name: "Fly it", line: "Let's go! I might fly!" },
    dance: { e: "💃", name: "Dance", line: "Beep boop! Dance time!" },
  };
  const botOn = () => !!S().robot;
  const botSize = () => (round && !round.session ? round.items.length : 5);
  const once = (f) => { let done = false; return () => { if (!done) { done = true; f(); } }; };
  let botCharge = 0, botMom = null, botLineN = Math.floor(Math.random() * 10), botBubbleT = 0;

  const botCellsHTML = () => Array.from({ length: botSize() },
    (_, i) => `<span class="bot-cell ${i < botCharge ? "on" : ""}"></span>`).join("");
  function botMiniHTML() {
    if (!botOn()) return "";
    return `<div class="bot-mini" id="bot" aria-hidden="true">
        <div class="bot-head"><span class="bot-face" id="bot-face">${BOT_FACES.idle}</span></div>
        <div class="bot-cells" id="bot-cells">${botCellsHTML()}</div>
        <div class="bot-bubble" id="bot-bubble"></div>
      </div>`;
  }
  function botFace(kind) {
    const f = document.getElementById("bot-face");
    if (f) f.textContent = BOT_FACES[kind] || BOT_FACES.idle;
    const b = document.getElementById("bot");
    if (b) { b.classList.remove("hop"); void b.offsetWidth; if (kind === "happy") b.classList.add("hop"); }
  }
  function botBubble(text) {
    const el = document.getElementById("bot-bubble");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(botBubbleT);
    botBubbleT = setTimeout(() => el.classList.remove("show"), 2400);
  }
  // The robot's voice: the iPad voice, higher and a little quicker.
  const botTTS = (text, onEnd) => say(text, onEnd, Math.min(1, S().rate + 0.1), 1.6);
  const botVoice = (text, onEnd) => {
    const f = fileFor(text, "r");
    if (f) playFileOr(f, onEnd, () => botTTS(text, onEnd)); else botTTS(text, onEnd);
  };
  function botSay(text, onEnd) { botBubble(text); botVoice(text, onEnd); }

  // Generated robot sounds (no files). Off with sound effects or Quiet mode.
  function botSfx(kind) {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const tone = (f0, f1, t0, dur, type, vol) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t = ctx.currentTime + t0;
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(fxOut(ctx));
      o.start(t);
      o.stop(t + dur + 0.05);
    };
    if (kind === "pop") { tone(260, 880, 0, 0.22, "sine", 0.16); tone(880, 220, 1.55, 0.3, "sine", 0.13); }   // boing out, boing back
    else if (kind === "fly") tone(140, 1100, 0, 1.1, "triangle", 0.12);
    else if (kind === "dance") [523, 659, 784, 659, 523, 659, 784].forEach((f, i) => tone(f, f * 1.01, i * 0.3, 0.16, "square", 0.04));
    else if (kind === "charge") tone(220, 880, 0, 0.5, "triangle", 0.12);
    else if (kind === "up") tone(300, 900, 0, 0.4, "sine", 0.12);
    else if (kind === "down") tone(700, 180, 0, 0.45, "sine", 0.12);
    else if (kind === "spin") [0, 0.14, 0.28, 0.42].forEach((t) => tone(400, 800, t, 0.12, "triangle", 0.08));
    else if (kind === "beep") [0, 0.22].forEach((t) => tone(880, 890, t, 0.12, "square", 0.04));
    else if (kind === "boing") tone(200, 520, 0, 0.28, "sine", 0.14);
    else if (kind === "ting") { tone(1320, 1330, 0, 0.5, "sine", 0.07); tone(1760, 1770, 0.12, 0.5, "sine", 0.05); }
    else if (kind === "hum") tone(150, 260, 0, 0.7, "triangle", 0.1);
  }

  // Each finished word (⭐, three tries, or skipped) charges one segment of the core.
  function wordDone() {
    if (screen !== "play" || !round) return;
    if (!botOn()) { nextWord(); return; }
    botCharge++;
    const c = document.getElementById("bot-cells");
    if (c) c.innerHTML = botCellsHTML();
    if (botCharge >= botSize() && !anyPaused()) { botCharge = 0; robotMoment(nextWord); }
    else nextWord();
  }

  // Full power: he picks what the robot does, then the game carries on.
  function robotMoment(then) {
    const scr = app.querySelector(".screen");
    if (!scr) { then(); return; }
    stopSpeaking();
    const el = document.createElement("div");
    el.className = "bot-stage";
    el.innerHTML = `<div class="bot-big" aria-hidden="true">
        <div class="bb-ant"></div>
        <div class="bb-head"><span class="bot-face">${BOT_FACES.wow}</span></div>
        <div class="bb-arm l"></div><div class="bb-arm r"></div>
        <div class="bb-body"><div class="bb-core">⚡</div></div>
        <div class="bb-leg l"></div><div class="bb-leg r"></div>
        <div class="bb-trail">✨</div>
      </div>
      <div class="bot-bubble big">Full power! Pick one!</div>
      <div class="bot-picks">${Object.keys(BOT_DO).filter((k) => k !== "pop" || S().robotPop).map((k) =>
        `<button class="bot-pick" data-act="bot-pick" data-k="${k}"><span>${BOT_DO[k].e}</span><small>${BOT_DO[k].name}</small></button>`).join("")}</div>`;
    scr.appendChild(el);
    const mom = botMom = { el, then, picked: false };
    botSfx("charge");
    botVoice("Full power! Pick one!");
    mom.timer = setTimeout(() => botPick("fly", false), 30000);   // nobody picked: it flies, and it isn't counted
  }

  function botPick(k, counted = true) {
    const mom = botMom;
    if (!mom || mom.picked || !BOT_DO[k]) return;
    mom.picked = true;
    clearTimeout(mom.timer);
    if (counted) { data.robotPicks[k] = (data.robotPicks[k] || 0) + 1; save(); }
    const el = mom.el;
    el.classList.add("doing", "do-" + k);
    el.querySelector(".bot-face").textContent = BOT_FACES.happy;
    el.querySelector(".bot-bubble").textContent = BOT_DO[k].line;
    botSfx(k);
    botVoice(BOT_DO[k].line);
    setTimeout(() => {
      el.remove();
      if (botMom === mom) botMom = null;
      mom.then();
    }, 3000);
  }

  // A new sticker for his book (or a repeat once he has them all).
  function giveSticker() {
    const th = theme();
    const have = collected();
    const left = th.stickers.filter((x) => !have.includes(x));
    if (left.length) {
      const sticker = left[Math.floor(Math.random() * left.length)];
      have.push(sticker);
      return { sticker, isNew: true, complete: left.length === 1 };
    }
    return { sticker: th.stickers[Math.floor(Math.random() * th.stickers.length)], isNew: false, complete: true };
  }

  function finishRound() {
    const dk = dayKey();
    data.days[dk] = (data.days[dk] || 0) + 1;
    reward = giveSticker();
    save();
    show("reward");
    chime("big");
  }

  // =================================================================
  //  💥 Word Smash: he smashes the word into its sounds, blows up his practice sound by saying it,
  //  then the word goes back together and he says the whole word. Same words, buttons and progress
  //  as the usual cards; only the way the round looks and plays is different.
  // =================================================================
  // Letter groups that make one sound, longest first (sh, ch, ee, ar…).
  const CHUNKS = ["tch", "igh", "dge", "sh", "ch", "th", "ph", "wh", "ck", "ng", "qu", "ee", "ea", "oo", "ai", "ay", "oa",
    "oe", "ie", "ue", "ou", "ow", "oi", "oy", "ar", "or", "er", "ir", "ur", "aw", "au", "ew",
    "ll", "ss", "ff", "zz", "bb", "dd", "gg", "mm", "nn", "pp", "rr", "tt"];
  function splitSounds(word) {
    const orig = String(word).replace(/[^A-Za-z]/g, ""), w = orig.toLowerCase(), out = [];
    let i = 0;
    while (i < w.length) {
      const rest = w.slice(i);
      const c = rest === "le" && i > 0 && !/[aeiou]/.test(w[i - 1]) ? "le"   // apple, turtle
        : CHUNKS.find((x) => rest.startsWith(x)) || w[i];
      out.push(orig.slice(i, i + c.length));
      i += c.length;
    }
    const n = out.length;   // a silent e at the end joins the block before it: kite → k · i · te
    if (n > 2 && out[n - 1].toLowerCase() === "e" && !/[aeiouy]$/i.test(out[n - 2])) out.splice(n - 2, 2, out[n - 2] + out[n - 1]);
    return out;
  }
  const smashable = (it) => !it.pair && !/\s/.test(it.w.trim()) && splitSounds(it.w).length >= 2;
  function smashBlocks(k, item) {
    const parts = splitSounds(item.w), h = SOUNDS[k].highlight;
    return parts.map((t, i) => ({ t, target: h === "ending"
      ? i === parts.length - 1 && !/^[aeiouy]+$/i.test(t)
      : new RegExp(h.source, "i").test(t) }));
  }

  // Booms and pops, made on the fly like the other sound effects (soft, and off in Quiet mode).
  function boom(power = 1) {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const t = ctx.currentTime, out = fxOut(ctx);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.9);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(600 + 1800 * power, t);
    lp.frequency.exponentialRampToValueAtTime(120, t + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28 * power, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    src.connect(lp).connect(g).connect(out);
    src.start(t);
    src.stop(t + 0.9);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.5);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.32 * power, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(og).connect(out);
    o.start(t);
    o.stop(t + 0.6);
  }
  function pop(i, n) {
    if (!fxOn()) return;
    const ctx = audioCtx();
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = 392 * Math.pow(2, i / Math.max(n - 1, 1));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(fxOut(ctx));
    o.start(t);
    o.stop(t + 0.18);
  }

  // Bits that fly out of a block or the whole word (none in Quiet mode).
  function smashBits(fromEl, n, big) {
    if (S().quiet || !fromEl) return;
    const card = document.getElementById("smash-card");
    if (!card) return;
    const cr = card.getBoundingClientRect(), r = fromEl.getBoundingClientRect();
    const cx = r.left + r.width / 2 - cr.left, cy = r.top + r.height / 2 - cr.top;
    for (let i = 0; i < n; i++) {
      const b = document.createElement("span");
      b.className = "sbit" + (i % 4 === 0 ? " spark" : "");
      if (i % 4 === 0) b.textContent = big && i % 8 === 0 ? "💥" : "✨";
      const a = Math.random() * Math.PI * 2, d = (big ? 140 : 70) + Math.random() * (big ? 220 : 110);
      b.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--r:${Math.random() * 720 - 360}deg`;
      card.appendChild(b);
      setTimeout(() => b.remove(), 1100);
    }
  }
  function smashShake() {
    const card = document.getElementById("smash-card");
    if (!card || S().quiet) return;
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
  }

  function startSmash(sound, level, items) {
    round = { sound, level, items, paused: false, idx: 0, tries: 0, greats: 0, busy: false, sayTok: 0, coach: 0, smash: null };
    smashWord();
    show("smash");
    smSayWord();
  }
  function smashWord() {
    round.smash = { phase: "wall", blocks: smashBlocks(round.sound, currentItem()), boomTries: 0, busy: false, tok: 0, msg: null };
  }
  // Runs fn later, unless the word has moved on, the step has changed or the game is paused.
  function smLater(fn, ms) {
    const sm = round && round.smash, tok = sm && sm.tok;
    setTimeout(() => {
      if (screen === "smash" && round && round.smash === sm && sm.tok === tok && !roundPaused()) fn();
    }, ms);
  }
  const smModel = () => { const c = coachOf(round.sound); return c.model ? { text: c.model, say: c.modelSay } : { text: SOUNDS[round.sound].label }; };
  function smSayWord(rate) { const it = currentItem(); speak([{ text: it.w, say: it.say }], null, rate); }

  function smashMsg() {
    const sm = round.smash;
    if (sm.msg) return sm.msg;
    return {
      wall: "👆 Smash the word!",
      split: "Look at all the pieces!",
      target: `💥 Blow it up! Say: ${smModel().text}`,
      boom: "BOOM! 💥",
      word: "Now say the whole word!",
      finale: ["Great job!", "You did it!", "Super sound!", "Wow!", "KABOOM!"][round.idx % 5],
    }[sm.phase];
  }
  function smashGrownHTML() {
    const sm = round.smash, lab = esc(SOUNDS[round.sound].label), dis = sm.busy ? "disabled" : "";
    const skip = `<button class="judge skip" data-act="skip" ${sm.phase === "finale" ? "disabled" : ""}>Skip ➜</button>`;
    if (sm.phase === "target") return `<span class="label">Grown-up:</span>
        <button class="judge great" data-act="great" ${dis}>💥 He said ${lab}!</button>
        <button class="judge again" data-act="again" ${dis}>🔁 Again</button>${skip}`;
    if (sm.phase === "word" || sm.phase === "finale") return `<span class="label">Grown-up:</span>
        <button class="judge great" data-act="great" ${dis}>⭐ Great!</button>
        <button class="judge again" data-act="again" ${dis}>🔁 Again</button>${skip}`;
    return `<span class="label">Grown-up:</span>
        <span class="sm-wait">${sm.phase === "wall" ? "Let him smash the word." : sm.phase === "boom" ? "Now the word goes back together." : "Watch the pieces light up."}</span>${skip}`;
  }

  function renderSmash() {
    const s = SOUNDS[round.sound], item = currentItem(), sm = round.smash;
    const dots = round.items.map((_, i) => `<span class="dot ${i < round.idx ? "done" : i === round.idx ? "now" : ""}"></span>`).join("");
    const blocks = sm.blocks.map((b, i) => `<span class="sblock ${b.target ? "target" : ""}" data-i="${i}">${esc(b.t)}</span>`).join("");
    app.innerHTML = `
      <div class="screen smash" style="${soundVars(round.sound)}">
        <header class="topbar">
          <button class="icon-btn" data-act="home" aria-label="Stop and go home">🏠</button>
          <div class="dots" aria-label="Word ${round.idx + 1} of ${round.items.length}">${dots}</div>
          <div class="stars" aria-label="${data.stars} stars">⭐ ${data.stars}</div>
        </header>
        <div class="cue">${s.cue} ${esc(s.label)} · 💥 Word Smash</div>
        <main class="card smash-card phase-${sm.phase}" id="smash-card">
          <div class="pic" aria-hidden="true">${picHTML(item)}</div>
          <div class="swall" id="swall" style="--n:${sm.blocks.length}" aria-label="${esc(item.w)}">${blocks}</div>
          <div class="smsg" id="smsg" aria-live="polite">${esc(smashMsg())}</div>
          ${kidStopHTML()}
        </main>
        <section class="kid-row sm-row">
          <button class="big-btn" data-act="sm-listen"><span class="ico">🔊</span>Listen</button>
          <button class="big-btn sm-go" data-act="sm-smash" ${sm.phase === "wall" ? "" : "disabled"}><span class="ico">💥</span>Smash!</button>
        </section>
        <section class="grown-row" aria-label="Grown-up buttons" id="sm-grown">${smashGrownHTML()}</section>
        ${pauseHTML()}
      </div>`;
  }
  function smashUpdate() {
    if (screen !== "smash" || !round || !round.smash) return;
    const sm = round.smash, card = document.getElementById("smash-card");
    if (card) { card.classList.remove("phase-wall", "phase-split", "phase-target", "phase-boom", "phase-word", "phase-finale"); card.classList.add("phase-" + sm.phase); }
    const m = document.getElementById("smsg");
    if (m) m.textContent = smashMsg();
    const g = document.getElementById("sm-grown");
    if (g) g.innerHTML = smashGrownHTML();
    const b = app.querySelector('[data-act="sm-smash"]');
    if (b) b.disabled = sm.phase !== "wall";
    sendState();
  }
  function setPhase(phase, busy) {
    const sm = round.smash;
    sm.phase = phase;
    sm.busy = !!busy;
    sm.msg = null;
    sm.tok++;
    smashUpdate();
  }

  // 1. He smashes the wall: the blocks fly apart and land spaced out, then light up one by one.
  function smSmash() {
    const sm = round && round.smash;
    if (screen !== "smash" || !sm || sm.phase !== "wall" || roundPaused()) return;
    round.sayTok++;
    stopSpeaking();
    setPhase("split", true);
    const wall = document.getElementById("swall");
    const els = wall ? [...wall.children] : [];
    els.forEach((el) => {
      el.style.setProperty("--dx", `${Math.random() * 160 - 80}px`);
      el.style.setProperty("--dy", `${-60 - Math.random() * 120}px`);
      el.style.setProperty("--r", `${Math.random() * 120 - 60}deg`);
    });
    if (wall) wall.classList.add("split");
    boom(0.7);
    smashShake();
    smashBits(wall, 16, false);
    els.forEach((el, i) => smLater(() => { el.classList.add("lit"); pop(i, els.length); }, 800 + i * 380));
    smLater(afterSplit, 900 + els.length * 380 + 300);
  }
  function afterSplit() {
    if (round.smash.blocks.some((b) => b.target)) toTarget(); else toWord();
  }
  // 2. His sound glows. He says it, the grown-up taps 💥, and it blows up.
  function toTarget() {
    setPhase("target", false);
    speak([{ text: "Your turn!" }, smModel()], null, slowRate());
  }
  function smBoom() {
    setPhase("boom", true);
    const wall = document.getElementById("swall");
    const els = wall ? [...wall.querySelectorAll(".sblock.target")] : [];
    els.forEach((el) => { el.classList.add("boomed", "charged"); smashBits(el, 18, false); });
    boom(0.9);
    smashShake();
    smLater(toWord, 1300);
  }
  // 3. The pieces slide back together, lighting up in order, and the iPad says the word slowly.
  function toWord() {
    setPhase("word", true);
    const wall = document.getElementById("swall");
    if (wall) wall.classList.remove("split");
    const els = wall ? [...wall.children] : [];
    els.forEach((el, i) => smLater(() => {
      el.classList.remove("lit2");
      void el.offsetWidth;
      el.classList.add("lit2");
      pop(i, els.length);
    }, 900 + i * 260));
    smLater(() => {
      round.smash.busy = false;
      smashUpdate();
      smSayWord(slowRate());
    }, 1100 + els.length * 260);
  }
  // 4. He says the whole word: ⭐ Great blows the whole thing up.
  function smFinale() {
    const item = currentItem();
    record(item, true);
    round.greats++;
    data.stars++;
    save();
    const st = app.querySelector(".stars");
    if (st) st.textContent = `⭐ ${data.stars}`;
    setPhase("finale", true);
    const wall = document.getElementById("swall");
    if (wall) {
      [...wall.children].forEach((el) => {
        const a = Math.random() * Math.PI * 2, d = 300 + Math.random() * 300;
        el.style.setProperty("--dx2", `${Math.cos(a) * d}px`);
        el.style.setProperty("--dy2", `${Math.sin(a) * d - 150}px`);
        el.style.setProperty("--r2", `${Math.random() * 1080 - 540}deg`);
      });
      wall.classList.add("blast");
    }
    boom(1);
    smashShake();
    smashBits(wall, 30, true);
    setTimeout(() => chime("small"), 350);
    smLater(smNext, 1800);
  }
  function smNext() {
    if (screen !== "smash" || !round) return;
    if (roundPaused()) { round.resumeNext = true; return; }
    stopSpeaking();
    round.idx++;
    round.tries = 0;
    if (round.idx >= round.items.length) { finishRound(); return; }
    smashWord();
    render();
    smSayWord();
  }
  // After a pause, pick up the step he was on.
  function smResume() {
    const sm = round.smash;
    if (round.resumeNext) { round.resumeNext = false; smNext(); return; }
    if (sm.phase === "wall") smSayWord();
    else if (sm.phase === "split") afterSplit();
    else if (sm.phase === "target") toTarget();
    else if (sm.phase === "boom") toWord();
    else if (sm.phase === "word") { sm.busy = false; smashUpdate(); smSayWord(slowRate()); }
    else smNext();
  }

  // The grown-up buttons (also pressed by a grown-up on a video call).
  function smGreat() {
    const sm = round && round.smash;
    if (!sm || sm.busy) return;
    if (sm.phase === "target") smBoom();
    else if (sm.phase === "word") smFinale();
  }
  function smAgain() {
    const sm = round && round.smash;
    if (!sm || sm.busy) return;
    if (sm.phase === "target") {
      sm.boomTries++;
      if (sm.boomTries >= 2) {
        sm.busy = true;
        sm.msg = "Good trying! Now the whole word.";
        smashUpdate();
        smLater(toWord, 1400);
      } else {
        sm.msg = `Listen: ${smModel().text}. Your turn!`;
        smashUpdate();
        speak([smModel()], null, slowRate());
      }
    } else if (sm.phase === "word") {
      record(currentItem(), false);
      round.tries++;
      if (round.tries >= MAX_TRIES) {
        sm.busy = true;
        sm.msg = "Good trying! Let's try a new one.";
        smashUpdate();
        boom(0.3);
        smLater(smNext, 1600);
      } else {
        sm.msg = "Listen again, then your turn!";
        smashUpdate();
        smSayWord(slowRate());
      }
    }
  }
  function smSkip() {
    const sm = round && round.smash;
    if (!sm || sm.phase === "finale") return;
    sm.tok++;
    smNext();
  }
  function smListen() {
    const sm = round && round.smash;
    if (!sm || roundPaused()) return;
    if (sm.phase === "target") speak([smModel()], null, slowRate());
    else smSayWord(sm.phase === "word" ? slowRate() : undefined);
  }

  // =================================================================
  //  Practice time: a timed session in short blocks, like a therapy session.
  //  Listen (warm-up) → your turn → wiggle break + sticker → your turn → present.
  // =================================================================
  const TIME_SCALE = Number(new URLSearchParams(location.search).get("speed")) || 1;   // for testing only
  const SESSION_PLANS = {
    5: [["warm", 1], ["practice", 4]],
    10: [["warm", 1.5], ["practice", 4], ["break", 1], ["practice", 3.5]],
    15: [["warm", 2], ["practice", 6], ["break", 1], ["practice", 6]],
  };
  const BLOCK_ICON = { warm: "👂", practice: "🗣️", break: "🎈" };
  const BLOCK_NAME = { warm: "Listen", practice: "Your turn", break: "Wiggle break" };
  const MOVES = [
    ["🐸", "Jump like a frog!"], ["🦒", "Stretch up tall like a giraffe!"], ["🦖", "Stomp like a dinosaur!"],
    ["🐦", "Flap your wings like a bird!"], ["🐕", "Shake like a wet doggy!"], ["🐢", "Walk slowly like a turtle."],
    ["🌬️", "Take a big breath in, then blow it out slowly."], ["🙌", "Reach up high, then touch your toes!"],
  ];
  const MOVE_MS = 15000;
  let session = null;
  let sessionPicks = [];

  const sessionMins = () => (SESSION_PLANS[S().sessionMins] ? S().sessionMins : 15);
  const block = () => session.blocks[session.bi];
  const blockMs = (b) => b.m * 60000;
  const blockElapsed = () => (session.acc + (session.runStart ? performance.now() - session.runStart : 0)) * TIME_SCALE;
  const blockDone = () => blockElapsed() >= blockMs(block());
  const inSession = () => !!session && (screen === "warm" || screen === "brk" || (screen === "play" && round && round.session));

  function planText(mins) {
    return SESSION_PLANS[mins].map(([t, m]) => `${BLOCK_ICON[t]} ${BLOCK_NAME[t]} ${m} min`).join(" → ") + " → 🎁 Present";
  }

  function minsLeft() {
    let ms = Math.max(0, blockMs(block()) - blockElapsed());
    for (let i = session.bi + 1; i < session.blocks.length; i++) ms += blockMs(session.blocks[i]);
    return Math.ceil(ms / 60000);
  }
  const NUM = { 2: "Two", 3: "Three" };
  const warnN = () => Number(S().warnWords) || 0;
  const nextBlockOf = () => session.blocks[session.bi + 1];
  const nextName = () => { const n = nextBlockOf(); return !n ? "your present" : n.t === "break" ? "break time" : "your turn"; };
  const nextIcon = () => { const n = nextBlockOf(); return n ? BLOCK_ICON[n.t] : "🎁"; };
  // Minutes left, or the words left once the warning has started (● ● → 🎈).
  const leftText = () => {
    if (session.left != null) return `<span class="wdots" aria-label="${session.left} more">${"●".repeat(session.left)}</span> ${nextIcon()}`;
    const m = minsLeft();
    return m <= 0 ? "Almost done" : `${m} min left`;
  };
  const triesText = () => `${session.tries}${S().triesGoal ? " of " + S().triesGoal : ""} tr${session.tries === 1 && !S().triesGoal ? "y" : "ies"}`;
  const blockPct = () => Math.min(100, (100 * blockElapsed()) / blockMs(block()));

  // Words for a block: n for each sound, taken in turn (A, B, A, B...).
  function sessionItems(keys, n) {
    const lists = keys.map((k) => {
      const lv = S().sounds[k].level;
      return pickWords(k, lv, n).map((item) => ({ item, k, lv }));
    });
    const out = [];
    for (let i = 0; i < n; i++) lists.forEach((l) => l[i] && out.push(l[i]));
    return out;
  }

  // ---------- Choosing the sounds ----------
  function openSessionPick() {
    const on = Object.keys(SOUNDS).filter((k) => S().sounds[k].on);
    sessionPicks = S().sessionPicks.filter((k) => on.includes(k)).slice(0, 2);
    if (!sessionPicks.length && on.length === 1) sessionPicks = [on[0]];
    show("spick");
  }

  function togglePick(k) {
    if (sessionPicks.includes(k)) sessionPicks = sessionPicks.filter((x) => x !== k);
    else { sessionPicks.push(k); if (sessionPicks.length > 2) sessionPicks.shift(); }
    S().sessionPicks = sessionPicks.slice();
    save();
    render();
    app.querySelector(".screen").style.animation = "none";   // no fade on each tap
  }

  function renderSessionPick() {
    const mins = sessionMins();
    const on = Object.keys(SOUNDS).filter((k) => S().sounds[k].on);
    const tiles = on.map((k) => {
      const s = SOUNDS[k], picked = sessionPicks.includes(k);
      return `<button class="tile ${picked ? "picked" : ""}" style="${soundVars(k)}" data-act="s-pick" data-sound="${k}"
          aria-pressed="${picked}" aria-label="${esc(s.label)} sound">
          ${picked ? `<span class="tick" aria-hidden="true">✓</span>` : ""}
          <span class="tile-cue">${s.cue}</span>
          <span class="tile-letter ${s.label.length > 2 ? "long" : ""}">${esc(s.label)}</span>
          <span class="tile-text">${esc(s.cueText)}</span>
        </button>`;
    }).join("");
    const plan = SESSION_PLANS[mins].map(([t, m]) =>
      `<span class="plan-step"><b>${BLOCK_ICON[t]}</b>${esc(BLOCK_NAME[t])}<small>${m} min</small></span>`).join("") +
      `<span class="plan-step"><b>🎁</b>Present</span>`;
    app.innerHTML = `
      <div class="screen spick">
        <header class="book-head">
          <button class="icon-btn" data-act="home" aria-label="Back">⬅️</button>
          <h1>⏱️ Practice time</h1>
        </header>
        <div class="plan" aria-label="The plan">${plan}</div>
        <p class="pick-note">Pick 1 or 2 sounds${sessionPicks.length === 2 && SESSION_PLANS[mins].filter(([t]) => t === "practice").length > 1
          ? `: ${esc(SOUNDS[sessionPicks[0]].label)} first, ${esc(SOUNDS[sessionPicks[1]].label)} after the break` : ""}</p>
        <div class="tiles">${tiles}</div>
        <footer class="spick-go">
          <button class="pill main" data-act="s-start" ${sessionPicks.length ? "" : "disabled"}>▶️ Start</button>
        </footer>
      </div>`;
  }

  // ---------- Running the session ----------
  function startSession() {
    newTrySession();
    botCharge = 0;
    const keys = sessionPicks.filter((k) => S().sounds[k] && S().sounds[k].on);
    if (!keys.length) return;
    const mins = sessionMins();
    const plan = SESSION_PLANS[mins];
    const twoTurns = plan.filter(([t]) => t === "practice").length > 1 && keys.length > 1;
    let pi = 0;
    const blocks = plan.map(([t, m]) => ({ t, m, sounds: t === "practice" && twoTurns ? [keys[pi++ % keys.length]] : keys.slice() }));
    if (session) clearInterval(session.timer);
    session = { mins, keys, blocks, bi: -1, acc: 0, runStart: 0, doneMs: 0, tries: 0, greats: 0,
      paused: false, resumeNext: false, early: false, tok: 0, left: null, timer: setInterval(tickSession, 500) };
    nextBlock();
  }

  function nextBlock() {
    // A break that runs on while nobody taps "Let's go" doesn't count as practice time.
    if (session.bi >= 0) session.doneMs += block().t === "break" ? Math.min(blockElapsed(), blockMs(block())) : blockElapsed();
    session.bi++;
    session.acc = 0;
    session.left = null;
    session.runStart = performance.now();
    if (session.bi >= session.blocks.length) { finishSession(); return; }
    const b = block();
    if (b.t === "warm") startWarm(b);
    else if (b.t === "practice") startPractice(b);
    else startBreak();
  }

  function tickSession() {
    if (!session || session.paused || !inSession()) return;
    const f = document.getElementById("s-fill");
    if (f) f.style.width = blockPct() + "%";
    const l = document.getElementById("s-left");
    if (l) l.innerHTML = leftText();
    if (screen === "brk") tickBreak();
    if (++call.tick % 10 === 0) sendState();
  }

  function sessionTopHTML() {
    const steps = session.blocks.map((b, i) =>
      `<span class="sstep ${i < session.bi ? "done" : i === session.bi ? "now" : ""}" title="${BLOCK_NAME[b.t]}">${BLOCK_ICON[b.t]}</span>`).join("") +
      `<span class="sstep" title="Present">🎁</span>`;
    return `<header class="topbar s-top">
        <button class="icon-btn" data-act="s-pause" aria-label="Pause">⏸️</button>
        <div class="s-mid">
          <div class="s-strip" aria-label="Step ${session.bi + 1} of ${session.blocks.length}: ${BLOCK_NAME[block().t]}">${steps}</div>
          <div class="s-bar" aria-hidden="true"><div class="s-fill" id="s-fill" style="width:${blockPct()}%"></div></div>
        </div>
        <div class="s-side">
          <div class="stars" aria-label="${data.stars} stars">⭐ ${data.stars}</div>
          <small id="s-left">${leftText()}</small>
        </div>
      </header>`;
  }

  // His own ✋ Break and 👋 All done buttons, in the corner of the card.
  function kidStopHTML() {
    if (!S().kidStop) return "";
    return `<div class="kid-stop">
        <button class="kid-stop-btn" data-act="kid-break" aria-label="I need a break">✋<small>Break</small></button>
        <button class="kid-stop-btn" data-act="kid-done" aria-label="I'm all done">👋<small>All done</small></button>
      </div>`;
  }

  // The cover over the screen when it's paused. pauseKind: "pause" (grown-up ⏸️), "break" (his ✋) or "done" (his 👋).
  let pauseKind = "pause";
  const roundPaused = () => !!(round && !round.session && round.paused);
  const anyPaused = () => !!(session && session.paused) || roundPaused() || !!(screen === "build" && build && build.paused)
    || !!(screen === "robot" && rp && rp.paused);

  function quietBtnHTML() {
    return `<button class="pill" data-act="quiet" aria-pressed="${!!S().quiet}">${S().quiet ? "🔊 Turn off quiet mode" : "🤫 Turn on quiet mode"}</button>`;
  }

  function pauseBoxHTML() {
    const timed = !!session;
    const go = (main) => `<button class="pill ${main ? "main" : ""}" data-act="s-resume">▶️ Keep going</button>`;
    const fin = (main) => `<button class="pill ${main ? "main" : ""}" data-act="s-finish">🏁 Finish now</button>`;
    const so = timed && session.tries ? ` ${session.tries} tr${session.tries === 1 ? "y" : "ies"} so far.` : "";
    if (pauseKind === "done") return `
          <div class="mascot" aria-hidden="true">👋</div>
          <h2>All done?</h2>
          <p class="note">He asked to stop. That's fine: finishing now still earns the present.${so}</p>
          ${fin(true)}${go(false)}${quietBtnHTML()}`;
    if (pauseKind === "break") return `
          <div class="mascot" aria-hidden="true">✋</div>
          <h2>Break time</h2>
          <p class="note">He asked for a break.${timed ? " The timer has stopped." : ""} Take as long as he needs.${so}</p>
          ${go(true)}${fin(false)}${quietBtnHTML()}`;
    return `
          <div class="mascot" aria-hidden="true">${theme().mascot}</div>
          <h2>Paused</h2>
          <p class="note">${timed ? "The timer has stopped. " : ""}Stopping early is always fine.${so}</p>
          ${go(true)}${fin(false)}${quietBtnHTML()}`;
  }

  function pauseHTML() {
    return `<div class="pause-cover ${anyPaused() ? "" : "hidden"}" id="pause-cover">
        <div class="pause-box">${pauseBoxHTML()}</div>
      </div>`;
  }

  function showPauseCover() {
    const c = document.getElementById("pause-cover");
    if (!c) return;
    c.querySelector(".pause-box").innerHTML = pauseBoxHTML();
    c.classList.remove("hidden");
  }

  function pauseAny(kind) {
    pauseKind = kind;
    if (inSession()) pauseSession();
    else if ((screen === "play" || screen === "smash") && round && !round.session) {
      if (!round.paused) {
        round.paused = true;
        round.sayTok++;
        stopSpeaking();
        player.pause();
        resetRecording(); updateKidRow(); stopMirror();
      }
      showPauseCover();
    } else if (screen === "build" && build && !build.done) {
      build.paused = true;
      build.tok++;
      clearTimeout(build.timer);
      stopBuildRec(true);
      stopSpeaking();
      showPauseCover();
    } else if (screen === "robot" && rp && !rp.end) {
      rp.paused = true;
      rp.tok++;
      clearTimeout(rp.timer);
      stopSpeaking();
      showPauseCover();
    } else return;
    // Let him know he was heard.
    if (kind === "break") speak([{ text: "Okay, break time." }]);
    else if (kind === "done") speak([{ text: "Okay! All done." }]);
    if (kind !== "pause") callSend({ t: "alert", kind });
    sendState();
  }

  function resumeAny() {
    if (session && session.paused) { resumeSession(); return; }
    if (screen === "build" && build && build.paused) {
      build.paused = false;
      stopSpeaking();
      const c = document.getElementById("pause-cover");
      if (c) c.classList.add("hidden");
      sendState();
      if (build.sel >= 0) modelPart();
      return;
    }
    if (screen === "robot" && rp && rp.paused) {
      rp.paused = false;
      stopSpeaking();
      const c = document.getElementById("pause-cover");
      if (c) c.classList.add("hidden");
      sendState();
      if (rp.resumeNext) { rp.resumeNext = false; rpAfter(); }
      return;
    }
    if (!roundPaused()) return;
    round.paused = false;
    stopSpeaking();
    const c = document.getElementById("pause-cover");
    if (c) c.classList.add("hidden");
    sendState();
    if (screen === "smash") { smResume(); return; }
    if (round.resumeNext) { round.resumeNext = false; nextWord(); return; }
    if (!round.busy) sayCurrent();
  }

  function finishAny() {
    stopSpeaking();
    if (session) { finishSessionNow(); return; }
    if (build && screen === "build") { build.paused = false; finishBuild(); return; }
    if (rp && screen === "robot") { rp.paused = false; finishRobot(); return; }
    if (round && (screen === "play" || screen === "smash")) { round.paused = false; finishRound(); }
  }

  function pauseSession() {
    if (!session || session.paused) return;
    session.acc += session.runStart ? performance.now() - session.runStart : 0;
    session.runStart = 0;
    session.paused = true;
    session.tok++;
    if (round) round.sayTok++;
    stopSpeaking();
    player.pause();
    if (screen === "play") { resetRecording(); updateKidRow(); stopMirror(); }
    showPauseCover();
  }

  function resumeSession() {
    if (!session || !session.paused) return;
    session.paused = false;
    session.runStart = performance.now();
    stopSpeaking();
    const c = document.getElementById("pause-cover");
    if (c) c.classList.add("hidden");
    sendState();
    if (session.resumeNext) { session.resumeNext = false; nextWord(); return; }
    if (screen === "warm") warmSay();
    else if (screen === "play" && !round.busy) sayCurrent();
  }

  function finishSession() {
    const s = session;
    clearInterval(s.timer);
    const log = { d: new Date().toISOString(), plan: s.mins, mins: Math.round(s.doneMs / 6000) / 10,
      tries: s.tries, greats: s.greats, sounds: s.keys, early: s.early };
    data.sessions = data.sessions.concat(log).slice(-60);
    const dk = dayKey();
    data.days[dk] = (data.days[dk] || 0) + 1;
    reward = Object.assign(giveSticker(), { session: log });
    session = null;
    save();
    show("reward");
    chime("big");
  }

  function finishSessionNow() {
    if (!session) return;
    if (!session.paused) session.acc += session.runStart ? performance.now() - session.runStart : 0;
    session.runStart = 0;
    session.paused = false;
    session.early = true;
    session.doneMs += session.acc * TIME_SCALE;
    session.acc = 0;
    finishSession();
  }

  // ---------- Warm-up: he just listens to lots of words with his sound ----------
  function startWarm(b) {
    session.warm = { list: sessionItems(b.sounds, 12), idx: 0 };
    show("warm");
    warmSay();
  }
  const warmNow = () => session.warm.list[session.warm.idx];

  function warmSay() {
    if (!session || session.paused || screen !== "warm") return;
    const tok = ++session.tok;
    const { item } = warmNow();
    const ok = () => session && tok === session.tok && screen === "warm" && !session.paused;
    const btn = app.querySelector('[data-act="warm-again"]');
    btn && btn.classList.add("active");
    const parts = [{ text: item.w, say: item.say }];
    if (session.warm.intro) { parts.unshift({ text: session.warm.intro }); session.warm.intro = null; }
    speak(parts, () => {
      btn && btn.classList.remove("active");
      if (ok()) setTimeout(() => { if (ok()) warmNext(); }, 1400);
    });
  }

  function warmNext() {
    if (!session || screen !== "warm") return;
    session.tok++;
    if (session.left != null || (blockDone() && !warnN())) { nextBlock(); return; }
    const w = session.warm;
    if (blockDone()) { session.left = 1; w.intro = `Last one, then ${nextName()}!`; }
    w.idx++;
    if (w.idx >= w.list.length) w.list.push(...sessionItems(block().sounds, 12));
    render();
    warmSay();
  }

  function renderWarm() {
    const { item, k } = warmNow();
    const s = SOUNDS[k];
    app.innerHTML = `
      <div class="screen play warm" style="${soundVars(k)}">
        ${sessionTopHTML()}
        <div class="cue">${s.cue} ${esc(s.label)} · 👂 Just listen!</div>
        <main class="card">
          ${item.pair ? `<div class="pair"><span aria-hidden="true">${item.pp}</span> ${esc(item.pair)} <span class="arrow">➜</span></div>` : ""}
          <div class="pic" aria-hidden="true">${picHTML(item)}</div>
          <div class="word ${item.w.length > 12 ? "long" : ""}">${highlightItem(k, item)}</div>
          <div class="msg">${session.left != null ? `Last one, then ${nextIcon()}` : `Listen for the ${esc(s.label)} sound 👂`}</div>
          ${kidStopHTML()}
        </main>
        <section class="kid-row two">
          <button class="big-btn" data-act="warm-again"><span class="ico">🔊</span>Again</button>
        </section>
        <section class="grown-row" aria-label="Grown-up buttons">
          <span class="label">Grown-up:</span>
          <button class="judge again" data-act="warm-next">Next word ➜</button>
          <button class="judge skip" data-act="block-skip">Skip listening ➜</button>
        </section>
        ${pauseHTML()}
      </div>`;
  }

  // ---------- Practice blocks: the normal game, but it keeps going until time's up ----------
  function startPractice(b) {
    const list = sessionItems(b.sounds, 10);
    if (!list.length) { nextBlock(); return; }
    round = { sound: list[0].k, level: list[0].lv, items: list.map((x) => x.item), meta: list, idx: 0, tries: 0,
      greats: 0, busy: false, sayTok: 0, coach: 0, session: true, intro: "Your turn!" };
    show("play");
    setMsg("Your turn! 🎤");
    if (S().autoSay) sayCurrent();
  }

  // ---------- Wiggle break: open a present, then move about ----------
  function startBreak() {
    session.brk = { opened: false, openedAt: 0, move: -1, moveAt: 0, ready: false, order: shuffle(MOVES.slice()) };
    reward = giveSticker();
    save();
    show("brk");
    speak([{ text: "Break time! Open your present." }]);
  }

  function moveHTML() {
    const k = session.brk;
    if (k.move < 0) return "";
    const [pic, text] = k.order[k.move % k.order.length];
    return `<span class="move-pic" aria-hidden="true">${pic}</span><b>${esc(text)}</b>`;
  }

  function renderBreak() {
    const k = session.brk;
    app.innerHTML = `
      <div class="screen reward brk">
        ${sessionTopHTML()}
        <h1>🎈 Wiggle break!</h1>
        <button class="gift ${k.opened ? "hidden" : ""}" data-act="brk-open" aria-label="Open your present">🎁<small>Tap to open!</small></button>
        <div class="new-sticker ${k.opened ? "" : "hidden"}" aria-hidden="true">${reward.sticker}</div>
        <div class="move ${k.move >= 0 ? "" : "hidden"}" id="move" aria-live="polite">${moveHTML()}</div>
        <button class="pill main go ${k.ready ? "" : "hidden"}" data-act="brk-go">▶️ Let's go!</button>
        <button class="judge skip ${k.ready ? "hidden" : ""}" data-act="brk-go">Grown-up: skip the break ➜</button>
        ${pauseHTML()}
      </div>`;
  }

  function openBreakGift() {
    const k = session.brk;
    if (k.opened) return;
    k.opened = true;
    k.openedAt = blockElapsed();
    app.querySelector(".gift").classList.add("hidden");
    app.querySelector(".new-sticker").classList.remove("hidden");
    giftSounds();
  }

  function tickBreak() {
    const k = session.brk;
    const t = blockElapsed();
    if (k.opened && !k.ready && ((k.move < 0 && t - k.openedAt > 2500) || (k.move >= 0 && t - k.moveAt >= MOVE_MS))) {
      k.move++;
      k.moveAt = t;
      const el = document.getElementById("move");
      if (el) { el.innerHTML = moveHTML(); el.classList.remove("hidden"); }
      speak([{ text: k.order[k.move % k.order.length][1] }]);
    }
    // Ready once the time is up and he's had at least one move to do (the timer starts before he opens the present).
    if (!k.ready && t >= blockMs(block()) && k.move >= 0 && t - k.moveAt >= 10000) {
      k.ready = true;
      app.querySelector(".go").classList.remove("hidden");
      app.querySelector('.judge.skip[data-act="brk-go"]').classList.add("hidden");
      speak([{ text: "Ready? Let's go!" }]);
    }
  }

  // =================================================================
  //  🔧 Build-it: a game for asking. He picks something to build, taps a part he wants,
  //  and gets it by asking for it. The grown-up taps ✅ when he asks at his level.
  // =================================================================
  const KITS = [
    { id: "robot", e: "🤖", name: "robot", c: "#d9e8ff", d: "#3a6fc4",
      parts: [["👀", "eyes", 1], ["🦾", "arm"], ["🦿", "leg"], ["🔋", "battery"], ["📡", "antenna"], ["⚙️", "gear"]] },
    { id: "rocket", e: "🚀", name: "rocket", c: "#ffdcd2", d: "#c4472a",
      parts: [["🔥", "fire"], ["🪟", "window"], ["⛽", "fuel"], ["🧑‍🚀", "astronaut"], ["⭐", "star"], ["🌙", "moon"]] },
    { id: "train", e: "🚂", name: "train", c: "#d8f0d8", d: "#2f8a3f",
      parts: [["🛞", "wheel"], ["🛤️", "track"], ["🚃", "carriage"], ["💨", "steam"], ["🔔", "bell"], ["🎫", "ticket"]] },
    { id: "firetruck", e: "🚒", name: "fire truck", c: "#ffd6d6", d: "#c62828",
      parts: [["🛞", "wheel"], ["🪜", "ladder"], ["🚨", "siren"], ["💧", "water"], ["🧑‍🚒", "firefighter"], ["🪖", "helmet"]] },
    { id: "bathroom", e: "🚽", name: "bathroom", c: "#d6f1f5", d: "#2a8a9a",
      parts: [["🧻", "paper"], ["🪠", "plunger"], ["🧼", "soap"], ["💧", "water"], ["🪥", "toothbrush"], ["🛁", "bath"]] },
    { id: "cake", e: "🎂", name: "cake", c: "#ffe0ef", d: "#c2427e",
      parts: [["🥚", "egg"], ["🥛", "milk"], ["🧈", "butter"], ["🍓", "strawberry"], ["🍫", "chocolate"], ["🕯️", "candle"]] },
  ];
  const BUILD_LEVELS = { word: "Word", want: "2 words", iwant: "Sentence", please: "Polite" };
  const BUILD_WAIT_MS = 5000;
  let build = null;

  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function phraseFor(w, lv = S().buildLevel) {
    if (lv === "want") return `want ${w}`;
    if (lv === "iwant") return `I want the ${w}`;
    if (lv === "please") return `Can I have the ${w}, please?`;
    return w;
  }

  function openBuildPick() {
    show("bpick");
    speak([{ text: "What shall we build?" }]);
  }

  function renderBuildPick() {
    const tiles = KITS.map((k) => `<button class="tile" style="--c:${k.c};--d:${k.d}" data-act="b-kit" data-kit="${k.id}"
        aria-label="Build the ${esc(k.name)}">
        <span class="tile-cue">${k.e}</span>
        <span class="tile-letter long">${esc(cap(k.name))}</span>
      </button>`).join("");
    app.innerHTML = `
      <div class="screen spick bpick">
        <header class="book-head">
          <button class="icon-btn" data-act="home" aria-label="Back">⬅️</button>
          <h1>🔧 What shall we build?</h1>
        </header>
        <div class="tiles">${tiles}</div>
      </div>`;
  }

  function startBuild(id) {
    const kit = KITS.find((k) => k.id === id);
    if (!kit) return;
    newTrySession();
    build = { kit, got: [], sel: -1, modelled: false, asks: 0, own: 0, level: S().buildLevel,
      paused: false, done: false, tok: 0, timer: 0, popped: -1 };
    show("build");
    buildSay([{ text: `Let's build the ${kit.name}! What do you want?` }]);
  }

  function buildSay(parts, onEnd) {
    if (!build || build.paused) return;
    const tok = ++build.tok;
    speak(parts, () => { if (build && tok === build.tok && onEnd) onEnd(); });
  }

  // He taps the part he wants. Then he asks for it, with the iPad's help straight away or after a 5-second wait.
  function pickPart(i) {
    if (!build || build.done || build.paused || build.got.includes(i)) return;
    clearTimeout(build.timer);
    build.sel = i;
    build.modelled = false;
    updateBuild();
    stopBuildRec(true);
    if (S().buildModel === "wait") {
      stopSpeaking();
      build.tok++;
      startBuildRec();
      build.timer = setTimeout(() => { if (build && build.sel === i && !build.paused) modelPart(); }, BUILD_WAIT_MS);
    } else modelPart();
  }

  // The iPad says the phrase for him to copy.
  function modelPart() {
    if (!build || build.sel < 0 || build.done) return;
    clearTimeout(build.timer);
    build.modelled = true;
    const ask = document.getElementById("build-ask");
    if (ask) ask.innerHTML = askHTML();
    stopBuildRec(true);   // don't record the iPad's own voice
    sendState();
    buildSay([{ text: phraseFor(build.kit.parts[build.sel][1]) }], () => startBuildRec());
  }

  // He asked: he gets the part, and hears it said back ("Here's the wheel!").
  function givePart() {
    if (!build || build.sel < 0 || build.done) return;
    clearTimeout(build.timer);
    const i = build.sel;
    const [, w, plural] = build.kit.parts[i];
    const meta = { game: "build", sound: null, level: build.level, levelName: BUILD_LEVELS[build.level], kit: build.kit.id,
      kitName: build.kit.name, part: w,
      target: phraseFor(w, build.level), mark: "given", help: build.modelled ? 1 : 0 };
    stopBuildRec(false, (blob) => { if (blob) saveTry(blob, meta); });
    build.got.push(i);
    build.asks++;
    if (!build.modelled) build.own++;
    build.sel = -1;
    build.popped = i;
    save();
    if (build.got.length === build.kit.parts.length) { completeBuild(); return; }
    updateBuild();
    chime("small");
    buildSay([{ text: `${plural ? "Here are" : "Here's"} the ${w}!` }]);
  }

  function completeBuild() {
    build.done = true;
    build.tok++;
    updateBuild();
    const fx = stickerSfx(build.kit.e);
    if (!(fx && playSfx(fx))) chime("big");
    const name = build.kit.name;
    setTimeout(() => buildSay([{ text: `You built the ${name}!` }]), 900);
  }

  function finishBuild() {
    if (!build) return;
    clearTimeout(build.timer);
    build.tok++;
    const b = build;
    const log = { d: new Date().toISOString(), kit: b.kit.id, level: b.level, asks: b.asks, own: b.own,
      parts: b.kit.parts.length, early: !b.done };
    data.builds = data.builds.concat(log).slice(-60);
    const dk = dayKey();
    data.days[dk] = (data.days[dk] || 0) + 1;
    reward = Object.assign(giveSticker(), { build: log });
    build = null;
    save();
    show("reward");
    chime("big");
  }

  function askHTML() {
    const k = build.kit;
    if (build.done) return `You built the ${esc(k.name)}! 🎉`;
    if (build.sel < 0) return `<span class="ask-hint">What do you want? 👇</span>`;
    const [e, w] = k.parts[build.sel];
    const waiting = S().buildModel === "wait" && !build.modelled;
    return `<span class="ask-e" aria-hidden="true">${e}</span>
      <span class="ask-phrase">${waiting ? "Ask for it! 🗣️" : `“${esc(phraseFor(w))}”`}</span>`;
  }

  function renderBuild() {
    const k = build.kit, n = k.parts.length, got = build.got.length, sel = build.sel >= 0;
    const parts = k.parts.map(([e, w], i) => {
      const has = build.got.includes(i);
      return `<button class="part ${has ? "got" : ""} ${build.sel === i ? "sel" : ""} ${build.popped === i ? "pop" : ""}"
          data-act="b-part" data-i="${i}" aria-label="${esc(w)}${has ? ", got it" : ""}">
          <span class="part-e" aria-hidden="true">${e}</span><span class="part-w">${esc(w)}</span>
        </button>`;
    }).join("");
    build.popped = -1;
    app.innerHTML = `
      <div class="screen build" style="--c:${k.c};--d:${k.d}">
        <header class="topbar">
          <button class="icon-btn" data-act="home" aria-label="Stop and go home">🏠</button>
          <h1 class="build-title">🔧 ${esc(cap(k.name))}</h1>
          <div class="stars" aria-label="${got} of ${n} parts">${got} / ${n}</div>
        </header>
        <main class="card build-card ${build.done ? "done" : ""}">
          <div class="build-obj" style="--p:${(got / n).toFixed(2)}" aria-hidden="true">${k.e}</div>
          <div class="build-ask" id="build-ask" aria-live="polite">${askHTML()}</div>
          ${build.done ? "" : kidStopHTML()}
        </main>
        ${build.done
          ? `<button class="gift build-gift" data-act="b-gift" aria-label="Open your present">🎁<small>Tap to open!</small></button>`
          : `<section class="parts" aria-label="Parts">${parts}</section>
        <section class="grown-row" aria-label="Grown-up buttons">
          <span class="label">Grown-up:</span>
          <button class="judge great" data-act="b-give" ${sel ? "" : "disabled"}>✅ He asked!</button>
          <button class="judge again" data-act="b-say" ${sel ? "" : "disabled"}>🔊 Say it for him</button>
        </section>`}
        ${pauseHTML()}
      </div>`;
  }

  function updateBuild() {
    if (screen !== "build") return;
    render();
    app.querySelector(".screen").style.animation = "none";   // no fade on each tap
  }

  // =================================================================
  //  🤖 Robot control panel: big picture buttons in tabs, one tab per sound. He taps a button, the robot says the word
  //  (straight away or after 3 seconds), and when a grown-up taps ⭐ Great the robot does it straight away. 🔁 Again makes the robot
  //  help (the word slowly, then the sound on its own); after 3 tries it moves anyway, so he's never stuck.
  //  The game ends by count: the battery fills, "3 more!", a big finish, the robot goes to sleep, then his sticker.
  //  Its tries are kept in their own list (data.robotTries), apart from word checks.
  // =================================================================
  // Each button: [picture, word, what the robot does, where his sound is in the word]. Judge only that sound there.
  const RP_TABS = [
    { id: "L", k: "L", name: "L", words: [
      ["🏋️", "Lift", "lift", "start"], ["😂", "Laugh", "laugh", "start"], ["↗️", "Lean", "lean", "start"], ["🟡", "Yellow", "yellow", "middle"],
      ["🛞", "Rolling", "rollaway", "middle"], ["💫", "Fall", "fall", "end"], ["🔄", "Roll", "roll", "end"], ["😁", "Smile", "smile", "end"]] },
    { id: "LB", k: "L", name: "L-blends", re: /[bcfgps]l/i, words: [
      ["🚀", "Fly", "fly", "blend"], ["🤸", "Flip", "flip", "blend"], ["🛷", "Slide", "slide", "blend"], ["👏", "Clap", "clap", "blend"],
      ["😉", "Blink", "blink", "blend"], ["🎈", "Float", "float", "blend"], ["💡", "Glow", "glow", "blend"], ["😴", "Sleep", "sleep", "blend"]] },
    { id: "SH", k: "SH", name: "SH", words: [
      ["📳", "Shake", "shake", "start"], ["✨", "Shine", "shine", "start"], ["🤫", "Shush", "shush", "start"], ["🧽", "Washing", "wash", "middle"],
      ["📦", "Pushing", "push", "middle"], ["🛒", "Push", "push", "end"], ["🧼", "Wash", "wash", "end"], ["💦", "Splash", "splash", "end"]] },
    { id: "V", k: "V", name: "V", words: [
      ["🏎️", "Vroom", "vroom", "start"], ["🪄", "Vanish", "vanish", "start"], ["👋", "Waving", "wave", "middle"], ["🛸", "Hover", "hover", "middle"],
      ["🙋", "Wave", "wave", "end"], ["🤿", "Dive", "dive", "end"], ["↔️", "Move", "move", "end"], ["🖐️", "High five", "highfive", "end"]] },
    { id: "G", k: "G", name: "G", words: [
      ["🟢", "Go", "go", "start"], ["🤭", "Giggle", "giggle", "start"], ["😋", "Gobble", "gobble", "start"], ["🐛", "Wiggle", "wiggle", "middle"],
      ["⛏️", "Digging", "dig", "middle"], ["🕳️", "Dig", "dig", "end"], ["🤗", "Hug", "hug", "end"], ["⚡", "Zigzag", "zigzag", "end"]] },
    { id: "END", k: "END", name: "Endings", words: [
      ["🦘", "Jump", "jump", "end"], ["🛑", "Stop", "stop", "end"], ["⚽", "Kick", "kick", "end"], ["🌀", "Spin", "spin", "end"],
      ["📢", "Beep", "beep", "end"], ["💥", "Pop", "pop", "end"], ["🐇", "Hop", "hop", "end"], ["🙂", "Nod", "nod", "end"]] },
    { id: "PH", k: null, name: "Phrases", words: [
      ["⬇️", "Fall down", "fall", "phrase"], ["⬆️", "Fly up", "fly", "phrase"], ["🏁", "Go go go!", "go", "phrase"], ["🔄", "Robot, roll!", "roll", "phrase"],
      ["📳", "Robot, shake!", "shake", "phrase"], ["💡", "Make it glow!", "glow", "phrase"], ["🌪️", "Shake and roll!", "shakeroll", "phrase"], ["🚀", "Fly up high!", "flyhigh", "phrase"]] },
  ];
  // What the robot does: its face, little pictures that float up (none in Quiet mode), a sound, and how long (ms).
  const RP_DO = {
    lift: { f: "^‿^", s: "up" }, laugh: { f: "^▽^", s: "boing", fx: "😂" }, lean: { f: "•‿•" }, yellow: { f: "^‿^", s: "ting" },
    roll: { f: "°o°", s: "spin" }, rollaway: { f: "°o°", s: "spin" }, fall: { f: "°o°", s: "down" }, smile: { f: "^‿^", fx: "😁" },
    fly: { f: "^‿^", s: "up", fx: "✨" }, flyhigh: { f: "^‿^", s: "up", fx: "✨" }, flip: { f: "°o°", s: "spin" },
    slide: { f: "^‿^", s: "hum" }, clap: { f: "^‿^", fx: "👏" }, blink: { f: "-‿◕" }, float: { f: "◕‿◕", fx: "🎈" },
    glow: { f: "^‿^", s: "ting", fx: "💡" }, shine: { f: "^‿^", s: "ting", fx: "✨" }, sleep: { f: "-‿-", fx: "💤" },
    shake: { f: "°o°", s: "hum" }, shakeroll: { f: "°o°", s: "spin", ms: 2400 }, shush: { f: "•‿•", fx: "🤫" },
    wash: { f: "^‿^", fx: "💧" }, splash: { f: "°o°", s: "down", fx: "💦" }, push: { f: "•‿•", s: "hum" },
    vroom: { f: "^‿^", s: "hum", fx: "💨" }, vanish: { f: "◕‿◕", s: "ting" }, wave: { f: "^‿^", fx: "👋" },
    hover: { f: "◕‿◕", s: "hum" }, dive: { f: "°o°", s: "down", fx: "💦" }, move: { f: "•‿•" },
    highfive: { f: "^‿^", s: "boing", fx: "🖐️" }, go: { f: "^‿^", s: "up", fx: "💨" }, giggle: { f: "^▽^", fx: "🤭" },
    gobble: { f: "°O°", fx: "🍪" }, wiggle: { f: "^‿^" }, dig: { f: "•‿•", fx: "🟤" }, hug: { f: "^‿^", fx: "💛" },
    zigzag: { f: "°o°", s: "spin" }, jump: { f: "^‿^", s: "boing" }, hop: { f: "^‿^", s: "boing" }, stop: { f: "°o°", fx: "🛑" },
    kick: { f: "^‿^", s: "boing", fx: "⚽" }, spin: { f: "°o°", s: "spin" }, beep: { f: "°o°", s: "beep", fx: "📢" },
    pop: { f: "^‿^", s: "pop", ms: 2600 }, bounce: { f: "^‿^", s: "boing" }, nod: { f: "^‿^" },
  };
  const RP_REST = 3;          // a button rests 💤 after this many goes in one game
  const RP_WAIT_MS = 3000;    // "Waits 3 seconds" before the robot says the word
  const RP_GAP_MS = 1500;     // the robot won't say a word again sooner than this
  const RP_NOTE = { start: "at the start", middle: "in the middle", end: "at the end", blend: "in the blend", phrase: "" };
  let rp = null;

  const rpVars = (k) => (k ? soundVars(k) : "--c:#ffe8a3;--d:#a8740a");
  function rpTabs() {
    const on = (k) => S().sounds[k] && S().sounds[k].on;
    let t = RP_TABS.filter((x) => x.k && on(x.k));
    if (!t.length) t = RP_TABS.filter((x) => x.k);   // no sounds on: show them all rather than nothing
    if (S().rpPhrases) t = t.concat(RP_TABS.filter((x) => !x.k));
    return t;
  }
  const rpTab = () => RP_TABS.find((t) => t.id === rp.tab) || rpTabs()[0];
  const rpBtn = () => (rp && rp.sel >= 0 ? rpTab().words[rp.sel] : null);
  const rpResting = (b) => !!(S().rpRest && rp && (rp.uses[b[1]] || 0) >= RP_REST);

  // Marks his sound in the place the button practises ("Shush": only the first sh).
  function rpMark(tab, b) {
    const w = b[1];
    if (!tab || !tab.k) return esc(w);
    if (tab.k === "END") return highlightEndings(w, null);
    const re = new RegExp((tab.re || SOUNDS[tab.k].highlight).source, "gi");
    const ms = [...w.matchAll(re)].filter((m) => m[0]);
    if (!ms.length) return esc(w);
    const m = b[3] === "end" ? ms[ms.length - 1]
      : b[3] === "middle" ? ms.find((x) => x.index > 0 && x.index + x[0].length < w.length) || ms[0] : ms[0];
    return esc(w.slice(0, m.index)) + "<mark>" + esc(m[0]) + "</mark>" + esc(w.slice(m.index + m[0].length));
  }

  function openRobot() {
    const tabs = rpTabs();
    stopSpeaking();
    rp = { tab: (tabs.find((t) => t.id === S().rpTab) || tabs[0]).id, sel: -1, cues: 0, mf: false, uses: {}, done: 0, n: S().rpN,
      own: 0, help: 0, miss: 0, paused: false, busy: false, end: false, sleeping: false, tok: 0, timer: 0, lastSay: 0, resumeNext: false };
    show("robot");
    rpLine("Hi! Pick a button!");
  }

  function rpBotHTML() {
    return `<div class="rp-scale"><div class="bot-big rp-bot ${rp.sleeping ? "act a-sleep" : ""}" id="rp-bot" aria-hidden="true">
        <div class="bb-ant"></div>
        <div class="bb-head"><span class="bot-face" id="rp-face">${rp.sleeping ? "-‿-" : BOT_FACES.idle}</span></div>
        <div class="bb-arm l"></div><div class="bb-arm r"></div>
        <div class="bb-body"><div class="bb-core">⚡</div></div>
        <div class="bb-leg l"></div><div class="bb-leg r"></div>
      </div></div>`;
  }

  function renderRobot() {
    const tabs = rpTabs();
    if (!tabs.some((t) => t.id === rp.tab)) rp.tab = tabs[0].id;
    const tab = rpTab(), b = rpBtn(), sel = !!b && !rp.busy && !rp.end;
    const lock = rp.busy || rp.end;
    const tabsHTML = tabs.length > 1 ? `<nav class="rp-tabs" aria-label="Sounds">${tabs.map((t) =>
      `<button class="rp-tab ${t.id === rp.tab ? "on" : ""}" style="${rpVars(t.k)}" data-act="rp-tab" data-t="${t.id}"
        aria-pressed="${t.id === rp.tab}" ${lock ? "disabled" : ""}>${t.k ? SOUNDS[t.k].cue : "💬"} ${esc(t.name)}</button>`).join("")}</nav>` : "";
    const grid = tab.words.map((w, i) => {
      const rest = rpResting(w);
      return `<button class="rp-btn ${rp.sel === i ? "sel" : ""} ${rp.sel >= 0 && rp.sel !== i ? "dim" : ""} ${rest ? "rest" : ""}"
          data-act="rp-pick" data-i="${i}" aria-label="${esc(w[1])}${rest ? ", resting" : ""}" ${lock ? "disabled" : ""}>
          <span class="rp-e" aria-hidden="true">${rest ? "💤" : w[0]}</span><span class="rp-w">${esc(w[1])}</span>
        </button>`;
    }).join("");
    const cells = Array.from({ length: rp.n }, (_, i) => `<span class="rp-cell ${i < rp.done ? "on" : ""}"></span>`).join("");
    app.innerHTML = `
      <div class="screen rp" style="${rpVars(tab.k)}">
        <header class="topbar">
          <button class="icon-btn" data-act="home" aria-label="Stop and go home">🏠</button>
          <h1 class="build-title">🤖 Robot</h1>
          <div class="rp-batt" aria-label="${rp.done} of ${rp.n} moves"><span class="rp-cells">${cells}</span><span aria-hidden="true">🔋</span></div>
        </header>
        <main class="card rp-card">
          <div class="rp-stage">${rpBotHTML()}<span class="rp-show" id="rp-show" aria-hidden="true"></span>
            <div class="rp-fx" id="rp-fx" aria-hidden="true"></div></div>
          <div class="rp-word" id="rp-word" aria-live="polite">${b
            ? `<span class="rp-word-e" aria-hidden="true">${b[0]}</span><span class="word">${rpMark(tab, b)}</span>`
            : `<span class="ask-hint">${rp.end ? "" : "Pick a button! 👇"}</span>`}</div>
          <div class="bot-bubble rp-bubble" id="rp-bubble"></div>
          ${rp.end ? "" : kidStopHTML()}
        </main>
        ${tabsHTML}
        <section class="rp-grid" aria-label="Robot buttons">${grid}</section>
        <section class="grown-row" aria-label="Grown-up buttons">
          <span class="label">Grown-up:</span>
          <button class="judge great" data-act="rp-great" ${sel ? "" : "disabled"}>⭐ Great!</button>
          <button class="judge again" data-act="rp-again" ${sel ? "" : "disabled"}>🔁 Again</button>
          <button class="judge skip" data-act="rp-say" ${sel ? "" : "disabled"}>🔊 Say it</button>
          <button class="judge skip" data-act="rp-skip" ${sel ? "" : "disabled"}>Skip ➜</button>
        </section>
        ${pauseHTML()}
      </div>`;
  }

  function rpUpdate() {
    if (screen !== "robot" || !rp) return;
    render();
    const sc = app.querySelector(".screen");
    if (sc) sc.style.animation = "none";   // no fade on each tap
  }

  function rpBubble(text) {
    const el = document.getElementById("rp-bubble");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(botBubbleT);
    botBubbleT = setTimeout(() => el.classList.remove("show"), 2600);
  }
  // The robot's own lines use its robot voice. The practice words use the normal (or grown-up) voice.
  function rpLine(text) { rpBubble(text); botVoice(text); }

  function rpFace(f) { const el = document.getElementById("rp-face"); if (el) el.textContent = f || BOT_FACES.idle; }

  // Starts one of the robot's moves. kind: a key of RP_DO (or "ready" / "think" for small ones).
  function rpDo(kind, pic) {
    const bot = document.getElementById("rp-bot");
    const d = RP_DO[kind] || {};
    if (bot) {
      bot.className = "bot-big rp-bot";
      void bot.offsetWidth;
      bot.classList.add("act", "a-" + kind);
      if (kind === "pop") bot.classList.add("do-pop");   // the parts spring off and snap back (same as the robot buddy)
    }
    if (d.f) rpFace(d.f);
    const show = document.getElementById("rp-show");
    if (show) { show.textContent = pic || ""; show.classList.toggle("on", !!pic); }
    const fx = document.getElementById("rp-fx");
    if (fx && d.fx && !S().quiet) {
      fx.innerHTML = [18, 50, 78].map((x, i) =>
        `<span style="left:${x}%;animation-delay:${i * 0.25}s">${d.fx}</span>`).join("");
    }
    if (d.s) botSfx(d.s);
  }
  function rpRest() {
    const bot = document.getElementById("rp-bot");
    if (bot) bot.className = "bot-big rp-bot";
    rpFace(BOT_FACES.idle);
    const show = document.getElementById("rp-show");
    if (show) show.classList.remove("on");
    const fx = document.getElementById("rp-fx");
    if (fx) fx.innerHTML = "";
  }

  // He tapped a button: it lights up and the robot gets ready. Tapping the same one again does nothing more.
  function rpPick(i) {
    if (!rp || rp.busy || rp.paused || rp.end) return;
    const b = rpTab().words[i];
    if (!b || rp.sel === i) return;
    if (rpResting(b)) { rpBubble("That one is resting 💤"); return; }
    clearTimeout(rp.timer);
    rp.tok++;
    rp.sel = i;
    rp.cues = 0;
    rp.mf = false;
    rpUpdate();
    rpDo("ready");
    if (S().rpModel !== "wait") rpModel();
    else {
      stopSpeaking();
      const tok = rp.tok;
      rp.timer = setTimeout(() => { if (rp && rp.tok === tok && rp.sel === i && !rp.busy && !rp.paused) rpModel(); }, RP_WAIT_MS);
    }
  }

  // The robot says the word (slow = slower, for help). Never twice within 1.5 seconds: a quick second tap waits its turn.
  function rpModel(slow, parts) {
    if (!rp || rp.sel < 0 || rp.paused || rp.end) return;
    clearTimeout(rp.timer);
    const tok = ++rp.tok;
    const wait = rp.lastSay + RP_GAP_MS - Date.now();
    if (wait > 0) { rp.timer = setTimeout(() => { if (rp && rp.tok === tok) rpModel(slow, parts); }, wait); return; }
    rp.lastSay = Date.now();
    if (!rp.busy) rp.mf = true;   // he heard the word before his try
    speak(parts || [{ text: rpBtn()[1] }], null, slow ? slowRate() : undefined);
    sendState();
  }

  // Counts a try for Progress and the report, like 🔁 and ⭐ in his rounds.
  function rpCount(great) {
    const k = rpTab().k, dk = dayKey();
    data.tries[dk] = (data.tries[dk] || 0) + 1;
    if (k && SOUNDS[k]) {
      const dd = (data.daily[dk] = data.daily[dk] || {});
      const ds = (dd[k] = dd[k] || [0, 0]);
      ds[0]++;
      if (great) ds[1]++;
    }
  }
  // One line per word he had a go at: on his own (no robot first, no help), with help, or not yet.
  function rpLog(m) {
    const tab = rpTab(), b = rpBtn();
    data.robotTries.push({ d: Date.now(), w: b[1], k: tab.k || "PH", pos: b[3], m, c: rp.cues + (rp.mf ? 1 : 0), mf: rp.mf });
    if (data.robotTries.length > 2000) data.robotTries = data.robotTries.slice(-2000);
  }

  function rpGreat() {
    if (!rp || rp.sel < 0 || rp.busy || rp.paused || rp.end) return;
    const m = rp.cues || rp.mf ? "help" : "own";
    rpCount(true);
    rpLog(m);
    data.stars++;
    rpAct(m);
  }

  function rpAgain() {
    if (!rp || rp.sel < 0 || rp.busy || rp.paused || rp.end) return;
    rpCount(false);
    if (rp.cues >= 2) { rpLog("miss"); rpAct("miss"); return; }   // third try: the robot does it anyway
    rp.cues++;
    save();
    const tab = rpTab(), b = rpBtn();
    rpDo("think");
    rpFace("•‿•");
    rp.lastSay = 0;
    if (rp.cues === 1) { rpBubble("Let's go slow 🐢"); rpModel(true); }
    else {
      const c = tab.k ? coachOf(tab.k) : null;
      rpBubble(c ? `${c.pic} ${c.how}` : "Listen 👂");
      rpModel(true, c && c.model ? [{ text: c.model, say: c.modelSay }, { text: b[1] }] : null);
    }
    sendState();
  }

  function rpSkip() {
    if (!rp || rp.sel < 0 || rp.busy || rp.paused || rp.end) return;
    clearTimeout(rp.timer);
    rp.tok++;
    stopSpeaking();
    rp.sel = -1;
    rp.cues = 0;
    rp.mf = false;
    rpUpdate();
    rpDo("nod");
    setTimeout(() => { if (rp && !rp.busy && rp.sel < 0) rpRest(); }, 1200);
  }

  // The robot does the move and says the word, then the battery fills one cell.
  function rpAct(m) {
    const me = rp, b = rpBtn();
    rp.busy = true;
    clearTimeout(rp.timer);
    rp.tok++;
    rp.uses[b[1]] = (rp.uses[b[1]] || 0) + 1;
    rp.done++;
    rp[m]++;
    save();
    rpUpdate();
    const kind = b[2] === "pop" && !S().robotPop ? "bounce" : b[2];
    rpDo(kind, b[0]);
    speak([{ text: b[1] }]);
    setTimeout(() => { if (rp === me) rpAfter(); }, (RP_DO[kind] || {}).ms || 2000);
  }

  function rpAfter() {
    if (rp.paused) { rp.resumeNext = true; return; }
    rp.busy = false;
    rp.sel = -1;
    rp.cues = 0;
    rp.mf = false;
    const tab = rpTab();
    if (tab.words.every(rpResting)) tab.words.forEach((w) => { rp.uses[w[1]] = 0; });   // all resting: they all wake up
    if (rp.done >= rp.n) { rpFinale(); return; }
    rpUpdate();
    const left = rp.n - rp.done;
    if (left === 3) rpLine("3 more!");
    else if (left === 1) rpLine("Last one!");
  }

  // Battery full: he picks the big finish, then the robot plugs in and goes to sleep, then his sticker.
  function rpFinale() {
    const me = rp;
    rp.end = true;
    rpUpdate();
    robotMoment(() => {
      if (rp !== me || screen !== "robot") return;
      rp.sleeping = true;
      rpUpdate();
      rpDo("sleep");
      rpFace("-‿-");
      rpLine("All charged up. Night night!");
      setTimeout(() => { if (rp === me && screen === "robot") finishRobot(); }, 3200);
    });
  }

  function finishRobot() {
    if (!rp) return;
    const r = rp;
    clearTimeout(r.timer);
    r.tok++;
    const log = { d: Date.now(), n: r.n, done: r.done, own: r.own, help: r.help, miss: r.miss, early: r.done < r.n };
    data.robotGames = data.robotGames.concat(log).slice(-60);
    const dk = dayKey();
    data.days[dk] = (data.days[dk] || 0) + 1;
    reward = Object.assign(giveSticker(), { robot: log });
    rp = null;
    save();
    show("reward");
    chime("big");
  }

  // Progress and the report: robot tries in the last 28 days, by sound. Kept apart from word checks.
  function rpSummary(days = 28) {
    const since = Date.now() - days * 864e5, rows = {};
    for (const t of data.robotTries) {
      if (t.d < since) continue;
      const name = t.k === "PH" ? "Phrases" : SOUNDS[t.k] ? SOUNDS[t.k].label + (t.pos === "blend" ? "-blends" : "") : t.k;
      const r = (rows[name] = rows[name] || { n: 0, own: 0, help: 0, miss: 0 });
      r.n++;
      r[t.m] = (r[t.m] || 0) + 1;
    }
    return Object.entries(rows);
  }
  function rpTableHTML() {
    const rows = rpSummary();
    if (!rows.length) return "";
    return `<table><thead><tr><th>Sound</th><th>Words</th><th>On his own</th><th>With help</th><th>Not yet</th></tr></thead>
      <tbody>${rows.map(([name, r]) => `<tr><td>${esc(name)}</td><td>${r.n}</td><td>${r.own}</td><td>${r.help}</td><td>${r.miss}</td></tr>`).join("")}</tbody></table>`;
  }

  // =================================================================
  //  🎙️ Voice report (optional, off by default).
  //  His judged tries are kept on this device with only: the word, sound, level, the grown-up's mark,
  //  the day and a random session number. No name, no device details, never My words.
  //  A grown-up exports them as one .zip for the report tool on their own computer.
  // =================================================================
  const MAX_SAVED_TRIES = 1500;
  let trySess = "", tryN = 0, savedFull = false;
  const randId = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join("");
  function newTrySession() { trySess = randId(6); tryN = 0; }

  // Mono 16 kHz WAV (what speech-to-text wants), with a little silence at each end and no hidden file details.
  function toWav16k(buf) {
    const src = buf.getChannelData(0), ratio = buf.sampleRate / 16000;
    const pad = 4800, n = Math.max(1, Math.floor(src.length / ratio)), total = n + pad * 2;
    const dv = new DataView(new ArrayBuffer(44 + total * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); dv.setUint32(4, 36 + total * 2, true); str(8, "WAVE"); str(12, "fmt ");
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    str(36, "data"); dv.setUint32(40, total * 2, true);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(src.length, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      let s = 0;
      for (let j = a; j < b; j++) s += src[j];
      const v = Math.max(-1, Math.min(1, s / (b - a)));
      dv.setInt16(44 + (pad + i) * 2, v * 32767, true);
    }
    return dv.buffer;
  }

  async function saveTry(blob, meta) {
    if (!S().saveTries || savedFull) return;
    try {
      const ctx = audioCtx();
      if (!ctx) return;
      const keys = await idbKeys("tries");
      if (keys.length >= MAX_SAVED_TRIES) { savedFull = true; toast("Voice report is full. A grown-up can export and delete saved tries."); return; }
      const buf = tidyClip(ctx, await decodeAudio(ctx, await blob.arrayBuffer()));
      if (!trySess) newTrySession();
      const id = randId(10);
      const m = Object.assign({ id, s: trySess, n: ++tryN, day: dayKey() }, meta);
      await idbPut("tries", id, { meta: m, wav: toWav16k(buf) });
    } catch (e) { /* a try that can't be saved is simply skipped */ }
  }

  // Build-it has no "My turn" button, so with Voice report on it records quietly while he asks.
  const bRec = { mr: null, chunks: [], blob: null, timer: 0, tok: 0, onDone: null };
  async function startBuildRec() {
    if (!S().saveTries || !S().mic || !canRecord() || !build || build.paused || build.sel < 0) return;
    const tok = ++bRec.tok;
    bRec.blob = null;
    let stream;
    try { stream = await micStream(); }
    catch (e) { return; }
    if (tok !== bRec.tok || !build || build.paused) { stream.getTracks().forEach((t) => t.stop()); return; }
    const type = pickAudioType();
    let mr;
    try { mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined); }
    catch (e) { stream.getTracks().forEach((t) => t.stop()); return; }
    bRec.mr = mr;
    bRec.chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) bRec.chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (tok !== bRec.tok) return;
      const b = new Blob(bRec.chunks, { type: mr.mimeType || type || "audio/mp4" });
      bRec.blob = b.size ? b : null;
      if (bRec.onDone) { const f = bRec.onDone; bRec.onDone = null; f(bRec.blob); }
    };
    mr.start();
    bRec.timer = setTimeout(() => { if (mr.state === "recording") mr.stop(); }, 10000);
  }
  // discard: throw the recording away. Otherwise onDone(blob) gets it once it has stopped.
  function stopBuildRec(discard, onDone) {
    clearTimeout(bRec.timer);
    const mr = bRec.mr;
    bRec.mr = null;
    if (discard) {
      bRec.tok++;
      bRec.blob = null;
      bRec.onDone = null;
      if (mr && mr.state === "recording") { try { mr.stop(); } catch (e) {} }
      return;
    }
    if (mr && mr.state === "recording") { bRec.onDone = onDone || null; try { mr.stop(); } catch (e) {} }
    else if (onDone) { const b = bRec.blob; bRec.blob = null; onDone(b); }
  }

  // ---------- Export: one .zip (manifest.json + clips/*.wav), no compression ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8) {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeZip(files) {   // files: [{name, data: Uint8Array}]
    const parts = [], central = [];
    let offset = 0;
    const enc = new TextEncoder();
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);   // time 00:00, date 1980-01-01 (no real timestamps)
      h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + size;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: "application/zip" });
  }

  async function savedTries() {
    const keys = await idbKeys("tries");
    const out = [];
    for (const k of keys) { const v = await idbGet("tries", k); if (v && v.meta && v.wav) out.push(v); }
    out.sort((a, b) => (a.meta.day + a.meta.s + String(a.meta.n).padStart(5, "0")).localeCompare(b.meta.day + b.meta.s + String(b.meta.n).padStart(5, "0")));
    return out;
  }

  async function buildTriesZip() {
    const list = await savedTries();
    if (!list.length) return null;
    const manifest = { app: "Super Sounds", format: 1, exported: dayKey(),
      note: "Anonymous practice tries. No names. 'target' is the word he was practising; 'mark' is the grown-up's judgement.",
      clips: list.map((x) => Object.assign({ file: `clips/${x.meta.id}.wav` }, x.meta)) };
    const files = [{ name: "manifest.json", data: new TextEncoder().encode(JSON.stringify(manifest, null, 1)) }]
      .concat(list.map((x) => ({ name: `clips/${x.meta.id}.wav`, data: new Uint8Array(x.wav) })));
    return { blob: makeZip(files), count: list.length };
  }

  async function exportTries() {
    let z;
    try { z = await buildTriesZip(); } catch (e) { toast("Couldn't read the saved tries."); return; }
    if (!z) { toast("No saved tries yet."); return; }
    const name = `super-sounds-tries-${dayKey()}.zip`;
    const file = new File([z.blob], name, { type: "application/zip" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Super Sounds tries" }); toast(`Exported ${z.count} tries.`); }
      catch (e) { if (e && e.name !== "AbortError") toast("Sharing didn't work. Try again."); }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast(`Exported ${z.count} tries.`);
  }

  async function refreshTriesCount() {
    const el = document.getElementById("tries-saved");
    if (!el) return;
    try {
      const list = await savedTries();
      const mb = list.reduce((a, x) => a + x.wav.byteLength, 0) / 1048576;
      el.innerHTML = `<b>${list.length}</b> tr${list.length === 1 ? "y" : "ies"} saved on this iPad (${mb.toFixed(1)} MB).`;
    } catch (e) { el.textContent = "Saved tries can't be read on this device."; }
  }

  if (new URLSearchParams(location.search).has("test")) window.__ssTest = { saveTry, buildTriesZip, newTrySession };   // for testing only

  // =================================================================
  //  🎬 Star clips: video of his tries. The ones marked ⭐ Great are kept on this device, shown in
  //  "My best sounds", and can be played as the example the next time that word comes up.
  // =================================================================
  // Per word: his first ever ⭐ (a milestone, kept for his progress history) + the newest 2.
  // Clips start when he starts talking and are recorded small (about 250 KB each).
  const STARS_RECENT = 2, MAX_STAR_BYTES = 150 * 1048576;
  const starBytes = () => data.starClips.reduce((a, x) => a + (x.size || 300000), 0);
  const starCam = { stream: null, p: null };
  const starPromptOn = () => S().starClips && S().starPrompt !== "off";
  const starKey = (sound, w) => `${sound}|${String(w).toLowerCase()}`;
  function starFor(sound, item) {
    const k = starKey(sound, item.w);
    for (let i = data.starClips.length - 1; i >= 0; i--) if (starKey(data.starClips[i].sound, data.starClips[i].w) === k) return data.starClips[i];
    return null;
  }
  const starCountText = () => `<b>${data.starClips.length}</b> star clip${data.starClips.length === 1 ? "" : "s"} for
    <b>${new Set(data.starClips.map((x) => starKey(x.sound, x.w))).size}</b> words, ${(starBytes() / 1048576).toFixed(1)} MB of ${MAX_STAR_BYTES / 1048576} MB.`;

  // One camera for the whole round, so the camera light doesn't flash on and off every word.
  function ensureStarCam() {
    if (!S().starClips || call.local) return Promise.resolve();
    if (starCam.stream && starCam.stream.getVideoTracks().some((t) => t.readyState === "live")) return Promise.resolve();
    if (!starCam.p) {
      starCam.p = navigator.mediaDevices.getUserMedia(VIDEO)
        .then((s) => { if (screen === "play" && S().starClips) starCam.stream = s; else s.getTracks().forEach((t) => t.stop()); })
        .catch(() => toast("The camera is blocked, so star clips can't be recorded. Allow it in the iPad's Settings → Safari → Camera.", 5000))
        .then(() => { starCam.p = null; });
    }
    return starCam.p;
  }
  function stopStarCam() {
    if (starCam.stream) starCam.stream.getTracks().forEach((t) => t.stop());
    starCam.stream = null;
  }

  function startVideoRec(token) {
    const vt = S().starClips && liveTrack("video");
    if (rec.vmr || !vt || !rec.stream || !window.MediaRecorder) return;
    const vtype = ["video/mp4;codecs=avc3,opus", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    const s = new MediaStream([vt.clone(), ...rec.stream.getAudioTracks().map((t) => t.clone())]);
    let mr;
    try { mr = new MediaRecorder(s, vtype ? { mimeType: vtype, videoBitsPerSecond: 450000, audioBitsPerSecond: 48000 } : undefined); }
    catch (e) { s.getTracks().forEach((t) => t.stop()); return; }
    const chunks = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const p = new Promise((resolve) => {
      mr.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        resolve(token === rec.token && chunks.length ? new Blob(chunks, { type: mr.mimeType || vtype || "video/mp4" }) : null);
      };
    });
    try { mr.start(); } catch (e) { s.getTracks().forEach((t) => t.stop()); return; }
    rec.vmr = mr;
    rec.videoP = p;
  }
  function stopVideoRec() {
    if (rec.vmr && rec.vmr.state === "recording") { try { rec.vmr.stop(); } catch (e) {} }
    rec.vmr = null;
  }

  async function saveStar(blob, meta) {
    try {
      const buf = await blob.arrayBuffer();
      const drop = (x) => { data.starClips = data.starClips.filter((c) => c !== x); idbDel("stars", x.id).catch(() => {}); };
      // Make room: the oldest clips that aren't first-time milestones go first.
      while (starBytes() + buf.byteLength > MAX_STAR_BYTES) {
        const old = data.starClips.find((x) => !x.first);
        if (!old) { toast("Star clips are full. A grown-up can save them to Files and delete some."); return; }
        drop(old);
      }
      const k = starKey(meta.sound, meta.w);
      const first = !data.starClips.some((x) => starKey(x.sound, x.w) === k && x.first);
      const id = randId(10);
      await idbPut("stars", id, { buf, type: blob.type || "video/mp4" });
      data.starClips.push(Object.assign({ id, day: dayKey(), type: blob.type || "video/mp4", size: buf.byteLength, first }, meta));
      const recent = data.starClips.filter((x) => starKey(x.sound, x.w) === k && !x.first);
      recent.slice(0, Math.max(0, recent.length - STARS_RECENT)).forEach(drop);
      save();
      persistStorage();
    } catch (e) { /* not saved: skip quietly */ }
  }

  // Play a star clip in the card. The video plays muted and its sound goes through Web Audio,
  // which iPads allow without another tap. onFail runs if the clip can't be played.
  const starPlay = { tok: 0, src: null, url: null };
  async function playStar(entry, onEnd, onFail) {
    stopStar();
    const tok = ++starPlay.tok;
    const fail = () => { if (tok === starPlay.tok) { stopStar(); (onFail || onEnd) && (onFail || onEnd)(); } };
    let rec0;
    try { rec0 = await idbGet("stars", entry.id); } catch (e) {}
    if (tok !== starPlay.tok) return;
    const v = document.getElementById("star-video"), card = app.querySelector(".card");
    if (!rec0 || !v || !card) { fail(); return; }
    starPlay.url = URL.createObjectURL(new Blob([rec0.buf], { type: rec0.type }));
    v.src = starPlay.url;
    v.muted = true;
    card.classList.add("starring");
    let audioOk = false;
    const ctx = audioCtx();
    if (ctx) {
      try {
        const ab = await decodeAudio(ctx, rec0.buf.slice(0));
        if (tok !== starPlay.tok) return;
        const src = ctx.createBufferSource();
        src.buffer = ab;
        src.connect(ctx.destination);
        starPlay.src = src;
        audioOk = true;
      } catch (e) { /* no separate sound: unmute the video instead */ }
    }
    if (!audioOk) v.muted = false;
    v.onended = () => { if (tok === starPlay.tok) { stopStar(); onEnd && onEnd(); } };
    v.onerror = fail;
    try {
      await v.play();
      if (starPlay.src && tok === starPlay.tok) starPlay.src.start();
    } catch (e) { fail(); }
  }
  function stopStar() {
    starPlay.tok++;
    if (starPlay.src) { try { starPlay.src.stop(); } catch (e) {} starPlay.src = null; }
    const v = document.getElementById("star-video");
    if (v) { v.onended = v.onerror = null; try { v.pause(); } catch (e) {} v.removeAttribute("src"); }
    if (starPlay.url) { URL.revokeObjectURL(starPlay.url); starPlay.url = null; }
    const card = app.querySelector(".card");
    if (card) card.classList.remove("starring");
  }

  // ---------- 🎬 My best sounds (his gallery) ----------
  // One card per word: his first ⭐ and his newest, so he (and you) can see how far he's come.
  function renderStars() {
    const groups = new Map();
    for (const x of data.starClips) {
      const k = starKey(x.sound, x.w);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    const list = [...groups.values()].sort((a, b) => b[b.length - 1].day.localeCompare(a[a.length - 1].day));
    const short = (d) => { try { return new Date(d + "T12:00").toLocaleDateString(undefined, { day: "numeric", month: "short" }); } catch (e) { return d; } };
    const tiles = list.map((g) => {
      const x = g[g.length - 1], first = g.find((c) => c.first) || g[0];
      const item = { w: x.w, hl: x.hl, p: x.pic || "⭐", photo: !!x.photo, id: x.photo || "" };
      return `<div class="star-tile" style="${SOUNDS[x.sound] ? soundVars(x.sound) : ""}">
          <button class="st-main" data-act="star-view" data-id="${esc(x.id)}" aria-label="Watch ${esc(x.w)}">
            <span class="st-pic" aria-hidden="true">${picHTML(item)}</span>
            <span class="st-word">${SOUNDS[x.sound] ? highlightItem(x.sound, item) : esc(x.w)}</span></button>
          <div class="st-when">
            ${first !== x ? `<button class="mini" data-act="star-view" data-id="${esc(first.id)}">▶️ First · ${esc(short(first.day))}</button>` : ""}
            <button class="mini" data-act="star-view" data-id="${esc(x.id)}">▶️ ${first !== x ? "Newest" : "⭐"} · ${esc(short(x.day))}</button>
          </div></div>`;
    }).join("");
    app.innerHTML = `
      <div class="screen book stars-screen">
        <header class="book-head">
          <button class="icon-btn" data-act="book" aria-label="Back to the sticker book">⬅️</button>
          <h1>🎬 My best sounds</h1>
          <span class="book-count">${list.length} word${list.length === 1 ? "" : "s"}</span>
        </header>
        ${list.length ? `<div class="star-grid">${tiles}</div>` : `<p class="empty-note">No star clips yet.</p>`}
        <div class="star-view hidden" id="star-view">
          <video id="star-view-video" playsinline></video>
          <div class="sv-word" id="sv-word"></div>
          <button class="pill main" data-act="star-close">✕ Close</button>
        </div>
      </div>`;
  }
  async function openStarView(id) {
    const x = data.starClips.find((c) => c.id === id);
    const box = document.getElementById("star-view"), v = document.getElementById("star-view-video");
    if (!x || !box || !v) return;
    let r;
    try { r = await idbGet("stars", id); } catch (e) {}
    if (!r) { toast("This clip can't be played."); return; }
    closeStarView();
    v.src = URL.createObjectURL(new Blob([r.buf], { type: r.type }));
    document.getElementById("sv-word").innerHTML = SOUNDS[x.sound] ? highlightItem(x.sound, { w: x.w, hl: x.hl }) : esc(x.w);
    box.classList.remove("hidden");
    v.muted = false;
    v.play().catch(() => {});
  }
  function closeStarView() {
    const box = document.getElementById("star-view"), v = document.getElementById("star-view-video");
    if (v && v.src) { try { v.pause(); } catch (e) {} URL.revokeObjectURL(v.src); v.removeAttribute("src"); }
    if (box) box.classList.add("hidden");
  }

  async function exportStars() {
    if (!data.starClips.length) { toast("No star clips yet."); return; }
    const files = [], used = new Set();
    for (const x of data.starClips) {
      let r;
      try { r = await idbGet("stars", x.id); } catch (e) {}
      if (!r) continue;
      const ext = /webm/.test(r.type) ? "webm" : "mp4";
      let base = `${String(x.w).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "clip"}-${x.day}`, n = 1, name;
      do { name = `${base}${n > 1 ? "-" + n : ""}.${ext}`; n++; } while (used.has(name));
      used.add(name);
      files.push({ name, data: new Uint8Array(r.buf) });
    }
    if (!files.length) { toast("Couldn't read the clips."); return; }
    const file = new File([makeZip(files)], `super-sounds-star-clips-${dayKey()}.zip`, { type: "application/zip" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Super Sounds star clips" }); } catch (e) {}
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  // =================================================================
  //  📹 Video call. His iPad and a grown-up's device (phone, tablet or computer) see and hear each other.
  //  Live only: nothing is recorded or saved. The devices connect directly (WebRTC, encrypted);
  //  a free public service (PeerJS) only introduces them. The grown-up's screen shows his word and the
  //  ⭐ / 🔁 / game buttons, so he can play with nobody beside him. Opened with ?call=<id>&k=<key>.
  // =================================================================
  const PEERJS_URL = "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js";
  const CALL_Q = new URLSearchParams(location.search);
  const REMOTE_MODE = CALL_Q.has("call");
  const VIDEO = { video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: { echoCancellation: true, noiseSuppression: true } };
  const call = { peer: null, conn: null, media: null, local: null, remote: null, name: "", state: "off",
    big: false, syncT: 0, tick: 0 };   // state: off | waiting | live

  let peerLoad = null;
  function loadPeer() {
    const get = () => window.Peer || (window.peerjs && window.peerjs.Peer);
    if (get()) return Promise.resolve(get());
    if (!peerLoad) peerLoad = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PEERJS_URL;
      s.onload = () => (get() ? resolve(get()) : reject(new Error("no Peer")));
      s.onerror = () => { peerLoad = null; reject(new Error("load")); };
      document.head.appendChild(s);
    });
    return peerLoad;
  }

  // QR code of the call link, so the other grown-up can scan it with their phone's camera.
  const QR_URL = "https://unpkg.com/qrcode-generator@1.4.4/qrcode.js";
  let qrLoad = null, qrCache = { url: "", img: "" };
  function callQRHTML() {
    const url = callLink();
    if (qrCache.url !== url && typeof window.qrcode === "function") {
      try {
        const qr = window.qrcode(0, "M");
        qr.addData(url);
        qr.make();
        qrCache = { url, img: qr.createDataURL(8, 4) };
      } catch (e) { qrCache = { url, img: "" }; }
    }
    if (qrCache.url === url && qrCache.img) {
      return `<img class="call-qr" src="${qrCache.img}" alt="QR code of the call link">`;
    }
    if (typeof window.qrcode !== "function" && !qrLoad) {
      qrLoad = new Promise((resolve) => {
        const s = document.createElement("script");
        s.src = QR_URL;
        s.onload = () => { resolve(); refreshCallPanel(); };
        s.onerror = () => { qrLoad = null; resolve(); };
        document.head.appendChild(s);
      });
    }
    return `<div class="call-qr call-qr-wait">Making the QR code…</div>`;
  }

  // While a call is on, recording, the mirror and Build-it borrow the call's mic / camera
  // (asking for a second one can switch the first one off on iPads).
  const liveTrack = (kind) => {
    const src = call.local || starCam.stream;
    const t = src && src.getTracks().find((x) => x.kind === kind);
    return t && t.readyState === "live" ? t : null;
  };
  function micStream() {
    const t = liveTrack("audio");
    if (t) return Promise.resolve(new MediaStream([t.clone()]));
    return navigator.mediaDevices.getUserMedia({ audio: VIDEO.audio });
  }
  function camStream() {
    const t = liveTrack("video");
    if (t) return Promise.resolve(new MediaStream([t.clone()]));
    return navigator.mediaDevices.getUserMedia({ video: VIDEO.video, audio: false });
  }

  function callIds() {
    if (!data.call || !data.call.id) { data.call = { id: "ss" + randId(14), key: randId(12) }; save(); }
    return data.call;
  }
  const callLink = () => { const c = callIds(); return `${location.origin}${location.pathname}?call=${c.id}&k=${c.key}`; };

  function callSend(m) {
    if (call.conn && call.conn.open) { try { call.conn.send(m); } catch (e) {} }
  }
  function sendState() {
    if (!call.conn || !call.conn.open || REMOTE_MODE) return;
    clearTimeout(call.syncT);
    call.syncT = setTimeout(() => callSend(callSnapshot()), 80);
  }

  // What the grown-up's screen needs to know (his name and photos are never sent).
  function callSnapshot() {
    const pic = (it) => (it.photo ? "📷" : it.p);
    const s = { t: "state", screen, stars: data.stars, paused: anyPaused(), pauseKind, quiet: !!S().quiet,
      sounds: Object.keys(SOUNDS).filter((k) => S().sounds[k].on), picks: S().sessionPicks, mins: sessionMins() };
    if ((screen === "play" || screen === "smash") && round) {
      const it = currentItem();
      s.play = { sound: round.sound, w: it.w, hl: it.hl || null, pair: it.pair || null, pp: it.pp || null, pic: pic(it),
        level: (findLevel(round.sound, round.level) || {}).name || "", idx: round.idx, n: round.session ? 0 : round.items.length,
        tries: round.tries, coach: round.coach, rec: rec.state, heard: !!rec.url, session: !!round.session,
        busy: round.smash ? round.smash.busy || !["target", "word"].includes(round.smash.phase) : round.busy };
    }
    if (session && session.bi >= 0 && session.bi < session.blocks.length) {
      s.session = { blocks: session.blocks.map((b) => b.t), bi: session.bi, tries: session.tries, greats: session.greats,
        left: session.left != null ? `${session.left} more, then ${nextIcon()}` : leftText() };
    }
    if (screen === "warm" && session && session.warm) { const { item, k } = warmNow(); s.warm = { sound: k, w: item.w, hl: item.hl || null, pair: item.pair || null, pp: item.pp || null, pic: pic(item) }; }
    if (screen === "brk" && session && session.brk) s.brk = { opened: session.brk.opened, ready: session.brk.ready };
    if (screen === "build" && build) {
      const p = build.sel >= 0 ? build.kit.parts[build.sel] : null;
      s.build = { kit: build.kit.name, e: build.kit.e, got: build.got.length, n: build.kit.parts.length, done: build.done,
        sel: p ? { e: p[0], w: p[1], phrase: phraseFor(p[1]) } : null, modelled: build.modelled, wait: S().buildModel === "wait" };
    }
    if (screen === "robot" && rp) {
      const b = rpBtn(), t = rpTab();
      s.robot = { done: rp.done, n: rp.n, tab: t.name, tid: t.id, k: t.k, sel: b ? { e: b[0], w: b[1], pos: b[3] } : null,
        cues: rp.cues, mf: rp.mf, busy: rp.busy || rp.end, model: S().rpModel };
    }
    s.rpBtn = !!S().rpBtn;
    if (screen === "reward" && reward) s.reward = { sticker: reward.sticker, build: !!reward.build, session: !!reward.session, robot: !!reward.robot };
    return s;
  }

  // Buttons the grown-up on the call may press, and the screens they work on.
  const REMOTE_ACTS = {
    great: ["play", "smash"], again: ["play", "smash"], skip: ["play", "smash"], listen: ["play", "smash"], "coach-say": ["play"],
    "warm-next": ["warm"], "block-skip": ["warm"], "brk-go": ["brk"], "brk-open": ["brk"],
    "b-give": ["build"], "b-say": ["build"], "b-gift": ["build"], open: ["reward"], "again-round": ["reward"],
    "b-open": ["home", "reward", "book", "stars"], start: ["home", "reward", "book", "stars"],
    "rp-great": ["robot"], "rp-again": ["robot"], "rp-skip": ["robot"], "rp-say": ["robot"], "rp-open": ["home", "reward", "book", "stars"],
  };
  function onCallData(m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "hello") { call.name = String(m.name || "Grown-up").slice(0, 24); updateCallInset(); sendState(); return; }
    if (m.t === "end") { callDropped(true); return; }
    if (m.t === "pause") { anyPaused() ? resumeAny() : pauseAny("pause"); return; }
    if (m.t === "finish") { if (anyPaused()) finishAny(); else if (session) finishSessionNow(); else if (build) finishBuild(); else if (rp && screen === "robot") finishRobot(); else if (round && (screen === "play" || screen === "smash")) finishRound(); return; }
    if (m.t === "quiet") { actions.quiet(); sendState(); return; }
    if (m.t === "home") { if (session) finishSessionNow(); else show("home"); return; }
    if (m.t === "session" && Array.isArray(m.sounds)) {
      const ok = m.sounds.filter((k) => SOUNDS[k] && S().sounds[k].on).slice(0, 2);
      if (ok.length && !session) { sessionPicks = ok; S().sessionPicks = ok.slice(); save(); startSession(); }
      return;
    }
    if (m.t === "act" && REMOTE_ACTS[m.act] && REMOTE_ACTS[m.act].includes(screen) && !anyPaused()) {
      if (m.act === "start" && !(SOUNDS[m.sound] && S().sounds[m.sound].on)) return;
      if (m.act === "again-round" && (!round || reward.build || reward.session || reward.robot)) return;
      if (m.act === "rp-open" && !S().rpBtn) return;
      actions[m.act]({ dataset: { sound: m.sound } });
    }
  }

  // How his iPad takes calls:
  //  • "📹 Start a call" (Grown-ups): the camera turns on and the iPad waits; whoever joins with the link is let straight in.
  //  • "Let grown-ups ring this iPad" (off until a grown-up turns it on): while the app is open the iPad listens for the
  //    call link without using the camera, and shows a big "Grandma is calling · Answer / Not now". The camera only turns
  //    on when someone taps Answer.
  // call.state: off | ready (listening for a ring, no camera) | ringing | waiting (camera on) | live
  const fatalPeer = (e) => e && ["network", "server-error", "socket-error", "socket-closed", "browser-incompatible", "ssl-unavailable"].includes(e.type);

  async function ensurePeer(quietly) {
    if (call.peer && !call.peer.destroyed) return call.peer;
    let Peer;
    try { Peer = await loadPeer(); } catch (e) { if (!quietly) toast("Couldn't reach the call service. Check the internet connection."); return null; }
    if (call.peer && !call.peer.destroyed) return call.peer;
    const { id, key } = callIds();
    const peer = new Peer(id);
    call.peer = peer;
    peer.on("error", (e) => {
      if (call.peer !== peer) return;
      const listening = call.state === "ready";
      if (e && e.type === "unavailable-id") {
        if (!listening) toast("This call is already open in another window. Close it there first.");
        endCall(true);
      } else if (fatalPeer(e)) {
        if (!listening) toast("Call connection problem. Check the internet.");
        if (peer.destroyed && (listening || call.state === "off")) { call.peer = null; call.state = "off"; }
      }
    });
    peer.on("disconnected", () => { if (call.peer === peer && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (err) {} }, 1500); });
    peer.on("connection", (conn) => {
      const ok = conn.metadata && conn.metadata.k === key;
      conn.on("open", () => {
        if (!ok) { conn.close(); return; }
        if (call.state === "waiting" || call.state === "live") goLive(conn);
        else if (call.state === "ready") ringIn(conn);
        else if (call.state === "ringing") { try { conn.send({ t: "declined", why: "busy" }); } catch (e) {} setTimeout(() => conn.close(), 200); }
        else conn.close();
      });
      conn.on("data", (m) => { if (ok && call.conn === conn) onCallData(m); });
      conn.on("close", () => {
        if (call.conn === conn) callDropped(false);
        else if (call.ringConn === conn) ringStop("They hung up.");
      });
    });
    peer.on("call", (media) => {
      if (!media.metadata || media.metadata.k !== key) { media.close(); return; }
      if (call.media) { try { call.media.close(); } catch (err) {} }
      call.media = media;
      media.on("stream", (s) => { if (call.media === media) { call.remote = s; updateCallInset(); } });
      media.on("close", () => { if (call.media === media) { call.media = null; call.remote = null; updateCallInset(); } });
      if (call.local && call.state === "live") media.answer(call.local);
      else call.pendingMedia = media;   // answered when the call goes live
    });
    return peer;
  }

  async function getCallCamera() {
    if (call.local && call.local.getTracks().some((t) => t.readyState === "live")) return true;
    try { call.local = await navigator.mediaDevices.getUserMedia(VIDEO); return true; }
    catch (e) { toast("The camera or microphone is blocked. " + camHelp(), 9000); return false; }
  }

  // 📹 Start a call: camera on, and whoever joins with the link is let straight in.
  async function startWaiting() {
    if (call.state === "waiting" || call.state === "live" || call.state === "ringing") return;
    if (!(await getCallCamera())) return;
    if (!(await ensurePeer(false))) { stopCallCamera(); return; }
    call.state = "waiting";
    call.viaRing = false;
    updateCallInset();
    rerenderGrown();
  }

  function goLive(conn) {
    if (call.conn && call.conn !== conn) { try { call.conn.close(); } catch (err) {} }
    call.conn = conn;
    call.name = String((conn.metadata && conn.metadata.name) || "Grown-up").slice(0, 24);
    call.state = "live";
    callSend({ t: "answered" });
    if (call.pendingMedia) { const m = call.pendingMedia; call.pendingMedia = null; if (call.media === m) m.answer(call.local); }
    updateCallInset();
    rerenderGrown();
    sendState();
    toast(`📹 ${call.name} joined the call`);
  }

  // ---------- 📞 Ringing (only when "Let grown-ups ring this iPad" is on) ----------
  async function ringSync() {
    if (REMOTE_MODE) return;
    if (S().callRing) {
      if (call.state === "off") {
        call.state = "ready";
        if (!(await ensurePeer(true)) && call.state === "ready") call.state = "off";
        refreshCallPanel();
      }
    } else if (call.state === "ready" || call.state === "ringing") {
      if (call.state === "ringing") ringStop(null, "off");
      endCall(true);
    }
  }

  function ringIn(conn) {
    call.ringConn = conn;
    call.name = String((conn.metadata && conn.metadata.name) || "A grown-up").slice(0, 24);
    call.state = "ringing";
    try { conn.send({ t: "ringing" }); } catch (e) {}
    stopSpeaking();
    if ((screen === "play" || inSession() || screen === "build") && !anyPaused()) pauseAny("pause");
    const el = document.getElementById("call-ring");
    document.getElementById("ring-name").textContent = call.name;
    el.classList.remove("hidden");
    ringTone();
    clearInterval(call.ringT);
    call.ringT = setInterval(ringTone, 3000);
    clearTimeout(call.ringEnd);
    call.ringEnd = setTimeout(() => ringStop(null, "noanswer"), 45000);
    refreshCallPanel();
  }

  // Stop ringing. `why` is sent to the caller when we're the ones saying no.
  function ringStop(msg, why) {
    clearInterval(call.ringT);
    clearTimeout(call.ringEnd);
    document.getElementById("call-ring").classList.add("hidden");
    const conn = call.ringConn;
    call.ringConn = null;
    if (conn && why) { try { conn.send({ t: "declined", why }); } catch (e) {} setTimeout(() => { try { conn.close(); } catch (e) {} }, 300); }
    if (call.pendingMedia) { try { call.pendingMedia.close(); } catch (e) {} if (call.media === call.pendingMedia) call.media = null; call.pendingMedia = null; }
    if (call.state === "ringing") call.state = call.peer && !call.peer.destroyed ? "ready" : "off";
    if (msg) toast(msg);
    refreshCallPanel();
  }

  async function ringAnswer() {
    const conn = call.ringConn;
    if (!conn) return;
    clearInterval(call.ringT);
    clearTimeout(call.ringEnd);
    document.getElementById("call-ring").classList.add("hidden");
    if (!(await getCallCamera())) { ringStop(null, "camera"); return; }
    if (call.ringConn !== conn || !conn.open) { ringStop("They hung up."); stopCallCamera(); return; }
    call.ringConn = null;
    call.viaRing = true;
    goLive(conn);
  }

  function ringTone() {
    if (S().quiet) return;
    const ctx = audioCtx();
    if (!ctx) return;
    [[0, 660], [0.22, 880], [0.9, 660], [1.12, 880]].forEach(([t0, f]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + t0;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18 * (S().fxVol || 1), t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.22);
    });
  }

  function makeRingBox() {
    const el = document.createElement("div");
    el.id = "call-ring";
    el.className = "call-ring hidden";
    el.setAttribute("role", "alertdialog");
    el.setAttribute("aria-label", "Video call");
    el.innerHTML = `<div class="ring-card">
        <div class="ring-icon" aria-hidden="true">📹</div>
        <h2><span id="ring-name"></span> is calling</h2>
        <div class="ring-btns">
          <button class="ring-yes" id="ring-yes">✅ Answer</button>
          <button class="ring-no" id="ring-no">Not now</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    document.getElementById("ring-yes").addEventListener("click", ringAnswer);
    document.getElementById("ring-no").addEventListener("click", () => ringStop(null, "declined"));
  }

  function stopCallCamera() {
    if (call.local) call.local.getTracks().forEach((t) => t.stop());
    call.local = null;
  }

  // The other device left: keep the line open so they can come back in.
  function callDropped(byThem) {
    const name = call.name;
    call.conn = null;
    if (call.media) { try { call.media.close(); } catch (e) {} }
    call.media = null;
    call.remote = null;
    call.big = false;
    const alive = call.peer && !call.peer.destroyed;
    if (byThem && call.viaRing && S().callRing && alive) { stopCallCamera(); call.state = "ready"; }   // back to listening for a ring
    else call.state = alive ? "waiting" : "off";
    if (call.state === "off") stopCallCamera();
    updateCallInset();
    rerenderGrown();
    toast(byThem ? `📹 ${name || "The grown-up"} left the call.` : "📹 The call dropped. It reconnects by itself if they're still there.");
  }

  // End the call here. With ringing on, the iPad goes back to listening for a ring.
  function endCall(noRelisten) {
    callSend({ t: "end" });
    if (call.ringConn) ringStop(null, "declined");
    try { if (call.conn) call.conn.close(); } catch (e) {}
    try { if (call.media) call.media.close(); } catch (e) {}
    try { if (call.peer) call.peer.destroy(); } catch (e) {}
    stopCallCamera();
    Object.assign(call, { peer: null, conn: null, media: null, pendingMedia: null, remote: null, name: "", state: "off", big: false, viaRing: false });
    updateCallInset();
    rerenderGrown();
    refreshCallPanel();
    if (!noRelisten && S().callRing) setTimeout(ringSync, 1200);
  }

  // Plain steps for unblocking the camera on the device in hand.
  function camHelp() {
    const ua = navigator.userAgent || "";
    const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (ios) return "To allow them: tap ᴀA (left of the web address) → Website Settings → Camera: Allow, Microphone: Allow. " +
      "If it's an app on the Home Screen: Settings → Safari → Camera and Microphone → Allow. Then try again.";
    if (/Android/.test(ua)) return "To allow them: tap the icon left of the web address → Permissions → turn on Camera and Microphone. Then try again.";
    return "To allow them: click the camera or 🔒 icon in the address bar, choose Allow for Camera and Microphone, then try again.";
  }

  async function shareCallLink() {
    const url = callLink();
    if (navigator.share) {
      try { await navigator.share({ title: "Super Sounds video call", text: "Join the Super Sounds practice call:", url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    copyCallLink();
  }
  async function copyCallLink() {
    try { await navigator.clipboard.writeText(callLink()); toast("Call link copied."); }
    catch (e) { const el = document.getElementById("call-link"); if (el) { el.select(); toast("Select the link and copy it."); } }
  }

  function callPanelHTML() {
    const st = call.state, ring = !!S().callRing;
    const linkBox = (lead) => `<p>${lead}</p>
        ${callQRHTML()}
        <p>Or send them the link. <b>It stays the same every time</b>, so they can keep it.</p>
        <input type="text" id="call-link" class="call-link" readonly value="${esc(callLink())}">
        <div class="actions" style="justify-content:flex-start">
          <button class="pill main" data-act="call-share">📤 Send the link</button>
          <button class="pill" data-act="call-copy">📋 Copy</button>
        </div>`;
    let body;
    if (st === "live") {
      body = `<p class="call-now"><b>📹 On a call with ${esc(call.name || "a grown-up")}.</b></p>
        <button class="pill danger call-big" data-act="call-stop">📞 End call</button>`;
    } else if (st === "ringing") {
      body = `<p class="call-now"><b>📞 ${esc(call.name || "A grown-up")} is calling…</b></p>`;
    } else if (st === "waiting") {
      body = `<p class="call-now"><b>⏳ Waiting for them to join…</b></p>
        ${linkBox("If they're with you, they can point their phone's camera at this:")}
        <button class="pill" data-act="call-stop" style="align-self:flex-start">✖ Cancel the call</button>
        <p class="note">Keep the app open. Tap ✅ at the top to go back to his games while you wait.</p>`;
    } else {
      body = `<button class="pill main call-big" data-act="call-start">📹 Start a call</button>
        <p class="note">The camera turns on, and the other grown-up joins with this iPad's link (you'll see it next).</p>`;
    }
    const ringRow = st === "live" || st === "waiting" ? "" : `
        <label class="toggle"><input type="checkbox" data-set="callRing" ${ring ? "checked" : ""}>
          <span>📞 <b>Let them ring this iPad</b>: when the app is open, the iPad rings and shows a big
          ✅ Answer button. The camera stays off until someone answers.</span></label>
        ${ring && st !== "ringing" ? `<p class="call-now ok">${st === "ready" ? "✅ Ready for calls while the app is open." : "Connecting to the call service…"}</p>
          ${linkBox("Give the other grown-up this iPad's call link once:")}` : ""}`;
    return `<h2>📹 Video call</h2>
      ${body}
      ${ringRow}
      <details class="call-about"><summary>About video calls</summary>
        <p class="note">They see and hear each other, and the other grown-up gets the ⭐ Great / 🔁 Again buttons and game
          controls, so he can play with nobody beside him. Tap the small video window to make it bigger.</p>
        <p class="note">Live only: nothing is recorded or saved. Video and sound go directly between the two devices, encrypted.
          A free public service (PeerJS) only introduces them, and both need the internet. Some networks (school or office Wi-Fi,
          some mobile data) can block calls. Speech therapists usually have to use an approved telehealth service for sessions,
          so check with his before using this with them.</p>
        <p class="note">Anyone with the link can join while this iPad is waiting or ringing.</p>
        ${st === "off" || st === "ready" ? `<button class="pill" data-act="call-new" style="align-self:flex-start">🔄 Make a new link (the old one stops working)</button>` : ""}
      </details>`;
  }
  function refreshCallPanel() { const el = document.getElementById("call-panel"); if (el) { el.innerHTML = callPanelHTML(); addTips(el); } }

  // ---------- The small video window in the corner (tap to make it bigger) ----------
  function makeCallInset() {
    const el = document.createElement("div");
    el.id = "call-inset";
    el.className = "call-inset hidden";
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", "Video call. Tap to make it bigger or smaller.");
    el.innerHTML = `<video id="call-remote" playsinline autoplay></video>
      <video id="call-self" playsinline autoplay muted></video>
      <span class="call-name" id="call-name"></span>
      <div class="call-tip hidden" id="call-tip" aria-live="polite"></div>
      <button class="call-hide-me hidden" id="call-hide-me"></button>
      <span class="call-wait" id="call-wait">📹 Connecting…</span>
      <button class="call-sound hidden" id="call-sound">🔈 Tap to turn on sound</button>
      <button class="call-end" id="call-end" aria-label="End the call">📞 End</button>`;
    document.body.appendChild(el);
    el.addEventListener("click", (e) => {
      const rv = document.getElementById("call-remote");
      if (e.target.id === "call-end") { e.stopPropagation(); if (confirm("End the video call?")) (REMOTE_MODE ? remoteLeave() : endCall()); return; }
      if (e.target.id === "call-sound") { e.stopPropagation(); rv.play().then(() => e.target.classList.add("hidden")).catch(() => {}); return; }
      if (e.target.id === "call-hide-me") {
        e.stopPropagation();
        remote.hideMe = !remote.hideMe;
        try { localStorage.setItem(HIDE_ME_KEY, remote.hideMe ? "1" : ""); } catch (err) {}
        updateCallInset();
        return;
      }
      if (e.target.closest("#call-tip")) return;
      call.big = !call.big;
      el.classList.toggle("big", call.big);
      if (rv.paused && rv.srcObject) rv.play().catch(() => {});
    });
  }

  function updateCallInset() {
    const el = document.getElementById("call-inset");
    if (!el) return;
    const live = REMOTE_MODE ? !!remote.conn : call.state === "live";
    if (!REMOTE_MODE) { document.body.classList.toggle("oncall", live); refreshCallPanel(); }
    el.classList.toggle("hidden", !live || (REMOTE_MODE && !remote.inCall));
    el.classList.toggle("big", !!call.big);
    const rv = document.getElementById("call-remote"), sv = document.getElementById("call-self");
    const rs = REMOTE_MODE ? remote.remote : call.remote, ls = REMOTE_MODE ? remote.local : call.local;
    if (rv.srcObject !== rs) {
      rv.srcObject = rs || null;
      if (rs) rv.play().then(() => document.getElementById("call-sound").classList.add("hidden"))
        .catch(() => document.getElementById("call-sound").classList.remove("hidden"));
    }
    if (sv.srcObject !== ls) sv.srcObject = ls || null;
    document.getElementById("call-name").textContent = REMOTE_MODE ? "" : call.name;
    document.getElementById("call-wait").classList.toggle("hidden", !!rs);
    // The grown-up on the call can hide their own small picture, so they see only him.
    const hm = document.getElementById("call-hide-me");
    hm.classList.toggle("hidden", !REMOTE_MODE || !ls);
    hm.textContent = remote.hideMe ? "👤 Show me" : "🙈 Hide me";
    hm.setAttribute("aria-label", remote.hideMe ? "Show my own video" : "Hide my own video");
    el.classList.toggle("self-off", REMOTE_MODE && !!remote.hideMe);
  }

  // The how-to tip for his sound sits at the top middle of his video on the grown-up's screen.
  // After a miss it turns yellow, so they can coach him; his iPad doesn't show it during a call.
  function updateCallTip() {
    const el = document.getElementById("call-tip");
    if (!el) return;
    const s = remote.s;
    const k = !s || s.paused ? null : s.screen === "play" && s.play ? s.play.sound : s.screen === "warm" && s.warm ? s.warm.sound
      : s.screen === "robot" && s.robot && s.robot.sel ? s.robot.k : null;
    if (!k || !SOUNDS[k] || !remote.inCall) { el.classList.add("hidden"); return; }
    const c = coachOf(k);
    const miss = s.screen === "play" && s.play.coach > 0;
    el.innerHTML = `${miss ? "<b>Help him:</b> " : ""}${c.pic} <b>${esc(SOUNDS[k].label)}:</b> ${esc(c.how || "")}${c.hint ? ` · ${esc(c.hint)}` : ""}`;
    el.classList.toggle("miss", miss);
    el.classList.remove("hidden");
  }

  // =================================================================
  //  📹 The grown-up's screen (opened from the call link)
  // =================================================================
  const NAME_KEY = "superSounds.callName", HIDE_ME_KEY = "superSounds.callHideMe";
  const remote = { peer: null, conn: null, media: null, local: null, remote: null, s: null, inCall: false,
    picks: [], alert: null, alertT: 0, hideMe: (() => { try { return !!localStorage.getItem(HIDE_ME_KEY); } catch (e) { return false; } })() };

  function startRemote() {
    document.body.classList.add("remote");
    const big = document.getElementById("call-inset");
    // On the grown-up's screen the child's video is the main picture, at the top of the page.
    big.classList.add("remote-main");
    document.body.insertBefore(big, app);
    makeRemoteTools();
    renderRemote();
  }

  // Joining never fails just because his iPad isn't ready yet: it keeps calling until the iPad answers,
  // and if the line drops mid-call it reconnects by itself.
  async function remoteJoin() {
    const name = (document.getElementById("r-name") || {}).value || localStorage.getItem(NAME_KEY) || "";
    try { localStorage.setItem(NAME_KEY, name.slice(0, 24)); } catch (e) {}
    remote.meta = { k: CALL_Q.get("k"), name: name.slice(0, 24) || "Grown-up" };
    remote.want = true;
    remote.mode = null;
    remote.picks = [];
    rn.cur = null;
    remote.status = "Connecting…";
    renderRemote();
    try { await loadPeer(); } catch (e) { remoteRetry("net"); return; }
    try { remote.local = remote.local || await navigator.mediaDevices.getUserMedia(VIDEO); }
    catch (e) { remote.want = false; remote.status = "Your camera or microphone is blocked. " + camHelp(); renderRemote(); return; }
    remotePeer();
  }

  function remotePeer() {
    if (!remote.want) return;
    if (remote.peer && !remote.peer.destroyed) { if (remote.peer.open) remoteDial(); return; }
    const Peer = window.Peer || (window.peerjs && window.peerjs.Peer);
    if (!Peer) { loadPeer().then(remotePeer, () => remoteRetry("net")); return; }
    const peer = new Peer();
    remote.peer = peer;
    peer.on("open", () => { if (remote.peer === peer) remoteDial(); });
    peer.on("disconnected", () => { if (remote.peer === peer && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (err) {} }, 1500); });
    peer.on("error", (e) => {
      if (remote.peer !== peer) return;
      if (e && e.type === "peer-unavailable") { remoteRetry("wait"); return; }
      if (peer.destroyed || fatalPeer(e)) { try { peer.destroy(); } catch (x) {} remote.peer = null; }
      remoteRetry("net");
    });
  }

  function remoteDial() {
    if (!remote.want || !remote.peer || !remote.peer.open) return;
    if (remote.conn) { const old = remote.conn; remote.conn = null; try { old.close(); } catch (e) {} }
    const conn = remote.peer.connect(CALL_Q.get("call"), { metadata: remote.meta, reliable: true });
    remote.conn = conn;
    // The call service doesn't always say when his iPad isn't there, so try again if nothing happens.
    clearTimeout(remote.dialT);
    remote.dialT = setTimeout(() => { if (remote.conn === conn && !conn.open && remote.want) remoteRetry("wait"); }, 8000);
    conn.on("open", () => { clearTimeout(remote.dialT); if (remote.conn === conn && !remote.inCall) { remote.status = "📞 Calling his iPad…"; renderRemote(); } });
    conn.on("data", (m) => {
      if (remote.conn !== conn || !m || typeof m !== "object") return;
      if (m.t === "ringing") { remote.status = "📞 Ringing his iPad…"; renderRemote(); }
      else if (m.t === "answered") remoteAnswered(conn);
      else if (m.t === "declined") {
        remote.want = false;
        remote.status = { noanswer: "Nobody answered. Try again in a little while.", busy: "His iPad is already ringing for someone else. Try again in a minute.",
          camera: "They couldn't turn their camera on. Try again in a minute." }[m.why] || "They can't take a call right now. Try again later.";
        remoteCleanup(true);
      }
      else if (m.t === "state") { if (!remote.inCall) remoteAnswered(conn); remote.s = m; renderRemote(); }
      else if (m.t === "alert") remoteAlert(m.kind);
      else if (m.t === "end") { remote.want = false; remote.status = "The call was ended on his iPad."; remoteCleanup(true); }
    });
    conn.on("close", () => {
      if (remote.conn !== conn) return;
      remote.conn = null;
      if (!remote.want) return;
      if (remote.inCall) {
        remote.inCall = false; remote.s = null;
        try { if (remote.media) remote.media.close(); } catch (e) {}
        remote.media = remote.remote = null;
        updateCallInset();
        remoteRetry("lost");
      } else remoteRetry("wait");
    });
  }

  function remoteAnswered(conn) {
    if (remote.inCall) return;
    clearTimeout(remote.retryT);
    remote.inCall = true; remote.status = "";
    if (remote.muted == null) remote.muted = false;
    conn.send({ t: "hello", name: remote.meta.name });
    if (!rn.cur) notesStart();
    const media = remote.peer.call(CALL_Q.get("call"), remote.local, { metadata: remote.meta });
    remote.media = media;
    media.on("stream", (s) => { if (remote.media === media) { remote.remote = s; updateCallInset(); } });
    updateCallInset(); renderRemote();
  }

  function remoteRetry(why) {
    if (!remote.want) return;
    remote.status = {
      wait: "⏳ Waiting for his iPad… It connects by itself as soon as someone with him taps 📹 Start a call.",
      net: "Connection problem. Trying again…",
      lost: "Lost the connection. Reconnecting…",
    }[why];
    renderRemote();
    clearTimeout(remote.retryT);
    remote.retryT = setTimeout(remotePeer, why === "wait" ? 2500 : 4000);
  }

  function remoteCleanup(stopCamera) {
    clearTimeout(remote.retryT);
    clearTimeout(remote.dialT);
    try { if (remote.conn) remote.conn.close(); } catch (e) {}
    try { if (remote.media) remote.media.close(); } catch (e) {}
    try { if (remote.peer) remote.peer.destroy(); } catch (e) {}
    remote.conn = remote.media = remote.peer = remote.remote = null;
    remote.inCall = false;
    remote.s = null;
    if (stopCamera) remote.muted = false;
    if (stopCamera && remote.local) { remote.local.getTracks().forEach((t) => t.stop()); remote.local = null; }
    updateCallInset();
    renderRemote();
  }
  function remoteLeave() {
    remote.want = false;
    if (remote.conn && remote.conn.open) { try { remote.conn.send({ t: "end" }); } catch (e) {} }
    remote.status = "You left the call.";
    setTimeout(() => remoteCleanup(true), 150);
  }
  function remoteCancel() { remote.want = false; remote.status = ""; remoteCleanup(true); }

  function remoteAlert(kind) {
    remote.alert = kind === "done" ? "👋 He tapped All done" : "✋ He tapped Break";
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    clearTimeout(remote.alertT);
    remote.alertT = setTimeout(() => { remote.alert = null; renderRemote(); }, 8000);
    renderRemote();
  }

  const rSend = (m) => { if (remote.conn && remote.conn.open) { try { remote.conn.send(m); } catch (e) {} } };
  const rAct = (act, extra) => rSend(Object.assign({ t: "act", act }, extra || {}));

  function remoteWordHTML(sound, item) {
    return `<div class="r-word" style="${soundVars(sound)}">
        ${item.pair ? `<div class="pair">${esc(item.pp || "")} ${esc(item.pair)} ➜</div>` : ""}
        <span class="r-pic" aria-hidden="true">${item.pic || ""}</span>
        <span class="word">${highlightItem(sound, { w: item.w, hl: item.hl })}</span>
      </div>`;
  }

  function renderRemote() {
    updateCallTip();
    const s = remote.s;
    const name = localStorage.getItem(NAME_KEY) || "";
    let body;
    if (!remote.inCall) {
      body = remote.want ? `<div class="r-join">
          <h1>📹 Super Sounds call</h1>
          <p class="r-status big">${esc(remote.status || "Connecting…")}</p>
          <p class="note">You can leave this page open. It keeps trying by itself.</p>
          <button class="pill" data-r="cancel">✖ Cancel</button>
        </div>` : `<div class="r-join">
          <h1>📹 Super Sounds call</h1>
          ${remote.status ? `<p class="r-status big">${esc(remote.status)}</p>` : `<p class="r-lead">See and hear him, and help him practise.</p>`}
          ${name && !remote.editName
            ? `<p class="r-as">Joining as <b>${esc(name)}</b> · <button class="r-link" data-r="rename">Change</button></p>`
            : `<label class="field r-name">Your name (he sees it)
                <input type="text" id="r-name" maxlength="24" value="${esc(name)}" placeholder="e.g. Grandma" autocomplete="off"
                  enterkeyhint="go"></label>`}
          <button class="pill main call-big" data-r="join">📹 ${remote.status ? "Join again" : "Join the call"}</button>
          <p class="r-hint">Your ${/iPhone|iPad|iPod|Android/.test(navigator.userAgent) ? "phone" : "browser"} may ask to use the camera and microphone. Tap <b>Allow</b>.</p>
          <p class="note">💡 Keep this link. It's the same every time.</p>
          <details class="call-about"><summary>About this call</summary>
            <p class="note">Live only: nothing is recorded. Your video goes straight to his iPad, encrypted. During the call you get
              ⭐ Great / 🔁 Again buttons and can start his games.</p></details>
        </div>`;
    } else if (!s) {
      body = `<p class="r-status big">✅ Connected. Loading his screen…</p>`;
    } else {
      body = remoteBodyHTML(s);
    }
    app.innerHTML = `<div class="screen remote-screen">
        ${remote.alert ? `<div class="r-alert" role="alert">${esc(remote.alert)} · <button class="pill" data-r="ack">OK</button></div>` : ""}
        ${body}
      </div>`;
    renderTools();
  }

  // ---------- 🎙️ Mute and 📝 Notes, for the grown-up (kept outside #app so typing isn't lost on updates) ----------
  // Notes stay on this grown-up's device only: they're never sent to his iPad.
  const NOTES_KEY = "superSounds.callNotes";
  const rn = { cur: null, open: false };
  function notesAll() { try { return JSON.parse(localStorage.getItem(NOTES_KEY)) || []; } catch (e) { return []; } }
  function notesPut(list) {
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(list.slice(-30))); }
    catch (e) { toast("Couldn't save the notes on this device. Share them now so they aren't lost."); }
  }
  function notesStart() {
    const list = notesAll();
    const id = randId(8);
    list.push({ id, start: Date.now(), end: Date.now(), notes: [], tally: {} });
    notesPut(list);
    rn.cur = id;
  }
  function notesEdit(fn, id) {
    const list = notesAll();
    const x = list.find((c) => c.id === (id || rn.cur));
    if (!x) return;
    fn(x);
    x.end = Date.now();
    notesPut(list);
    renderTools();
  }
  function nowWhere() {
    const s = remote.s;
    if (!s) return "";
    if (s.screen === "play" && s.play) return `${SOUNDS[s.play.sound] ? SOUNDS[s.play.sound].label : ""} · ${s.play.w}`;
    if (s.screen === "warm" && s.warm) return `Listening · ${s.warm.w}`;
    if (s.screen === "build" && s.build) return `Build-it${s.build.sel ? " · " + s.build.sel.phrase : ""}`;
    if (s.screen === "robot" && s.robot) return `Robot${s.robot.sel ? " · " + s.robot.sel.w : ""}`;
    return "";
  }
  function addNote() {
    const ta = document.getElementById("r-note");
    const text = ta && ta.value.trim();
    if (!text) { if (ta) ta.focus(); return; }
    if (!rn.cur) notesStart();
    notesEdit((x) => x.notes.push({ t: Date.now(), at: nowWhere(), text: text.slice(0, 2000) }));
    ta.value = "";
    ta.focus();
  }
  // Each ⭐ / 🔁 / Skip is counted per word, so the notes have a summary of the call.
  function tallyJudge(r) {
    const s = remote.s;
    if (!rn.cur || !s || s.screen !== "play" || !s.play || s.play.busy) return;
    const k = nowWhere();
    notesEdit((x) => { const t = x.tally[k] || (x.tally[k] = { g: 0, a: 0, s: 0 }); t[{ great: "g", again: "a", skip: "s" }[r]]++; });
  }
  const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const longDay = (t) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  function tallySum(x) {
    const v = Object.values(x.tally || {});
    return { g: v.reduce((a, t) => a + t.g, 0), a: v.reduce((a, t) => a + t.a, 0), s: v.reduce((a, t) => a + t.s, 0) };
  }
  function notesText(x) {
    const sum = tallySum(x);
    const mins = Math.max(1, Math.round((x.end - x.start) / 60000));
    const lines = [`Super Sounds call notes`, `${longDay(x.start)}, ${clock(x.start)} (about ${mins} min)`, ""];
    if (sum.g + sum.a + sum.s) {
      lines.push(`Judged: ⭐ Great ${sum.g} · 🔁 Again ${sum.a}${sum.s ? ` · Skipped ${sum.s}` : ""}`);
      for (const [k, t] of Object.entries(x.tally)) lines.push(`  ${k}: ⭐ ${t.g}  🔁 ${t.a}${t.s ? `  skipped ${t.s}` : ""}`);
      lines.push("");
    }
    lines.push("Notes:");
    if (!x.notes.length) lines.push("  (none)");
    for (const n of x.notes) lines.push(`  ${clock(n.t)}${n.at ? ` [${n.at}]` : ""} ${n.text}`);
    return lines.join("\n");
  }
  async function shareNotes(id) {
    const x = notesAll().find((c) => c.id === id);
    if (!x) return;
    const text = notesText(x);
    if (navigator.share) {
      try { await navigator.share({ title: "Super Sounds call notes", text }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `super-sounds-notes-${new Date(x.start).toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function makeRemoteTools() {
    const el = document.createElement("div");
    el.id = "r-tools";
    el.className = "r-tools hidden";
    el.innerHTML = `<div class="r-muted hidden" id="r-muted" data-t="mute" role="button">
        🔇 You're muted. He can't hear you. <u>Tap to talk</u></div>
      <div class="r-notes hidden" id="r-notes">
        <p class="note" id="r-note-where"></p>
        <textarea id="r-note" rows="2" maxlength="2000" placeholder="Type a note. It's tagged with the time and the word he's on."></textarea>
        <div class="r-btns small"><button class="pill main" data-t="add">➕ Add note</button>
          <button class="pill" data-t="share-cur">📤 Share notes</button></div>
        <p class="r-sum" id="r-sum"></p>
        <ol class="r-list" id="r-list" reversed></ol>
        <details class="r-old"><summary id="r-old-sum"></summary><div id="r-old"></div></details>
        <p class="note">Notes stay on this device only. They're never sent to his iPad.</p>
      </div>
      <div class="r-tools-bar">
        <button class="r-tb" id="r-mute" data-t="mute"></button>
        <button class="r-tb" id="r-notes-btn" data-t="notes"></button>
        <button class="r-tb leave" id="r-leave" data-t="leave">📞 Leave</button>
      </div>`;
    document.body.insertBefore(el, app);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-t]");
      if (!b) return;
      const t = b.dataset.t;
      if (t === "mute") {
        remote.muted = !remote.muted;
        if (remote.local) remote.local.getAudioTracks().forEach((tr) => { tr.enabled = !remote.muted; });
        renderTools();
      } else if (t === "notes") {
        rn.open = !rn.open;
        renderTools();
        if (rn.open) document.getElementById("r-note").focus();
      } else if (t === "leave") { if (confirm("Leave the call?")) { rn.open = false; remoteLeave(); } }
      else if (t === "add") addNote();
      else if (t === "share-cur") shareNotes(rn.cur);
      else if (t === "share") shareNotes(b.dataset.id);
      else if (t === "del" && confirm("Delete these notes from this device?")) {
        notesPut(notesAll().filter((c) => c.id !== b.dataset.id));
        renderTools();
      }
    });
    el.querySelector("#r-note").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addNote(); }
    });
  }
  function renderTools() {
    const el = document.getElementById("r-tools");
    if (!el) return;
    const all = notesAll();
    const cur = all.find((c) => c.id === rn.cur);
    el.classList.toggle("hidden", !remote.inCall && !cur);
    const mute = document.getElementById("r-mute");
    mute.classList.toggle("hidden", !remote.inCall);
    mute.classList.toggle("muted", !!remote.muted);
    mute.textContent = remote.muted ? "🔇 Unmute" : "🎙️ Mute";
    mute.setAttribute("aria-pressed", remote.muted ? "true" : "false");
    document.getElementById("r-muted").classList.toggle("hidden", !(remote.inCall && remote.muted));
    document.body.classList.toggle("r-muted-on", !!(remote.inCall && remote.muted));
    document.getElementById("r-leave").classList.toggle("hidden", !remote.inCall);
    document.body.classList.toggle("r-bar-on", !el.classList.contains("hidden"));
    const n = cur ? cur.notes.length : 0;
    const nb = document.getElementById("r-notes-btn");
    nb.textContent = rn.open ? "✖ Close notes" : `📝 Notes${n ? ` (${n})` : ""}`;
    nb.classList.toggle("on", rn.open);
    document.getElementById("r-notes").classList.toggle("hidden", !rn.open);
    if (!rn.open) return;
    const where = nowWhere();
    document.getElementById("r-note-where").textContent = where ? `Now: ${where}` : "";
    const sum = cur ? tallySum(cur) : { g: 0, a: 0, s: 0 };
    document.getElementById("r-sum").textContent = sum.g + sum.a + sum.s
      ? `This call: ⭐ ${sum.g} · 🔁 ${sum.a}${sum.s ? ` · skipped ${sum.s}` : ""}` : "";
    document.getElementById("r-list").innerHTML = cur ? cur.notes.slice().reverse().map((x) =>
      `<li><b>${esc(clock(x.t))}</b>${x.at ? ` <span class="r-at">${esc(x.at)}</span>` : ""} ${esc(x.text)}</li>`).join("") : "";
    const old = all.filter((c) => c.id !== rn.cur).reverse();
    const det = el.querySelector(".r-old");
    det.classList.toggle("hidden", !old.length);
    document.getElementById("r-old-sum").textContent = `🗂 Earlier calls (${old.length})`;
    document.getElementById("r-old").innerHTML = old.map((c) => `<div class="r-old-row">
        <span>${esc(longDay(c.start))}, ${esc(clock(c.start))} · ${c.notes.length} note${c.notes.length === 1 ? "" : "s"}</span>
        <button class="mini" data-t="share" data-id="${esc(c.id)}">📤 Share</button>
        <button class="mini" data-t="del" data-id="${esc(c.id)}">🗑</button></div>`).join("");
  }

  function remoteBodyHTML(s) {
    const top = s.session ? `<div class="r-strip">${s.session.blocks.map((t, i) =>
        `<span class="sstep ${i < s.session.bi ? "done" : i === s.session.bi ? "now" : ""}">${BLOCK_ICON[t]}</span>`).join("")}
        <span class="sstep">🎁</span><small>${esc(s.session.left || "")} · ${s.session.tries} tries · ⭐ ${s.session.greats}</small></div>` : "";
    const idle = ["home", "book", "grown", "sounds", "stars", "check", "report", "talk"].includes(s.screen);
    const controls = `<div class="r-ipad">
        <span class="r-ipad-label">His iPad:</span>
        ${s.paused || idle ? "" : `<button class="pill" data-r="pause">⏸️ Pause</button>`}
        <button class="pill" data-r="quiet">${s.quiet ? "🔊 Turn off quiet mode" : "🤫 Turn on quiet mode"}</button>
        ${["home", "grown", "sounds", "check", "report", "talk"].includes(s.screen) ? ""
          : `<button class="pill" data-r="home">${s.session ? "🏁 End Practice time" : "🏠 Go to his home screen"}</button>`}
      </div>`;
    let main = "";
    if (s.paused) {
      main = `<div class="r-card"><h2>${s.pauseKind === "done" ? "👋 He asked to stop" : s.pauseKind === "break" ? "✋ He asked for a break" : "⏸️ Paused"}</h2>
        <div class="r-btns"><button class="judge great" data-r="pause">▶️ Keep going</button>
        <button class="judge again" data-r="finish">🏁 Finish now</button></div></div>`;
    } else if (s.screen === "play" && s.play) {
      const p = s.play;
      const recTxt = { listening: "👂 Listening for him…", recording: "🎤 Recording…", starting: "🎤 Getting ready to listen…" }[p.rec]
        || (p.heard ? "✅ He said it. Tap ⭐ Great or 🔁 Again." : "Waiting for him to say it…");
      main = `<div class="r-card">
          <p class="r-where">${esc(SOUNDS[p.sound].label)} · ${esc(p.level)}${p.n ? ` · word ${p.idx + 1} of ${p.n}` : ""}${p.tries ? ` · try ${p.tries + 1}` : ""}</p>
          ${remoteWordHTML(p.sound, p)}
          <p class="r-rec ${p.heard ? "ready" : ""}">${recTxt}</p>
          <div class="r-btns">
            <button class="judge great" data-r="great" ${p.busy ? "disabled" : ""}>⭐ Great!</button>
            <button class="judge again" data-r="again" ${p.busy ? "disabled" : ""}>🔁 Again</button>
            <button class="judge skip" data-r="skip" ${p.busy ? "disabled" : ""}>Skip ➜</button>
          </div>
          <div class="r-btns small"><button class="pill" data-r="listen">🔊 Say the word again</button>
            ${p.coach >= 2 ? "" : `<button class="pill" data-r="coach-say">🔊 The sound on its own</button>`}</div>
          <p class="note">Only judge the highlighted sound, not the whole word.</p>
        </div>`;
    } else if (s.screen === "warm" && s.warm) {
      main = `<div class="r-card"><p class="r-where">👂 Listening warm-up: he just listens</p>
          ${remoteWordHTML(s.warm.sound, s.warm)}
          <div class="r-btns"><button class="judge again" data-r="warm-next">Next word ➜</button>
          <button class="judge skip" data-r="block-skip">Skip listening ➜</button></div></div>`;
    } else if (s.screen === "brk" && s.brk) {
      main = `<div class="r-card"><h2>🎈 Wiggle break</h2><p>${s.brk.opened ? "He's opened his present. Moves are on his screen." : "He's opening a present."}</p>
          <div class="r-btns">${s.brk.opened ? "" : `<button class="judge again" data-r="brk-open">🎁 Open it for him</button>`}
          <button class="judge great" data-r="brk-go">▶️ Back to practice</button></div></div>`;
    } else if (s.screen === "build" && s.build) {
      const b = s.build;
      main = `<div class="r-card"><p class="r-where">🔧 Building the ${esc(b.kit)} ${b.e} · ${b.got} of ${b.n} parts</p>
          ${b.done ? `<h2>He built it! 🎉</h2><div class="r-btns"><button class="judge great" data-r="b-gift">🎁 Open the present</button></div>`
          : b.sel ? `<div class="r-word"><span class="r-pic">${b.sel.e}</span><span class="word">“${esc(b.sel.phrase)}”</span></div>
            <p class="r-rec">${b.wait && !b.modelled ? "⏳ Waiting 5 seconds for him to ask on his own…" : "The iPad has said it for him"}</p>
            <div class="r-btns"><button class="judge great" data-r="b-give">✅ He asked!</button>
            <button class="judge again" data-r="b-say">🔊 Say it for him</button></div>`
          : `<p>He's choosing a part on his screen…</p>`}</div>`;
    } else if (s.screen === "robot" && s.robot) {
      const r = s.robot, tab = RP_TABS.find((t) => t.id === r.tid);
      const where = r.k && r.sel && RP_NOTE[r.sel.pos] ? ` ${RP_NOTE[r.sel.pos]} of the word` : "";
      main = `<div class="r-card"><p class="r-where">🤖 Robot · ${esc(r.tab)} · ${r.done} of ${r.n} moves</p>
          ${r.sel ? `<div class="r-word" style="${rpVars(r.k)}"><span class="r-pic">${r.sel.e}</span>
              <span class="word">${rpMark(tab, [r.sel.e, r.sel.w, "", r.sel.pos])}</span></div>
            <p class="r-rec">${r.busy ? "🤖 The robot is moving…" : r.cues ? `The robot has helped ${r.cues} time${r.cues === 1 ? "" : "s"}.`
              : r.mf ? "The robot has said it. Now his turn." : "Waiting a moment for him to say it…"}</p>
            <div class="r-btns">
              <button class="judge great" data-r="rp-great" ${r.busy ? "disabled" : ""}>⭐ Great!</button>
              <button class="judge again" data-r="rp-again" ${r.busy ? "disabled" : ""}>🔁 Again</button>
              <button class="judge skip" data-r="rp-skip" ${r.busy ? "disabled" : ""}>Skip ➜</button>
            </div>
            <div class="r-btns small"><button class="pill" data-r="rp-say" ${r.busy ? "disabled" : ""}>🔊 Say it for him</button></div>
            ${r.k ? `<p class="note">Only judge the ${esc(r.k === "END" ? "last" : SOUNDS[r.k].label)} sound${esc(where)}.</p>` : ""}`
          : `<p>${r.busy ? "🤖 The robot is moving…" : "He's choosing a button on his screen…"}</p>`}</div>`;
    } else if (s.screen === "reward" && s.reward) {
      main = `<div class="r-card"><h2>🎁 Present time</h2><p>He's opening his present.</p>
          <div class="r-btns"><button class="judge again" data-r="open">🎁 Open it for him</button>
          ${!s.reward.build && !s.reward.session && !s.reward.robot ? `<button class="judge great" data-r="again-round">🔁 Play again</button>` : ""}
          ${s.reward.build ? `<button class="judge great" data-r="b-open">🔧 Build again</button>` : ""}</div></div>`;
    }
    if (!main || s.screen === "home" || s.screen === "book" || (s.screen === "reward" && !s.reward)) {
      const sess = remote.mode === "session";
      const chips = s.sounds.map((k) => `<button class="r-chip ${sess && remote.picks.includes(k) ? "on" : ""}" style="${soundVars(k)}"
          data-r="${sess ? "pick" : "go"}" data-k="${k}">${SOUNDS[k].cue} ${esc(SOUNDS[k].label)}</button>`).join("");
      const where = { book: "He's looking at his sticker book.", stars: "He's watching his star clips." }[s.screen] || "";
      main = (main || "") + (s.screen === "check"
        ? `<div class="r-card"><h2>📋 Word check on his iPad</h2>
            <p>Someone with him is doing a word check: he names pictures and they mark each word.
              Watch and listen. When it's done, you can start a game from here.</p></div>`
        : s.screen === "talk"
        ? `<div class="r-card"><h2>🗣️ Talk count on his iPad</h2>
            <p>Someone with him is counting how much he talks while he plays. When it's done, you can start a game from here.</p></div>`
        : s.screen === "grown" || s.screen === "sounds" || s.screen === "report"
        ? `<div class="r-card"><h2>⚙️ Grown-ups is open on his iPad</h2>
            <p>Someone with him is changing settings. When they tap ✅ to close Grown-ups, you can start a game from here.</p></div>`
        : !s.sounds.length
        ? `<div class="r-card"><h2>What next?</h2>
            <p>No sounds are switched on yet. Someone with him can turn them on in Grown-ups → 🔤 Sounds &amp; levels.</p></div>`
        : sess
        ? `<div class="r-card"><h2>⏱️ Practice time · ${s.mins} min</h2>
            <p class="r-how">Tap 1 or 2 sounds, then Start.</p>
            <div class="r-chips">${chips}</div>
            <div class="r-btns">
              <button class="judge great" data-r="session" ${remote.picks.length ? "" : "disabled"}>▶️ Start</button>
              <button class="judge skip" data-r="mode-off">⬅️ Back</button>
            </div></div>`
        : `<div class="r-card"><h2>What next?</h2>
            <p class="r-how">Tap a sound to start a round on his iPad:</p>
            <div class="r-chips">${chips}</div>
            <p class="r-how">Or:</p>
            <div class="r-btns">
              <button class="judge again" data-r="mode-session">⏱️ Practice time</button>
              <button class="judge again" data-r="b-open">🔧 Build-it</button>
              ${s.rpBtn ? `<button class="judge again" data-r="rp-open">🤖 Robot</button>` : ""}
            </div>
            ${where ? `<p class="note">${where}</p>` : ""}</div>`);
    }
    return `${top}${main}${controls}`;
  }

  if (REMOTE_MODE) {
    // Enter (or Go on a phone keyboard) in the name box joins.
    app.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.id === "r-name") { e.preventDefault(); remote.editName = false; remoteJoin(); }
    });
    app.addEventListener("click", (e) => {
      const b = e.target.closest("[data-r]");
      if (!b || b.disabled) return;
      const r = b.dataset.r;
      if (r === "join") { remote.editName = false; remoteJoin(); }
      else if (r === "rename") {
        remote.editName = true; renderRemote();
        const f = document.getElementById("r-name"); if (f) { f.focus(); f.select(); }
      }
      else if (r === "cancel") remoteCancel();
      else if (r === "leave") { if (confirm("Leave the call?")) remoteLeave(); }
      else if (r === "ack") { remote.alert = null; renderRemote(); }
      else if (r === "pause") rSend({ t: "pause" });
      else if (r === "finish") rSend({ t: "finish" });
      else if (r === "quiet") rSend({ t: "quiet" });
      else if (r === "home") rSend({ t: "home" });
      else if (r === "great" || r === "again" || r === "skip") { tallyJudge(r); rAct(r); }
      else if (r === "pick") {
        const k = b.dataset.k;
        remote.picks = remote.picks.includes(k) ? remote.picks.filter((x) => x !== k) : remote.picks.concat(k).slice(-2);
        renderRemote();
      } else if (r === "go") { remote.mode = null; remote.picks = []; rAct("start", { sound: b.dataset.k }); }
      else if (r === "mode-session") { remote.mode = "session"; remote.picks = []; renderRemote(); }
      else if (r === "mode-off") { remote.mode = null; remote.picks = []; renderRemote(); }
      else if (r === "session") { rSend({ t: "session", sounds: remote.picks }); remote.mode = null; remote.picks = []; renderRemote(); }
      else rAct(r);
    });
  }

  // ---------- Reward ----------
  function renderReward() {
    const th = theme();
    const name = S().name.trim();
    const sess = reward.session;
    const bld = reward.build;
    const g = sess ? sess.greats : round ? round.greats : 0;
    app.innerHTML = `
      <div class="screen reward">
        <div class="mascot bob" aria-hidden="true">${th.mascot}</div>
        <h1>You did it${name ? ", " + esc(name) : ""}!</h1>
        ${sess ? `<p class="sub">You practised for ${sess.mins < 1 ? "a little while" : Math.round(sess.mins) + " minute" + (Math.round(sess.mins) === 1 ? "" : "s")}!</p>` : ""}
        <p class="sub">${reward.check ? "Great talking!" : reward.robot ? (reward.robot.done ? `The robot moved ${reward.robot.done} time${reward.robot.done === 1 ? "" : "s"}!` : "Great playing!") : bld ? (bld.asks ? `You asked for ${bld.asks} thing${bld.asks === 1 ? "" : "s"}!` : "Great building!")
          : sess && !sess.tries ? "Great listening!" : sess ? `${sess.tries} tr${sess.tries === 1 ? "y" : "ies"} · ⭐ ${g}` : g ? `You got ${"⭐".repeat(Math.min(g, 10))}` : "Great practising!"}</p>
        <button class="gift" data-act="open" aria-label="Open your present">🎁<small>Tap to open!</small></button>
        <div class="opened hidden">
          <div class="new-sticker" aria-hidden="true">${reward.sticker}</div>
          <p class="sub">${reward.isNew
            ? (reward.complete ? "You found ALL the stickers! 🎉" : "A new sticker for your book!")
            : "You have every sticker! Amazing!"}</p>
        </div>
        <div class="actions hidden">
          ${bld ? `<button class="pill main" data-act="b-open">🔧 Build again</button>`
            : sess || reward.check || reward.robot ? "" : `<button class="pill main" data-act="again-round">🔁 Play again</button>`}
          <button class="pill" data-act="book">📖 Sticker book</button>
          <button class="pill" data-act="home">🏠 Home</button>
        </div>
      </div>`;
  }

  function openGift() {
    app.querySelector(".gift").classList.add("hidden");
    app.querySelector(".opened").classList.remove("hidden");
    app.querySelector(".actions").classList.remove("hidden");
    giftSounds();
  }

  function giftSounds() {
    if (theme().sfx === "flush") {
      if (!playSfx("whoosh")) whoosh();
      setTimeout(() => chime("big"), 350);
    } else chime("big");
    // The new sticker makes its own sound (moo, choo-choo, click...).
    const fx = reward && stickerSfx(reward.sticker);
    if (fx) setTimeout(() => playSfx(fx), 900);
  }

  // ---------- Sticker book ----------
  function renderBook() {
    const th = theme();
    const have = collected();
    const slots = th.stickers.map((x) => have.includes(x)
      ? (stickerSfx(x) && realOn()
        ? `<button class="slot sounds" data-act="sticker-sound" data-e="${x}" aria-label="Hear the ${x} sticker">${x}</button>`
        : `<div class="slot">${x}</div>`)
      : `<div class="slot empty" aria-label="Not found yet">?</div>`).join("");
    app.innerHTML = `
      <div class="screen book">
        <header class="book-head">
          <button class="icon-btn" data-act="home" aria-label="Home">🏠</button>
          <h1>${th.mascot} My sticker book</h1>
          ${data.starClips.length ? `<button class="pill main" data-act="stars" aria-label="My best sounds">🎬<span class="wide-only"> My best sounds</span></button>` : ""}
          <span class="book-count">${have.length} of ${th.stickers.length}</span>
        </header>
        <div class="book-grid">${slots}</div>
      </div>`;
  }

  // =================================================================
  //  Word check: a short test with no practice first, to see real progress.
  //  He names pictures, a grown-up marks each word, and the results stay on this iPad.
  //  The results feed the Progress page and the printable report for his parents.
  // =================================================================
  const CHECK_SKIP = ["syllables", "sentences", "pairs", MY_LEVEL];
  const checkLevels = (k) => SOUNDS[k].levels.filter((l) => !CHECK_SKIP.includes(l.id) && l.items.length);
  const posName = (k, id) => { const l = findLevel(k, id); return l ? l.name.replace(/ of words$/, "") : id; };
  const POS_PHRASE = { start: "at the start of words", middle: "in the middle of words", end: "at the end of words" };
  const posPhrase = (k, id) => POS_PHRASE[id] || "in " + posName(k, id);
  const pctOf = (a, n) => (n ? Math.round((100 * a) / n) : 0);
  const fmtShort = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const fmtLong = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  let check = null;      // the word check in progress
  let ckPicks = null;    // sounds picked for the next word check

  const goalSounds = () => S().goalSounds.filter((k) => SOUNDS[k]);
  const checksOf = (k) => data.checks.filter((r) => r.sound === k);
  const rightOf = (r) => r.own + (S().goalHelp ? r.help : 0);
  const scorePct = (r) => pctOf(rightOf(r), r.n);
  function goalStreak(k) {
    const list = checksOf(k);
    let n = 0;
    for (let i = list.length - 1; i >= 0 && scorePct(list[i]) >= S().goalPct; i--) n++;
    return n;
  }
  function ckPicked() {
    if (!ckPicks) {
      const g = goalSounds().filter((k) => checkLevels(k).length);
      ckPicks = g.length ? g : Object.keys(SOUNDS).filter((k) => S().sounds[k].on && checkLevels(k).length).slice(0, 3);
    }
    return ckPicks;
  }

  // N words for one sound, taken in turn from each word level (start, middle, end, blends…).
  function checkWords(k, n, skip) {
    const lists = shuffle(checkLevels(k)).map((l) => ({ id: l.id, items: shuffle(l.items) }));
    const out = [], seen = new Set(skip || []);
    for (let i = 0; out.length < n && lists.some((l) => l.items.length); i = (i + 1) % lists.length) {
      const it = lists[i].items.shift();
      if (it && !seen.has(it.w.toLowerCase())) { seen.add(it.w.toLowerCase()); out.push({ sound: k, pos: lists[i].id, item: it }); }
    }
    return shuffle(out);
  }

  // ---------- 🧪 Words he never practises ----------
  // When this is on, 5 words of each sound are kept out of all practice and come up only in word checks.
  // If he gets better on these too, his new sound is carrying over to new words, not just the practised ones.
  const PROBE_N = 5;
  // Words the robot game uses are never picked, because the robot game is practice too.
  const rpWordSet = () => new Set(RP_TABS.flatMap((t) => t.words.flatMap((b) =>
    (b[1] + " " + b[2]).toLowerCase().match(/[a-z']+/g) || [])));
  function probeFor(k) {
    if (!S().probe || !SOUNDS[k]) return [];
    const levels = checkLevels(k);
    if (!levels.length) return [];
    const byWord = new Map();
    levels.forEach((l) => l.items.forEach((it) => {
      const w = it.w.toLowerCase();
      if (!byWord.has(w)) byWord.set(w, { sound: k, pos: l.id, item: it, probe: true });
    }));
    const had = Array.isArray(data.probe[k]) ? data.probe[k] : null;
    const list = (had || []).filter((w) => typeof w === "string" && byWord.has(w));
    if (!had || list.length < had.length) {
      const robot = rpWordSet();
      // At most a quarter of any one level, so practice always keeps plenty of words.
      const lists = shuffle(levels).map((l) => ({ left: Math.floor(l.items.length / 4),
        items: shuffle(l.items).map((it) => it.w.toLowerCase())
          .filter((w) => !robot.has(w) && !/\s/.test(w) && byWord.get(w).pos === l.id) }));
      for (let i = 0; list.length < PROBE_N && lists.some((l) => l.left > 0 && l.items.length); i = (i + 1) % lists.length) {
        const l = lists[i];
        if (l.left <= 0 || !l.items.length) continue;
        const w = l.items.shift();
        if (!list.includes(w)) { list.push(w); l.left--; }
      }
      data.probe[k] = list;
      save();
    }
    return list.map((w) => byWord.get(w));
  }
  // A test for practice items that use a 🧪 word (in the word, its pair, or a sentence), or null when it's off.
  function probeHeld(k) {
    if (!S().probe) return null;
    const words = new Set(probeFor(k).map((x) => x.item.w.toLowerCase()));
    if (!words.size) return null;
    return (it) => [it.w, it.pair].some((x) => x && (words.has(x.toLowerCase()) ||
      (x.toLowerCase().match(/[a-z']+(?:-[a-z']+)*/g) || []).some((w) => words.has(w))));
  }
  const prRight = (r) => r.pr[1] + (S().goalHelp ? r.pr[2] : 0);
  const prPct = (r) => pctOf(prRight(r), r.pr[0]);
  const pdPct = (r) => { const n = r.n - r.pr[0]; return n > 0 ? pctOf(rightOf(r) - prRight(r), n) : null; };
  const probeChecks = (k) => checksOf(k).filter((r) => r.pr && r.pr[0]);
  function probeLine(k) {
    const list = probeChecks(k);
    if (!list.length) return "";
    const first = list[0], last = list[list.length - 1], pd = pdPct(last);
    return `<p class="ck-probe">🧪 <b>Words he never practises:</b> ${prRight(last)} of ${last.pr[0]} right (${prPct(last)}%)${
      pd != null ? `, practised words ${pd}%` : ""}.${list.length > 1 ? ` First time: ${prPct(first)}%.` : ""}</p>`;
  }

  function startCheck() {
    const sounds = ckPicked().filter((k) => SOUNDS[k] && checkLevels(k).length);
    if (!sounds.length) { toast("Pick at least one sound to check."); return; }
    const items = sounds.flatMap((k) => {
      const pr = probeFor(k);
      const skip = pr.map((x) => x.item.w.toLowerCase());
      return shuffle(pr.concat(checkWords(k, Math.max(0, S().checkN - pr.length), skip)));
    });
    check = { sounds, items, idx: 0, marks: [], said: false, done: false };
    show("check");
    checkAsk();
  }
  function checkAsk() {
    if (check && !check.done && S().autoSay) speak([{ text: "What's this?" }]);
  }

  function renderCheck() {
    const c = check;
    if (c.done) { app.innerHTML = checkDoneHTML(); return; }
    const x = c.items[c.idx];
    const s = SOUNDS[x.sound];
    const same = c.items.filter((y) => y.sound === x.sound);
    app.innerHTML = `
      <div class="screen check" style="${soundVars(x.sound)}">
        <header class="topbar">
          <button class="icon-btn" data-act="ck-stop" aria-label="Stop the word check">✖</button>
          <div class="ck-count">📋 Word check · ${s.cue} ${esc(s.label)} · ${same.indexOf(x) + 1} of ${same.length}</div>
        </header>
        <main class="card ck-card">
          <div class="pic" aria-hidden="true">${picHTML(x.item)}</div>
          <div class="word ${x.item.w.length > 12 ? "long" : ""}">${highlightItem(x.sound, x.item)}</div>
          <p class="ck-ask">What's this?</p>
        </main>
        <section class="grown-row ck-row" aria-label="Grown-up buttons">
          <span class="label">Grown-up: was his ${esc(s.label)} sound right?</span>
          <div class="ck-btns">
            <button class="judge ck-own" data-act="ck-mark" data-m="own">✅ Right on his own</button>
            <button class="judge ck-help" data-act="ck-mark" data-m="help">🤝 Right with help</button>
            <button class="judge ck-miss" data-act="ck-mark" data-m="miss">❌ Not yet</button>
          </div>
          <div class="ck-more">
            <button class="pill" data-act="ck-say">🔊 Say the word for him</button>
            <button class="judge skip" data-act="ck-mark" data-m="skip">Skip ➜</button>
          </div>
          <p class="note ck-note">${c.said
            ? "You played the word for him, so if he gets it now, tap <b>Right with help</b>."
            : "Let him try first. \"Help\" means you said the word, showed your mouth, or gave a hint."}</p>
        </section>
      </div>`;
  }

  function ckMark(m) {
    const c = check;
    if (!c || c.done) return;
    const x = c.items[c.idx];
    if (m !== "skip") { c.marks.push({ sound: x.sound, pos: x.pos, w: x.item.w, m, probe: !!x.probe }); chime("small"); }
    stopSpeaking();
    c.said = false;
    c.idx++;
    if (c.idx >= c.items.length) { finishCheck(); return; }
    render();
    checkAsk();
  }

  function finishCheck() {
    const c = check;
    c.done = true;
    c.results = [];
    for (const k of c.sounds) {
      const ms = c.marks.filter((x) => x.sound === k);
      if (!ms.length) continue;
      const r = { d: Date.now(), sound: k, n: ms.length, own: 0, help: 0, miss: 0, pos: {}, hard: [] };
      for (const x of ms) {
        r[x.m]++;
        const p = (r.pos[x.pos] = r.pos[x.pos] || [0, 0, 0]);   // [words, right on his own, right with help]
        p[0]++;
        if (x.m === "own") p[1]++;
        if (x.m === "help") p[2]++;
        if (x.m === "miss") r.hard.push(x.w);
        if (x.probe) {   // 🧪 [words, right on his own, right with help]
          r.pr = r.pr || [0, 0, 0];
          r.pr[0]++;
          if (x.m === "own") r.pr[1]++;
          if (x.m === "help") r.pr[2]++;
        }
      }
      data.checks.push(r);
      c.results.push(r);
    }
    if (data.checks.length > 500) data.checks.splice(0, data.checks.length - 500);
    save();
    render();
  }

  function checkDoneHTML() {
    const rows = check.results.map((r) => {
      const s = SOUNDS[r.sound];
      return `<li><b>${s.cue} ${esc(s.label)}:</b> ${rightOf(r)} of ${r.n} right (${scorePct(r)}%).
        ${r.own} on his own, ${r.help} with help, ${r.miss} not yet.</li>`;
    }).join("");
    return `
      <div class="screen check-done">
        <section class="panel">
          <h2>📋 Word check saved</h2>
          ${rows ? `<ul>${rows}</ul>` : `<p>No words were marked, so nothing was saved.</p>`}
          <p class="note">See all his checks in Grown-ups → 📊 Progress.</p>
        </section>
        <button class="pill main" data-act="ck-gift">🎁 Give him his present</button>
      </div>`;
  }

  // A small bar chart: one bar per check, dark = right on his own, light = right with help, red dashes = goal.
  // Colours are written into the SVG so the chart looks the same in the app, in print and in the sent file.
  function checkChart(k, max = 10) {
    const list = checksOf(k).slice(-max);
    if (!list.length) return "";
    const W = 340, H = 130, L = 36, top = 12, bottom = H - 20;
    const step = (W - L - 6) / Math.max(list.length, 4), bw = Math.min(28, step - 8);
    const y = (p) => bottom - (p / 100) * (bottom - top);
    const grid = [0, 50, 100].map((p) => `<line x1="${L}" x2="${W}" y1="${y(p)}" y2="${y(p)}" stroke="#e3e3e3"/>
      <text x="${L - 4}" y="${y(p) + 4}" font-size="10" fill="#777" text-anchor="end">${p}%</text>`).join("");
    const bars = list.map((r, i) => {
      const x = L + 4 + i * step + (step - bw) / 2;
      const own = (100 * r.own) / r.n, help = (100 * r.help) / r.n;
      return `<rect x="${x}" y="${y(own)}" width="${bw}" height="${y(0) - y(own)}" fill="#2f6fb0"/>` +
        (help ? `<rect x="${x}" y="${y(own + help)}" width="${bw}" height="${y(own) - y(own + help)}" fill="#9cc3ea"/>` : "") +
        `<text x="${x + bw / 2}" y="${H - 6}" font-size="10" fill="#555" text-anchor="middle">${esc(fmtShort(r.d))}</text>` +
        (r.pr && r.pr[0] ? `<circle cx="${x + bw / 2}" cy="${y(prPct(r))}" r="5" fill="#e07b00" stroke="#fff" stroke-width="1.5"/>` : "");
    }).join("");
    const g = goalSounds().includes(k) ? S().goalPct : 0;
    const goal = g ? `<line x1="${L}" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="#d93b2b" stroke-width="2" stroke-dasharray="6 4"/>` : "";
    return `<svg class="ck-chart" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="${esc(SOUNDS[k].label)} word checks: ${list.map((r) => scorePct(r) + "%").join(", ")}">${grid}${bars}${goal}</svg>`;
  }
  const chartKey = () => `<p class="ck-key"><span style="color:#2f6fb0">■</span> right on his own
    <span style="color:#9cc3ea">■</span> right with help <span style="color:#d93b2b">- - -</span> goal${
    data.checks.some((r) => r.pr && r.pr[0]) ? ` <span style="color:#e07b00">●</span> words he never practises` : ""}</p>`;

  function goalLine(k) {
    if (!goalSounds().includes(k)) return "";
    const st = S(), n = goalStreak(k);
    return n >= st.goalRow
      ? `<p class="ck-status met">🎯 Goal met: ${n} check${n === 1 ? "" : "s"} in a row at ${st.goalPct}% or more.</p>`
      : `<p class="ck-status">Goal: ${st.goalPct}% in ${st.goalRow} check${st.goalRow === 1 ? "" : "s"} in a row.
          ${n ? `${n} so far.` : "Not yet."}</p>`;
  }

  // ---------- Grown-ups → 📊 Progress ----------
  function grownProgressHTML() {
    const st = S();
    const picks = ckPicked();
    const chips = Object.keys(SOUNDS)
      .filter((k) => checkLevels(k).length && (st.sounds[k].on || goalSounds().includes(k) || picks.includes(k)))
      .map((k) => `<button class="ck-chip ${picks.includes(k) ? "on" : ""}" style="${soundVars(k)}" data-act="ck-pick" data-sound="${k}"
          aria-pressed="${picks.includes(k)}">${SOUNDS[k].cue} ${esc(SOUNDS[k].label)}</button>`).join("");
    const tracked = Object.keys(SOUNDS).filter((k) => checksOf(k).length);
    const cards = tracked.map((k) => {
      const list = checksOf(k), last = list[list.length - 1], s = SOUNDS[k];
      return `<div class="ck-sound" style="${soundVars(k)}">
          <h3>${s.cue} ${esc(s.label)}</h3>
          <p><b>Last check (${esc(fmtShort(last.d))}):</b> ${rightOf(last)} of ${last.n} right (${scorePct(last)}%).
            ${last.own} on his own, ${last.help} with help.</p>
          ${goalLine(k)}
          ${probeLine(k)}
          ${checkChart(k)}
        </div>`;
    }).join("");
    return `
        <section class="panel">
          <h2>📋 Word check</h2>
          <p>A short test with no practice first. He names ${st.checkN} pictures for each sound you pick, and you mark each one.
            Do one about once a week, before practice, to see his real progress.</p>
          <div class="ck-chips">${chips || `<span class="note">Turn on a sound in Sounds &amp; levels first.</span>`}</div>
          <button class="pill main" data-act="ck-start">▶️ Start word check</button>
        </section>

        ${tracked.length ? `<section class="panel">
          <h2>📈 Word check results</h2>
          ${chartKey()}
          ${cards}
        </section>` : ""}

        ${fold("probe", "🧪 Words he never practises", probeFoldHTML())}

        <section class="panel">
          <h2>🗣️ Talk count</h2>
          <p>About once a week, watch him for ${st.talkMins} minutes away from the app, while he plays or eats.
            Tap a button each time he says something. This shows whether he talks more on his own in everyday life.</p>
          <div class="field">How long
            ${radioGroup("talkMins", [[5, "5 minutes"], [10, "10 minutes"]], st.talkMins)}</div>
          <button class="pill main" data-act="tk-open">▶️ Start a talk count</button>
          ${talkResultsHTML()}
        </section>

        <section class="panel">
          <h2>📄 Report for his parents</h2>
          <p>One page with his word checks, his goal and his practice, plus things to ask his school team.
            Print it, save it as a PDF, or send it as a file.</p>
          <button class="pill main" data-act="report-open">📄 Make the report</button>
        </section>

        ${fold("goal", "🎯 Goal from his school plan", goalFoldHTML())}

        <section class="panel">
          <h2>🗣️ Practice</h2>
          ${statsHTML()}
        </section>`;
  }

  function probeFoldHTML() {
    const st = S();
    const ks = Object.keys(SOUNDS).filter((k) => checkLevels(k).length && (st.sounds[k].on || goalSounds().includes(k)));
    const lists = st.probe ? ks.map((k) => {
      const p = probeFor(k);
      return p.length ? `<p><b>${SOUNDS[k].cue} ${esc(SOUNDS[k].label)}:</b> ${p.map((x) => esc(x.item.w)).join(", ")}</p>` : "";
    }).join("") : "";
    return `
          <p>Keep ${PROBE_N} words of each sound out of all his practice. They only come up in word checks.
            If he gets better on these too, his new sound is carrying over to new words, not just the ones he practised.</p>
          <label class="toggle"><input type="checkbox" data-set="probe" ${st.probe ? "checked" : ""}>
            <span>Keep ${PROBE_N} words of each sound for word checks only</span></label>
          ${st.probe ? `<div class="pr-list">${lists || `<span class="note">Turn on a sound in Sounds &amp; levels first.</span>`}</div>
            <p class="note">Each word check uses these words plus practice words, ${st.checkN} words in all for each sound.
              Try not to practise these words with him away from the app either.</p>
            <button class="pill" data-act="pr-new">🔄 Pick different words</button>` : ""}`;
  }

  // ---------- 🗣️ Talk count: a grown-up watches him away from the app and counts each time he talks ----------
  const TALK_WHERE = [["play", "🧸 Play"], ["meal", "🍽️ Meal"], ["out", "🌳 Outside"], ["books", "📚 Books"], ["other", "💬 Other"]];
  const TALK_KINDS = [
    ["own1", "💬 On his own: 1 word", "He said a word without hearing it first."],
    ["own2", "💬💬 On his own: 2+ words", "Two or more words together, like \"more juice\"."],
    ["copy", "🔁 Copied", "He said it after someone said it first."]];
  const talkWhere = (id) => (TALK_WHERE.find((x) => x[0] === id) || ["", "–"])[1];
  const talkOwn = (r) => r.own1 + r.own2;
  const per5 = (r, v) => (v * 5) / Math.max(r.mins, 1);
  let talk = null;
  let talkLock = null;

  function talkWake(on) {   // keep the screen on during a talk count, where the iPad allows it
    try {
      if (on && navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { talkLock = l; }).catch(() => {});
      else if (!on && talkLock) { talkLock.release().catch(() => {}); talkLock = null; }
    } catch (e) {}
  }

  function openTalk() {
    const last = data.talks[data.talks.length - 1];
    talk = { where: (last && last.where) || "play", started: 0, ms: S().talkMins * 60000,
      c: { own1: 0, own2: 0, copy: 0 }, log: [], timer: 0, done: false };
    show("talk");
  }
  const talkLeft = () => (talk.started ? Math.max(0, talk.ms - (Date.now() - talk.started)) : talk.ms);
  const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  function renderTalk() {
    const t = talk;
    if (!t) { show("grown"); return; }
    if (t.done) { app.innerHTML = talkDoneHTML(); return; }
    const where = TALK_WHERE.map(([id, label]) => `<button class="ck-chip ${t.where === id ? "on" : ""}" data-act="tk-where"
        data-w="${id}" aria-pressed="${t.where === id}">${label}</button>`).join("");
    const btns = TALK_KINDS.map(([id, label, note]) => `<button class="judge tk-btn tk-${id}" data-act="tk-add" data-k="${id}"
        ${t.started ? "" : "disabled"}><span class="tk-n" id="tk-${id}">${t.c[id]}</span><span class="tk-l">${label}</span>
        <small>${note}</small></button>`).join("");
    app.innerHTML = `
      <div class="screen talk">
        <header class="topbar">
          <button class="icon-btn" data-act="tk-cancel" aria-label="Stop without saving">✖</button>
          <div class="ck-count">🗣️ Talk count</div>
          <div class="tk-time" id="tk-time">${t.started ? mmss(talkLeft()) : S().talkMins + ":00"}</div>
        </header>
        ${t.started ? "" : `<section class="panel tk-intro">
          <p>Watch him for ${S().talkMins} minutes away from the app, while he plays or eats. Don't ask him to talk more than usual.
            Tap a button each time he says something: a word, or words together. Sounds that aren't words don't count.</p>
          <div class="field">Where is he?<div class="ck-chips">${where}</div></div>
          <button class="pill main" data-act="tk-go">▶️ Start ${S().talkMins} minutes</button>
        </section>`}
        <div class="tk-btns">${btns}</div>
        ${t.started ? `<div class="tk-more">
          <button class="pill" data-act="tk-undo" ${t.log.length ? "" : "disabled"}>↩️ Undo last tap</button>
          <button class="pill" data-act="tk-end">⏹ Stop now and save</button></div>` : ""}
      </div>`;
  }

  function talkGo() {
    if (!talk || talk.started) return;
    talk.started = Date.now();
    talk.timer = setInterval(talkTick, 500);
    talkWake(true);
    render();
  }
  function talkTick() {
    if (!talk || talk.done || screen !== "talk") return;
    const left = talkLeft();
    const el = document.getElementById("tk-time");
    if (el) el.textContent = mmss(left);
    if (left <= 0) talkFinish(true);
  }
  function talkAdd(k) {
    if (!talk || !talk.started || talk.done || !(k in talk.c)) return;
    if (talkLeft() <= 0) { talkFinish(true); return; }
    talk.c[k]++;
    talk.log.push(k);
    const n = document.getElementById("tk-" + k);
    if (n) n.textContent = talk.c[k];
    const u = app.querySelector('[data-act="tk-undo"]');
    if (u) u.disabled = false;
    const b = app.querySelector(".tk-" + k);
    if (b) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
  }
  function talkUndo() {
    if (!talk || talk.done || !talk.log.length) return;
    talk.c[talk.log.pop()]--;
    render();
  }
  function talkFinish(timeUp) {
    const t = talk;
    if (!t || t.done || !t.started) return;
    clearInterval(t.timer);
    talkWake(false);
    const mins = Math.min(t.ms, Date.now() - t.started) / 60000;
    t.done = true;
    t.timeUp = timeUp;
    if (mins >= 1) {
      t.rec = { d: Date.now(), mins: Math.round(mins * 10) / 10, where: t.where, own1: t.c.own1, own2: t.c.own2, copy: t.c.copy };
      data.talks.push(t.rec);
      if (data.talks.length > 300) data.talks.splice(0, data.talks.length - 300);
      save();
    }
    if (timeUp) chime("small");
    render();
  }
  function talkDoneHTML() {
    const t = talk, own = t.c.own1 + t.c.own2, all = own + t.c.copy;
    return `
      <div class="screen check-done">
        <section class="panel">
          <h2>${t.timeUp ? "⏰ Time's up" : "🗣️ Talk count"}${t.rec ? " · saved" : ""}</h2>
          ${t.rec ? `<ul>
              <li><b>${own}</b> time${own === 1 ? "" : "s"} on his own (${t.c.own2} with 2 or more words together)</li>
              <li><b>${t.c.copy}</b> time${t.c.copy === 1 ? "" : "s"} copied</li>
              <li>${all ? `${pctOf(own, all)}% of his talking was on his own.` : "No talking was counted this time. That's useful to know too."}</li>
            </ul>`
            : `<p>Less than a minute was counted, so nothing was saved.</p>`}
          <p class="note">See all his talk counts in Grown-ups → 📊 Progress.</p>
        </section>
        <button class="pill main" data-act="tk-back">⬅️ Back to Progress</button>
      </div>`;
  }

  // Stacked bars, one per talk count, scaled to "per 5 minutes" so 5- and 10-minute counts compare.
  function talkChart(max = 12) {
    const list = data.talks.slice(-max);
    if (!list.length) return "";
    const W = 340, H = 130, L = 36, top = 12, bottom = H - 20;
    const most = Math.max(...list.map((r) => per5(r, talkOwn(r) + r.copy)));
    const cap = Math.max(10, Math.ceil(most / 10) * 10);
    const step = (W - L - 6) / Math.max(list.length, 4), bw = Math.min(28, step - 8);
    const y = (v) => bottom - (v / cap) * (bottom - top);
    const grid = [0, cap / 2, cap].map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e3e3"/>
      <text x="${L - 4}" y="${y(v) + 4}" font-size="10" fill="#777" text-anchor="end">${v}</text>`).join("");
    const bars = list.map((r, i) => {
      const x = L + 4 + i * step + (step - bw) / 2;
      let base = 0;
      const seg = (v, fill) => {
        if (!v) return "";
        const h = per5(r, v), s = `<rect x="${x}" y="${y(base + h)}" width="${bw}" height="${y(base) - y(base + h)}" fill="${fill}"/>`;
        base += h;
        return s;
      };
      return seg(r.own2, "#1d6b35") + seg(r.own1, "#6cc070") + seg(r.copy, "#c9c9c9") +
        `<text x="${x + bw / 2}" y="${H - 6}" font-size="10" fill="#555" text-anchor="middle">${esc(fmtShort(r.d))}</text>`;
    }).join("");
    return `<svg class="ck-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Talk counts, times on his own per 5 minutes: ${
      list.map((r) => Math.round(per5(r, talkOwn(r)))).join(", ")}">${grid}${bars}</svg>`;
  }
  const TALK_KEY = `<p class="ck-key">Per 5 minutes: <span style="color:#1d6b35">■</span> on his own, 2+ words
    <span style="color:#6cc070">■</span> on his own, 1 word <span style="color:#c9c9c9">■</span> copied</p>`;
  function talkResultsHTML() {
    if (!data.talks.length) return "";
    const last = data.talks[data.talks.length - 1];
    return `<p><b>Last count (${esc(fmtShort(last.d))}, ${esc(talkWhere(last.where))}, ${last.mins} min):</b>
        ${talkOwn(last)} on his own (${last.own2} with 2+ words), ${last.copy} copied.</p>
      ${TALK_KEY}${talkChart()}`;
  }

  function goalFoldHTML() {
    const st = S();
    const opts = Object.keys(SOUNDS)
      .filter((k) => checkLevels(k).length && (st.sounds[k].on || st.goalSounds.includes(k)))
      .map((k) => `<label class="toggle"><input type="checkbox" data-set="goal-sound" data-sound="${k}"
          ${st.goalSounds.includes(k) ? "checked" : ""}><span>${SOUNDS[k].cue} ${esc(SOUNDS[k].label)}</span></label>`).join("");
    return `
          <p>Copy the goal from his school plan, so his word checks show when he has reached it. This stays on this iPad.</p>
          <div class="field">Sounds in the goal
            <div class="ck-goal-sounds">${opts || `<span class="note">Turn on a sound in Sounds &amp; levels first.</span>`}</div></div>
          <div class="field">Right at least
            ${radioGroup("goalPct", [50, 60, 70, 80, 90].map((p) => [p, p + "% of the time"]), st.goalPct)}</div>
          <div class="field">For this many word checks in a row
            ${radioGroup("goalRow", [[1, "1 check"], [2, "2 checks"], [3, "3 checks"]], st.goalRow)}</div>
          <label class="toggle"><input type="checkbox" data-set="goalHelp" ${st.goalHelp ? "checked" : ""}>
            <span>Count "Right with help" as right (most school goals allow a few hints)</span></label>
          <div class="field">Words for each sound in a word check
            ${radioGroup("checkN", [[10, "10 words"], [20, "20 words"]], st.checkN)}</div>`;
  }

  // ---------- 📄 Report for his parents ----------
  const REPORT_CSS = `
.rp { max-width: 780px; margin: 0 auto; background: #fff; color: #222; padding: 22px 26px; border-radius: 16px;
  font: 15px/1.45 -apple-system, "Segoe UI", system-ui, sans-serif; -webkit-user-select: text; user-select: text; }
.rp h1 { font-size: 24px; margin: 0 0 4px; }
.rp h2 { font-size: 19px; margin: 20px 0 6px; padding-bottom: 3px; border-bottom: 2px solid #eee; }
.rp h3 { font-size: 15px; margin: 12px 0 4px; }
.rp p, .rp ul { margin: 6px 0; }
.rp li { margin: 3px 0; }
.rp .rp-meta { color: #666; }
.rp table { border-collapse: collapse; width: 100%; font-size: 14px; margin: 6px 0; }
.rp th, .rp td { border: 1px solid #ddd; padding: 4px 8px; text-align: left; }
.rp th { background: #f5f5f5; }
.rp tr { break-inside: avoid; }
.rp .ck-chart { width: 100%; max-width: 520px; height: auto; display: block; margin: 6px 0; }
.rp .ck-key { font-size: 13px; color: #555; }
.rp .ck-status { font-weight: 700; }
.rp .ck-status.met { color: #1d6b35; }
.rp .rp-foot { color: #777; font-size: 12px; margin-top: 20px; }`;

  function reportHTML() {
    const st = S(), name = st.name.trim();
    const tracked = Object.keys(SOUNDS).filter((k) => checksOf(k).length);
    const all = data.checks.filter((r) => SOUNDS[r.sound]);
    const range = all.length ? ` Word checks from ${fmtLong(all[0].d)} to ${fmtLong(all[all.length - 1].d)}.` : "";
    const gs = goalSounds();
    const goalTxt = gs.length
      ? `${gs.map((k) => SOUNDS[k].label).join(", ")}: right at least ${st.goalPct}% of the time${st.goalHelp ? " (counting right with help)" : " on his own"},
         in ${st.goalRow} word check${st.goalRow === 1 ? "" : "s"} in a row.`
      : "";

    const soundSec = (k) => {
      const s = SOUNDS[k], list = checksOf(k), first = list[0], last = list[list.length - 1];
      const recent = list.slice(-3), pos = {};
      recent.forEach((r) => Object.entries(r.pos).forEach(([p, a]) => {
        const q = (pos[p] = pos[p] || [0, 0, 0]); q[0] += a[0]; q[1] += a[1]; q[2] += a[2];
      }));
      const posRows = Object.entries(pos).map(([p, a]) =>
        `<tr><td>${esc(posName(k, p))}</td><td>${a[0]}</td><td>${pctOf(a[1], a[0])}%</td><td>${pctOf(a[1] + a[2], a[0])}%</td></tr>`).join("");
      const hard = [...new Set(recent.flatMap((r) => r.hard))].slice(0, 15);
      const hasPr = list.slice(-12).some((r) => r.pr && r.pr[0]);
      const rows = list.slice(-12).map((r) => `<tr><td>${esc(fmtShort(r.d))}</td><td>${r.n}</td><td>${r.own}</td><td>${r.help}</td>
        <td>${r.miss}</td><td><b>${scorePct(r)}%</b></td>${hasPr ? `<td>${r.pr && r.pr[0] ? `${prRight(r)} of ${r.pr[0]}` : "–"}</td>` : ""}</tr>`).join("");
      return `
        <h2>${s.cue} ${esc(s.label)} sound</h2>
        <p><b>Latest word check (${esc(fmtLong(last.d))}):</b> ${scorePct(last)}% right. ${last.own} of ${last.n} words right on his own,
          ${last.help} right with help.${list.length > 1 ? ` First word check (${esc(fmtLong(first.d))}): ${scorePct(first)}%.` : ""}</p>
        ${goalLine(k)}
        ${probeLine(k)}
        ${chartKey()}
        ${checkChart(k, 12)}
        <table><thead><tr><th>Date</th><th>Words</th><th>Right on his own</th><th>Right with help</th><th>Not yet</th><th>Score</th>
          ${hasPr ? "<th>Never practised</th>" : ""}</tr></thead>
          <tbody>${rows}</tbody></table>
        ${posRows ? `<h3>By place in the word (last ${recent.length} word check${recent.length === 1 ? "" : "s"})</h3>
          <table><thead><tr><th>Where</th><th>Words</th><th>Right on his own</th><th>Right in total</th></tr></thead>
          <tbody>${posRows}</tbody></table>` : ""}
        ${hard.length ? `<p><b>Words still hard:</b> ${hard.map(esc).join(", ")}</p>` : ""}`;
    };

    // Practice at home, week by week (last 4 weeks).
    const weeks = [];
    let pDays = 0;
    for (let w = 3; w >= 0; w--) {
      let days = 0, tries = 0, t2 = 0, g2 = 0;
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - (w * 7 + i));
        const dk = dayKey(d), t = data.tries[dk] || 0;
        if (t || data.days[dk]) days++;
        tries += t;
        Object.values(data.daily[dk] || {}).forEach(([a, b]) => { t2 += a; g2 += b; });
      }
      const from = new Date();
      from.setDate(from.getDate() - (w * 7 + 6));
      pDays += days;
      weeks.push(`<tr><td>${esc(fmtShort(from))}</td><td>${days} of 7</td><td>${tries}</td><td>${t2 ? pctOf(g2, t2) + "%" : "–"}</td></tr>`);
    }
    const since = Date.now() - 28 * 864e5;
    const sess = data.sessions.filter((x) => x.d >= since);
    const mins = Math.round(sess.reduce((a, x) => a + (x.mins || 0), 0));

    // Things to talk about with his team.
    const points = [];
    for (const k of tracked) {
      const s = SOUNDS[k].label, list = checksOf(k), first = list[0], last = list[list.length - 1];
      const n = goalStreak(k);
      if (gs.includes(k) && n >= st.goalRow) points.push(`${s} has met the goal (${st.goalPct}% or more in ${n} word checks in a row). Ask whether he is ready for the next step on ${s}, such as short phrases and sentences.`);
      if (list.length >= 2 && dayKey(new Date(first.d)) !== dayKey(new Date(last.d)) && scorePct(last) - scorePct(first) >= 20) points.push(`${s} went from ${scorePct(first)}% to ${scorePct(last)}% between ${fmtLong(first.d)} and ${fmtLong(last.d)}.`);
      const tot = last.own + last.help;
      if (tot >= 3 && last.help / tot >= 0.4) points.push(`Many of his right ${s} words needed help. Ask how the school is cutting back help, so home can do the same.`);
      const ps = Object.entries(last.pos).filter(([, a]) => a[0] >= 2).map(([p, a]) => [p, pctOf(a[1] + a[2], a[0])]);
      if (ps.length >= 2) {
        ps.sort((a, b) => a[1] - b[1]);
        if (ps[ps.length - 1][1] - ps[0][1] >= 30) points.push(`${s} is hardest ${posPhrase(k, ps[0][0])} (${ps[0][1]}% right in the last word check). Ask whether to practise that more.`);
      }
      const pl = probeChecks(k);
      if (pl.length >= 2) {
        const pf = pl[0], plast = pl[pl.length - 1], pd = pdPct(plast);
        if (dayKey(new Date(pf.d)) !== dayKey(new Date(plast.d)) && prPct(plast) - prPct(pf) >= 20) points.push(`On ${s} words he never practises, he went from ${prPct(pf)}% to ${prPct(plast)}%. This suggests the sound is carrying over to new words.`);
        else if (pl.length >= 3 && pd != null && pd - prPct(plast) >= 30) points.push(`${s} is much better on practised words (${pd}%) than on words he never practises (${prPct(plast)}%). Ask how to help the sound carry over to new words.`);
      }
      const age = Math.floor((Date.now() - last.d) / 864e5);
      if (age >= 14) points.push(`The last ${s} word check was ${age} days ago. Do a new one before the meeting.`);
    }
    const tk = data.talks;
    if (tk.length >= 4) {
      const avg = (a) => a.reduce((x, r) => x + per5(r, talkOwn(r)), 0) / a.length;
      const a = avg(tk.slice(0, 2)), b = avg(tk.slice(-2)), r1 = (v) => Math.round(v * 10) / 10;
      if (b >= a * 1.5 && b - a >= 2) points.push(`In everyday life he talked on his own more: about ${r1(a)} times per 5 minutes in his first two talk counts, and ${r1(b)} in the last two.`);
      else if (b <= a) points.push(`His talking on his own in everyday life hasn't gone up yet (about ${r1(a)} times per 5 minutes at first, ${r1(b)} lately). Ask his team for ideas to help him talk without hearing the word first.`);
    }
    if (tracked.length) points.push("Ask for his school scores on the same sounds, so home and school numbers can be compared.");

    return `
      <article class="rp">
        <h1>Speech practice at home${name ? ": " + esc(name) : ""}</h1>
        <p class="rp-meta">Report made ${esc(fmtLong(new Date()))}.${esc(range)}</p>
        ${goalTxt ? `<p><b>Goal (from his school plan):</b> ${esc(goalTxt)}</p>` : ""}

        <h2>How these numbers were collected</h2>
        <ul>
          <li><b>Word checks:</b> ${st.checkN} words for each sound, picked at random from his practice lists
            (start, middle and end of words, and blends where there are some). No practice right before.
            He names each picture, and a family member marks the sound: right on his own, right with help
            (the grown-up said the word, showed their mouth, or gave a hint), or not yet.</li>
          <li><b>Score:</b> ${st.goalHelp ? "right on his own plus right with help" : "right on his own only"}, out of all words marked.</li>
          <li><b>Practice:</b> everyday practice in the app. He hears each word first, so practice scores run higher than word checks.</li>
          ${data.checks.some((r) => r.pr && r.pr[0]) ? `<li><b>Words he never practises:</b> ${PROBE_N} words of each sound are kept out of all
            practice in the app and only come up in word checks. If these improve too, his new sound is carrying over to new words.</li>` : ""}
          ${data.talks.length ? `<li><b>Talk counts:</b> a family member watched him for a few minutes away from the app (play, meals)
            and counted each time he talked: on his own (one word, or two or more words together), or copied after someone said it first.</li>` : ""}
        </ul>

        ${tracked.length ? tracked.map(soundSec).join("") : `<p>No word checks yet. Do a word check (Grown-ups → 📊 Progress) and this report will show his scores.</p>`}

        <h2>Practice at home (last 4 weeks)</h2>
        <p>He practised on <b>${pDays} of the last 28 days</b>${sess.length ? `, including ${sess.length} Practice time${sess.length === 1 ? "" : "s"} (${mins} minutes in all)` : ""}.</p>
        <table><thead><tr><th>Week from</th><th>Days practised</th><th>Tries</th><th>⭐ Great in practice</th></tr></thead>
          <tbody>${weeks.join("")}</tbody></table>
        ${rpSummary().length ? `<h3>Robot game (practice with help available)</h3>
          <p>Words he said to make a robot move, in the last 4 weeks. "On his own" means before the robot said the word and with
            no help. These are practice words, so they are not part of the word check scores.</p>
          ${rpTableHTML()}` : ""}

        ${data.talks.length ? `<h2>Talking in everyday life</h2>
          ${TALK_KEY}
          ${talkChart(12)}
          <table><thead><tr><th>Date</th><th>Where</th><th>Minutes</th><th>On his own: 1 word</th><th>On his own: 2+ words</th>
            <th>Copied</th><th>On his own</th></tr></thead>
          <tbody>${data.talks.slice(-12).map((r) => `<tr><td>${esc(fmtShort(r.d))}</td><td>${esc(talkWhere(r.where))}</td><td>${r.mins}</td>
            <td>${r.own1}</td><td>${r.own2}</td><td>${r.copy}</td>
            <td><b>${talkOwn(r) + r.copy ? pctOf(talkOwn(r), talkOwn(r) + r.copy) + "%" : "–"}</b></td></tr>`).join("")}</tbody></table>` : ""}

        ${points.length ? `<h2>Things to talk about with his team</h2><ul>${points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}

        <p class="rp-foot">Made with Super Sounds, a home practice app. These are home practice numbers marked by family members,
          not a speech therapy assessment.</p>
      </article>`;
  }

  function renderReport() {
    app.innerHTML = `
      <div class="screen report">
        <style>${REPORT_CSS}</style>
        <header class="book-head no-print">
          <button class="icon-btn" data-act="report-back" aria-label="Back to Progress">⬅️</button>
          <h1>📄 Report</h1>
        </header>
        <div class="rp-btns no-print">
          <button class="pill main" data-act="report-print">🖨️ Print or save as PDF</button>
          <button class="pill" data-act="report-share">📤 Send as a file</button>
        </div>
        ${reportHTML()}
      </div>`;
  }

  async function shareReport() {
    const art = app.querySelector(".rp");
    if (!art) return;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Speech practice report</title>
<style>body{margin:0;background:#f4f4f4}${REPORT_CSS}</style></head><body>${art.outerHTML}</body></html>`;
    const file = new File([html], `speech-practice-report-${dayKey()}.html`, { type: "text/html" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Speech practice report" }); } catch (e) {}
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  // ---------- Grown-ups ----------
  function radioGroup(setting, options, current) {
    return `<div class="seg" role="radiogroup">${options.map(([val, label]) => `
      <label><input type="radio" name="${setting}" data-set="${setting}" value="${esc(val)}"
        ${String(val) === String(current) ? "checked" : ""}>${esc(label)}</label>`).join("")}</div>`;
  }

  function statsHTML() {
    const rows = [];
    for (const [k, snd] of Object.entries(SOUNDS)) {
      for (const lv of levelsOf(k)) {
        let t = 0, g = 0;
        const prefix = `${k}|${lv.id}|`;
        for (const [key, v] of Object.entries(data.stats)) {
          if (key.startsWith(prefix)) { t += v.t; g += v.g; }
        }
        if (t) rows.push(`<tr><td>${esc(snd.label)}</td><td>${esc(lv.name)}</td><td>${t}</td><td>${Math.round((100 * g) / t)}%</td></tr>`);
      }
    }
    const tricky = Object.entries(data.stats)
      .filter(([, v]) => v.t >= 3 && v.g / v.t < 0.5)
      .sort((a, b) => a[1].g / a[1].t - b[1].g / b[1].t)
      .slice(0, 10)
      .map(([key, v]) => {
        const [snd, , word] = key.split("|");
        return `<li><b>${esc(word)}</b> (${esc(snd)}) — ${v.g} great out of ${v.t} tries</li>`;
      });
    const sessions = data.sessions.slice(-10).reverse().map((x) => {
      const day = new Date(x.d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      const names = x.sounds.map((k) => (SOUNDS[k] ? SOUNDS[k].label : k)).join(", ");
      return `<tr><td>${esc(day)}</td><td>${esc(names)}</td><td>${x.mins} of ${x.plan} min${x.early ? " (stopped early)" : ""}</td>
        <td>${x.tries}${S().triesGoal && x.tries >= S().triesGoal ? " 🎯" : ""}</td><td>${x.tries ? Math.round((100 * x.greats) / x.tries) + "%" : "–"}</td></tr>`;
    });
    const builds = data.builds.slice(-10).reverse().map((x) => {
      const day = new Date(x.d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      const kit = KITS.find((k) => k.id === x.kit);
      return `<tr><td>${esc(day)}</td><td>${kit ? kit.e + " " + esc(kit.name) : esc(x.kit)}</td><td>${esc(BUILD_LEVELS[x.level] || x.level)}</td>
        <td>${x.asks} of ${x.parts}${x.early ? " (stopped early)" : ""}</td><td>${x.own}</td></tr>`;
    });
    let days = 0, rounds = 0, weekTries = 0;
    const perDay = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const n = data.days[dayKey(d)] || 0;
      const t = data.tries[dayKey(d)] || 0;
      if (n) { days++; rounds += n; }
      weekTries += t;
      perDay.push(`<span class="tday ${t ? "" : "none"}"><small>${esc(d.toLocaleDateString(undefined, { weekday: "short" }))}</small>${t || "–"}</span>`);
    }
    return `
      <p><b>This week:</b> practised on ${days} of the last 7 days (${rounds} round${rounds === 1 ? "" : "s"}),
         <b>${weekTries} tr${weekTries === 1 ? "y" : "ies"}</b>.
         <b>Stars:</b> ${data.stars}. <b>Stickers:</b> ${collected().length} of ${theme().stickers.length}.</p>
      <div class="field">Tries each day (last 7 days)<div class="tdays">${perDay.join("")}</div></div>
      ${rows.length ? `<table>
        <thead><tr><th>Sound</th><th>Level</th><th>Tries</th><th>Great</th></tr></thead>
        <tbody>${rows.join("")}</tbody></table>` : `<p class="note">No practice recorded yet.</p>`}
      ${tricky.length ? `<h3>Tricky words</h3><ul>${tricky.join("")}</ul>` : ""}
      ${sessions.length ? `<h3>Practice times</h3><table>
        <thead><tr><th>Day</th><th>Sounds</th><th>Time</th><th>Tries</th><th>Great</th></tr></thead>
        <tbody>${sessions.join("")}</tbody></table>` : ""}
      ${builds.length ? `<h3>🔧 Build-it</h3><table>
        <thead><tr><th>Day</th><th>Built</th><th>Level</th><th>Asks</th><th>On his own</th></tr></thead>
        <tbody>${builds.join("")}</tbody></table>
        <p class="note">"On his own" means he asked before the iPad said it for him. When that's most of his asks, try the next level.</p>` : ""}
      ${data.robotTries.length ? `<h3>🤖 Robot practice (with help available), last 4 weeks</h3>
        ${rpTableHTML() || `<p class="note">No robot practice in the last 4 weeks.</p>`}
        <p class="note">"On his own" means he said it before the robot did and without help. These are practice words he can
          pick again and again, so they're kept apart from word checks.</p>` : ""}
      <p class="note">"Tries" counts every Great or Again tap. Skips aren't counted.${S().triesGoal ? ` 🎯 marks a Practice time that reached ${S().triesGoal} tries.` : ""}</p>`;
  }

  // ---------- Grown-ups: My words & grown-up voice sections ----------
  let voicePick = null;   // which sound/level the voice list shows

  function rerenderGrown() {
    if (REMOTE_MODE || screen !== "grown") return;
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  const soundOptions = (selected) => Object.entries(SOUNDS).map(([k, s]) =>
    `<option value="${k}" ${k === selected ? "selected" : ""}>${s.cue} ${esc(s.label)}${S().sounds[k].on ? "" : " (hidden)"}</option>`).join("");

  function myListHTML() {
    if (!data.myWords.length) return `<p class="note">No words added yet.</p>`;
    const rows = Object.keys(SOUNDS).flatMap((k) => myItemsFor(k).map((it) => `
      <li class="wrow">
        <span class="thumb" aria-hidden="true">${picHTML(it)}</span>
        <span class="wtext">${highlightItem(k, it)}<small>${SOUNDS[k].cue} ${esc(SOUNDS[k].label)}${hasVoice(it.w) ? " · 🎙️ your voice" : ""}</small></span>
        <button class="mini" data-act="mw-del" data-id="${esc(it.id)}" aria-label="Remove ${esc(it.w)}">🗑</button>
      </li>`)).join("");
    return `<ul class="wlist">${rows}</ul>`;
  }

  function refreshMyList() {
    const el = document.getElementById("mw-list");
    if (el) el.innerHTML = myListHTML();
  }

  // Every word (and pair word) in one level, once each.
  function voiceTexts(sound, level) {
    const lv = findLevel(sound, level);
    if (!lv) return [];
    const seen = new Set(), out = [];
    const c = SOUNDS[sound].coach;
    if (c && c.model) {
      const key = voiceKey(c.model);
      seen.add(key);
      out.push({ text: c.model, key, pic: c.pic, note: "the sound on its own (used for coaching)" });
    }
    for (const it of lv.items) {
      for (const [text, pic] of [[it.pair, it.pp], [it.w, null]]) {
        if (!text) continue;
        const key = voiceKey(text);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ text, key, pic: pic || picHTML(it) });
      }
    }
    return out;
  }

  function ensureVoicePick() {
    if (!voicePick || !SOUNDS[voicePick.sound]) {
      const k = Object.keys(SOUNDS).find((x) => S().sounds[x].on) || Object.keys(SOUNDS)[0];
      voicePick = { sound: k, level: S().sounds[k].level };
    }
    if (!findLevel(voicePick.sound, voicePick.level)) voicePick.level = S().sounds[voicePick.sound].level;
    return voicePick;
  }

  function voiceListHTML() {
    const vp = ensureVoicePick();
    const texts = voiceTexts(vp.sound, vp.level);
    const done = texts.filter((t) => voices.keys.has(t.key)).length;
    const rows = texts.map((t) => {
      const has = voices.keys.has(t.key);
      const recording = gRec.key === t.key;
      return `<li class="wrow ${has ? "has" : ""}">
        <span class="thumb" aria-hidden="true">${t.pic}</span>
        <span class="wtext">${esc(t.text)}<small>${t.note ? esc(t.note) + " · " : ""}${has ? "✅ recorded" : "iPad voice"}</small></span>
        <button class="mini ${recording ? "recording" : ""}" data-act="vrec" data-key="${esc(t.key)}"
          ${gRec.key && !recording ? "disabled" : ""}>${recording ? "⏹ Stop" : has ? "🎙️ Redo" : "🎙️ Record"}</button>
        <button class="mini" data-act="vplay" data-key="${esc(t.key)}" ${has && !gRec.key ? "" : "disabled"} aria-label="Play your recording of ${esc(t.text)}">▶️</button>
        <button class="mini" data-act="vdel" data-key="${esc(t.key)}" ${has && !gRec.key ? "" : "disabled"} aria-label="Delete your recording of ${esc(t.text)}">🗑</button>
      </li>`;
    }).join("");
    return `<p class="note"><b>${done} of ${texts.length}</b> recorded at this level. ${voices.keys.size} recordings in total.</p>
      <ul class="wlist">${rows}</ul>`;
  }

  function voiceBoxHTML() {
    const vp = ensureVoicePick();
    return `<div class="voice-pick">
        <label class="field">Sound <select data-vp="sound">${soundOptions(vp.sound)}</select></label>
        <label class="field">Level <select data-vp="level">
          ${levelsOf(vp.sound).map((l) => `<option value="${l.id}" ${l.id === vp.level ? "selected" : ""}>${esc(l.name)}</option>`).join("")}
        </select></label>
      </div>
      <div id="voice-list">${voiceListHTML()}</div>`;
  }

  function refreshVoiceList() {
    const el = document.getElementById("voice-list");
    if (el) el.innerHTML = voiceListHTML();
  }
  function refreshVoiceBox() {
    const el = document.getElementById("voice-box");
    if (el) el.innerHTML = voiceBoxHTML();
    refreshMyList();
  }

  // ---------- Grown-ups → Sounds & levels (its own screen, so Grown-ups stays short) ----------
  const GROUPS = window.SOUND_GROUPS || [{ id: "all", name: "Sounds", note: "" }];

  function soundCardHTML(k) {
    const s = SOUNDS[k], st = S();
    const on = st.sounds[k].on;
    return `
      <div class="sound-card ${on ? "on" : "off"}" style="${soundVars(k)}">
        <label class="toggle sound-toggle"><input type="checkbox" data-set="sound-on" data-sound="${k}" ${on ? "checked" : ""}>
          <span class="sc-cue" aria-hidden="true">${s.cue}</span>
          <span class="sc-name">${esc(s.label)}${s.label.length > 2 ? "" : " sound"}<small>${esc(s.cueText)}</small></span>
        </label>
        ${on ? `<label class="field">Level
          <select data-set="sound-level" data-sound="${k}">
            ${levelsOf(k).map((l) => `<option value="${l.id}" ${l.id === st.sounds[k].level ? "selected" : ""}>
              ${esc(l.name)} (${l.items.length})</option>`).join("")}
          </select>
          <span class="note level-hint" id="hint-${k}">e.g. ${esc((findLevel(k, st.sounds[k].level) || {}).hint || "")}</span>
        </label>
        <details><summary>How to coach the ${esc(s.label)} sound</summary><p>${esc(s.tip)}</p></details>` : ""}
      </div>`;
  }

  function renderSounds() {
    const st = S();
    const onCount = Object.keys(SOUNDS).filter((k) => st.sounds[k].on).length;
    const groups = GROUPS.map((g) => {
      const keys = Object.keys(SOUNDS).filter((k) => g.id === "all" || (SOUNDS[k].group || "later") === g.id);
      if (!keys.length) return "";
      return `<section class="panel">
          <h2>${esc(g.name)}</h2>
          ${g.note ? `<p class="note">${esc(g.note)}</p>` : ""}
          <div class="sound-list">${keys.map(soundCardHTML).join("")}</div>
        </section>`;
    }).join("");
    app.innerHTML = `
      <div class="screen grown sounds-screen">
        <header class="book-head">
          <button class="icon-btn" data-act="grown-back" aria-label="Back to Grown-ups">⬅️</button>
          <h1>Sounds &amp; levels</h1>
        </header>
        <section class="panel">
          <p>Tick a sound to put it on his home screen. Only ticked sounds show up for him.
            <b>${onCount}</b> on right now.</p>
          <p class="note">Ask his speech therapist which sounds and levels to work on. The ages below are rough guides only.</p>
        </section>
        ${groups}
      </div>`;
  }

  // Grown-ups: a short main page (video call + 4 big buttons). Everything else sits on its own page or is folded away
  // under ⚙️ More settings, so nobody has to scroll past every setting to find the one they need.
  let gPage = null;              // null (main) | "words" | "voice" | "progress" | "more"
  const gOpen = new Set();       // which folded sections are open (kept when the page redraws)
  const G_TITLES = { words: "⭐ My words", voice: "🎙️ Record my voice", progress: "📊 Progress", more: "⚙️ More settings" };

  function fold(id, title, body) {
    return `<details class="panel fold" data-fold="${id}" ${gOpen.has(id) ? "open" : ""}>
        <summary><h2>${title}</h2></summary>
        <div class="fold-body">${body}</div>
      </details>`;
  }

  // ---------- ⓘ tips on Grown-ups buttons: tap the little ⓘ to see what a button does ----------
  const TIPS = {
    home: "Closes Grown-ups and goes back to his games. Your changes are already saved.",
    "gpage:": "Goes back to the main Grown-ups page.",
    "gpage:words": "Add words from his own life (names, pets, toys) with a picture. They're mixed into his practice.",
    "gpage:voice": "Record yourself saying his practice words. He'll hear your voice instead of the iPad voice.",
    "gpage:progress": "Word checks, his goal from school, practice days and tricky words. Make a report for his parents here.",
    "ck-start": "Starts a short test with no practice first. He names each picture and you mark his sound. The results are saved here.",
    "report-open": "Makes a one-page report of his word checks and practice, to print or send to his parents.",
    "tk-open": "Opens a timer and three buttons. Watch him play or eat away from the app and tap each time he talks.",
    "pr-new": "Picks 5 different words of each sound to keep out of practice. Use it if a word doesn't work, for example he doesn't know the picture.",
    "report-back": "Goes back to the Progress page.",
    "report-print": "Opens the print screen. To get a PDF, choose Save to Files or Save as PDF there.",
    "report-share": "Saves the report as a file you can send by message or email. It opens in any web browser.",
    "gpage:more": "All the other settings: his name, Practice time, Build-it, the robot, sounds, video clips, reports and privacy.",
    "sounds-menu": "Choose which sounds show on his home screen, and how hard each one is.",
    "grown-back": "Goes back to Grown-ups.",
    "call-start": "Turns on this iPad's camera and shows a link and QR code. The other grown-up opens the link to join.",
    "call-share": "Sends the call link by message, email or another app.",
    "call-copy": "Copies the call link so you can paste it into a message.",
    "call-stop": () => call.state === "live" ? "Ends the video call for both of you."
      : "Stops waiting and turns the camera off. The same link works next time.",
    "call-new": "Makes a new call link. The old one stops working, so send the new one to anyone who should join.",
    "mw-add": "Adds this word to his practice, for the sound you picked.",
    "test-voice": "Says a few words in the voice he'll hear: the recorded voice when it's on, otherwise the iPad voice.",
    "stars-export": "Saves all his star clips to the Files app, so you can keep or share them.",
    "stars-delete": "Deletes all his star clips from this iPad. This can't be undone.",
    "tries-export": "Makes one .zip file of his saved tries, to send to your computer for the voice report.",
    "tries-delete": "Deletes all his saved tries from this iPad. This can't be undone.",
    "reset-progress": "Clears his tries, ⭐ Greats and stars. His stickers, word checks and talk counts stay.",
    "reset-stickers": "Empties his sticker book so he can collect them all again.",
    "reset-voices": "Deletes every word you've recorded. He'll hear the iPad voice again.",
  };
  const tipKey = (b) => b.dataset.act + (b.dataset.act === "gpage" ? ":" + (b.dataset.p || "") : "");
  const tipText = (k) => (typeof TIPS[k] === "function" ? TIPS[k]() : TIPS[k]) || "";

  function addTips(root) {
    if (REMOTE_MODE || !root) return;
    root.querySelectorAll("button[data-act]").forEach((b) => {
      const k = tipKey(b);
      if (!TIPS[k]) return;
      b.setAttribute("aria-description", tipText(k));
      if (b.querySelector(".tip-i")) return;
      const i = document.createElement("span");
      i.className = "tip-i";
      i.dataset.tip = k;
      i.textContent = "i";
      i.setAttribute("aria-hidden", "true");
      b.classList.add("has-tip");
      b.appendChild(i);
    });
  }

  function showTip(i) {
    let el = document.getElementById("tip-bubble");
    if (!el) {
      el = document.createElement("div");
      el.id = "tip-bubble";
      el.className = "tip-bubble";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = tipText(i.dataset.tip);
    el.classList.add("show");
    const r = i.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 24);
    el.style.width = w + "px";
    el.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.right - w + 14)) + "px";
    const below = r.bottom + 10;
    el.style.top = below + "px";
    const h = el.offsetHeight;
    if (below + h > window.innerHeight - 12) el.style.top = Math.max(12, r.top - h - 10) + "px";
    clearTimeout(showTip.t);
    showTip.t = setTimeout(hideTip, 8000);
  }
  function hideTip() {
    const el = document.getElementById("tip-bubble");
    if (el) el.classList.remove("show");
  }
  // Tapping ⓘ shows the tip instead of pressing the button. Any other tap (or scrolling) closes it.
  document.addEventListener("click", (e) => {
    const i = e.target.closest && e.target.closest(".tip-i");
    if (i) { e.preventDefault(); e.stopPropagation(); showTip(i); return; }
    hideTip();
  }, true);
  window.addEventListener("scroll", hideTip, { passive: true });

  function renderGrown() {
    const pages = {
      words: grownWordsHTML,
      voice: grownVoiceHTML,
      progress: grownProgressHTML,
      more: grownMoreHTML,
    };
    if (gPage && !pages[gPage]) gPage = null;
    const head = gPage
      ? `<button class="icon-btn" data-act="gpage" data-p="" aria-label="Back to Grown-ups">⬅️</button>
          <h1>${G_TITLES[gPage]}</h1>`
      : `<button class="icon-btn" data-act="home" aria-label="Done">✅</button>
          <h1>Grown-ups</h1>`;
    app.innerHTML = `
      <div class="screen grown">
        <header class="book-head">
          ${head}
        </header>
        ${gPage ? pages[gPage]() : grownMainHTML()}
      </div>`;
  }

  function grownMainHTML() {
    const st = S();
    const onCount = Object.keys(SOUNDS).filter((k) => st.sounds[k].on).length;
    const nWords = data.myWords.length;
    const nVoice = voices.keys.size;
    const tile = (act, p, ico, name, sub) => `
          <button class="g-tile" data-act="${act}"${p ? ` data-p="${p}"` : ""}>
            <span class="g-ico" aria-hidden="true">${ico}</span><b>${name}</b><small>${sub}</small></button>`;
    return `
        <p class="note g-intro">Tap <span class="tip-i demo" aria-hidden="true">i</span> on a button to see what it does.</p>

        <section class="panel call-card" id="call-panel">${callPanelHTML()}</section>

        <div class="g-tiles" id="g-tiles">
          ${tile("gpage", "words", "⭐", "My words", nWords ? `${nWords} word${nWords === 1 ? "" : "s"} from his life` : "Add words from his life")}
          ${tile("gpage", "voice", "🎙️", "Record my voice", nVoice ? `${nVoice} recorded` : "He hears you, not the iPad")}
          ${tile("sounds-menu", "", "🔤", "Sounds &amp; levels", onCount ? `${onCount} on his home screen` : "None on yet")}
          ${tile("gpage", "progress", "📊", "Progress", "How he's doing")}
        </div>

        <button class="pill g-more" data-act="gpage" data-p="more">⚙️ More settings ›</button>

        ${fold("howto", "❓ How to play together", `
          <ol>
            <li>He taps a sound. The iPad says each word slowly (🔊 replays it).</li>
            <li>He taps 🎤 <b>My turn</b> and says the word, then 👂 <b>Hear me</b> plays his voice back.</li>
            <li>You tap ⭐ <b>Great!</b> when he said the highlighted sound right, or 🔁 <b>Again</b> to have another go.
                After ${MAX_TRIES} tries it moves on by itself, so he never gets stuck.</li>
            <li>Every finished round earns a sticker, no matter how it went.</li>
            <li>For a longer session, tap ⏱️ <b>Practice time</b> on the home screen.</li>
            <li>🔧 <b>Build</b> is a game for asking for things.</li>
          </ol>
          <p class="note">Stop while it's still fun. Only judge the highlighted sound,
            not the rest of the word. If he sees a speech therapist, ask which level each sound should be on.
            Practice time, Build-it and the other settings are in ⚙️ More settings.</p>`)}`;
  }

  function grownWordsHTML() {
    const st = S();
    return `
        <section class="panel" id="my-words">
          <p>Add words from his own life: family names, pets, toys, foods, places.</p>
          <div class="add-word">
            <label class="field">Word or short phrase
              <input type="text" id="mw-word" maxlength="40" autocomplete="off" placeholder="e.g. Grandma">
            </label>
            <label class="field">Sound it practises
              <select id="mw-sound">${soundOptions(mwLastSound || ensureVoicePick().sound)}</select>
            </label>
            <div class="field">Picture
              <div class="pic-row">
                <input type="text" id="mw-emoji" class="emoji-in" maxlength="12" autocomplete="off" placeholder="Emoji, e.g. 🐶">
                <span class="or">or</span>
                <label class="photo-btn">📷 Photo<input type="file" id="mw-photo" accept="image/*" class="vh"></label>
                <span id="mw-preview" class="mw-preview"></span>
              </div>
            </div>
            <button class="pill main" data-act="mw-add">➕ Add word</button>
          </div>
          <div id="mw-list">${myListHTML()}</div>
          <label class="toggle"><input type="checkbox" data-set="mixMine" ${st.mixMine ? "checked" : ""}>
            <span>Mix My words into his rounds (about 1 in 3 words)</span></label>
          <p class="note">Each sound with My words also gets a "⭐ My words" level, to practise only those.
            They're saved on this iPad only, never online. Add them in the Home Screen app, not in Safari (they keep separate lists).</p>
        </section>`;
  }

  function grownVoiceHTML() {
    const st = S();
    return `
        <section class="panel">
          <p>Record yourself (or his mom) saying the words, and he'll hear your voice instead of the iPad voice.</p>
          <p class="note">Say each word clearly and a little slowly, and stress the sound he's practising ("rrrabbit", "toaD").
            Recordings are saved on this iPad only.</p>
          <label class="toggle"><input type="checkbox" data-set="useMyVoice" ${st.useMyVoice ? "checked" : ""}>
            <span>Play grown-up recordings when there is one</span></label>
          <div id="voice-box">${voiceBoxHTML()}</div>
        </section>`;
  }

  function grownMoreHTML() {
    const st = S();
    return `
        <p class="note g-intro">Tap a heading to open it. Changes are saved straight away.</p>

        ${fold("him", "👦 His name &amp; stickers", `
          <label class="field">His name (shown on screen)
            <input type="text" data-set="name" value="${esc(st.name)}" maxlength="24" autocomplete="off" placeholder="e.g. Sam">
          </label>
          <div class="field">Sticker collection
            ${radioGroup("theme", Object.entries(THEMES).map(([id, t]) => [id, `${t.mascot} ${t.name}`]), st.theme)}
          </div>`)}

        ${fold("smash", "💥 Word Smash", `
          <p>A different way to play his rounds. He smashes the word into its sounds, blows up his practice sound
            by saying it, then the word goes back together and he says the whole word.</p>
          <label class="toggle"><input type="checkbox" data-set="smash" ${st.smash ? "checked" : ""}>
            <span>Play his rounds as Word Smash</span></label>
          <p class="note">Your ⭐ Great and 🔁 Again buttons, his stars and his progress work the same way.
            Practice time, sentences and word pairs still use the usual cards. Quiet mode makes the booms silent and stops the shaking.</p>`)}

        ${fold("practice", "⏱️ Practice time", `
          <p class="note">A timed session in short blocks, like a speech therapy session. He listens first, then has
            his turn, gets a wiggle break and a sticker, has another turn, then opens a present. If you pick two sounds,
            he does one before the break and one after. Tap ⏸️ at any time to stop the timer.</p>
          <label class="toggle"><input type="checkbox" data-set="sessionBtn" ${st.sessionBtn ? "checked" : ""}>
            <span>Show the ⏱️ Practice time button on his home screen</span></label>
          <div class="field">Length
            ${radioGroup("sessionMins", [[5, "5 min"], [10, "10 min"], [15, "15 min"]], sessionMins())}
            <span class="note" id="plan-note">${esc(planText(sessionMins()))}</span>
          </div>
          <div class="field">Warn him before each change
            ${radioGroup("warnWords", [[0, "No warning"], [1, "1 word"], [2, "2 words"], [3, "3 words"]], st.warnWords)}
            <span class="note">When the time is up, he finishes a few more words first and hears "Two more, then break time!".
              The top bar shows them as dots: ● ● 🎈. Changes he can see coming are easier.</span>
          </div>
          <div class="field">Tries goal for each Practice time
            ${radioGroup("triesGoal", [[0, "No goal"], [50, "50"], [75, "75"], [100, "100"]], st.triesGoal)}
            <span class="note">The count shows next to "Grown-up" during Practice time and in Progress. Research sessions
              often aim for about 100 tries, but ask his speech therapist what suits him.</span>
          </div>
          <p class="note">Ask his speech therapist how long home practice should be. Short, regular practice usually works best.</p>`)}

        ${fold("build", "🔧 Build-it", `
          <p class="note">A game for asking. He picks something to build (robot, rocket, train, fire truck, bathroom, cake),
            then taps a part he wants. He gets it by asking for it: you tap ✅ <b>He asked!</b> Any real try at his level counts,
            and the iPad says it back ("Here's the wheel!"). It's about asking, not perfect speech.</p>
          <label class="toggle"><input type="checkbox" data-set="buildBtn" ${st.buildBtn ? "checked" : ""}>
            <span>Show the 🔧 Build button on his home screen</span></label>
          <div class="field">How he asks
            ${radioGroup("buildLevel", [["word", "“wheel”"], ["want", "“want wheel”"], ["iwant", "“I want the wheel”"],
              ["please", "“Can I have the wheel, please?”"]], st.buildLevel)}
            <span class="note">Choose one step longer than he usually says now. Move up when he asks this way easily.</span>
          </div>
          <div class="field">Helping him
            ${radioGroup("buildModel", [["first", "Say it for him straight away"], ["wait", "Wait 5 seconds first"]], st.buildModel)}
            <span class="note">Waiting gives him a chance to ask on his own: look at him and wait expectantly.
              Use "straight away" while the game is new, and "wait" once he knows it.</span>
          </div>
          <p class="note">Try it at home too: keep a snack or a toy piece in your hand until he asks for it, then give it straight away.</p>`)}

        ${fold("robot", "🤖 Robot buddy", `
          <p class="note">A friendly robot in the corner of the card. Every word charges its core (tries count, not just ⭐),
            and ⭐ Great makes it say a short line full of sounds he's practising ("Let's go!", "Ten out of ten!").
            When the core is full he picks what it does: 💥 Pop (its parts spring off and snap back), 🚀 Fly or 💃 Dance.
            It never breaks for good or gets taken away. Say its line with it, then pause and give him a turn.</p>
          <label class="toggle"><input type="checkbox" data-set="robot" ${st.robot ? "checked" : ""}>
            <span>Show the robot</span></label>
          <label class="toggle"><input type="checkbox" data-set="robotPop" ${st.robotPop ? "checked" : ""}>
            <span>Offer 💥 <b>Pop</b> as one of the choices</span></label>
          <p class="note">What he's picked so far: 💥 Pop ${data.robotPicks.pop || 0} · 🚀 Fly ${data.robotPicks.fly || 0} ·
            💃 Dance ${data.robotPicks.dance || 0}. If he nearly always picks Pop, the big moment is what he likes; if it's
            spread out, it's having the choice.</p>`)}

        ${fold("rpanel", "🤖 Robot control panel", `
          <p class="note">A game of big picture buttons that make a robot move: Jump, Shake, Fly, Roll… Each button is a word with
            one of his sounds. He taps a button, the robot says the word, he says it, and you tap ⭐ <b>Great</b>: the robot does it
            straight away. 🔁 <b>Again</b> makes the robot help (the word slowly, then the sound on its own). After 3 tries it moves
            anyway, so he's never stuck. There's a tab for each sound that's turned on in Sounds &amp; levels.</p>
          <label class="toggle"><input type="checkbox" data-set="rpBtn" ${st.rpBtn ? "checked" : ""}>
            <span>Show the 🤖 Robot button on his home screen</span></label>
          <div class="field">Moves in each game
            ${radioGroup("rpN", [[10, "10"], [20, "20"], [30, "30"]], st.rpN)}
            <span class="note">A battery fills with each word. With 3 left the robot says "3 more!". At the end he picks a big finish,
              the robot goes to sleep and he gets a sticker.</span>
          </div>
          <div class="field">How the robot helps
            ${radioGroup("rpModel", [["first", "Says the word first"], ["wait", "Waits 3 seconds, then says it"]], st.rpModel)}
            <span class="note">Start with "Says the word first". Once he knows the game, try waiting: it shows which words he can say
              on his own. 🔊 <b>Say it</b> is always there.</span>
          </div>
          <label class="toggle"><input type="checkbox" data-set="rpPhrases" ${st.rpPhrases ? "checked" : ""}>
            <span>Show the 💬 Phrases tab ("Fall down", "Robot, roll!")</span></label>
          <label class="toggle"><input type="checkbox" data-set="rpRest" ${st.rpRest ? "checked" : ""}>
            <span>Let a button rest 💤 after 3 goes, so he tries more words</span></label>
          <p class="note">Only judge his sound in the coloured letters, not the whole word. Progress shows these words on their own,
            apart from word checks. In 🤫 Quiet mode the robot makes no sounds and its moves are small and slow.</p>`)}

        ${fold("game", "🎮 Words &amp; listening", `
          <div class="field">Words per round
            ${radioGroup("perRound", [[3, "3"], [5, "5"], [8, "8"]], st.perRound)}
          </div>
          <div class="field">Talking speed
            ${radioGroup("rate", [[0.6, "Slow"], [0.75, "Medium"], [0.95, "Normal"]], st.rate)}
          </div>
          <label class="toggle"><input type="checkbox" data-set="recVoice" ${st.recVoice ? "checked" : ""}>
            <span>Use the recorded voice for his words and the robot (clearer than the iPad voice)</span></label>
          <p class="note">The recorded voice needs the internet the first time each word plays, then works offline.
            His own words and a few other lines still use the iPad voice. The talking speed changes only the iPad voice,
            except Slow, which also picks the slow recordings.</p>
          <button class="pill" data-act="test-voice" style="align-self:flex-start">🔊 Test the voice</button>
          <label class="toggle"><input type="checkbox" data-set="autoSay" ${st.autoSay ? "checked" : ""}>
            <span>Say each word out loud when it appears</span></label>
          <label class="toggle"><input type="checkbox" data-set="mic" ${st.mic ? "checked" : ""}>
            <span>Record him (the 🎤 My turn and 👂 Hear me buttons)</span></label>
          <label class="toggle"><input type="checkbox" data-set="handsFree" ${st.handsFree ? "checked" : ""}>
            <span>Hands-free: after the word is said, listen for him by itself (no need to tap My turn).
            It stops when he goes quiet, or after 6 seconds if he says nothing.</span></label>
          <label class="toggle"><input type="checkbox" data-set="autoHear" ${st.autoHear ? "checked" : ""}>
            <span>Play his voice back by itself after each try. Turn off for quicker tries (👂 Hear me still works).</span></label>
          <label class="toggle"><input type="checkbox" data-set="kidStop" ${st.kidStop ? "checked" : ""}>
            <span>Show his own ✋ <b>Break</b> and 👋 <b>All done</b> buttons on the card. Either one pauses so you can choose
            what to do. Honour them: it teaches him that asking works.</span></label>
          <label class="toggle"><input type="checkbox" data-set="voiceMeter" ${st.voiceMeter ? "checked" : ""}>
            <span>Show a loudness meter while he talks (helps him use a big voice, not a whisper)</span></label>
          <div class="field">How loud he needs to be
            ${radioGroup("voiceLevel", [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]], st.voiceLevel)}
            <span class="note">If the meter never fills when he talks normally, choose Easy.</span>
          </div>`)}

        ${fold("sound", "🔔 Sound effects &amp; quiet mode", `
          <label class="toggle"><input type="checkbox" data-set="quiet" ${st.quiet ? "checked" : ""}>
            <span>🤫 <b>Quiet mode</b>: no sound effects, no bouncing or pulsing, and a softer voice.
            Also on the pause screen, for when it gets too much.</span></label>
          <label class="toggle"><input type="checkbox" data-set="sfx" ${st.sfx ? "checked" : ""}>
            <span>Sound effects (chimes, flush, animal and vehicle sounds)</span></label>
          <div class="field">Sound effects volume
            ${radioGroup("fxVol", [[0.35, "Soft"], [0.65, "Medium"], [1, "Full"]], st.fxVol)}
          </div>
          <div class="field">Play a sound when you tap ⭐ Great
            ${radioGroup("greatFx", [["every", "Every time"], ["third", "Every 3rd time"], ["none", "Only for the present"]], st.greatFx)}
          </div>
          <label class="toggle"><input type="checkbox" data-set="realSounds" ${st.realSounds ? "checked" : ""}>
            <span>Real recorded sounds: stickers moo, whistle and beep when he finds them or taps them in his book.
            Turn off if any are too much for him.</span></label>
          <details class="sfx-test"><summary>🔊 Test the sound effects</summary>
            <p class="note">Tap to hear each one. These play even when the switches above are off.</p>
            <div class="sfx-grid">${Object.entries(SFX).map(([k, label]) =>
              `<button class="pill" data-act="sfx-test" data-k="${k}">${esc(label)}</button>`).join("")}</div>
          </details>`)}

        ${fold("stars", "🎬 Star clips", `
          <p class="note">Records video while he says each word, and keeps the ones you mark ⭐ Great. He can watch them in
            📖 Sticker book → 🎬 My best sounds, and the next time a word comes up he can watch himself say it first.
            Seeing himself get it right is a strong prompt (video self-modelling). Kept on this iPad only, never online and
            never in the Voice report. For his progress history it keeps his <b>first ever ⭐</b> of each word, plus the newest 2. Clips are small
            (they start when he starts talking), and the oldest non-first clips are removed if they pass 150 MB.</p>
          <label class="toggle"><input type="checkbox" data-set="starClips" ${st.starClips ? "checked" : ""}>
            <span>Record video of his tries and keep the ⭐ Great ones (the camera is on during his turn)</span></label>
          <div class="field">Show his ⭐ clip of a word
            ${radioGroup("starPrompt", [["button", "With a 🎬 Watch me button"], ["auto", "Instead of the iPad voice"], ["off", "Never"]], st.starPrompt)}
            <span class="note">"Instead of the iPad voice" plays his ⭐ clip of the word, then listens for his turn. Words without a clip use the iPad voice.</span>
          </div>
          <p class="note" id="stars-saved">${starCountText()}</p>
          <div class="actions" style="justify-content:flex-start">
            <button class="pill" data-act="stars-export">📤 Save all to Files</button>
            <button class="pill danger" data-act="stars-delete">🗑 Delete all clips</button>
          </div>`)}

        ${fold("report", "🎙️ Voice report", `
          <p class="note">Keep his tries so a report tool on your computer can listen to them and write a report on how he did.
            Each try is saved on this iPad with only the word he was practising, the sound and level, your ⭐ or 🔁 and the day.
            No name and no device details, and <b>My words are never saved</b> (they can include family names).
            In Build-it, it also records him while he asks. Ask his parents first: it's his voice.</p>
          <label class="toggle"><input type="checkbox" data-set="saveTries" ${st.saveTries ? "checked" : ""}>
            <span>Save his tries for a voice report</span></label>
          <p class="note" id="tries-saved">Counting saved tries…</p>
          <div class="actions" style="justify-content:flex-start">
            <button class="pill" data-act="tries-export">📤 Export for report</button>
            <button class="pill danger" data-act="tries-delete">🗑 Delete saved tries</button>
          </div>
          <p class="note">Export makes one .zip file and opens the Share menu. Get it to the <b>inbox</b> folder
            inside <b>Super Sounds Reports</b> on your computer (USB cable, or a cloud drive folder that syncs to the computer),
            then run <b>/speech-report</b> in Claude there. Delete the tries here once the report is made.</p>`)}

        ${fold("privacy", "🔒 Privacy &amp; reset", `
          <p class="note">Everything stays on this iPad. His own recordings are not saved: each one is deleted as
            soon as he moves to the next word, unless you turn on 🎙️ Voice report or 🎬 Star clips. Then they stay on this iPad until you
            export or delete them. 📹 Video calls are live only and never recorded. Grown-up recordings and My words photos are kept on this iPad until
            you delete them (deleting the app from the Home Screen erases them too). No accounts, ads or tracking.</p>
          <div class="actions" style="justify-content:flex-start">
            <button class="pill danger" data-act="reset-progress">🗑 Clear progress &amp; stars</button>
            <button class="pill danger" data-act="reset-stickers">🗑 Clear his sticker book</button>
            <button class="pill danger" data-act="reset-voices">🗑 Delete all grown-up recordings</button>
          </div>`)}`;
  }

  function applySetting(el) {
    const st = S();
    const key = el.dataset.set;
    switch (key) {
      case "name": st.name = el.value.slice(0, 24); break;
      case "theme": st.theme = el.value; break;
      case "perRound": st.perRound = Number(el.value); break;
      case "rate": st.rate = Number(el.value); break;
      case "autoSay": case "mic": case "sfx": case "voiceMeter": case "useMyVoice": case "recVoice": case "mixMine": case "handsFree": case "realSounds":
      case "kidStop": case "autoHear": case "buildBtn": case "saveTries": case "starClips": case "robot": case "robotPop": case "smash":
      case "rpBtn": case "rpPhrases": case "rpRest":
        st[key] = el.checked; break;
      case "quiet": st.quiet = el.checked; applyQuiet(); break;
      case "callRing": st.callRing = el.checked; setTimeout(ringSync, 0); break;
      case "warnWords": case "triesGoal": case "fxVol": case "rpN": st[key] = Number(el.value); break;
      case "greatFx": st.greatFx = el.value; break;
      case "buildLevel": case "buildModel": case "starPrompt": case "rpModel": st[key] = el.value; break;
      case "voiceLevel": st.voiceLevel = el.value; break;
      case "sessionMins": {
        st.sessionMins = Number(el.value);
        const n = document.getElementById("plan-note");
        if (n) n.textContent = planText(sessionMins());
        break;
      }
      case "sessionBtn": st.sessionBtn = el.checked; break;
      case "goalPct": case "goalRow": case "checkN": st[key] = Number(el.value); save(); rerenderGrown(); return;
      case "goalHelp": st.goalHelp = el.checked; save(); rerenderGrown(); return;
      case "probe": st.probe = el.checked; save(); rerenderGrown(); return;
      case "talkMins": st.talkMins = Number(el.value); save(); rerenderGrown(); return;
      case "goal-sound": {
        const k = el.dataset.sound;
        st.goalSounds = st.goalSounds.filter((x) => x !== k);
        if (el.checked) st.goalSounds.push(k);
        ckPicks = null;
        save(); rerenderGrown(); return;
      }
      case "sound-on":
        st.sounds[el.dataset.sound].on = el.checked;
        if (screen === "sounds") { save(); const y = window.scrollY; render(); window.scrollTo(0, y); return; }
        break;
      case "sound-level": {
        st.sounds[el.dataset.sound].level = el.value;
        const hint = document.getElementById("hint-" + el.dataset.sound);
        const lv = findLevel(el.dataset.sound, el.value);
        if (hint && lv) hint.textContent = "e.g. " + lv.hint;
        break;
      }
    }
    save();
  }

  // =================================================================
  //  Events
  // =================================================================
  const actions = {
    start: (b) => startRound(b.dataset.sound),
    home: () => show("home"),
    "sounds-menu": () => show("sounds"),
    "s-open": () => openSessionPick(),
    "s-pick": (b) => togglePick(b.dataset.sound),
    "s-start": () => startSession(),
    "s-pause": () => pauseAny("pause"),
    "s-resume": () => resumeAny(),
    "s-finish": () => finishAny(),
    "kid-break": () => pauseAny("break"),
    "bot-pick": (b) => botPick(b.dataset.k),
    "b-open": () => openBuildPick(),
    "b-kit": (b) => startBuild(b.dataset.kit),
    "b-part": (b) => pickPart(Number(b.dataset.i)),
    "b-give": () => givePart(),
    "b-say": () => modelPart(),
    "b-gift": () => finishBuild(),
    "rp-open": () => openRobot(),
    "rp-tab": (b) => {
      if (!rp || rp.busy || rp.end || rp.paused || !RP_TABS.some((t) => t.id === b.dataset.t)) return;
      clearTimeout(rp.timer);
      rp.tok++;
      stopSpeaking();
      rp.tab = S().rpTab = b.dataset.t;
      rp.sel = -1;
      rp.cues = 0;
      rp.mf = false;
      save();
      rpUpdate();
    },
    "rp-pick": (b) => rpPick(Number(b.dataset.i)),
    "rp-great": () => rpGreat(),
    "rp-again": () => rpAgain(),
    "rp-skip": () => rpSkip(),
    "rp-say": () => { if (rp && rp.sel >= 0 && !rp.busy && !rp.paused) rpModel(); },
    "tries-export": () => exportTries(),
    "call-start": () => startWaiting(),
    "star-play": () => {
      const item = round && currentItem(), s = item && starFor(round.sound, item);
      if (!s) return;
      resetRecording(); updateKidRow();
      round.sayTok++;
      playStar(s, () => { if (round && screen === "play") maybeListen(); });
    },
    stars: () => show("stars"),
    "star-view": (b) => openStarView(b.dataset.id),
    "star-close": () => closeStarView(),
    "stars-export": () => exportStars(),
    "stars-delete": async () => {
      if (!data.starClips.length) { toast("No star clips."); return; }
      if (confirm(`Delete all ${data.starClips.length} star clips from this iPad? This can't be undone.`)) {
        try { await idbClear("stars"); } catch (e) {}
        data.starClips = [];
        save();
        rerenderGrown();
        toast("Star clips deleted.");
      }
    },
    "call-stop": () => endCall(),
    "call-share": () => shareCallLink(),
    "call-copy": () => copyCallLink(),
    "call-new": () => {
      if (call.state !== "off" && call.state !== "ready") return;
      if (confirm("Make a new call link? The old link will stop working.")) {
        endCall(true); data.call = null; callIds(); rerenderGrown(); toast("New call link made."); ringSync();
      }
    },
    "tries-delete": async () => {
      let n = 0;
      try { n = (await idbKeys("tries")).length; } catch (e) {}
      if (!n) { toast("No saved tries."); return; }
      if (confirm(`Delete all ${n} saved tries from this iPad? Export them first if you want a report. This can't be undone.`)) {
        try { await idbClear("tries"); } catch (e) {}
        savedFull = false;
        refreshTriesCount();
        toast("Saved tries deleted.");
      }
    },
    "kid-done": () => pauseAny("done"),
    quiet: () => {
      S().quiet = !S().quiet;
      save();
      applyQuiet();
      app.querySelectorAll('[data-act="quiet"]').forEach((b) => { b.outerHTML = quietBtnHTML(); });
    },
    "warm-again": () => { if (session) { session.tok++; warmSay(); } },
    "warm-next": () => warmNext(),
    "block-skip": () => { if (session) { session.tok++; stopSpeaking(); nextBlock(); } },
    "brk-open": () => openBreakGift(),
    "brk-go": () => { if (session && screen === "brk") nextBlock(); },
    "grown-back": () => show("grown"),
    "ck-pick": (b) => {
      const k = b.dataset.sound, p = ckPicked();
      ckPicks = p.includes(k) ? p.filter((x) => x !== k) : p.concat(k);
      rerenderGrown();
    },
    "ck-start": () => startCheck(),
    "ck-mark": (b) => ckMark(b.dataset.m),
    "ck-say": () => {
      if (!check || check.done) return;
      const x = check.items[check.idx];
      check.said = true;
      const n = app.querySelector(".ck-note");
      if (n) n.innerHTML = "You played the word for him, so if he gets it now, tap <b>Right with help</b>.";
      speak([{ text: x.item.w, say: x.item.say }]);
    },
    "ck-stop": () => {
      if (!check || (check.marks.length && !confirm("Stop the word check? Nothing from it will be saved."))) return;
      show("grown");
    },
    "ck-gift": () => {
      reward = giveSticker();
      reward.check = true;
      save();
      show("reward");
      chime("big");
    },
    "report-open": () => show("report"),
    "pr-new": () => {
      if (!confirm("Pick different words to keep out of practice? Word checks so far used the old words, so the 🧪 results won't compare as well.")) return;
      data.probe = {};
      save();
      rerenderGrown();
    },
    "tk-open": () => openTalk(),
    "tk-where": (b) => { if (talk && !talk.started) { talk.where = b.dataset.w; render(); } },
    "tk-go": () => talkGo(),
    "tk-add": (b) => talkAdd(b.dataset.k),
    "tk-undo": () => talkUndo(),
    "tk-end": () => talkFinish(false),
    "tk-cancel": () => {
      if (talk && talk.log.length && !talk.done && !confirm("Stop the talk count? Nothing from it will be saved.")) return;
      show("grown");
    },
    "tk-back": () => show("grown"),
    "report-back": () => show("grown"),
    "report-print": () => { try { window.print(); } catch (e) { toast("Printing isn't available here. Try 📤 Send as a file."); } },
    "report-share": () => shareReport(),
    gpage: (b) => {
      stopGrownRecord(); stopSpeaking(); clearPendingPhoto();
      gPage = b.dataset.p || null;
      render();
      window.scrollTo(0, 0);
    },
    book: () => show("book"),
    listen: () => { player.pause(); if (screen === "smash") smListen(); else sayCurrent(); },
    "coach-say": () => { player.pause(); sayModel(); },
    mirror: () => toggleMirror(),
    record: () => (rec.state === "recording" ? stopRecording()
      : rec.state === "listening" ? switchToManual() : startRecording()),
    hear: () => playBack(),
    great: () => (screen === "smash" ? smGreat() : onGreat()),
    again: () => (screen === "smash" ? smAgain() : onAgain()),
    skip: () => (screen === "smash" ? smSkip() : onSkip()),
    "sm-smash": () => smSmash(),
    "sm-listen": () => smListen(),
    open: openGift,
    "again-round": () => startRound(round.sound),
    "test-voice": () => speak([{ text: "Hi! Let's practise." }, { text: "boat" }, { text: "lion" }, { text: "fish" }]),
    "sfx-test": (b) => playSfx(b.dataset.k, true),
    "sticker-sound": (b) => {
      playSfx(stickerSfx(b.dataset.e));
      b.classList.remove("wiggle");
      void b.offsetWidth;
      b.classList.add("wiggle");
    },
    "reset-progress": () => {
      if (confirm("Reset all progress and stars? Stickers, word checks and talk counts are kept.")) {
        data.stats = {}; data.days = {}; data.daily = {}; data.stars = 0; data.robotTries = []; data.robotGames = [];
        save(); render(); toast("Progress reset.");
      }
    },
    "mw-add": () => addMyWord(),
    "mw-del": (b) => deleteMyWord(b.dataset.id),
    "mw-clear-photo": () => clearPendingPhoto(),
    vrec: (b) => (gRec.key ? stopGrownRecord() : startGrownRecord(b.dataset.key)),
    vplay: (b) => previewVoice(b.dataset.key),
    vdel: (b) => deleteVoice(b.dataset.key),
    "reset-voices": () => {
      if (confirm("Delete every grown-up recording on this iPad? This can't be undone.")) {
        stopSpeaking();
        idbClear("audio").catch(() => {});
        voices.keys.clear();
        voices.buffers.clear();
        refreshVoiceBox();
        toast("Grown-up recordings deleted.");
      }
    },
    "reset-stickers": () => {
      if (confirm("Remove all collected stickers?")) {
        data.stickers = {}; save(); render(); toast("Stickers reset.");
      }
    },
  };

  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const fn = actions[b.dataset.act];
    if (fn) fn(b);
  });

  app.addEventListener("change", (e) => {
    if (e.target.id === "mw-photo") { onPhotoPicked(e.target); return; }
    const vp = e.target.closest("[data-vp]");
    if (vp) {
      const p = ensureVoicePick();
      if (vp.dataset.vp === "sound") { p.sound = vp.value; p.level = S().sounds[vp.value].level; }
      else p.level = vp.value;
      refreshVoiceBox();
      return;
    }
    const el = e.target.closest("[data-set]");
    if (el) applySetting(el);
  });
  app.addEventListener("input", (e) => {
    const el = e.target.closest('[data-set="name"]');
    if (el) applySetting(el);
  });

  // Press-and-hold for the Grown-ups area (keeps little fingers out).
  let holdTimer = null, holdBtn = null;
  function endHold() {
    clearTimeout(holdTimer);
    if (holdBtn) holdBtn.classList.remove("holding");
    holdBtn = null;
  }
  app.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-hold]");
    if (!b) return;
    e.preventDefault();
    holdBtn = b;
    b.classList.add("holding");
    holdTimer = setTimeout(() => { const t = b.dataset.hold; endHold(); show(t); }, HOLD_MS);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) =>
    app.addEventListener(ev, (e) => { if (holdBtn && (ev !== "pointerleave" || e.target === holdBtn)) endHold(); }, true));
  app.addEventListener("click", (e) => {
    if (e.target.closest("[data-hold]")) toast("Grown-ups: press and hold for 2 seconds.");
  });
  app.addEventListener("contextmenu", (e) => { if (e.target.closest("[data-hold]")) e.preventDefault(); });
  app.addEventListener("pointerdown", (e) => { if (screen === "smash" && e.target.closest("#swall")) smSmash(); });
  // "toggle" doesn't bubble, so listen in the capture phase.
  app.addEventListener("toggle", (e) => {
    const d = e.target;
    if (d && d.dataset && d.dataset.fold) { if (d.open) gOpen.add(d.dataset.fold); else gOpen.delete(d.dataset.fold); }
  }, true);

  // Stop the mic and voice if the app goes to the background.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (inSession()) { pauseKind = "pause"; pauseSession(); }
      if (screen === "build" && build && !build.paused && !build.done) pauseAny("pause");
      if (screen === "robot" && rp && !rp.paused && !rp.end) pauseAny("pause");
      stopSpeaking();
      if (rec.state === "listening") { resetRecording(); updateKidRow(); }
      else if (rec.state === "recording") stopRecording();
      stopGrownRecord();
      stopMirror();
    }
  });

  // =================================================================
  //  Start
  // =================================================================
  makeCallInset();
  if (REMOTE_MODE) startRemote();
  else {
    makeRingBox();
    applyQuiet(); render();
    ringSync();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) ringSync(); });
    window.addEventListener("online", () => ringSync());
  }

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
