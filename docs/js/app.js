// Christmas Bible Survey Showdown: TV / HOST SCREEN
// The TV is a 1600x900 broadcast stage scaled to fit. Phones join by QR:
// players get team buzzers, the host gets a private answer remote.
import { SURVEY_BANK, FAST_MONEY_BANK, CHALLENGE_BANK, CAROLS, EMOJI_PUZZLES, FACT_FICTION, WHO_AM_I, VERSES, ORDER_SETS, ODD_ONE_OUT, ZOOM_PICS, shuffle } from "./data.js?v=28";
import { audio } from "./audio.js?v=28";
import { startSnow, confetti, confettiRain, countUp } from "./fx.js?v=28";
import { Room, joinUrl } from "./net.js?v=28";
import { matchAnswer, answerScore, coverage } from "./match.js?v=28";
import { dragSort } from "./dragsort.js?v=28";

/* ================= state ================= */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem("css-" + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("css-" + k, JSON.stringify(v)); } catch {} }
};
const S = {
  teams: store.get("teams2", [{ name: "Bethlehem" }, { name: "Nazareth" }]),
  settings: Object.assign({ rounds: 5, mix: "Mixed", timer: 0, sfx: true, music: true, play: "phones", level: "mixed" }, store.get("settings2", {}))
};
const save = () => { store.set("teams2", S.teams); store.set("settings2", S.settings); };
audio.setSfx(S.settings.sfx); audio.setMusic(S.settings.music);
const STRIKES = 3;

const stage = document.getElementById("scene-root");      // screens draw here
const stageBox = document.getElementById("stage");       // the scaled 16:9 frame (shake target)
const cardLayer = document.getElementById("card-layer");  // broadcast cards live above, untouched by redraws
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tName = t => S.teams[t]?.name?.trim() || (t ? "Team 2" : "Team 1");
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ================= 16:9 stage scaling ================= */
function fit() {
  // an on-screen keyboard makes the page shorter but not narrower: keep the layout still while someone types
  if (document.activeElement?.tagName === "INPUT" && innerWidth === fit.w && innerHeight < fit.h) return;
  const W = fit.w = innerWidth, H = fit.h = innerHeight, root = document.documentElement.style;
  // upright screens get their own tall game area (at least 1350 high); everything else is the 1600x900 board
  const portrait = H > W * 1.05, gw = portrait ? Math.max(760, 1350 * W / H) : 1600;
  const s = portrait ? W / gw : Math.min(W / 1600, H / 900), gh = portrait ? H / s : 900;
  root.setProperty("--s", s);
  root.setProperty("--gw", gw + "px");
  root.setProperty("--gwn", gw);
  root.setProperty("--gh", gh + "px");
  root.setProperty("--tap", Math.ceil(44.5 / s) + "px");                        // a comfortable finger target, in stage units
  // the stage fills the whole window (lights, sparkles and cards reach every edge on any screen shape)
  root.setProperty("--sw", Math.ceil(W / s) + "px");
  root.setProperty("--sh", Math.ceil(H / s) + "px");
  root.setProperty("--ex", Math.max(0, (W / s - gw) / 2) + "px");               // extra room left/right of the game area
  root.setProperty("--ey", Math.max(0, (H / s - gh) / 2) + "px");               // extra room above/below
  document.body.classList.toggle("portrait", portrait);
  document.body.classList.toggle("short", portrait && gh < 1480);
  document.body.classList.toggle("small-wide", !portrait && s < 0.62);
}
/* folding/unfolding a phone (iPhone Duo, Galaxy Fold) or rotating it: iOS can report the old size for a
   moment, so fit again once the new size has settled */
let refit = 0;
const settle = () => { fit(); clearTimeout(refit); refit = setTimeout(fit, 400); };
addEventListener("resize", settle); addEventListener("orientationchange", settle); window.screen.orientation?.addEventListener?.("change", settle); fit();
addEventListener("focusout", () => setTimeout(fit, 250));

/* ================= icons ================= */
const I = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7 7 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="ln" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="ln" d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M3 5.5C5.5 4 8.5 4 11.2 5.6V20c-2.7-1.6-5.7-1.6-8.2-.1zM12.8 5.6C15.5 4 18.5 4 21 5.5v14.4c-2.5-1.5-5.5-1.5-8.2.1z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle class="ln" cx="12" cy="12" r="9.5"/><path class="ln" d="M12 11v6"/><circle cx="12" cy="7.5" r="1.3"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path class="ln" d="M13.5 6.5l4 4"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect class="ln" x="6.5" y="2.5" width="11" height="19" rx="2.5"/><circle cx="12" cy="18" r="1.1"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4.2"/><path class="ln" d="M12 12h9M18 12v3.5M15.5 12v2.5"/></svg>',
  crown: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path class="ln" d="M6 6l12 12M18 6L6 18"/></svg>',
  smile: '<svg viewBox="0 0 24 24"><circle class="ln" cx="12" cy="12" r="9.5"/><circle cx="8.7" cy="9.6" r="1.5"/><circle cx="15.3" cy="9.6" r="1.5"/><path class="ln" d="M7.6 14.2a5 5 0 0 0 8.8 0"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle class="ln" cx="10.5" cy="10.5" r="6.5"/><path class="ln" d="M15.5 15.5l5 5"/></svg>',
  ask: '<svg viewBox="0 0 24 24"><circle class="ln" cx="12" cy="12" r="9.5"/><path class="ln" d="M9.3 9.3a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2.9-1.2 1.8v.6"/><circle cx="12" cy="17.3" r="1.3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><circle class="ln" cx="12" cy="12" r="9.5"/><path class="ln" d="M7.5 12.5l3 3 6-6.5"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path class="ln" d="M10 6h10M10 12h10M10 18h10"/><circle cx="5" cy="6" r="1.7"/><circle cx="5" cy="12" r="1.7"/><circle cx="5" cy="18" r="1.7"/></svg>',
  odd: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="7" r="3.5"/><circle cx="17.5" cy="7" r="3.5"/><circle cx="6.5" cy="17.5" r="3.5"/><rect x="14" y="14" width="7" height="7" rx="1.2"/></svg>',
  scroll: '<svg viewBox="0 0 24 24"><path d="M6 3.5h11a2.5 2.5 0 0 1 2.5 2.5v13A2.5 2.5 0 0 1 17 21.5H8.5A2.5 2.5 0 0 1 6 19z"/><path class="ln" d="M9.5 8h7M9.5 12h7M9.5 16h4" style="stroke:#0b1a3a"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 17.5V6l11-2v11.5"/><circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path class="ln" d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7"/></svg>'
};
const icon = (n, c = "") => `<i class="ico ${c}">${I[n]}</i>`;

/* ================= router + history (back button stays in the game) ================= */
const screens = {};
let screen = null, freshScene = false;
function go(name, arg, { push = true } = {}) {
  resetClock();
  if (name === "home" || name === "lobby") GN = null;
  if (screen === "carol" && name !== "carol") { C?.clip?.stop(); clearInterval(C?._tick); }
  if (screen === "emoji" && name !== "emoji") clearInterval(E?._iv);
  if (screen === "quiz" && name !== "quiz") clearInterval(Q?._iv);
  if (screen === "order" && name !== "order") clearInterval(O?._iv);
  if (screen === "lobby" && name !== "lobby") { clearTimeout(lobbyVo1); clearTimeout(lobbyVo2); audio.hush(); }
  freshScene = true;
  screen = name;
  document.body.dataset.screen = name;
  screens[name].enter?.(arg);
  render();
  if (push) history.pushState({ screen: name }, "");
}
function render() {
  screens[screen].render();
  // entrance animations play once per screen/round, never on ordinary updates
  if (freshScene) { stage.querySelector(".scene")?.classList.add("enter"); freshScene = false; }
  saveGame();
  syncPhones();
}
const IN_GAME = ["survey", "fast", "arcade", "carol", "emoji", "quiz", "order"];

/* ================= surviving a refresh =================
   The running game is copied into this tab's storage on every redraw. If the page reloads, the room
   reopens with the same code (phones rejoin by themselves) and the host is offered "Continue the game".
   A round that was under way restarts; finished rounds and scores are kept. */
let savedGame = null;                        // what was found after a reload, until the host decides
const GAME_KEY = "css-game", GAME_MAX_AGE = 3 * 3600e3;
const plain = o => JSON.parse(JSON.stringify(o ?? null, (k, v) => k.startsWith("_") || k === "clip" || v instanceof Set ? undefined : v));
function saveGame() {
  if (savedGame || screen === "cover") return;                     // still deciding / not in the game yet
  try {
    if (screen === "results" && GN) return sessionStorage.setItem(GAME_KEY, JSON.stringify({ at: Date.now(), screen, GN: plain(GN), data: plain(R) }));
    if (!IN_GAME.includes(screen)) return sessionStorage.removeItem(GAME_KEY);
    const data = { survey: () => G, fast: () => F, arcade: () => A, carol: () => C, emoji: () => E, quiz: () => Q, order: () => O }[screen]();
    sessionStorage.setItem(GAME_KEY, JSON.stringify({ at: Date.now(), screen, GN: plain(GN), data: plain(data) }));
  } catch {}
}
function loadGame() {
  try {
    const v = JSON.parse(sessionStorage.getItem(GAME_KEY));
    return v?.data && Date.now() - v.at < GAME_MAX_AGE ? v : null;
  } catch { return null; }
}
const savedName = v => v.GN ? "Game Night" : ({ survey: "Survey Showdown", fast: "Fast Money", arcade: "Bible Challenge", carol: "Name That Carol", order: "Put It in Order" })[v.screen] || gameName(v.data.kind);
function offerResume() {
  card(`<div class="card-confirm"><h2>Welcome back!</h2><p>Your game of <b>${esc(savedName(savedGame))}</b> is saved, and players' phones reconnect by themselves.</p>
    <div class="row"><button class="btn gold xl" data-act="resumeSaved">Continue the game</button><button class="btn ghost" data-act="dropSaved">Start over</button></div></div>`, "confirm", 0);
}
function resumeGame(v) {
  const d = v.data;
  keepAwake();
  GN = v.GN;
  if (v.screen === "results") return go("results", d);
  if (v.screen === "survey") {
    G = { ...d, fresh: new Set(), leaving: false, pending: false, msg: "" };
    if (!["award", "reveal", "roundEnd"].includes(G.stage)) return beginRound(true);   // round in progress: play it again
    G.stage = "roundEnd"; return go("survey");                                          // already scored: just move on from here
  }
  if (v.screen === "fast") {
    F = { ...d, wrapping: false };
    if (!F.nom) fmPrefill();
    if (F.phase === "p1" || F.phase === "ready1") Object.assign(F, { phase: "intro", ans: [[], []], pick: [[], []] });
    if (F.phase === "p2") { F.phase = "rev1"; F.ans[1] = []; F.pick[1] = []; }
    go("fast");
    if (F.won && F.phase === "rev2") setTimeout(() => { if (screen === "fast") fmFinish(); }, 800);
    return;
  }
  if (v.screen === "arcade") { A = d; go("arcade"); if (A.picked === null) { arcOpen(); render(); } return; }
  const done = d.stage === "reveal";                                                   // answer already shown: host presses Next
  if (v.screen === "carol") { C = { ...d, clip: { stop() {}, play() {}, pause() {}, elapsed: () => 0 } }; go("carol"); if (!done) carolRound(); return; }
  if (v.screen === "emoji") { E = d; go("emoji"); if (!done) emojiRound(); return; }
  if (v.screen === "quiz") { Q = d; go("quiz"); if (!done) quizRound(); return; }
  if (v.screen === "order") { O = d; go("order"); if (!done) orderRound(); }
}
addEventListener("pagehide", () => { saveGame(); room?.release(); });
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });            // came back from the browser's page cache
addEventListener("popstate", () => {
  if (IN_GAME.includes(screen)) {
    history.pushState({ screen }, "");            // stay; ask first
    confirmLeave();
  } else if (screen === "lobby" || screen === "how" || screen === "results") go("home", null, { push: false });
  else if (screen === "home") go("cover", null, { push: false });
});
function confirmLeave() {
  card(`<div class="card-confirm"><h2>Leave this game?</h2><p>Scores for this game will be lost.</p>
    <div class="row"><button class="btn gold" data-act="closeCard">Keep playing</button><button class="btn red" data-act="leaveGame">Leave game</button></div></div>`, "confirm", 0);
}

/* ================= click + key dispatch ================= */
const actions = {};
const QUIET_UI = new Set(["tile", "act", "enterGame"]);      // game actions have their own sounds
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  audio.unlock();
  if (!QUIET_UI.has(el.dataset.act)) audio.play("press", { vol: 0.55 });
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset.v, el);
});
let lastHover = 0, hoverEl = null;
document.addEventListener("pointerover", e => {
  if (e.pointerType !== "mouse") return;
  const el = e.target.closest("button:not(:disabled), [data-act]");
  if (!el || el === hoverEl) return;
  hoverEl = el;
  const now = performance.now();
  if (now - lastHover > 70) { lastHover = now; audio.play("hover", { vol: 0.5 }); }
});
document.addEventListener("pointerout", e => { if (hoverEl && !hoverEl.contains(e.relatedTarget)) hoverEl = null; });
stage.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset.team !== undefined) { S.teams[+el.dataset.team].name = el.value.slice(0, 18); save(); syncPhones(); }
});
document.addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  if (screen === "survey" && G) {
    if (G.stage === "faceoff" && (k === "a" || k === "l")) return act("buzz", k === "a" ? 0 : 1);
    if (/^[1-6]$/.test(k)) return act("reveal", +k - 1);
    if (k === "x") return act("strike");
    if (k === " " || k === "enter") { const c = hostControls().find(c => c.main); if (c) { e.preventDefault(); act(c.a, c.v); } }
  }
});

actions.closeCard = () => closeCard();
actions.leaveGame = () => { closeCard(); audio.play("page"); go("home"); };
actions.home = () => { if (IN_GAME.includes(screen)) confirmLeave(); else { audio.play("page"); go("home"); } };
actions.toggleSfx = () => { S.settings.sfx = !S.settings.sfx; audio.setSfx(S.settings.sfx); save(); render(); if (S.settings.sfx) audio.play("reveal"); };
actions.toggleMusic = () => { S.settings.music = !S.settings.music; audio.setMusic(S.settings.music); save(); render(); };

/* ================= broadcast cards (the TV "modals") ================= */
let cardEl = null, cardTimer = null;
function card(html, kind, ms = 1800) {
  closeCard(true);
  const el = document.createElement("div");
  el.className = `bcard bcard-${kind}`;
  el.innerHTML = `<div class="bcard-dim"></div><div class="bcard-body">${html}</div>`;
  cardLayer.appendChild(el);
  cardEl = el;
  return new Promise(res => {
    el._res = res;                                   // resolved when the card closes for ANY reason (timer, tap, or replaced)
    if (ms) cardTimer = setTimeout(() => closeCard(), ms);
  });
}
/* game-show light show: sweeping colored beams + quick white flashes (kept gentle: no rapid flicker) */
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
function strobe(kind = "sweep", ms = 2200) {
  if (CALM && kind !== "sweep") return;
  const el = document.createElement("div");
  el.className = `strobe ${kind}`;
  el.innerHTML = `<i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i><span class="flashes"></span>`;
  el.style.setProperty("--ms", ms + "ms");
  stageBox.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
function closeCard(instant) {
  clearTimeout(cardTimer);
  if (!cardEl) return;
  const el = cardEl; cardEl = null;
  const r = el._res; el._res = null; r?.();
  if (instant) { el.remove(); return; }
  el.classList.add("out"); setTimeout(() => el.remove(), 380);
}

/* ================= clock ================= */
let clock = null;
const T = { left: 0, max: 0, on: false, onEnd: null, force: false };
function setTimer(secs, onEnd, force = false) {
  stopClock();
  if (!secs || (!S.settings.timer && !force)) { Object.assign(T, { on: false, max: 0, left: 0 }); patchTimer(); return; }
  Object.assign(T, { left: secs, max: secs, on: true, onEnd, force });
  if (force) audio.clock(true);            // ticking bed is a Fast Money thing only
  patchTimer();
  clock = setInterval(() => {
    T.left--;
    if (T.left <= 5 && T.left > 0) audio.tick(T.left <= 3);
    patchTimer();
    if (T.left <= 0) { stopClock(); audio.play("timeup"); T.onEnd?.(); }
  }, 1000);
}
function stopClock() { clearInterval(clock); clock = null; T.on = false; audio.clock(false); }
/* blank clock: every new screen / question starts here, so an old number never lingers */
function resetClock() { stopClock(); Object.assign(T, { left: 0, max: 0, onEnd: null, force: false }); patchTimer(); }
/* show a countdown that something else drives (carol clip, emoji clues) */
function showClock(left, max) { Object.assign(T, { left: Math.max(0, left), max }); patchTimer(); }
const timerHTML = () => {
  if (!T.max) return "";
  const k = Math.max(0, T.left / T.max);
  return `<div class="clock ${T.left <= 5 ? "urgent" : ""}" id="clock"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="44"/><circle class="bar" cx="50" cy="50" r="44" style="stroke-dashoffset:${(276.5 * (1 - k)).toFixed(1)}"/></svg><b>${T.left}</b></div>`;
};
function patchTimer() { const el = document.getElementById("clock"); if (el) el.outerHTML = timerHTML(); else if (T.max) document.getElementById("clockSlot")?.insertAdjacentHTML("beforeend", timerHTML()); }

/* ================= phones / room ================= */
let room = null, roster = [], linkStatus = "off", lastRemote = false;
function ensureRoom() {
  if (room) return;
  room = new Room({
    onPlayers: p => {
      const before = roster.length, hadRemote = lastRemote; roster = p; lastRemote = room.hostRemote;
      if (p.length > before) audio.play("pop");
      // redraw when players change in the lobby, or when the host remote comes/goes (TV host buttons hide/show)
      if (screen === "lobby" || hadRemote !== lastRemote) render(); else syncPhones();
    },
    onStatus: s => { linkStatus = s; document.body.dataset.link = s; if (screen === "lobby") render(); },
    onMessage: (m, pid) => onPhone(m, pid)
  });
  room.open();
}
const teamRoster = t => roster.filter(p => p.team === t && !p.away);      // who can play right now
const teamSeats = t => roster.filter(p => p.team === t);                   // incl. phones asleep for a moment
const remoteOn = () => !!room?.hostRemote;

const micOk = {};                      // pid -> mic test result from the lobby
function onPhone(m, pid) {
  if (m.t === "hello") { syncPhones(); if (m.role === "host") { audio.play("star"); if (screen !== "lobby") render(); } return; }
  if (screen === "emoji" && E) {
    const me = roster.find(p => p.pid === pid);
    if (m.t === "buzz" && me && (me.team === 0 || me.team === 1)) return E.stage === "claim" ? emojiClaim(me.team, pid) : emojiBuzz(me.team, pid);
    if (m.t === "answer" && me && E.stage === "answer" && E.buzz === me.team && E.buzzPid === pid && !hostTook() && !P) return emojiGuess(String(m.text || "").slice(0, 60), (m.alts || []).slice(0, 4).map(String));
  }
  if (screen === "carol" && C) {
    const me = roster.find(p => p.pid === pid);
    if (m.t === "buzz" && me && (me.team === 0 || me.team === 1)) return C.stage === "claim" ? carolClaim(me.team, pid) : carolBuzz(me.team, pid);
    if (m.t === "answer" && me && C.stage === "answer" && C.buzz === me.team && C.buzzPid === pid && !hostTook() && !P) return carolGuess(String(m.text || "").slice(0, 60), (m.alts || []).slice(0, 4).map(String));
  }
  if (m.t === "mic") { micOk[pid] = !!m.ok; if (screen === "lobby") render(); return; }
  if (m.t === "pick" && screen === "quiz" && Q) return quizPick(pid, +m.i);
  if (m.t === "order" && screen === "order" && O) { const me = roster.find(p => p.pid === pid); if (me && (me.team === 0 || me.team === 1)) orderSubmit(me.team, (m.v || []).map(Number), me); return; }
  if (m.t === "buzz" && screen === "survey" && G?.stage === "faceoff") {
    const me = roster.find(p => p.pid === pid);
    if (!me || me.team === null) return;
    if (G.fo.players[me.team] === pid) buzz(me.team, pid);    // only the two locked face-off phones
    return;
  }
  if (m.t === "answer" && screen === "survey" && G) {
    const me = roster.find(p => p.pid === pid);
    if (me && mayAnswer(me)) submitAnswer(String(m.text || "").slice(0, 60), me, (m.alts || []).slice(0, 4).map(String));
    return;
  }
  if (m.t === "ready" && screen === "fast" && F) {
    if (fmReady() && !F.manual[fmPl()] && F.nom[fmPl()] === pid) fastAct("fmGo");
    return;
  }
  if (m.t === "answer" && screen === "fast" && F) {
    const me = roster.find(p => p.pid === pid);
    if (me && fmMayAnswer(me)) fmSubmit(String(m.text || "").slice(0, 60), me, (m.alts || []).slice(0, 4).map(String));
    return;
  }
  if (m.t === "choose" && screen === "survey" && G?.stage === "choose") {
    const me = roster.find(p => p.pid === pid);
    if (me && G.fo.winnerPid && G.fo.winnerPid === pid) choose(m.v === "pass" ? "pass" : "play");   // only the face-off winner decides
    return;
  }
  if (m.t === "claim" && screen === "arcade" && A) { arcClaim(pid); return; }
  if (m.t === "pick" && screen === "arcade" && A) {
    if (A.stage === "answer" && A.claimPid === pid && A.picked === null && !P) arcadeAct("arcPick", m.i, true);   // only the claimer answers
    return;
  }
  if (m.t === "act" && m.role === "host") act(m.a, m.v);
}

function syncPhones() {
  if (!room) return;
  room.broadcast((role, pid) => role === "host" ? hostView() : playerView(pid));
}

/* ================= the answering player drops out =================
   Whoever holds the turn (by player id) is watched. If their phone disconnects the clock stops and the host gets
   three choices: wait for them, give the turn to another player, or type their answer on the TV. */
let P = null, awayPid = null, awaySince = 0;
let hostTake = null;                                   // answerToken() of the one answer the host is typing for a player
const hostTook = () => hostTake !== null && hostTake === answerToken();
function ownerNow() {
  if (screen === "survey" && G && LIVE.includes(G.stage) && !G.pending && (G.stage !== "steal" || G.stealOpen)) return answerer()?.pid || null;
  if (screen === "fast" && F && fmLive() && !F.manual?.[fmPl()]) return F.nom?.[fmPl()] || null;
  if (screen === "arcade" && A?.stage === "answer" && A.picked === null) return A.claimPid;
  if (screen === "carol" && C?.stage === "answer" && !hostTook()) return C.buzzPid;
  if (screen === "emoji" && E?.stage === "answer" && !hostTook()) return E.buzzPid;
  return null;
}
const pauseTok = () => answerToken() + "|" + [A?.i, A?.stage, A?.claimPid].join("|");
function pauseCheck() {
  if (!room) return;
  if (P) {
    if (P.tok !== pauseTok()) { const el = P.el; P = null; if (el && cardEl === el) closeCard(true); return render(); }   // the host moved the game on
    const p = byPid(P.pid);
    if (p && !p.away) pauseResume();
    return;
  }
  const pid = ownerNow(), p = byPid(pid);
  if (!pid || (p && !p.away)) { awayPid = null; return; }
  if (awayPid !== pid) { awayPid = pid; awaySince = Date.now(); return; }
  if (Date.now() - awaySince >= 1500) pauseStart(pid, p?.name || "The player");      // not just a blip
}
function pauseStart(pid, name) {
  P = { pid, name, left: T.left, max: T.max, on: T.on, onEnd: T.onEnd, force: T.force, tok: pauseTok() };
  stopClock();
  if (screen === "fast") clearTimeout(F._go);
  audio.play("nope");
  pauseCard();
  render();
}
const pauseControls = () => [{ a: "pauseWait", label: `Wait for ${P.name}`, kind: "ghost" }, { a: "pauseReplace", label: "Give the turn to another player", kind: "gold" }, { a: "pauseHost", label: `Host types ${P.name}'s answer`, kind: "red" }];
function pauseCard(waiting = false) {
  card(`<div class="card-confirm pause-card"><h2>${esc(P.name)} lost connection</h2><p>${waiting ? `Waiting for ${esc(P.name)}'s phone to come back. The game carries on by itself when it does.` : "The clock is stopped. What would you like to do?"}</p>
    <div class="row">${pauseControls().map(c => `<button class="btn ${c.kind === "gold" ? "gold" : c.kind === "red" ? "red" : "ghost"}" data-act="act" data-v="${c.a}:">${esc(c.label)}</button>`).join("")}</div></div>`, "confirm", 0);
  P.el = cardEl;
}
function pauseResume(onlyClock = false) {
  const p = P; P = null; awayPid = null;
  if (p.el && cardEl === p.el) closeCard(true);
  if (p.on && p.left > 0) {
    const fast = screen === "fast" && F && fmLive();
    setTimer(p.left, p.onEnd || (fast ? () => fmEnd(false) : null), p.force);
    T.max = p.max; patchTimer();
  } else if (screen === "fast" && F && fmLive() && !T.on) setTimer(p.left || FM_SECS[fmPl()], () => fmEnd(false), true);
  if (!onlyClock) audio.play("pop");
  render();
}
function nextPresent(t, skip = []) {
  const r = teamRoster(t);
  return r.find(p => !skip.includes(p.pid))?.pid || null;
}
function pauseAct(a) {
  if (!P) return;
  if (a === "pauseWait") { pauseCard(true); return; }
  const gone = P.pid;
  if (a === "pauseHost") {
    if (screen === "fast" && F) F.manual[fmPl()] = true;
    else if (screen === "arcade" && A) { A.stage = "host"; A.claimPid = null; }
    else hostTake = answerToken();
    return pauseResume();
  }
  // pauseReplace: the turn goes to the next connected player on that team
  if (screen === "survey" && G) {
    const a2 = answerer(), np = nextPresent(a2.team, [gone]);
    if (!np) { hostTake = answerToken(); return pauseResume(); }
    if (G.stage === "faceoffAnswer") { G.fo.players[a2.team] = np; if (G.fo.buzzPid === gone) G.fo.buzzPid = np; }
    else if (G.stage === "steal") G.stealPid = np;
    else { const n = G.order.length; for (let k = 1; k <= n; k++) if (byPid(G.order[(G.pos + k) % n]) && !byPid(G.order[(G.pos + k) % n]).away) { G.pos += k; break; } }
    pauseResume();
    return card(`<div class="banner-card"><small>New player</small><b>${esc(byPid(answerer()?.pid)?.name || "")}, your turn!</b></div>`, "banner", 1400);
  }
  if (screen === "fast" && F) {
    const pl = fmPl(), np = nextPresent(F.team, [gone, F.nom[1 - pl]]);
    if (np) F.nom[pl] = np; else F.manual[pl] = true;
    return pauseResume();
  }
  const el = P.el; P = null; if (el && cardEl === el) closeCard(true);
  if (screen === "arcade" && A) { A.claimPid = null; A.stage = "claim"; setTimer(S.settings.timer ? ARC_CLAIM : 0, () => { if (A.stage === "claim" && A.picked === null) { A.stage = "host"; render(); } }); return render(); }
  if (screen === "carol" && C) return carolOpenClaim(C.buzz, false);
  if (screen === "emoji" && E) return emojiOpenClaim(E.buzz, false);
  render();
}

/* ================= HOME ================= */
screens.cover = {
  render() {
    stage.innerHTML = "";
    document.getElementById("cover").hidden = false;
  }
};
/* ================= access code: only a one-way fingerprint of the code lives in this public file ================= */
const ACCESS_HASH = "afb9db1d3d8733a624871cc974beed5f675fe7817919bbdb512c5ea892aeacde";
async function codeHash(code) {
  const n = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("bss1:" + n));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
let unlocked = store.get("access", "") === ACCESS_HASH;
/* the Etsy QR opens the game with ?k=CODE: unlock this device, then hide the code from the address bar */
(async () => {
  const k = new URLSearchParams(location.search).get("k");
  if (!k) return;
  try { if (await codeHash(k) === ACCESS_HASH) { unlocked = true; store.set("access", ACCESS_HASH); } } catch {}
  const u = new URL(location.href); u.searchParams.delete("k");
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
})();
function showGate(msg = "") {
  document.body.classList.add("gating");          // the cover hides the stage: lift the stage (and this card) above it
  card(`<form class="panel-card gate" data-form="gate" autocomplete="off"><h2>${icon("key")} Enter your access code</h2>
    <p>Scan the QR code in your Etsy download, or type the code printed under it.</p>
    <input id="gateCode" placeholder="STAR-XXXXX" maxlength="16" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
    ${msg ? `<p class="gate-msg">${esc(msg)}</p>` : ""}
    <div class="row"><button type="button" class="btn ghost" data-act="closeGate">Cancel</button><button class="btn gold" type="submit">Unlock ▶</button></div></form>`, "panel", 0);
  setTimeout(() => document.getElementById("gateCode")?.focus(), 50);
}
actions.closeGate = () => { closeCard(true); document.body.classList.remove("gating"); };
actions.enterGame = () => {
  if (!unlocked) { audio.unlock(); return showGate(); }
  audio.unlock();
  audio.play("magic");
  audio.music("menu");
  setTimeout(() => audio.voice("vo-welcome"), 450);
  document.getElementById("cover").hidden = true;
  confetti(60, { x: 0.5, y: 0.8 });
  go("home");
  if (savedGame) offerResume();
};
actions.resumeSaved = () => { const v = savedGame; savedGame = null; closeCard(true); if (v) resumeGame(v); };
actions.dropSaved = () => { savedGame = null; closeCard(); saveGame(); };

screens.home = {
  enter() { document.getElementById("cover").hidden = true; audio.music("menu", { restart: true }); },
  render() {
    stage.innerHTML = `
    <div class="scene home">
      ${rays()}
      <img class="home-logo" src="assets/logo-title.webp" alt="Christmas Bible Survey Showdown">
      <div class="home-btns">
        <div class="mega-row">
        <button class="mega" data-act="lobby" data-v="survey">
          <span class="mega-shine"></span><span class="mega-ico">${icon("star")}</span>
          <span class="mega-txt"><b>Play the Showdown</b><small>Two teams · buzzers · strikes · steals</small></span>
          <span class="mega-go">${icon("play")}</span>
        </button>
        <button class="mega night" data-act="lobby" data-v="night">
          <span class="mega-shine"></span><span class="mega-ico">${icon("crown")}</span>
          <span class="mega-txt"><b>Game Night</b><small>6 games in a row · one champion</small></span>
          <span class="mega-go">${icon("play")}</span>
        </button>
        </div>
        <div class="game-grid">${GAMES.map(([k, ic, name], i) => `<button class="game-tile" data-act="lobby" data-v="${k}" style="--i:${i}">${icon(ic)}<b>${name}</b></button>`).join("")}</div>
      </div>
      ${cornerTools()}
      <img class="brand-corner" src="assets/brand-logo.webp" alt="Bible Explorer Kids">
    </div>`;
  }
};
/* every menu game: [id, icon, name] */
const GAMES = [["fast", "bolt", "Fast Money"], ["arcade", "book", "Bible Challenge"], ["carol", "music", "Name That Carol"], ["emoji", "smile", "Emoji Pictionary"], ["zoom", "search", "Zoom Reveal"],
  ["fact", "check", "Fact or Fiction"], ["who", "ask", "Who Am I?"], ["verse", "scroll", "Finish the Verse"], ["order", "list", "Put It in Order"], ["odd", "odd", "Odd One Out"]];
const gameName = k => k === "survey" ? "Survey Showdown" : k === "night" ? "Game Night" : GAMES.find(g => g[0] === k)?.[2] || "";
const rays = () => `<div class="rays"></div><div class="bokeh"></div>`;
const cornerTools = () => `<div class="corner-tools">
  <button class="tool ${S.settings.music ? "" : "off"}" data-act="toggleMusic" title="Music">${icon("sound")}<span>Music</span></button>
  <button class="tool ${S.settings.sfx ? "" : "off"}" data-act="toggleSfx" title="Sound effects">${icon(S.settings.sfx ? "sound" : "mute")}<span>Effects</span></button>
  <button class="tool" data-act="settings" title="Settings">${icon("gear")}<span>Settings</span></button>
  ${screen === "lobby" ? `<button class="tool" data-act="hearRules" title="Hear the rules">${icon("info")}<span>Rules</span></button>` : ""}
  ${screen === "home" ? `<button class="tool" data-act="how" title="How to play">${icon("info")}<span>How to play</span></button>` : ""}
</div>`;
actions.how = () => { audio.play("page"); go("how"); };

/* ================= SETTINGS (one simple panel) ================= */
actions.settings = () => {
  const st = S.settings;
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(st[k]) === String(v) ? "on" : ""}" data-act="setOpt" data-v="${k}:${v}">${l}</button>`).join("")}</div>`;
  card(`<div class="panel-card">
    <h2>Game Settings</h2>
    <label>Rounds${seg("rounds", [[3, "3 · Quick"], [5, "5 · Classic"], [7, "7 · Long"]])}</label>
    <label>Questions${seg("mix", [["Mixed", "Mixed"], ["Bible", "Bible only"], ["Holiday", "Holiday fun"]])}<small class="seg-note">Used by Survey Showdown, Fast Money, Emoji Pictionary, Zoom Reveal, Fact or Fiction, Odd One Out and Put It in Order. Bible Challenge, Who Am I? and Finish the Verse are always Bible.</small></label>
    <label>Answer timer${seg("timer", [[0, "Off"], [30, "Relaxed 30s"], [20, "Normal 20s"], [12, "Fast 12s"]])}</label>
    <label>Difficulty${seg("level", [["mixed", "Easy → Hard"], [1, "Easy"], [2, "Medium"], [3, "Hard"]])}<small class="seg-note">For Emoji Pictionary, Zoom Reveal, Who Am I?, Finish the Verse, Put It in Order and Odd One Out</small></label>
    <div class="row"><button class="btn ghost" data-act="testSound">${icon("sound")} Test sound</button><button class="btn gold" data-act="closeCard">Done</button></div>
  </div>`, "panel", 0);
};
actions.setOpt = v => {
  const [k, raw] = v.split(":");
  S.settings[k] = /^\d+$/.test(raw) ? +raw : raw; save(); audio.play("pop");
  document.querySelectorAll(`[data-act="setOpt"][data-v^="${k}:"]`).forEach(b => b.classList.toggle("on", b.dataset.v === v));
};
actions.testSound = () => { audio.unlock(); audio.play("reveal"); setTimeout(() => audio.wrong(), 600); setTimeout(() => audio.voice("vo-survey-says"), 1500); };

/* ================= LOBBY (QR join) ================= */
let nextGame = "survey", lobbyVo1 = null, lobbyVo2 = null, fastIntroAt = 0;
const seenChips = new Set();   // so only newly joined players pop in
const rulesVo = () => nextGame === "fast" ? "vo-fast-money" : `vo-rules-${nextGame}`;
actions.hearRules = () => { audio.hush(); audio.voice(rulesVo()); };
actions.lobby = v => { nextGame = v || "survey"; audio.play("whoosh"); go("lobby"); };
screens.lobby = {
  enter() {
    ensureRoom(); audio.music("lobby");
    clearTimeout(lobbyVo1); clearTimeout(lobbyVo2);
    // the game's rules first, then "grab a phone buzzer"; both stop the moment the show starts
    lobbyVo1 = setTimeout(() => {
      if (screen !== "lobby") return;
      if (audio.voice(rulesVo(), { maxWait: 3 }) && nextGame === "fast") fastIntroAt = Date.now();
      audio.voice("vo-lobby", { maxWait: 40 });
    }, 500);
  },
  render() {
    const ready = linkStatus === "ready" && room?.code;
    const url = ready ? joinUrl(room.code) : "";
    const hostUrl = ready ? joinUrl(room.code, room.key) : "";
    const title = gameName(nextGame), pm = phoneMode(), waiting = teamsWaiting();
    stage.innerHTML = `
    <div class="scene lobby ${pm && Math.max(teamSeats(0).length, teamSeats(1).length) > 4 ? "crowd" : ""}">
      ${rays()}
      <header class="lobby-head"><span class="kicker">Tonight's game</span><h1>${title}</h1>
        <div class="mode-seg"><button class="${pm ? "on" : ""}" data-act="setPlay" data-v="phones">${icon("phone")} Phone buzzers</button><button class="${pm ? "" : "on"}" data-act="setPlay" data-v="screen">${icon("star")} One screen, no phones</button></div></header>
      <div class="lobby-grid ${pm ? "" : "solo"}">
        ${[0, 1].map(t => { const here = teamRoster(t).length, away = teamSeats(t).length - here; return `<section class="team-pod t${t}">
          <span class="pod-label">Team ${t + 1}${pm ? ` · ${here} ready${away ? ` · ${away} reconnecting` : ""}` : ""}</span>
          <input class="team-name" data-team="${t}" value="${esc(S.teams[t].name)}" maxlength="18" spellcheck="false" aria-label="Team ${t + 1} name">
          ${pm ? `<div class="pod-players ${teamSeats(t).length > 10 ? "lots" : teamSeats(t).length > 6 ? "many" : ""}">${[...teamRoster(t), ...teamSeats(t).filter(p => p.away)].map(p => { const isNew = !seenChips.has(p.pid + t); seenChips.add(p.pid + t); return `<span class="chip ${isNew ? "pop-in" : ""} ${p.away ? "away" : ""}" title="${p.away ? "Phone asleep. Will reconnect" : "Ready"}">${p.away ? "" : "✓ "}${esc(p.name)}${p.away ? (teamSeats(t).length > 6 ? " ⟳" : " · reconnecting") : ""}${micOk[p.pid] === true ? ` <i class="mic-ok" title="Mic works">🎤</i>` : micOk[p.pid] === false ? ` <i class="mic-no" title="Mic off: typing works">⌨</i>` : ""}</span>`; }).join("") || `<span class="pod-empty">Players join by scanning the code</span>`}</div>
          <small class="pod-size ${here > 5 ? "warn" : ""}">${here > 5 ? "Big team! Turns take a little longer" : "Best with 1 to 5 players"}</small>`
          : `<p class="pod-empty">Players sit together and shout answers. The host taps the buttons on this screen.</p>`}
        </section>`; }).join("")}
        ${pm ? `<section class="join-card">
          <span class="kicker">Grab a phone buzzer</span>
          <div class="qr">${ready ? qrSvg(url) : `<div class="qr-wait">${linkStatus === "unavailable" ? "Phones can't connect right now. Switch to One screen and the host taps instead!" : "Opening the room…"}</div>`}</div>
          ${ready ? `<div class="code-line"><span>or visit <b>${esc(url.replace(/^https?:\/\//, "").replace(/\?.*$/, ""))}</b></span><span>room code <b class="code">${room.code}</b></span></div>` : ""}
        </section>` : ""}
      </div>
      ${pm && roster.some(p => p.team === null) ? `<div class="lobby-choosing">${icon("phone")} Choosing a team: ${roster.filter(p => p.team === null).map(p => `<span class="chip">${esc(p.name || "New player")}</span>`).join("")}</div>` : ""}
      <footer class="lobby-foot">
        <div class="host-qr ${remoteOn() ? "linked" : ""}">
          ${ready && !remoteOn() ? `<button class="btn ghost host-show" data-act="showHostQr">${icon("key")} Show host code</button>` : ""}
          <div><b>${remoteOn() ? `${icon("key")} Host remote connected` : `${icon("key")} Secret answer remote (optional)`}</b>
          <small>${remoteOn() ? "Answers stay on the host's phone. The TV shows only the show." : "Host only: tap Show host code while players look away. Without it, the host taps answers on this screen."}</small></div>
        </div>
        <button class="btn ghost lock-btn ${room?.locked ? "on" : ""}" data-act="lockRoom" aria-pressed="${!!room?.locked}">${icon("key")} ${room?.locked ? "Room locked" : "Lock room"}</button>
        <div hidden>
        </div>
        <div class="start-wrap"><button class="btn ghost mic-check" data-act="tvMicTest">${icon("mic")} ${tvMic === "ok" ? "This screen's mic works ✓" : "Test this screen's mic"}</button>${waiting.length ? `<small class="start-warn">${waiting.map(t => esc(tName(t))).join(" and ")} ${waiting.length > 1 ? "have" : "has"} no phones yet. The host will tap for ${waiting.length > 1 ? "them" : "that team"}.</small>` : ""}
          <button class="btn gold xl pulse" data-act="startGame">${icon("play")} ${waiting.length ? "Start anyway" : "Start the show"}</button></div>
      </footer>
      ${cornerTools()}
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
  }
};
function qrSvg(text) {
  if (!window.qrcode) return "";
  const q = window.qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}
/* the TV / laptop's own mic, checked before the game */
let tvMic = "";
actions.tvMicTest = () => {
  if (!SR) { card(`<div class="banner-card"><b>Voice typing instead</b><small>${esc(dictationTip())}</small></div>`, "banner", 4500); return; }
  const r = new SR(); r.lang = "en-US"; r.interimResults = true; let ok = false, failed = false;
  card(`<div class="banner-card"><b>🎤 Say “Merry Christmas!”</b><small>Listening…</small></div>`, "banner", 0);
  r.onresult = ev => {
    const t = ev.results[ev.results.length - 1][0].transcript.trim();
    if (!t || ok) return;
    ok = true; tvMic = "ok"; try { r.stop(); } catch {}
    audio.play("chime");
    card(`<div class="banner-card"><b>✓ This mic works!</b><small>We heard: “${esc(t.slice(0, 40))}”</small></div>`, "banner", 2600); render();
  };
  r.onerror = e => {
    failed = true;
    const blocked = ["not-allowed", "service-not-allowed"].includes(e.error);
    card(`<div class="banner-card hot"><b>${blocked ? "The mic is blocked" : "Mic problem"}</b><small>${blocked ? "Click the icon next to the web address → Microphone → Allow, then test again. Typing always works." : "Check a microphone is connected, then test again."}</small></div>`, "banner", 5000);
  };
  r.onend = () => { if (!ok && !failed) card(`<div class="banner-card"><b>Didn't hear anything</b><small>Tap the button and speak right away.</small></div>`, "banner", 2600); };
  try { r.start(); } catch {}
  setTimeout(() => { try { r.stop(); } catch {} }, 6000);
};
/* tap any QR code to show it full size (easier for phones to scan from across the room) */
document.addEventListener("click", e => {
  const q = e.target.closest(".qr");
  if (!q || !q.querySelector("svg") || e.target.closest(".qr-big")) return;
  audio.play("pop");
  const host = !!q.closest(".host-qr");
  card(`<div class="qr-big" data-act="closeCard"><div class="qr-big-code">${q.innerHTML}</div>
    <b>${host ? "Host remote" : `Room ${esc(room?.code || "")}`}</b><small>${host ? "Only the host scans this one" : "Point your phone camera here"} · tap to close</small></div>`, "qrbig", 0);
});
/* the host's secret QR: shown big, only when asked, and only for 25 seconds */
actions.showHostQr = () => {
  if (!room?.code || remoteOn()) return;
  audio.play("pop");
  card(`<div class="qr-big host" data-act="closeCard"><div class="qr-big-code">${qrSvg(joinUrl(room.code, room.key))}</div>
    <b>Host remote</b><small>Players, look away! Host: scan this with your phone · it hides in <span id="hostQrLeft">25</span>s · tap to close</small></div>`, "qrbig", 25000);
  let n = 25; const t = setInterval(() => { const el = document.getElementById("hostQrLeft"); if (!el) return clearInterval(t); el.textContent = --n; }, 1000);
};
/* lock the room once everyone's in: phones already seated can still reconnect */
actions.lockRoom = () => { if (!room) return; room.locked = !room.locked; audio.play(room.locked ? "coin" : "pop"); render(); };
actions.setPlay = v => { S.settings.play = v === "screen" ? "screen" : "phones"; save(); audio.play("pop"); render(); };
const phoneMode = () => S.settings.play !== "screen";
/* teams with nobody present on a phone (only matters in phone mode) */
const teamsWaiting = () => phoneMode() ? [0, 1].filter(t => !teamRoster(t).length) : [];
actions.startGame = () => {
  S.teams.forEach((t, i) => { t.name = (t.name || "").trim() || (i ? "Nazareth" : "Bethlehem"); }); save();
  if (nextGame === "night") return startNight();
  if (nextGame === "fast") return startFast();
  if (nextGame === "carol") return startCarol();
  if (CLUE[nextGame]) return startEmoji(nextGame);
  if (QUIZ[nextGame]) return startQuiz(nextGame);
  if (nextGame === "order") return startOrder();
  if (nextGame === "arcade") return startArcade();
  startSurvey();
};

/* =========================================================
   SURVEY SHOWDOWN
   ========================================================= */
let G = null;
function makeDeck(n) {
  const mix = S.settings.mix, recent = store.get("recent", []);
  const fresh = list => shuffle(list.filter(x => !recent.includes(x.id))).concat(shuffle(list.filter(x => recent.includes(x.id))));
  let deck;
  if (mix === "Mixed") {
    const bib = fresh(SURVEY_BANK.filter(x => x.category === "Bible")), hol = fresh(SURVEY_BANK.filter(x => x.category === "Holiday"));
    const first = Math.random() < 0.5;
    deck = Array.from({ length: n }, (_, i) => ((i % 2 === 0) === first ? bib : hol).shift() || bib.shift() || hol.shift());
  } else deck = fresh(SURVEY_BANK.filter(x => x.category === mix)).slice(0, n);
  store.set("recent", [...recent, ...deck.map(x => x.id)].slice(-30));
  return deck;
}
/* questions not seen recently come first (shuffled); remembers the last games on this device */
function freshPick(bank, key, n, idOf) {
  const recent = store.get(key, []);
  const pick = shuffle(bank.filter(x => !recent.includes(idOf(x)))).concat(shuffle(bank.filter(x => recent.includes(idOf(x))))).slice(0, n);
  store.set(key, [...recent.filter(id => !pick.some(x => idOf(x) === id)), ...pick.map(idOf)].slice(-Math.max(n, bank.length - n)));
  return pick;
}
const multFor = (i, n) => (n >= 3 && i === n - 1) ? 3 : (i >= Math.floor(n / 2) ? 2 : 1);
/* face-off players are picked once per face-off (rotating through each team) and locked by player id */
const byPid = pid => pid ? roster.find(p => p.pid === pid) || null : null;
function pickFaceoff(t) {
  const r = teamRoster(t);
  if (!r.length) return null;
  G.foN ||= [0, 0];
  return r[G.foN[t]++ % r.length].pid;
}
const faceoffPlayer = t => byPid(G.fo.players?.[t]);
/* team play: the order is fixed when Play/Pass is chosen; G.pos moves one seat per answer or strike */
const turnPid = () => G.order?.length ? G.order[G.pos % G.order.length] : null;
const turnPlayer = t => t === G.control ? byPid(turnPid()) : null;

function startSurvey() {
  audio.play("gong"); keepAwake();
  G = { deck: makeDeck(GN ? 3 : S.settings.rounds), ri: 0, scores: [0, 0], shown: { scores: [0, 0], bank: 0 }, foN: [0, 0], history: [], mvp: {} };
  beginRound(true);
}
screens.survey = { render: () => renderSurvey() };

async function beginRound(first = false) {
  const r = G.deck[G.ri];
  Object.assign(G, { round: r, mult: multFor(G.ri, G.deck.length), revealed: [], fresh: new Set(), bank: 0, strikes: 0, control: null,
    stage: "intro", fo: { order: null, step: 0, res: [], retry: 0, winner: null, winnerPid: null, buzzPid: null, players: [null, null] }, order: null, pos: 0, stealPid: null, stealOpen: false, msg: "", stolen: false, pending: false, awardMsg: "", peek: false, said: null });
  G.fo.players = [pickFaceoff(0), pickFaceoff(1)];
  G.shown.bank = 0;
  if (first) go("survey"); else { freshScene = true; render(); }   // state is complete before the first draw
  audio.music("game");                      // piano loop for every Showdown round
  audio.play("timpani"); strobe("sweep", 2300);
  const last = G.ri === G.deck.length - 1;
  await card(`<div class="round-card">
      <div class="rc-kicker">${last ? "Final Round" : `Round ${G.ri + 1} of ${G.deck.length}`}</div>
      <div class="rc-coin"><span>×${G.mult}</span></div>
      <div class="rc-title">${G.mult === 1 ? "Single Points" : G.mult === 2 ? "Double Points" : "Triple Points"}</div>
      <div class="rc-sub">${r.category === "Bible" ? "Bible Board" : "Holiday Board"}</div>
    </div>`, "round", 2300);
  if (screen !== "survey" || G?.round !== r) return;
  if (G.ri === G.deck.length - 1) { if (!audio.voice("vo-final-round")) audio.voice("vo-round"); }
  else if (G.mult > 1) audio.voice("vo-round");
  G.stage = "faceoff"; render();
  faceoffCard();
}

function faceoffCard() {
  const p = [faceoffPlayer(0), faceoffPlayer(1)];
  audio.play("transition", { vol: 0.7 }); strobe("flash", 900);
  setTimeout(() => audio.voice("vo-faceoff"), 500);
  card(`<div class="vs-card">
    <div class="vs-side l t0"><small>${esc(tName(0))}</small><b>${esc(p[0]?.name || "Team " + tName(0))}</b></div>
    <div class="vs-badge">VS</div>
    <div class="vs-side r t1"><small>${esc(tName(1))}</small><b>${esc(p[1]?.name || "Team " + tName(1))}</b></div>
    <div class="vs-title">FACE-OFF</div>
    <div class="vs-hint">${p[0] || p[1] ? "Hands on your phone buzzers!" : "First to slap the table answers!"}</div>
  </div>`, "vs", 2400);
}

function buzz(t, pid = null) {
  if (G?.stage !== "faceoff") return;
  closeCard(true);
  audio.buzzer(t);
  if (pid && pid !== G.fo.players[t]) return;               // only the locked face-off player's phone
  G.fo.order = [t, 1 - t]; G.fo.step = 0; G.fo.res = []; G.fo.buzzPid = pid || G.fo.players[t];
  G.stage = "faceoffAnswer"; G.msg = "";
  const who = pid ? roster.find(p => p.pid === pid)?.name : faceoffPlayer(t)?.name;
  setTimeout(() => audio.voice("vo-buzzed"), 500);
  card(`<div class="buzz-card t${t}"><div class="burst"></div><small>Buzzed in!</small><b>${esc(tName(t))}</b>${who ? `<em>${esc(who)}, your answer?</em>` : ""}</div>`, "buzz", 1500);
  render();
  setTimer(S.settings.timer ? Math.min(15, S.settings.timer) : 0, () => strike("time"));
}

/* --- the one place every host action goes (TV taps, keyboard, remote) --- */
/* the same press arriving twice (double tap, TV + remote, a reconnect resending) must only count once */
const REPEATABLE = new Set(["fmNom", "fmTeam", "qTeam", "peek", "listen", "stealNext", "arcNom", "fmPass", "closeCard", "pauseWait"]);
let lastAct = { k: "", t: 0 };
function act(a, v) {
  const k = `${screen}|${a}|${v ?? ""}`, now = Date.now();
  if (!REPEATABLE.has(a) && k === lastAct.k && now - lastAct.t < 1500) return;
  lastAct = { k, t: now };
  if (a === "closeCard") return closeCard();
  if (a === "pauseWait" || a === "pauseReplace" || a === "pauseHost") return pauseAct(a);
  if (a === "startGameRemote") { if (screen === "lobby") actions.startGame(); return; }
  if (screen === "survey" && G) {
    if (a === "stealNext") return stealNext();
    if (a === "stealOpen") return stealOpen();
    if (a === "buzz") return buzz(+v);
    if (a === "reveal") return G.stage === "roundEnd" ? revealLeft(+v) : tryReveal(+v);
    if (a === "revealAll") return revealAllLeft();
    if (a === "listen") return listenTV();
    if (a === "strike") return tryStrike();
    if (a === "choose") return choose(v);
    if (a === "next") return nextRound();
    if (a === "peek") { G.peek = !G.peek; return render(); }
  }
  if (screen === "fast" && F) { if (a === "listen") return listenTV(); return fastAct(a, v); }
  if (screen === "arcade" && A) return arcadeAct(a, v);
  if (screen === "carol" && C) return carolAct(a, v);
  if (screen === "emoji" && E) return emojiAct(a, v);
  if (screen === "quiz" && Q) return quizAct(a, v);
  if (screen === "order" && O) return orderAct(a, v);
  if (screen === "results") { if (a === "nightNext") return actions.nightNext(); if (a === "newNight") { nextGame = "night"; return go("lobby"); } if (a === "again") return actions.again(); if (a === "fastFromResults") return actions.fastFromResults(); if (a === "menu") return go("home"); }
}
actions.act = (v) => { const i = v.indexOf(":"); act(v.slice(0, i), v.slice(i + 1)); };
actions.tile = v => act("reveal", +v);

const LIVE = ["faceoffAnswer", "play", "steal"];

/* --- who may answer right now: {team, pid|null}; pid null = anyone on that team --- */
function answerer() {
  if (!G) return null;
  let a = null;
  if (G.stage === "faceoffAnswer") { const t = G.fo.order[G.fo.step]; a = { team: t, pid: G.fo.step === 0 ? G.fo.buzzPid : G.fo.players[t] }; }
  if (G.stage === "play") a = { team: G.control, pid: turnPid() };
  if (G.stage === "steal") a = { team: 1 - G.control, pid: G.stealPid };
  if (a && hostTook()) a.pid = null;                          // the host is typing this answer for them
  return a;
}
/* exactly one phone may answer: the player whose id holds the turn. pid null = the host types it on the TV */
function mayAnswer(me) {
  if (P || G.pending || !LIVE.includes(G.stage) || (G.stage === "steal" && !G.stealOpen)) return false;
  const a = answerer();
  return !!a?.pid && me.team === a.team && a.pid === me.pid;
}
/* a typed or spoken answer: from a player's phone, or from the TV's own answer box / mic */
/* try the typed/heard text first, then the speech engine's other guesses ("stalking" → "stocking") */
function bestMatch(text, alts, answers, min) {
  for (const t of [text, ...(alts || [])]) { const i = matchAnswer(t, answers, min); if (i >= 0) return i; }
  return -1;
}
function submitAnswer(text, who = null, alts = []) {
  text = String(text || "").trim();
  if (!text || G.pending || !LIVE.includes(G.stage)) return;
  const a = answerer();
  G.said = { text, name: who?.name || tName(a.team), team: a.team, pid: who?.pid || a.pid };
  const i = bestMatch(text, alts, G.round.a);
  if (i >= 0 && G.revealed.includes(i) && G.stage === "play") {   // already up there: no strike, try again
    audio.play("nope"); audio.voice("vo-try-again");
    notify(G.said.pid, { kind: "again", text, msg: "Already on the board. Try another!" });
    G.said = null; G.msg = "Already on the board!"; return render();
  }
  render();
  suspense(() => { if (i >= 0 && !G.revealed.includes(i)) hit(i, "player"); else strike(); }, G.stage === "play" ? 0.6 : 1);
}
function notify(pid, msg) { if (pid && room) room.sendTo(pid, { t: "result", ...msg }); }

function suspense(then, voiceChance = 1) {
  G.pending = true; stopClock();
  document.querySelector(".board")?.classList.add("suspense");
  syncPhones();
  const said = Math.random() < voiceChance && audio.voice("vo-survey-says");
  setTimeout(() => { G.pending = false; if (screen === "survey" && G) then(); }, said ? 1250 : 650);
}
function tryReveal(i) {                     // host tapped a tile (TV or remote)
  if (!G.round.a[i] || G.pending || !LIVE.includes(G.stage)) return;
  if (G.revealed.includes(i)) { if (G.stage === "play") { audio.play("nope"); flashMsg("Already on the board!"); } return; }
  suspense(() => hit(i, "host"), G.stage === "play" ? 0.45 : 1);
}
function tryStrike() {
  if (G.pending || !LIVE.includes(G.stage)) return;
  suspense(() => strike(), G.stage === "play" ? 0.45 : 1);
}

/* src: "player" = game checked a typed/spoken answer · "host" = host tapped it · "after" = post-round reveal, no points */
function reveal(i, src = "player") {
  G.revealed.push(i); G.fresh.add(i);
  if (src === "after") { audio.play("chime", { vol: 0.75, rate: 1.12 }); return; }
  G.bank += G.round.a[i][1] * G.mult;
  audio.play("chime", { rate: src === "host" ? 0.94 : 1 });            // every tile: the answer chime
  if (i === 0) { setTimeout(() => audio.play("top"), 260); setTimeout(() => audio.play("cheer", { vol: 0.45 }), 400); setTimeout(() => audio.voice("vo-top-answer"), 700); setTimeout(() => confetti(110, { x: 0.5, y: 0.42 }), 250); strobe("gold", 1700); }
  else if (G.stage === "play" && Math.random() < 0.5) setTimeout(() => audio.voice("vo-great"), 650);
}

function hit(i, src = "player") {
  const st = G.stage, who = answerer(), pts = G.round.a[i][1] * G.mult;
  const pid = G.said?.pid || who?.pid;
  reveal(i, src);
  notify(pid, { kind: "correct", answer: G.round.a[i][0], pts, top: i === 0 });
  if (pid) G.mvp[pid] = (G.mvp[pid] || 0) + pts;
  G.said = null;
  if (st === "faceoffAnswer") {
    G.fo.res[G.fo.step] = i;
    if (i === 0) return winFaceoff(G.fo.order[G.fo.step]);
    if (G.fo.step === 0) {
      G.fo.step = 1; G.msg = `Not the top answer! ${tName(G.fo.order[1])}, can you beat it?`; render();
      const o = G.fo.order[1], who = faceoffPlayer(o)?.name;
      setTimeout(() => { if (screen === "survey" && G.stage === "faceoffAnswer" && G.fo.step === 1) card(`<div class="banner-card t${o}"><small>Not the top answer!</small><b>${esc(tName(o))}, can you beat it?</b><small>${who ? `${esc(who)}: one answer` : "One answer"}. The higher answer wins the board</small></div>`, "banner", 2400); }, 900);
      return setTimer(S.settings.timer ? 15 : 0, () => strike("time"));
    }
    return settleFaceoff();
  }
  if (st === "steal") { G.stolen = true; return endRound(1 - G.control); }
  G.pos++;
  if (G.revealed.length === G.round.a.length) return endRound(G.control, true);
  G.msg = ["Good answer!", "On the board!", "Yes!", "Survey says… YES!"][Math.floor(Math.random() * 4)];
  render();
  setTimer(S.settings.timer, () => strike("time"));
}

function strike(why) {
  const st = G.stage;
  if (!LIVE.includes(st)) return;
  stopClock();
  audio.wrong();
  const who = answerer(), pid = G.said?.pid || who?.pid, said = G.said?.text;
  G.said = null;
  notify(pid, { kind: "wrong", text: said, strikes: st === "play" ? G.strikes + 1 : 1, msg: why === "time" ? "Time's up!" : "Not on the board" });
  if (st === "faceoffAnswer") {
    xCard(1);
    setTimeout(() => audio.voice("vo-wrong"), 1000);
    G.fo.res[G.fo.step] = -1;
    if (G.fo.step === 0) { G.fo.step = 1; G.msg = `${why === "time" ? "Time's up! " : ""}${tName(G.fo.order[1])}, it's your chance!`; render(); return setTimer(S.settings.timer ? 15 : 0, () => strike("time")); }
    return settleFaceoff();
  }
  if (st === "steal") { xCard(1); setTimeout(() => audio.play("gasp", { vol: 0.8 }), 350); setTimeout(() => audio.voice("vo-better-luck"), 1100); return setTimeout(() => endRound(G.control), 1300); }
  G.strikes++;
  xCard(G.strikes);
  if (G.strikes >= STRIKES) setTimeout(() => audio.play("gasp", { vol: 0.8 }), 400);
  setTimeout(() => audio.voice(`vo-strike${G.strikes}`), 1100);
  G.pos++;
  if (G.strikes >= STRIKES) { render(); return setTimeout(() => { if (screen === "survey") toSteal(); }, 1300); }
  G.msg = `${why === "time" ? "Time's up! " : ""}Strike ${G.strikes}! Next player.`;
  render();
  setTimer(S.settings.timer, () => strike("time"));
}

/* --- the TV's own answer box + microphone (everyone in one room, no phones needed) --- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening = false, recog = null, tvTyping = false;
document.addEventListener("focusin", e => { if (e.target.id === "tvAnswer") tvTyping = true; });
document.addEventListener("focusout", e => { if (e.target.id === "tvAnswer") tvTyping = false; });
document.addEventListener("submit", e => {
  const f = e.target;
  if (f.dataset.form === "gate") {
    e.preventDefault(); audio.unlock();
    const v = f.querySelector("input").value;
    codeHash(v).then(h => {
      if (h === ACCESS_HASH) { unlocked = true; store.set("access", ACCESS_HASH); actions.closeGate(); actions.enterGame(); }
      else { audio.play("nope"); showGate(v.trim() ? "That code didn't work. Check the letters and try again." : ""); }
    });
    return;
  }
  if (f.dataset.form !== "tvAnswer") return;
  e.preventDefault();
  const box = f.querySelector("input"), v = box.value;
  box.value = "";
  tvSubmit(v);
  const fresh = document.getElementById("tvAnswer"); if (fresh) fresh.value = "";
});
/* which question is open right now: a mic result for an older question must never answer a newer one */
const answerToken = () => [screen, G?.ri, G?.stage, G?.strikes, G?.pos, G?.fo?.step, F?.phase, F?.qi, C?.i, C?.stage, C?.buzz, E?.i, E?.stage, E?.buzz].join("|");
let micSid = 0;
function stopMic() { micSid++; if (listening) { listening = false; try { recog?.stop(); } catch {} } }
function tvSubmit(v, alts = []) {
  if (!String(v).trim()) return;
  stopMic();                         // Lock in pressed (or the mic finished): this recording is used up
  if (screen === "survey" && G) { const a = answerer(); submitAnswer(v, a?.pid ? roster.find(p => p.pid === a.pid) : null, alts); }
  else if (screen === "fast" && F) fmSubmit(v, null, alts);
  else if (screen === "carol" && C) carolGuess(v, alts);
  else if (screen === "emoji" && E) emojiGuess(v, alts);
}
/* how to dictate when the browser can't listen itself (the words land in the focused answer box) */
function dictationTip() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|Android/i.test(ua)) return "Tap the microphone on your keyboard, speak, then press Lock in.";
  if (/Windows/i.test(ua)) return "Press the Windows key + H, speak, then press Enter. (Or use Chrome or Edge for the mic button.)";
  if (/Mac/i.test(ua)) return "Press the Fn (globe) key twice, speak, then press Enter. (Or use Chrome or Safari for the mic button.)";
  return "This browser can't hear answers. Please type them, or open the game in Chrome.";
}
function listenTV() {
  if (!SR) {               // Firefox & co. have no built-in speech: the computer's own voice typing fills the box instead
    const box = document.getElementById("tvAnswer"); box?.focus();
    card(`<div class="banner-card"><b>Talk with voice typing</b><small>${esc(dictationTip())}</small></div>`, "banner", 4200); return;
  }
  const ok = (screen === "survey" && G && LIVE.includes(G.stage)) || (screen === "fast" && F && fmLive()) || (screen === "carol" && C?.stage === "answer") || (screen === "emoji" && E?.stage === "answer");
  if (!ok) return;
  if (listening) { try { recog?.stop(); } catch {} return; }
  recog = new SR(); recog.lang = "en-US"; recog.interimResults = true; recog.maxAlternatives = 3;
  const sid = ++micSid, tok = answerToken();
  recog.onresult = ev => {
    if (sid !== micSid || answerToken() !== tok) return;          // already answered by hand, or the question moved on
    const r = ev.results[ev.results.length - 1], text = r[0].transcript;
    const box = document.getElementById("tvAnswer"); if (box) box.value = text;
    if (r.isFinal) tvSubmit(text, [...r].slice(1).map(x => x.transcript));
  };
  recog.onend = () => { listening = false; if (screen === "survey" || screen === "fast") render(); };
  recog.onerror = () => { listening = false; };
  listening = true; audio.play("pop"); render();
  try { recog.start(); } catch { listening = false; }
}

function xCard(n) {
  card(`<div class="x-wrap">${Array.from({ length: n }, (_, i) => `<span class="xx" style="--i:${i}"><i></i></span>`).join("")}</div>`, "strike", 1150);
  stageBox.classList.remove("shake"); void stageBox.offsetWidth; stageBox.classList.add("shake");
}
function flashMsg(m) { G.msg = m; render(); }

function settleFaceoff() {
  const [a, b] = [0, 1].map(k => (G.fo.res[k] === undefined || G.fo.res[k] < 0) ? 99 : G.fo.res[k]);
  if (a === 99 && b === 99) {
    G.fo.retry++; G.stage = "faceoff"; G.msg = ""; G.fo.buzzPid = null; G.fo.players = [pickFaceoff(0), pickFaceoff(1)];
    return setTimeout(() => { if (screen === "survey") { render(); card(`<div class="banner-card"><b>Nobody hit the board!</b><small>New face-off pair</small></div>`, "banner", 1500).then(() => screen === "survey" && G.stage === "faceoff" && faceoffCard()); } }, 1100);
  }
  winFaceoff(a <= b ? G.fo.order[0] : G.fo.order[1]);
}
function winFaceoff(team) {
  stopClock();
  G.fo.winner = team; G.fo.winnerPid = G.fo.players[team]; G.stage = "choose"; G.msg = "";
  render();
  setTimeout(() => {
    if (screen !== "survey" || G.stage !== "choose") return;
    audio.play("levelup"); audio.voice("vo-play-or-pass");
    const who = byPid(G.fo.winnerPid)?.name;
    card(`<div class="pp-card t${team}"><small>${esc(tName(team))} wins the face-off</small><b>Play or Pass?</b>${who ? `<em>${esc(who)} decides on their phone</em>` : ""}
      <div class="row"><button class="btn gold xl" data-act="act" data-v="choose:play">PLAY</button><button class="btn red xl" data-act="act" data-v="choose:pass">PASS</button></div></div>`, "pp", 0);
  }, 1100);
}
function choose(v) {
  if (G.stage !== "choose") return;
  closeCard();
  const t = G.fo.winner, play = v === "play";
  G.control = play ? t : 1 - t;
  audio.voice(play ? "vo-chose-play" : "vo-chose-pass");          // "You have chosen to play / pass" (queued: the team voice follows)
  setTimeout(() => turnVoice(G.control), 1400);
  // Play: the face-off player's next teammate goes first (A1 face-off -> A2, A3 ... A1). Pass: the other team from its first player
  G.order = teamRoster(G.control).map(p => p.pid);
  const fo = G.order.indexOf(G.fo.players[G.control]);
  G.pos = play && fo >= 0 ? fo + 1 : 0;
  G.stage = "play"; G.msg = play ? "" : `${tName(t)} passed!`;
  audio.play("whoosh");
  render();
  card(`<div class="banner-card t${G.control}"><small>${play ? "They're playing it!" : "Passed!"}</small><b>${esc(tName(G.control))}'s board</b></div>`, "banner", 1300);
  if (G.revealed.length === G.round.a.length) return endRound(G.control);
  setTimer(S.settings.timer, () => strike("time"));
}
function turnVoice(t) {
  const n = tName(t).toLowerCase().replace(/^team /, "");
  if (n === "bethlehem" || n === "nazareth") audio.voice(`vo-turn-${n}`);
}
/* STEAL: the other team huddles, then ONE designated player (their face-off player / captain) gives the answer.
   The host can switch who that is during the huddle; only that phone gets the answer box. */
const STEAL_HUDDLE = 12;
function stealCaptain(t) {
  const r = teamRoster(t);
  return (r.find(p => p.pid === G.fo.players[t]) || r[0])?.pid || null;
}
function toSteal() {
  const t = 1 - G.control;
  G.stage = "steal"; G.msg = ""; G.stealPid = stealCaptain(t); G.stealOpen = false;
  audio.play("steal"); strobe("red", 2400);
  if (!audio.voice("vo-steal")) audio.play("transition", { vol: 0.6 });
  render();
  const who = byPid(G.stealPid)?.name;
  card(`<div class="steal-card"><div class="alarm"></div><b>STEAL!</b><small>${esc(tName(t))}: huddle up. ${who ? `<em>${esc(who)}</em> gives your one answer for` : "One answer takes"} all <em>${G.bank}</em> points!</small></div>`, "steal", 2400)
    .then(() => {
      if (screen !== "survey" || G.stage !== "steal" || G.stealOpen) return;
      if (!G.stealPid) return stealOpen();                      // no phones on that team: the host types their answer
      const g = G; let left = STEAL_HUDDLE;
      clearInterval(G._huddle); showClock(left, STEAL_HUDDLE);
      G._huddle = setInterval(() => {
        if (G !== g || screen !== "survey" || G.stage !== "steal" || G.stealOpen) return clearInterval(g._huddle);
        if (P) return;                                          // paused: a player dropped
        if (--left <= 0) return stealOpen();
        showClock(left, STEAL_HUDDLE);
      }, 1000);
    });
}
function stealNext() {
  if (G.stage !== "steal" || G.stealOpen) return;
  const r = teamRoster(1 - G.control); if (!r.length) return;
  const i = r.findIndex(p => p.pid === G.stealPid);
  G.stealPid = r[(i + 1) % r.length].pid;
  audio.play("pop"); render();
}
function stealOpen() {
  if (G.stage !== "steal" || G.stealOpen) return;
  clearInterval(G._huddle); closeCard(true);
  G.stealOpen = true;
  const who = byPid(G.stealPid)?.name;
  audio.play("transition", { vol: 0.5 });
  card(`<div class="banner-card t${1 - G.control}"><small>Huddle's over!</small><b>${who ? `${esc(who)}, your steal answer?` : `${esc(tName(1 - G.control))}, your steal answer?`}</b></div>`, "banner", 1400);
  render();
  setTimer(S.settings.timer ? 20 : 0, () => strike("time"));
}
function endRound(team, sweep = false) {
  stopClock();
  const pts = G.bank;
  G.stage = "award";
  G.awardMsg = G.stolen ? `${tName(team)} stole ${pts}!` : sweep ? `Board cleared! ${tName(team)} +${pts}` : `${tName(team)} banks ${pts}`;
  G.scores[team] += pts; G.bank = 0;
  G.history.push({ round: G.ri + 1, q: G.round.q, team, pts, stolen: G.stolen, mult: G.mult });
  render();
  audio.play(G.stolen ? "steal" : "win", { vol: 0.8 });
  audio.music("win");                                     // triumphant bed until the next round starts
  audio.play("applause", { vol: 0.7 }); if (sweep || G.stolen) setTimeout(() => audio.play("cheer", { vol: 0.55 }), 300);
  strobe(sweep || G.stolen ? "party" : "sweep", 2600);
  confettiRain(sweep || G.stolen ? 2.2 : 1.2);
  if (G.stolen || sweep) setTimeout(() => audio.voice(G.stolen ? "vo-steal-success" : "vo-board-cleared"), 700);
  card(`<div class="award-card t${team}"><small>${G.stolen ? "Stolen!" : sweep ? "Board cleared!" : "Points to"}</small><b>${esc(tName(team))}</b><div class="award-pts">+${pts}</div>
    <div class="award-tally"><span class="t0">${esc(tName(0))} <b>${G.scores[0]}</b></span><span class="t1">${esc(tName(1))} <b>${G.scores[1]}</b></span></div></div>`, "award", 2600)
    .then(() => { if (screen === "survey" && G.stage === "award") { G.stage = "roundEnd"; render(); autoNext(); } });
}
/* after the round the host reveals the rest, one tile at a time (no points) */
function revealLeft(i) {
  if (G.stage !== "roundEnd" || !G.round.a[i] || G.revealed.includes(i)) return;
  reveal(i, "after"); render();
  if (G.revealed.length === G.round.a.length) autoNext();
}
function revealAllLeft() {
  G.round.a.map((_, i) => i).filter(i => !G.revealed.includes(i)).forEach((i, k) => setTimeout(() => revealLeft(i), k * 1300));
}

function nextRound() {
  if (G.stage !== "roundEnd" || G.leaving) return;
  clearTimeout(G._auto); closeCard(true);
  G.leaving = true;
  stage.querySelector(".scene")?.classList.add("exit");   // question + tiles animate out
  audio.play("whoosh");
  setTimeout(() => {
    if (screen !== "survey" || !G) return;
    G.leaving = false;
    if (G.ri === G.deck.length - 1) return finishSurvey();
    G.ri++; beginRound();
  }, 850);
}
/* once every tile is showing, roll straight into the next round */
function autoNext() {
  if (G.stage !== "roundEnd" || G.revealed.length < G.round.a.length) return;
  clearTimeout(G._auto);
  // hold the finished board on screen so everyone can read it, then the round card
  G._auto = setTimeout(() => showNextCard(), 4500);
}
function showNextCard() {
  if (screen !== "survey" || !G || G.stage !== "roundEnd") return;
  const last = G.ri === G.deck.length - 1;
  card(`<div class="next-card"><small>${last ? "That's the game!" : `Round ${G.ri + 1} complete`}</small>
    <div class="nc-scores"><span class="t0">${esc(tName(0))}<b>${G.scores[0]}</b></span><span class="t1">${esc(tName(1))}<b>${G.scores[1]}</b></span></div>
    <b>${last ? "Final results…" : `Round ${G.ri + 2} coming up!`}</b>${(last ? "" : audio.voice("vo-next-round"), "")}<div class="nc-bar"></div></div>`, "next", 4200);
  G._auto = setTimeout(() => nextRound(), 4300);
}

/* --- what the host can do right now (TV dock + remote use the same list) --- */
function hostControls() {
  if (!G) return [];
  switch (G.stage) {
    case "faceoff": return [{ a: "buzz", v: 0, label: `${tName(0)} buzzed first`, kind: "t0" }, { a: "buzz", v: 1, label: `${tName(1)} buzzed first`, kind: "t1" }];
    case "steal": if (!G.stealOpen) return [
      ...(teamRoster(1 - G.control).length > 1 ? [{ a: "stealNext", label: `Steal answerer: ${byPid(G.stealPid)?.name || "—"} · change ▸`, kind: "ghost" }] : []),
      { a: "stealOpen", label: "Open the steal answer ▶", kind: "gold", main: true }];
    // fall through
    case "faceoffAnswer": case "play": return [{ a: "strike", label: "✕  Not on the board", kind: "x", main: false }];
    case "choose": return [{ a: "choose", v: "play", label: "PLAY", kind: "gold", main: true }, { a: "choose", v: "pass", label: "PASS", kind: "red" }];
    case "roundEnd": return [
      ...(G.revealed.length < G.round.a.length ? [{ a: "revealAll", label: "Reveal the rest", kind: "ghost" }] : []),
      { a: "next", label: G.ri === G.deck.length - 1 ? "Final results ▶" : "Next round ▶", kind: "gold", main: true }];
  }
  return [];
}
const buzzerName = () => G.fo.buzzPid ? roster.find(x => x.pid === G.fo.buzzPid)?.name : faceoffPlayer(G.fo.order?.[0])?.name;
function prompt() {
  const st = G.stage;
  if (st === "intro") return "Get ready…";
  if (st === "faceoff") { const p = [faceoffPlayer(0), faceoffPlayer(1)]; return `FACE-OFF · ${p[0] ? esc(p[0].name) : esc(tName(0))} vs ${p[1] ? esc(p[1].name) : esc(tName(1))} · buzz in!`; }
  if (st === "faceoffAnswer") {
    const t = G.fo.order[G.fo.step]; const p = G.fo.step === 0 && G.fo.buzzPid ? roster.find(x => x.pid === G.fo.buzzPid) : faceoffPlayer(t);
    return G.fo.step === 0 ? `<b>${esc(p?.name || tName(t))}</b> buzzed in first! Give us your answer.` : (p?.name ? `<b>${esc(p.name)}</b> (${esc(tName(t))}), beat that answer!` : `<b>${esc(tName(t))}</b>, can you beat that answer?`);
  }
  if (st === "choose") { const w = byPid(G.fo.winnerPid); return w ? `<b>${esc(w.name)}</b> (${esc(tName(G.fo.winner))}): play or pass?` : `<b>${esc(tName(G.fo.winner))}</b>: play or pass?`; }
  if (st === "play") { const p = turnPlayer(G.control); return p && !hostTook() ? `<b>${esc(tName(G.control))}</b> · <b>${esc(p.name)}</b>, it's your turn. Give us an answer!` : `Next player on <b>${esc(tName(G.control))}</b>, give us an answer!`; }
  if (st === "steal") { const p = byPid(G.stealPid); return G.stealOpen ? `<b class="hot">STEAL</b> · ${esc(tName(1 - G.control))}${p ? ` · <b>${esc(p.name)}</b>, one answer!` : " captain, one answer!"}` : `<b class="hot">STEAL</b> · ${esc(tName(1 - G.control))}: huddle up!${p ? ` <b>${esc(p.name)}</b> gives the answer` : ""}`; }
  if (st === "award" || st === "reveal") return esc(G.awardMsg);
  if (st === "roundEnd") return G.revealed.length < G.round.a.length ? `${esc(G.awardMsg)} · Host: tap tiles to reveal the rest` : `${esc(G.awardMsg)} · ${G.ri === G.deck.length - 1 ? "Final results next!" : "Ready for the next round?"}`;
  return "";
}

function renderSurvey() {
  const r = G.round, rem = remoteOn();
  const controls = hostControls();
  const active = G.stage === "play" || G.stage === "choose" ? G.control ?? G.fo.winner : G.stage === "faceoffAnswer" ? G.fo.order[G.fo.step] : G.stage === "steal" ? 1 - G.control : null;
  stage.innerHTML = `
  <div class="scene game">
    <div class="spot-l"></div><div class="spot-r"></div>
    <header class="scorebar">
      ${[0, 1].map(t => `<div class="pod t${t} ${active === t ? "lit" : ""}">
        <div class="pod-name">${esc(tName(t))}</div>
        <div class="pod-score"><span id="score-${t}">${G.shown.scores[t]}</span></div>
        ${G.stage === "faceoffAnswer" && G.fo.order[0] === t ? `<div class="buzz-flag">${icon("bolt")} BUZZED IN${buzzerName() ? ` · ${esc(buzzerName())}` : ""}</div>` : ""}
        <div class="pod-roster">${teamRoster(t).map(p => `<i class="${(G.stage === "play" && G.control === t && turnPlayer(t)?.pid === p.pid) ? "on" : ""}">${esc(p.name)}</i>`).join("")}</div>
      </div>`).join(`<div class="bank-pod"><small><span class="lg">Round </span>${G.ri + 1}/${G.deck.length}</small><b id="bank">${G.shown.bank}</b><em>×${G.mult}</em></div>`)}
    </header>
    <section class="qbar"><span>${r.category === "Bible" ? "Bible Board" : "Holiday Board"} · ${esc(r.ref)}</span><h2 class="${r.q.length > 44 ? "long" : ""}">${esc(r.q)}</h2></section>
    <section class="board-shell">
      <div class="board-chrome"><div class="marquee"></div>
        <div class="board ${G.pending ? "suspense" : ""}">
          ${r.a.map(([ans, pts], i) => {
            const rev = G.revealed.includes(i);
            return `<button class="slat ${rev ? "rev" : ""} ${G.fresh.has(i) ? "flip" : ""} ${i === 0 && rev ? "top" : ""}" data-act="tile" data-v="${i}" style="--d:${i}" aria-label="${rev ? `${esc(ans)}, ${pts * G.mult} points` : `Answer ${i + 1}, hidden`}">
              <span class="slat-in"><span class="f front"><em>${i + 1}</em>${G.peek ? `<span class="peek">${esc(ans)} · ${pts * G.mult}</span>` : ""}</span>
              <span class="f back" aria-hidden="${!rev}">${rev ? `<span class="ans">${esc(ans)}</span><strong>${pts * G.mult}</strong>` : ""}</span></span></button>`;
          }).join("")}
        </div>
      </div>
    </section>
    ${G.said ? `<div class="said-bubble t${G.said.team} ${G.said.text.length > 24 ? "long" : ""}"><small>${esc(G.said.name)} says</small><b>“${esc(G.said.text)}”</b></div>` : ""}
    <footer class="lower-third">
      <div class="lt-left"><span class="lt-tag">${G.stage === "steal" ? "STEAL" : G.stage === "faceoff" || G.stage === "faceoffAnswer" ? "FACE-OFF" : G.stage === "play" ? esc(tName(G.control)) + "'s turn" : "ROUND " + (G.ri + 1)}</span><p>${prompt()}</p></div>
        ${G.msg ? `<div class="flash-pill ${/Strike|Time|Already|Nobody/.test(G.msg) ? "bad" : "good"}" key="${esc(G.msg)}">${esc(G.msg)}</div>` : ""}
      <div class="lt-right">
        <div id="clockSlot">${timerHTML()}</div>
        <div class="strikes">${Array.from({ length: STRIKES }, (_, i) => `<span class="${i < G.strikes ? "on" : ""}">✕</span>`).join("")}</div>
      </div>
    </footer>
    <div class="host-dock">
      ${LIVE.includes(G.stage) && !G.pending ? `<form class="tv-answer" data-form="tvAnswer" autocomplete="off">
        <input id="tvAnswer" placeholder="Type the answer…" maxlength="60" spellcheck="false" enterkeyhint="go">
        <button type="button" class="dbtn mic ${listening ? "on" : ""} ${SR ? "" : "nosr"}" data-act="act" data-v="listen:" aria-label="Answer by voice" title="Say the answer">${icon("mic")}</button>
        <button class="dbtn gold" type="submit">Check</button></form>` : ""}
      ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}
      ${controls.filter(c => G.stage !== "choose").map(c => `<button class="dbtn ${c.kind}" data-act="act" data-v="${c.a}:${c.v ?? ""}">${c.label}</button>`).join("")}
      ${LIVE.includes(G.stage) && !rem ? `<button class="dbtn ghost" data-act="act" data-v="peek:" title="Shows answers on screen">${icon("key")} ${G.peek ? "Hide" : "Peek"}</button>` : ""}
      ${G.stage === "roundEnd" && G.revealed.length < G.round.a.length ? `<span class="dock-tip">Tap a tile to reveal it</span>` : ""}`}
    </div>
    <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
  </div>`;
  G.fresh.clear();
  if (G.msg) { clearTimeout(G._msgT); const m = G.msg; G._msgT = setTimeout(() => { if (G && G.msg === m) { G.msg = ""; if (screen === "survey") render(); } }, 2600); }
  if (tvTyping) document.getElementById("tvAnswer")?.focus();
  countUp(document.getElementById("bank"), G.shown.bank, G.bank, 600); G.shown.bank = G.bank;
  [0, 1].forEach(t => { if (G.shown.scores[t] !== G.scores[t]) { countUp(document.getElementById(`score-${t}`), G.shown.scores[t], G.scores[t], 1300, () => audio.play("coin", { vol: 0.3 })); G.shown.scores[t] = G.scores[t]; } });
}

function finishSurvey() {
  const sc = G.scores;
  const winner = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
  const top = Object.entries(G.mvp).sort((x, y) => y[1] - x[1])[0];
  const mvpName = top ? roster.find(p => p.pid === top[0])?.name : null;
  go("results", { kind: "survey", winner, scores: sc, history: G.history, mvp: mvpName ? { name: mvpName, pts: top[1] } : null, title: winner === null ? "It's a TIE!" : `${tName(winner)} wins!`, sub: winner === null ? "Settle it with Fast Money!" : "Champions of Christmas" });
}

/* =========================================================
   FAST MONEY (host taps what each player said)
   ========================================================= */
let F = null;
const FM_SECS = [30, 35];              // player 1, player 2 (speaking an answer takes a few seconds)
/* Open-answer Fast Money: the player TYPES or SAYS each answer (their phone, or the TV box).
   Nothing about the survey is shown until the big reveal. Host remote can correct a match. */
function startFast(team = 0) {
  audio.play("gong"); keepAwake();
  F = { team, qs: freshPick(themed(FAST_MONEY_BANK, "fast"), "fm-recent", 5, x => x.q), phase: "intro", qi: 0, ans: [[], []], pick: [[], []], shown: [0, 0], shownTotal: 0, queue: [] };
  fmPrefill();
  go("fast");
}
/* The host nominates Player 1 and Player 2 (TV or remote, one shared choice), stored by player id.
   "Host types" = that player has no phone: they say the answers and the host types them on the TV. */
function fmPrefill() {
  const r = teamRoster(F.team);
  F.nom = [r[0]?.pid || null, r[1]?.pid || null];
  F.manual = [!r[0], !r[1]];
}
const fmNomOk = () => [0, 1].every(s => F.manual?.[s] || (F.nom?.[s] && teamRoster(F.team).some(p => p.pid === F.nom[s]))) && !(F.nom[0] && F.nom[0] === F.nom[1]);
const fmPlayer = i => (!F.manual?.[i] && byPid(F.nom?.[i])?.name) || `Player ${i + 1}`;
const fmLive = () => F.phase === "p1" || F.phase === "p2";
const fmReady = () => F.phase === "ready1" || F.phase === "ready2";
const fmPl = () => (F.phase === "p2" || F.phase === "rev2" || F.phase === "ready2") ? 1 : 0;
const fmTotal = () => [0, 1].reduce((s, p) => s + F.pick[p].reduce((a, ix, q) => a + (ix >= 0 && q < F.shown[p] ? F.qs[q].a[ix][1] : 0), 0), 0);
/* only the player whose turn it is may answer from a phone. Player 1's phone never answers for player 2:
   if the team has no second phone, player 2 answers out loud and the host types it on the main screen */
function fmMayAnswer(me) {
  if (!fmLive() || me.team !== F.team || P) return false;
  const pl = fmPl();
  return !F.manual[pl] && !!F.nom[pl] && F.nom[pl] === me.pid;
}
screens.fast = {
  enter() {
    if (F?.phase === "final") { audio.music("round"); return; }        // back from the win screen to read the answers
    audio.music("fastmoney");
    // don't say "Fast Money!" twice if the lobby just said it
    setTimeout(() => { if (Date.now() - fastIntroAt < 60000 || !audio.voice("vo-fast-money")) audio.play("transition", { vol: 0.6 }); }, 300);
  },
  render() {
    const ph = F.phase, pl = fmPl(), rem = remoteOn();
    const total = fmTotal();
    const rows = F.qs.map((q, qi) => `<div class="fm-row">
      ${[0, 1].map(p => {
        const shown = qi < F.shown[p], ix = F.pick[p][qi], said = F.ans[p][qi];
        if (!shown) return `<div class="fm-cell blank"></div>`;
        const fixedFrom = F.fixed?.[`${p}.${qi}`];
        const was = fixedFrom !== undefined ? `<small class="was-line host">Changed by host (said “${esc(fixedFrom)}”)</small>`
          : p === 1 && F.topWas?.includes(qi) ? `<small class="was-line">Top answer: ${esc(q.a[0][0])} · ${q.a[0][1]}</small>` : "";
        return `<div class="fm-cell ${ix >= 0 ? "hit" : "miss"} ${ix === 0 ? "top" : ""} ${was ? "has-was" : ""} flip">${(shownTxt => `<span><i class="said ${shownTxt.length > 16 ? "long" : ""}">${esc(shownTxt)}</i>${was}</span>`)(ix >= 0 ? q.a[ix][0] : said || "(pass)")}<b>${ix >= 0 ? q.a[ix][1] : 0}</b></div>`;
      }).join("")}${F.tops ? (qi < F.tops ? `<div class="fm-cell topans flip"><span><i class="said">${esc(q.a[0][0])}</i></span><b>${q.a[0][1]}</b></div>` : `<div class="fm-cell blank"></div>`) : ""}</div>`).join("");
    let center = "";
    if (ph === "intro") center = `<div class="fm-intro"><h1>FAST <span>MONEY</span></h1><p>Two players · five questions · type or say your answers · reach <b>200</b> together!</p>
      ${F.prev ? `<p class="fm-chase">${esc(tName(F.prev.team))} scored <b>${F.prev.total}</b>. ${esc(tName(F.team))}: beat ${F.prev.total} to win!</p>`
        : `<div class="fm-team">${[0, 1].map(t => `<button class="${F.team === t ? "on" : ""} t${t}" data-act="act" data-v="fmTeam:${t}">${esc(tName(t))}</button>`).join("")}</div>`}
      ${fmNomHTML()}
      <p class="small">${esc(fmPlayer(1))}: leave the room (or cover your ears) until it's your turn!</p></div>`;
    else if (fmReady()) center = `<div class="fm-intro fm-ready"><h1>PLAYER <span>${pl + 1}</span></h1>
      <p class="fm-hand"><b>${esc(fmPlayer(pl))}</b>${pl ? ", come back in! The questions are coming." : ", you're up first!"}</p>
      ${pl ? `<p class="small">${esc(fmPlayer(0))}: no hints! Stay quiet while ${esc(fmPlayer(1))} plays.</p>` : `<p class="small">${esc(fmPlayer(1))}: leave the room now (or face away and cover your ears).</p>`}
      <p class="fm-tap">${F.manual[pl] ? "Host: press Start when they're ready" : `${esc(fmPlayer(pl))}: tap <b>I'M READY</b> on your phone`}</p></div>`;
    else if (fmLive()) center = `<div class="fm-live"><div class="fm-clock" id="clockSlot">${timerHTML()}</div>
      <div class="fm-q" key="${F.qi}"><small>Player ${pl + 1}: ${esc(fmPlayer(pl))} · Question ${F.qi + 1} of 5</small><h2>${esc(F.qs[F.qi].q)}</h2></div>
      <div class="fm-dots">${F.qs.map((_, q) => `<i class="${F.ans[pl][q] !== undefined ? "done" : q === F.qi ? "now" : ""}"></i>`).join("")}</div></div>`;
    stage.innerHTML = `<div class="scene fast">
      ${rays()}
      <div class="fm-board-wrap ${center ? "hidden" : ""}"><div class="board-chrome"><div class="marquee"></div>
        <div class="fm-board ${F.tops ? "tops" : ""}"><div class="fm-heads"><span>${esc(fmPlayer(0))}</span><span>${esc(fmPlayer(1))}</span>${F.tops ? "<span>Top answer</span>" : ""}</div>${rows}<div class="fm-total"><small>TOTAL</small><b id="fmTotal">${F.shownTotal}</b><span>/ 200</span></div></div></div></div>
      ${center ? `<div class="fm-center">${center}</div>` : ""}
      <div class="host-dock wide">
        ${fmLive() ? `<form class="tv-answer" data-form="tvAnswer" autocomplete="off"><input id="tvAnswer" placeholder="Type ${esc(fmPlayer(pl))}'s answer…" maxlength="60" spellcheck="false" enterkeyhint="next">
          <button type="button" class="dbtn mic ${listening ? "on" : ""} ${SR ? "" : "nosr"}" data-act="act" data-v="listen:" aria-label="Answer by voice">${icon("mic")}</button><button class="dbtn gold" type="submit">Lock in</button></form>` : ""}
        ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}${fmControls().filter(c => !c.remoteOnly && !c.tvHide).map(c => `<button class="dbtn ${c.kind}" data-act="act" data-v="${c.a}:${c.v ?? ""}" ${c.off ? "disabled" : ""}>${c.label}</button>`).join("")}`}
      </div>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
    if (tvTyping || fmLive()) document.getElementById("tvAnswer")?.focus();
    const el = document.getElementById("fmTotal");
    if (total !== F.shownTotal) { countUp(el, F.shownTotal, total, 700); F.shownTotal = total; }
  }
};
/* the TV's nomination panel: tap a name for Player 1 / Player 2 (the remote gets the same choices as buttons) */
function fmNomHTML() {
  const r = teamRoster(F.team);
  return `<div class="fm-nom">${[0, 1].map(s => `<div class="fm-slot"><span class="fm-slot-h">Player ${s + 1} <em>${FM_SECS[s]} sec</em></span><div class="fm-chips">
    ${r.map(p => `<button class="${!F.manual[s] && F.nom[s] === p.pid ? "on" : ""} ${F.nom[1 - s] === p.pid && !F.manual[1 - s] ? "other" : ""}" data-act="act" data-v="fmNom:${s}.${p.pid}">${esc(p.name)}</button>`).join("")}
    <button class="ghost ${F.manual[s] ? "on" : ""}" data-act="act" data-v="fmNom:${s}.host" title="This player has no phone: they say the answers and the host types them">No phone · host types</button></div></div>`).join("")}
    ${fmNomOk() ? "" : `<p class="fm-warn">Pick two different players to start</p>`}</div>`;
}
function fmNom(v) {
  if (F.phase !== "intro") return;
  const i = String(v).indexOf("."), s = +String(v).slice(0, i), pid = String(v).slice(i + 1);
  if (s !== 0 && s !== 1) return;
  if (pid === "host") { F.manual[s] = true; F.nom[s] = null; }
  else {
    if (!teamRoster(F.team).some(p => p.pid === pid)) return;
    if (F.nom[1 - s] === pid) { F.nom[1 - s] = F.manual[s] ? null : F.nom[s]; if (!F.nom[1 - s]) F.manual[1 - s] = true; }   // swap the two
    F.nom[s] = pid; F.manual[s] = false;
  }
  audio.play("pop"); render();
}
function fmControls() {
  const ph = F.phase;
  if (P) return [];
  if (ph === "intro") {
    const r = teamRoster(F.team), ok = fmNomOk();
    const noms = [0, 1].flatMap(s => [...r.map(p => ({ a: "fmNom", v: `${s}.${p.pid}`, label: `P${s + 1}: ${p.name}${!F.manual[s] && F.nom[s] === p.pid ? " ✓" : ""}`, kind: `t${F.team} ${!F.manual[s] && F.nom[s] === p.pid ? "on" : ""}`, tvHide: true })),
      { a: "fmNom", v: `${s}.host`, label: `P${s + 1}: no phone, host types${F.manual[s] ? " ✓" : ""}`, kind: `ghost ${F.manual[s] ? "on" : ""}`, tvHide: true }]);
    return [...noms, { a: "fmStart", v: 0, label: ok ? `Start ${fmPlayer(0)}: ${FM_SECS[0]} seconds` : "Pick two different players", kind: "gold", main: true, off: !ok }];
  }
  if (fmReady()) return [{ a: "fmGo", label: `Start ${fmPlayer(fmPl())} now${F.manual[fmPl()] ? "" : " (skip I'm ready)"}`, kind: "gold", main: true }];
  if (fmLive()) return [{ a: "fmPass", label: "Pass (come back later)", kind: "ghost" }];
  if (ph === "rev2" && F.wrapping) return [];                       // moving on by itself
  if (ph === "rev1" || ph === "rev2") {
    const p = ph === "rev1" ? 0 : 1, out = [];
    // host remote only: a separate, clearly-labelled step (it opens a panel on the host's phone)
    if (F.shown[p] > 0) out.push({ a: "fmFixMenu", label: "✎ Fix an answer's match", kind: "ghost", remoteOnly: true });
    if (F.shown[p] < 5) return [{ a: "fmReveal", label: `Reveal answer ${F.shown[p] + 1} ▶`, kind: "gold", main: true }, ...out];
    if (ph === "rev1") return [{ a: "fmStart", v: 1, label: `Bring back ${fmPlayer(1)} (Player 2) ▶`, kind: "red", main: true }, ...out];
    const tops = (F.tops || 0) < 5 ? [{ a: "fmTops", label: "Reveal the top answers", kind: "ghost" }] : [];
    if (!F.prev) return [...tops, { a: "fmDone", label: "End here (one team)", kind: "ghost" }, { a: "fmNextTeam", label: `${tName(1 - F.team)}'s turn ▶`, kind: "gold", main: true }, ...out];
    return [...tops, { a: "fmDone", label: "Final result ▶", kind: "gold", main: true }, ...out];
  }
  if (ph === "final") return [...((F.tops || 0) < 5 ? [{ a: "fmTops", label: "Reveal the top answers", kind: "ghost" }] : []), { a: "fmDone", label: "Back to the celebration ▶", kind: "gold", main: true }];
  return [];
}
/* a typed / spoken answer for the current Fast Money question */
function fmSubmit(text, who = null, alts = []) {
  text = String(text || "").trim();
  if (!fmLive() || !text) return;
  const pl = fmPl(), ix = bestMatch(text, alts, F.qs[F.qi].a);
  if (pl === 1 && ix >= 0 && ix === F.pick[0][F.qi]) {           // same answer as player 1
    audio.play("buzzer"); setTimeout(() => { if (!audio.voice("vo-duplicate")) audio.voice("vo-try-again"); }, 450);
    card(`<div class="banner-card hot"><b>DUPLICATE!</b><small>Already said. Try again!</small></div>`, "banner", 1200);
    if (who) room?.sendTo(who.pid, { t: "result", kind: "again", msg: "Already said! Try another answer." });
    return;
  }
  F.ans[pl][F.qi] = text; F.pick[pl][F.qi] = ix;
  audio.play("pop");
  fmAdvance();
}
function fastAct(a, v) {
  if (a === "fmTeam" && F.phase === "intro") { if (F.team !== +v) { F.team = +v; fmPrefill(); } audio.play("pop"); return render(); }
  if (a === "fmNom") return fmNom(v);
  if (a === "fmStart") {
    const pl = +v;
    if (pl === 0 && (F.phase !== "intro" || !fmNomOk())) return;
    if (pl === 1 && !(F.phase === "rev1" && F.shown[0] >= 5)) return;
    if (pl === 1 && !F.manual[1] && !teamRoster(F.team).some(p => p.pid === F.nom[1])) F.manual[1] = true;   // player 2's phone left: host types
    // handoff: nothing about the questions appears until the right player says they're ready (or the host starts)
    F.phase = pl ? "ready2" : "ready1";
    audio.play("transition", { vol: 0.6 });
    if (pl === 0 && F.manual[0]) return fastAct("fmGo");      // no phone: the host's Start press IS the manual start
    if (pl) card(`<div class="banner-card hot"><small>Handoff</small><b>Bring ${esc(fmPlayer(1))} back in!</b><small>Player 2</small></div>`, "banner", 2200);
    return render();
  }
  if (a === "fmGo" || a === "fmReadyGo") {
    if (!fmReady()) return;
    const pl = fmPl(); F.phase = pl ? "p2" : "p1"; F.qi = 0; F.queue = [1, 2, 3, 4];
    audio.play("transition", { vol: 0.6 });
    // "Player 1, you have 30 seconds…": the clock starts when the host finishes talking.
    // (The older recordings say 20 / 25 seconds, so they only play once re-recorded files exist.)
    const vo = pl ? "vo-fm-player2-35" : "vo-fm-player1-30", secs = FM_SECS[pl];
    const said = audio.voice(vo);
    if (!said) card(`<div class="banner-card"><small>${esc(fmPlayer(pl))}</small><b>${secs} seconds on the clock!</b></div>`, "banner", 1600);
    const wait = said ? Math.min(9000, audio.voiceLeft() * 1000 + 200) : 1600;
    Object.assign(T, { left: secs, max: secs });
    render();
    clearTimeout(F._go);
    const f = F;
    F._go = setTimeout(() => { if (screen === "fast" && F === f && fmLive() && !P) setTimer(secs, () => fmEnd(false), true); }, wait);
    return;
  }
  if (a === "fmPass" && fmLive()) {
    if (F.queue.length) { F.queue.push(F.qi); audio.play("whoosh", { vol: 0.5 }); return fmAdvance(); }
    F.ans[fmPl()][F.qi] = ""; F.pick[fmPl()][F.qi] = -1; return fmAdvance();
  }
  if (a === "fmReveal") {
    const p = F.phase === "rev1" ? 0 : 1; if (F.shown[p] >= 5 || F._revealing) return;
    const qn = F.shown[p], ix = F.pick[p][qn];
    F._revealing = true;
    audio.play("whoosh", { vol: 0.5 });
    card(`<div class="fm-qflash"><small>Question ${qn + 1}</small><b>${esc(F.qs[qn].q)}</b><em>${esc(fmPlayer(p))} said…</em></div>`, "fmq", 1700).then(() => {
    F._revealing = false;
    if (screen !== "fast") return;
    F.shown[p]++;
    render();
    setTimeout(() => {
      if (ix >= 0) {
        audio.play("chime");
        if (ix === 0) { setTimeout(() => audio.play("top"), 250); setTimeout(() => audio.voice("vo-top-answer"), 650); confetti(70, { x: 0.5, y: 0.4 }); }
      } else audio.wrong();
      if (p === 1 && ix !== 0) {                 // player 2 missed the #1 answer: "The top answer was…"
        const q = F.shown[p] - 1;
        setTimeout(() => {
          if (screen !== "fast") return;
          audio.voice("vo-top-was");
          setTimeout(() => { if (screen !== "fast") return; (F.topWas ||= []).push(q); audio.play("chime", { rate: 1.1 }); render(); }, 1300);
        }, ix >= 0 ? 1100 : 1500);
      }
      // 200 reached: celebrate. The first team then hands over (both teams always get a turn);
      // the second team wins on the spot once it has 200 AND more than the first team
      const tot = fmTotal();
      if (!F.won && tot >= 200 && (!F.prev || tot > F.prev.total)) {
        F.won = true; audio.play("cheer", { vol: 0.6 }); strobe("party", 1800);
        if (F.prev) setTimeout(() => { if (screen === "fast") fmFinish(); }, 1800);
        else { card(`<div class="banner-card t${F.team}"><small>${esc(tName(F.team))} reached 200!</small><b>${tot} points</b><small>${esc(tName(1 - F.team))} gets a turn to beat it</small></div>`, "banner", 2600); fmWrapUp(2800); }
      }
      // last answer of the team's turn and no 200: wrap up and move on by itself
      else if (p === 1 && F.shown[1] === 5 && !F.won) fmWrapUp(ix === 0 ? 2000 : 3400);
    }, 180);
    });
    return;
  }
  if (a === "fmTops") {
    if (F._topsRunning) return;
    F._topsRunning = true;
    const step = () => {
      if (screen !== "fast" || !F || F.tops >= 5) { if (F) F._topsRunning = false; if (screen === "fast") render(); return; }
      F.tops = (F.tops || 0) + 1; render(); audio.play("chime", { rate: 1.08 });
      setTimeout(step, 1300);
    };
    step();
    return;
  }
  if (a === "fmFix") {
    const [p, q, i] = String(v).split(".").map(Number);
    if (!F.pick[p] || q >= F.shown[p]) return;
    F.pick[p][q] = i;
    (F.fixed ||= {})[`${p}.${q}`] = F.ans[p][q] || "(pass)";            // remember what the player actually said
    F.ans[p][q] = i >= 0 ? F.qs[q].a[i][0] : (F.ans[p][q] || "");      // board shows the answer the host chose
    audio.play(i >= 0 ? "chime" : "nope");
    card(`<div class="banner-card"><small>Host changed question ${q + 1}</small><b>${i >= 0 ? `${esc(F.qs[q].a[i][0])} · ${F.qs[q].a[i][1]}` : "No match · 0"}</b></div>`, "banner", 1600);
    render();
    return;
  }
  if (a === "fmDone") return fmFinish();
  if (a === "fmNextTeam" && !F.prev) {
    const prev = { team: F.team, total: fmTotal() };
    clearTimeout(F._go);
    F = { team: 1 - prev.team, prev, qs: freshPick(themed(FAST_MONEY_BANK, "fast"), "fm-recent", 5, x => x.q), phase: "intro", qi: 0, ans: [[], []], pick: [[], []], shown: [0, 0], shownTotal: 0, queue: [] };
    fmPrefill();
    audio.play("whoosh"); freshScene = true; render();
    card(`<div class="banner-card t${F.team}"><small>${esc(tName(prev.team))} scored ${prev.total}</small><b>${esc(tName(F.team))}'s turn!</b></div>`, "banner", 2200);
    setTimeout(() => turnVoice(F.team), 900);
  }
}
/* the team's ten answers are out and they missed 200: "Well tried…", then team 2 (or the final result) */
function fmWrapUp(delay) {
  const f = F; f.wrapping = true; render();
  setTimeout(() => {
    if (F !== f || screen !== "fast") return;
    const total = fmTotal(), close = total >= 150 && total < 200;
    const vo = total >= 200 ? null : close ? "vo-well-tried" : total < 90 ? "vo-better-luck" : null;
    const said = vo && audio.voice(vo);
    audio.play(close ? "ooh" : "nope", { vol: 0.6 });
    card(`<div class="banner-card ${close ? "hot" : ""}"><small>${esc(tName(f.team))} finished with</small><b>${total} points${close ? " · so close!" : ""}</b><small>${f.prev ? "Let's see who wins…" : `${esc(tName(1 - f.team))}, you're up next!`}</small></div>`, "banner", 3000);
    const wait = Math.max(3300, said ? audio.length(vo) * 1000 + 900 : 0);
    setTimeout(() => { if (F !== f || screen !== "fast") return; if (!f.prev) fastAct("fmNextTeam"); else fmFinish(); }, wait);
  }, delay);
}
function fmFinish() {
  const total = fmTotal();
  if (F.prev) {                                   // both teams played: the higher score wins (a tie is a tie)
    const t = [0, 0]; t[F.prev.team] = F.prev.total; t[F.team] = total;
    const w = t[0] === t[1] ? null : t[0] > t[1] ? 0 : 1, won = w !== null && t[w] >= 200;
    return go("results", { kind: "fast", fmTeams: t, winner: w, won, scores: [Math.max(...t)],
      title: w === null ? "It's a TIE!" : `${tName(w)} wins!`,
      sub: won ? `Fast Money: ${t[w]} points!` : "Nobody hit 200. Highest score wins!" });
  }
  const won = total >= 200;
  go("results", { kind: "fast", winner: won ? 0 : null, won, scores: [total], title: won ? "FAST MONEY WIN!" : `${total} points!`, sub: won ? `${tName(F.team)} beat 200!` : total > 150 ? "So close! Run it back!" : total >= 90 ? "Nice try! Play again to reach 200" : "Better luck next time!" });
}
function fmAdvance() { if (!F.queue.length) return fmEnd(true); F.qi = F.queue.shift(); render(); }
/* early = all five answered before the clock ran out (no "time's up" over the last answer) */
function fmEnd(early = false) {
  stopClock(); clearTimeout(F._go);
  const pl = fmPl();
  for (let q = 0; q < 5; q++) if (F.ans[pl][q] === undefined) { F.ans[pl][q] = ""; F.pick[pl][q] = -1; }
  F.phase = pl ? "rev2" : "rev1";
  if (early) {
    audio.play("chime", { rate: 1.1 });
    setTimeout(() => audio.voice(pl ? "vo-need-200" : "vo-fm-reveal"), 500);
    card(`<div class="banner-card"><b>All five locked in!</b><small>${T.left > 0 ? `${T.left} seconds to spare · ` : ""}Let's see what the survey says…</small></div>`, "banner", 1800);
  } else {
    audio.play("timeup");
    const next = pl ? "vo-need-200" : "vo-fm-reveal";
    setTimeout(() => { if (audio.voice("vo-times-up")) setTimeout(() => audio.voice(next), 1500); else audio.voice(next); }, 300);
    card(`<div class="banner-card"><b>Time!</b><small>Let's see what the survey says…</small></div>`, "banner", 1600);
  }
  render();
}

/* =========================================================
   NAME THAT CAROL: a clip plays, first team to buzz names the carol
   ========================================================= */
let C = null;
const CAROL_ROUNDS = 8, CAROL_FAST = 10, CAROL_ANSWER = 10;
/* The clock: while the carol plays it counts down the clip (pauses on a buzz).
   After a buzz the team gets 10 seconds to name it. Buzz in the first 10 seconds of music = 20 points, later = 10. */
function startCarol() {
  audio.play("gong"); keepAwake();
  C = { deck: freshPick(CAROLS, "carol-recent", CAROL_ROUNDS, x => x.id), i: 0, scores: [0, 0], stage: "intro", locked: [], buzz: null, buzzPid: null, clip: null, result: null };
  go("carol");
  carolRound();
}
const carolNow = () => C.deck[C.i];
async function carolRound() {
  C.stage = "intro"; C.locked = []; C.buzz = null; C.buzzPid = null; C.result = null; C.said = null; C.steal = false;
  C.clip?.stop(); clearInterval(C._tick); resetClock();
  C.clip = audio.clip(`assets/carols/${carolNow().id}.mp3`);
  C.clip.onend = () => { if (screen === "carol" && C.stage === "listen") carolReveal(false); };
  freshScene = true; render();
  audio.music(null);
  audio.play("timpani"); strobe("sweep", 2000);
  await card(`<div class="round-card"><div class="rc-kicker">Carol ${C.i + 1} of ${C.deck.length}</div>
    <div class="rc-coin note"><span>♪</span></div><div class="rc-title">Name That Carol!</div><div class="rc-sub">Buzz in as soon as you know it</div></div>`, "round", 2200);
  if (screen !== "carol") return;
  await C.clip.ready;
  if (screen !== "carol") return;
  C.stage = "listen"; render(); C.clip.play(); carolClock();
}
function carolClock() {
  clearInterval(C._tick);
  const c = C;
  const upd = () => {
    if (screen !== "carol" || C !== c) return clearInterval(c._tick);
    if (c.stage !== "listen") return;                       // the answer clock owns the dial
    const d = c.clip.buf?.duration || 30;
    showClock(Math.ceil(d - c.clip.elapsed()), Math.round(d));
  };
  upd(); c._tick = setInterval(upd, 250);
}
function carolBuzz(t, pid = null) {
  if (C?.stage !== "listen" || C.locked.includes(t)) return;
  C.clip.pause();
  C.buzz = t; C.buzzPid = pid; C.stage = "answer";
  audio.buzzer(t); strobe("flash", 700);
  const who = pid ? roster.find(p => p.pid === pid)?.name : null;
  card(`<div class="buzz-card t${t}"><div class="burst"></div><small>Buzzed in!</small><b>${esc(tName(t))}</b>${who ? `<em>${esc(who)}, name that carol!</em>` : ""}</div>`, "buzz", 1400);
  render();
  setTimer(CAROL_ANSWER, () => carolJudge(false), true);
}
/* a typed/spoken title: correct only if this carol is the BEST match among all carols */
function carolGuess(text, alts = []) {
  if (C?.stage !== "answer" || !String(text).trim()) return;
  // right = a strong match for THIS carol, no other carol fits better, and most of the title was said ("god rest ye merry" counts)
  const now = carolNow(), mine = [now.title, 1, now.aliases || []], others = CAROLS.filter(c => c !== now).map(c => [c.title, 1, c.aliases || []]);
  const ok = [text, ...alts].some(t => { const sc = answerScore(t, mine); return sc >= 0.7 && coverage(t, mine) >= 0.6 && !others.some(o => answerScore(t, o) > sc); });
  C.said = text;
  carolJudge(ok);
}
function carolJudge(ok) {
  if (C?.stage !== "answer") return;
  stopClock();
  const t = C.buzz, pid = C.buzzPid;
  if (ok) {
    const pts = C.clip.elapsed() <= CAROL_FAST ? 20 : 10;
    C.scores[t] += pts;
    if (pid && room) room.sendTo(pid, { t: "result", kind: "correct", answer: carolNow().title, pts });
    return carolReveal(true, t, pts);
  }
  audio.wrong(); setTimeout(() => audio.play("gasp", { vol: 0.7 }), 500);
  if (pid && room) room.sendTo(pid, { t: "result", kind: "wrong", text: C.said, strikes: 0, msg: "Not this carol!" });
  C.locked.push(t);
  if (C.locked.length >= 2) return carolReveal(false);
  // the other team gets a STEAL buzzer: the first player to claim it is the only one who answers
  C.steal = true; C.said = null;
  carolOpenClaim(1 - t, true);
}
/* claim stage: every phone on `team` gets a STEAL buzzer; no phones there = the host types their answer */
function carolOpenClaim(team, banner) {
  C.stage = "claim"; C.claimTeam = team; C.buzz = null; C.buzzPid = null;
  if (!teamRoster(team).length) { C.stage = "answer"; C.buzz = team; render(); return setTimer(CAROL_ANSWER, () => carolJudge(false), true); }
  if (banner) card(`<div class="banner-card hot"><small>Not quite!</small><b>${esc(tName(team))}: STEAL!</b><small>First to tap STEAL answers for the team</small></div>`, "banner", 1600);
  render();
  setTimer(CAROL_ANSWER, () => { if (C?.stage === "claim") carolReveal(false); }, true);
}
function carolClaim(team, pid = null) {
  if (C?.stage !== "claim" || team !== C.claimTeam) return;
  stopClock();
  C.buzz = team; C.buzzPid = pid; C.stage = "answer";
  audio.buzzer(team); strobe("flash", 600);
  const who = byPid(pid)?.name;
  card(`<div class="buzz-card t${team}"><div class="burst"></div><small>Steal!</small><b>${esc(tName(team))}</b>${who ? `<em>${esc(who)}, name that carol!</em>` : "<em>Say it, the host types it</em>"}</div>`, "buzz", 1300);
  render();
  setTimer(CAROL_ANSWER, () => carolJudge(false), true);
}
function carolReveal(won, t = null, pts = 0) {
  clearInterval(C._tick); resetClock();
  C.stage = "reveal"; C.result = { won, t, pts };
  const c = C, ring = () => { if (screen === "carol" && C === c && c.stage === "reveal" && !c.clip.playing) c.clip.play(); };   // let the carol ring out under the reveal
  if (won) {
    sayCorrect();
    setTimeout(() => audio.play("applause", { vol: 0.6 }), 900); setTimeout(() => audio.play("cheer", { vol: 0.45 }), 1100);
    strobe("gold", 1800); confetti(90, { x: 0.5, y: 0.4 });
    setTimeout(ring, 1700);                       // after the "Correct answer!" voice, not on top of it
  } else { audio.play("chime"); ring(); }
  render();
}
function carolNext() {
  if (C.stage !== "reveal") return;
  C.clip?.stop();
  if (C.i === C.deck.length - 1) {
    const sc = C.scores, w = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
    return go("results", { kind: "carol", winner: w, scores: sc, title: w === null ? "It's a TIE!" : `${tName(w)} wins!`, sub: "Name That Carol champions" });
  }
  C.i++; audio.play("whoosh"); carolRound();
}
function carolAct(a, v) {
  if (a === "cBuzz") return carolBuzz(+v);
  if (a === "cClaimHost") return carolClaim(C.claimTeam, null);
  if (a === "cRight") return carolJudge(true);
  if (a === "cWrong") return carolJudge(false);
  if (a === "cReveal" && (C.stage === "listen" || C.stage === "answer" || C.stage === "claim")) { C.clip.pause(); stopClock(); return carolReveal(false); }
  if (a === "cNext") return carolNext();
  if (a === "listen") return listenTV();
}
function carolControls() {
  if (!C) return [];
  if (C.stage === "listen") return [{ a: "cBuzz", v: 0, label: `${tName(0)} buzzed`, kind: "t0" }, { a: "cBuzz", v: 1, label: `${tName(1)} buzzed`, kind: "t1" }, { a: "cReveal", label: "Reveal the title", kind: "ghost" }];
  if (C.stage === "answer" && C.buzz !== null) return [{ a: "cRight", label: "✓ Correct", kind: "gold" }, { a: "cWrong", label: "✕ Wrong", kind: "x" }];
  if (C.stage === "claim") return [{ a: "cClaimHost", label: `${tName(C.claimTeam)} answers out loud (host types)`, kind: `t${C.claimTeam}` }, { a: "cReveal", label: "Reveal the title", kind: "ghost" }];
  if (C.stage === "reveal") return [{ a: "cNext", label: C.i === C.deck.length - 1 ? "Final results ▶" : "Next carol ▶", kind: "gold", main: true }];
  return [];
}
screens.carol = {
  enter() { audio.music(null); },
  render() {
    const c = carolNow(), st = C.stage, rem = remoteOn(), res = C.result;
    const eq = Array.from({ length: 24 }, (_, i) => `<i style="--i:${i}"></i>`).join("");
    stage.innerHTML = `<div class="scene carol">
      <div class="spot-l"></div><div class="spot-r"></div>
      <header class="scorebar">${[0, 1].map(t => `<div class="pod t${t} ${C.buzz === t || (C.stage === "claim" && C.claimTeam === t) ? "lit" : ""} ${C.locked.includes(t) && st !== "reveal" ? "out" : ""}"><div class="pod-name">${esc(tName(t))}</div><div class="pod-score"><span>${C.scores[t]}</span></div></div>`).join(`<div class="bank-pod"><small class="unit">Carol</small><b>${C.i + 1}</b><em>of ${C.deck.length}</em></div>`)}</header>
      <section class="carol-stage ${st}">
        <div class="vinyl ${st === "listen" || st === "reveal" ? "spin" : ""}"><div class="label">♪</div></div>
        <div class="eq ${st === "listen" || st === "reveal" ? "on" : ""}">${eq}</div>
        <div class="notes"><span>♪</span><span>♫</span><span>♪</span><span>♬</span><span>♫</span></div>
        ${st === "reveal" ? `<div class="carol-title"><small>${res?.won ? `${esc(tName(res.t))} +${res.pts}` : "The carol was"}</small><b>${esc(c.title)}</b></div>` : `<div class="carol-hint">${st === "answer" ? `<b>${esc(tName(C.buzz ?? 0))}</b>${byPid(C.buzzPid) && !hostTook() ? ` · <b>${esc(byPid(C.buzzPid).name)}</b>` : ""}, name that carol!` : st === "claim" ? `<b>${esc(tName(C.claimTeam))}</b>: STEAL! First to tap answers` : st === "listen" ? "Listen… buzz in when you know it!" : "Get ready…"}</div>`}
      </section>
      <footer class="lower-third"><div class="lt-left"><span class="lt-tag">${st === "answer" ? "ANSWER" : st === "reveal" ? "REVEAL" : st === "claim" ? "STEAL" : "LISTEN"}</span><p>${st === "listen" ? `Phones: hit <b>BUZZ</b>! First ${CAROL_FAST} seconds = <b>20 points</b>` : st === "claim" ? `${esc(tName(C.claimTeam))}: tap <b>STEAL</b> on your phone` : st === "answer" ? `${byPid(C.buzzPid) && !hostTook() ? `<b>${esc(byPid(C.buzzPid).name)}</b> (${esc(tName(C.buzz))}): t` : "T"}ype or say the carol's name` : st === "reveal" ? (res?.won ? "Correct!" : "Nobody got it this time.") : ""}</p></div>
        <div class="lt-right"><div id="clockSlot">${timerHTML()}</div></div></footer>
      <div class="host-dock wide">
        ${st === "answer" ? `<form class="tv-answer" data-form="tvAnswer" autocomplete="off"><input id="tvAnswer" placeholder="Type the carol's name…" maxlength="60" spellcheck="false" enterkeyhint="go">
          <button type="button" class="dbtn mic ${listening ? "on" : ""} ${SR ? "" : "nosr"}" data-act="act" data-v="listen:" aria-label="Answer by voice">${icon("mic")}</button><button class="dbtn gold" type="submit">Check</button></form>` : ""}
        ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}${carolControls().map(x => `<button class="dbtn ${x.kind}" data-act="act" data-v="${x.a}:${x.v ?? ""}">${x.label}</button>`).join("")}`}
      </div>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
  }
};

/* =========================================================
   CLUE ROUNDS (buzz-in): Emoji Pictionary · Who Am I? · Finish the Verse · Zoom Reveal
   Clues come out one by one; first team to buzz names it. 30 → 20 (all clues out) → 10 (letter hint).
   ========================================================= */
let E = null;
const LEVEL_NAME = { 1: "Easy", 2: "Medium", 3: "Hard" };
/* easy → hard: 3 easy, 3 medium, 2 hard; each level avoids recently seen ones */
/* Bible or Holiday for each round's content (rounds that are all Bible, like Who Am I?, have no entry) */
const BIBLE_Q = /bible|jesus|mary|joseph|shepherd|angel|wise men|bethlehem|stable|manger|gospel|donkey|herod|nativity|isaiah|prophet|christmas story|heaven|god\b|church|pray|psalm|scripture/i;
const THEME = {
  emoji: x => /Christmas Story|Bible/.test(x.c) ? "Bible" : "Holiday",
  zoom: x => ["sheep", "camel", "angel", "crown", "star", "candle"].includes(x.id) ? "Bible" : "Holiday",
  fact: x => /\d:\d|Luke|Matthew|Micah|Bible|Gospel/.test(x.n) ? "Bible" : "Holiday",
  odd: x => x.t,
  order: x => x.d === 1 ? "Holiday" : "Bible",
  fast: x => BIBLE_Q.test(x.q) ? "Bible" : "Holiday",
};
/* the chosen theme first; if a theme runs short, the other kind tops it up so a game is never cut short */
function themed(bank, kind) {
  const m = S.settings.mix, f = THEME[kind];
  if (m === "Mixed" || !f) return bank;
  const mine = bank.filter(x => f(x) === m);
  return mine.length ? mine : bank;
}
function leveled(bank, key, idOf, plan = [[1, 3], [2, 3], [3, 2]], kind = "") {
  const full = bank, pool = themed(bank, kind), n = plan.reduce((a, [, k]) => a + k, 0);
  const fill = list => { const have = new Set(list.map(idOf)); return list.concat(shuffle(pool.filter(x => !have.has(idOf(x)))), shuffle(full.filter(x => !have.has(idOf(x)) && !pool.includes(x)))).slice(0, n); };
  bank = pool;
  const lv = +S.settings.level;
  if (lv >= 1 && lv <= 3) {                       // one chosen level; borrow from the nearest level if it runs short
    const mine = freshPick(bank.filter(x => x.d === lv), `${key}-${lv}`, n, idOf);
    const extra = shuffle(bank.filter(x => x.d !== lv)).sort((a, b) => Math.abs(a.d - lv) - Math.abs(b.d - lv));
    return fill(mine.concat(extra).slice(0, n));
  }
  return fill(plan.flatMap(([d, k]) => freshPick(bank.filter(x => x.d === d), `${key}-${d}`, k, idOf)));
}
const CLUE = {
  emoji: { title: "Emoji Pictionary", unit: "Puzzle", bank: EMOJI_PUZZLES, key: "emoji-recent", music: "theme", secs: 30, step: 4, hint: 10,
           clues: p => p.e, tag: p => p.c, coin: p => p.e[0], ask: "What do these emojis spell? Buzz in!", q: (p, n) => p.e.slice(0, n).join(" ") },
  who:   { title: "Who Am I?", unit: "Mystery", bank: WHO_AM_I, key: "who-recent", music: "game", secs: 36, step: 7, hint: 10,
           clues: p => p.c, tag: () => "Christmas story", coin: () => "?", ask: "Who or what am I? Buzz in!", q: (p, n) => p.c.slice(0, n).join(" · ") },
  verse: { title: "Finish the Verse", unit: "Verse", bank: VERSES, key: "verse-recent", music: "game", secs: 25, step: 0, fast: 12, hint: 10, solo: true,
           clues: p => [p.v], tag: p => p.r, coin: () => "📖", ask: "What's the missing word? Buzz in!", q: p => p.v },
  zoom:  { title: "Zoom Reveal", unit: "Picture", bank: ZOOM_PICS, key: "zoom-recent", music: "theme", secs: 30, step: 5, hint: 10,
           clues: () => [1, 2, 3, 4], tag: () => "What's in the picture?", coin: () => "🔍", ask: "What is it? Buzz in!", q: () => "🔍 Look at the TV!" }
};
const ZOOM_SCALE = [9, 5.5, 3.2, 1.9, 1];         // close-up → full picture
const CLUE_ANSWER = 10;
const cfg = () => CLUE[E.kind];
const emojiNow = () => E.deck[E.i];
const clueCount = () => cfg().clues(emojiNow()).length;
function startEmoji(kind = "emoji") {
  audio.play("gong"); keepAwake();
  const c = CLUE[kind];
  E = { kind, deck: leveled(c.bank, c.key, x => x.a + (x.r || ""), undefined, kind), i: 0, scores: [0, 0], stage: "intro", locked: [], buzz: null, buzzPid: null,
        shown: 0, left: c.secs, hint: false, worth: 30, fresh: -1, result: null, said: null };
  go("emoji");
  emojiRound();
}
const emojiWorth = () => {
  if (E.hint) return 10;
  const c = cfg();
  if (E.shown < clueCount()) return 30;
  return c.fast && c.secs - E.left < c.fast ? 30 : 20;
};
/* the answer as letter tiles: blanks, first letters after the hint, the full answer at the reveal */
function emojiTiles(text, mode) {
  return text.split(" ").map(w => `<span class="ew">${[...w].map((ch, i) => /[A-Za-z]/.test(ch)
    ? `<i class="${mode === "all" || (mode === "hint" && i === 0) ? "on" : ""}">${mode === "all" || (mode === "hint" && i === 0) ? esc(ch.toUpperCase()) : ""}</i>`
    : `<i class="p">${esc(ch)}</i>`).join("")}</span>`).join("");
}
async function emojiRound() {
  clearInterval(E._iv);
  const c = cfg(), p = emojiNow();
  Object.assign(E, { stage: "intro", locked: [], buzz: null, buzzPid: null, shown: 0, left: c.secs, hint: false, worth: 30, fresh: -1, result: null, said: null, steal: false });
  resetClock();
  freshScene = true; render();
  audio.music(c.music);
  audio.play("timpani"); strobe("sweep", 2000);
  await card(`<div class="round-card"><div class="rc-kicker">${c.unit} ${E.i + 1} of ${E.deck.length} · ${LEVEL_NAME[p.d]}</div>
    <div class="rc-coin emo-coin"><span>${esc(c.coin(p))}</span></div><div class="rc-title">${esc(c.title)}!</div><div class="rc-sub">Buzz in as soon as you know it</div></div>`, "round", 2300);
  if (screen !== "emoji") return;
  E.stage = "solve"; E.shown = 1; E.fresh = 0;
  audio.play("pop");
  render(); emojiRun();
}
/* one tick a second while solving: next clue every few seconds, a letter hint near the end */
function emojiRun() {
  clearInterval(E._iv);
  const e = E, c = cfg();
  showClock(e.left, c.secs);
  e._iv = setInterval(() => {
    if (screen !== "emoji" || E !== e || e.stage !== "solve") return clearInterval(e._iv);
    e.left--;
    const gone = c.secs - e.left;
    let changed = false;
    if (c.step && e.shown < clueCount() && gone >= e.shown * c.step) { e.fresh = e.shown; e.shown++; audio.play(e.kind === "zoom" ? "whoosh" : "pop", { vol: 0.7 }); changed = true; }
    if (c.fast && gone === c.fast) changed = true;                       // "worth 30" → "worth 20" label
    if (!e.hint && e.left <= c.hint) { e.hint = true; audio.play("magic", { vol: 0.6 }); changed = true; }
    if (e.left <= 5 && e.left > 0) audio.tick(e.left <= 3);
    if (e.left <= 0) { clearInterval(e._iv); audio.play("timeup"); return emojiReveal(false); }
    if (changed) render(); else showClock(e.left, c.secs);
  }, 1000);
}
function emojiBuzz(t, pid = null) {
  if (E?.stage !== "solve" || E.locked.includes(t)) return;
  clearInterval(E._iv);
  E.worth = emojiWorth();
  E.buzz = t; E.buzzPid = pid; E.stage = "answer";
  audio.buzzer(t); strobe("flash", 700);
  const who = pid ? roster.find(p => p.pid === pid)?.name : null;
  card(`<div class="buzz-card t${t}"><div class="burst"></div><small>Buzzed in for ${E.worth}!</small><b>${esc(tName(t))}</b>${who ? `<em>${esc(who)}, what is it?</em>` : ""}</div>`, "buzz", 1400);
  render();
  setTimer(CLUE_ANSWER, () => emojiJudge(false), true);
}
/* right = a strong match for THIS one, nothing else in the round's bank fits better, and the guess says most of it */
function emojiGuess(text, alts = []) {
  if (E?.stage !== "answer" || !String(text).trim()) return;
  const c = cfg(), now = emojiNow(), mine = [now.a, 1, now.alt || []];
  const others = c.solo ? [] : c.bank.filter(x => x !== now).map(x => [x.a, 1, x.alt || []]);
  const ok = [text, ...alts].some(t => { const sc = answerScore(t, mine); return sc >= 0.7 && coverage(t, mine) >= 0.6 && !others.some(o => answerScore(t, o) > sc); });
  E.said = text;
  emojiJudge(ok);
}
function emojiJudge(ok) {
  if (E?.stage !== "answer") return;
  stopClock();
  const t = E.buzz, pid = E.buzzPid;
  if (ok) {
    E.scores[t] += E.worth;
    if (pid && room) room.sendTo(pid, { t: "result", kind: "correct", answer: emojiNow().a, pts: E.worth });
    return emojiReveal(true, t, E.worth);
  }
  audio.wrong(); setTimeout(() => audio.play("gasp", { vol: 0.7 }), 500);
  if (pid && room) room.sendTo(pid, { t: "result", kind: "wrong", text: E.said, strikes: 0, msg: "Not this one!" });
  E.locked.push(t);
  if (E.locked.length >= 2) return emojiReveal(false);
  // the other team gets a STEAL buzzer (same points): the first player to claim it is the only one who answers
  E.steal = true; E.said = null;
  emojiOpenClaim(1 - t, true);
}
function emojiOpenClaim(team, banner) {
  E.stage = "claim"; E.claimTeam = team; E.buzz = null; E.buzzPid = null;
  if (!teamRoster(team).length) { E.stage = "answer"; E.buzz = team; render(); return setTimer(CLUE_ANSWER, () => emojiJudge(false), true); }
  if (banner) card(`<div class="banner-card hot"><small>Not quite!</small><b>${esc(tName(team))}: STEAL!</b><small>First to tap STEAL answers for the team</small></div>`, "banner", 1600);
  render();
  setTimer(CLUE_ANSWER, () => { if (E?.stage === "claim") emojiReveal(false); }, true);
}
function emojiClaim(team, pid = null) {
  if (E?.stage !== "claim" || team !== E.claimTeam) return;
  stopClock();
  E.buzz = team; E.buzzPid = pid; E.stage = "answer";
  audio.buzzer(team); strobe("flash", 600);
  const who = byPid(pid)?.name;
  card(`<div class="buzz-card t${team}"><div class="burst"></div><small>Steal for ${E.worth}!</small><b>${esc(tName(team))}</b>${who ? `<em>${esc(who)}, what is it?</em>` : "<em>Say it, the host types it</em>"}</div>`, "buzz", 1300);
  render();
  setTimer(CLUE_ANSWER, () => emojiJudge(false), true);
}
function emojiReveal(won, t = null, pts = 0) {
  clearInterval(E._iv); resetClock();
  E.stage = "reveal"; E.shown = clueCount(); E.fresh = -1; E.result = { won, t, pts };
  if (won) {
    sayCorrect();
    setTimeout(() => audio.play("applause", { vol: 0.6 }), 900); setTimeout(() => audio.play("cheer", { vol: 0.45 }), 1100);
    strobe("gold", 1800); confetti(90, { x: 0.5, y: 0.4 });
  } else audio.play("chime");
  render();
}
function emojiNext() {
  if (E.stage !== "reveal") return;
  if (E.i === E.deck.length - 1) {
    const sc = E.scores, w = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
    return go("results", { kind: E.kind, winner: w, scores: sc, title: w === null ? "It's a TIE!" : `${tName(w)} wins!`, sub: `${cfg().title} champions` });
  }
  E.i++; audio.play("whoosh"); emojiRound();
}
function emojiAct(a, v) {
  if (a === "eBuzz") return emojiBuzz(+v);
  if (a === "eClaimHost") return emojiClaim(E.claimTeam, null);
  if (a === "eRight") return emojiJudge(true);
  if (a === "eWrong") return emojiJudge(false);
  if (a === "eReveal" && (E.stage === "solve" || E.stage === "answer" || E.stage === "claim")) { stopClock(); return emojiReveal(false); }
  if (a === "eNext") return emojiNext();
  if (a === "listen") return listenTV();
}
function emojiControls() {
  if (!E) return [];
  if (E.stage === "solve") return [{ a: "eBuzz", v: 0, label: `${tName(0)} buzzed`, kind: "t0" }, { a: "eBuzz", v: 1, label: `${tName(1)} buzzed`, kind: "t1" }, { a: "eReveal", label: "Reveal the answer", kind: "ghost" }];
  if (E.stage === "answer" && E.buzz !== null) return [{ a: "eRight", label: "✓ Correct", kind: "gold" }, { a: "eWrong", label: "✕ Wrong", kind: "x" }];
  if (E.stage === "claim") return [{ a: "eClaimHost", label: `${tName(E.claimTeam)} answers out loud (host types)`, kind: `t${E.claimTeam}` }, { a: "eReveal", label: "Reveal the answer", kind: "ghost" }];
  if (E.stage === "reveal") return [{ a: "eNext", label: E.i === E.deck.length - 1 ? "Final results ▶" : `Next ${cfg().unit.toLowerCase()} ▶`, kind: "gold", main: true }];
  return [];
}
/* the clue area, drawn differently for each round */
function clueArea(p, st) {
  const k = E.kind;
  if (k === "emoji") return `<div class="emoji-row n${p.e.length}">${p.e.map((x, i) => i < E.shown ? `<span class="emo ${i === E.fresh ? "pop" : ""}">${x}</span>` : `<span class="emo wait">?</span>`).join("")}</div>`;
  if (k === "who") return `<ol class="who-clues">${p.c.map((x, i) => `<li class="${i < E.shown ? "on" : ""} ${i === E.fresh ? "pop" : ""}"><em>${i + 1}</em><span>${i < E.shown ? esc(x) : "?"}</span></li>`).join("")}</ol>`;
  if (k === "verse") {
    const blank = st === "reveal" ? `<mark>${esc(p.a)}</mark>` : `<span class="vblank"></span>`;
    return `<blockquote class="verse-card">${esc(p.v).replace("___", blank)}<cite>${esc(p.r)} · KJV</cite></blockquote>`;
  }
  const z = ZOOM_SCALE[st === "reveal" ? 4 : Math.max(0, E.shown - 1)];
  return `<div class="zoom-frame"><div class="zoom-pic" style="transform:scale(${z});transform-origin:${p.fx}% ${p.fy}%">
    <img src="assets/zoom/${p.id}.webp" alt="" onerror="this.remove()"><span>${p.emo}</span></div>
    <div class="zoom-meter">${[0, 1, 2, 3].map(i => `<i class="${i < E.shown ? "on" : ""}"></i>`).join("")}</div></div>`;
}
screens.emoji = {
  enter() { audio.music(cfg().music); },
  render() {
    const c = cfg(), p = emojiNow(), st = E.stage, rem = remoteOn(), res = E.result;
    const worth = st === "solve" ? emojiWorth() : E.worth;
    stage.innerHTML = `<div class="scene emoji k-${E.kind}">
      <div class="spot-l"></div><div class="spot-r"></div>
      <header class="scorebar">${[0, 1].map(t => `<div class="pod t${t} ${E.buzz === t || (E.stage === "claim" && E.claimTeam === t) ? "lit" : ""} ${E.locked.includes(t) && st !== "reveal" ? "out" : ""}"><div class="pod-name">${esc(tName(t))}</div><div class="pod-score"><span>${E.scores[t]}</span></div></div>`).join(`<div class="bank-pod"><small class="unit">${c.unit}</small><b>${E.i + 1}</b><em>of ${E.deck.length}</em></div>`)}</header>
      <section class="emoji-stage ${st}">
        <div class="emoji-cat">${LEVEL_NAME[p.d]} · ${esc(c.tag(p))}</div>
        ${clueArea(p, st)}
        <div class="emoji-tiles ${st === "reveal" ? "all" : E.hint ? "hint" : ""}">${emojiTiles(p.a, st === "reveal" ? "all" : E.hint ? "hint" : "")}</div>
        ${st === "reveal" ? `<div class="emoji-result">${res?.won ? `<b>${esc(tName(res.t))} +${res.pts}</b>` : "<b>Nobody got it!</b>"}</div>`
          : `<div class="emoji-hint">${st === "answer" ? `<b>${esc(tName(E.buzz ?? 0))}</b>${byPid(E.buzzPid) && !hostTook() ? ` · <b>${esc(byPid(E.buzzPid).name)}</b>` : ""}, what is it?` : st === "claim" ? `<b>${esc(tName(E.claimTeam))}</b>: STEAL! First to tap answers` : st === "solve" ? esc(c.ask) : "Get ready…"}</div>`}
      </section>
      <footer class="lower-third"><div class="lt-left"><span class="lt-tag">${st === "answer" ? "ANSWER" : st === "reveal" ? "REVEAL" : st === "claim" ? "STEAL" : "SOLVE"}</span><p>${st === "solve" ? `Buzz now for <b>${worth} points</b>${worth === 30 ? (E.shown < clueCount() ? " · more clues coming" : " · going down soon") : worth === 20 ? " · hint coming" : " · last chance!"}` : st === "claim" ? `${esc(tName(E.claimTeam))}: tap <b>STEAL</b> on your phone · worth <b>${worth}</b>` : st === "answer" ? `${byPid(E.buzzPid) && !hostTook() ? `<b>${esc(byPid(E.buzzPid).name)}</b>: t` : "T"}ype or say it · worth <b>${worth}</b>` : st === "reveal" ? (res?.won ? "Correct!" : "Here's the answer") : ""}</p></div>
        <div class="lt-right"><div id="clockSlot">${timerHTML()}</div></div></footer>
      <div class="host-dock wide">
        ${st === "answer" ? `<form class="tv-answer" data-form="tvAnswer" autocomplete="off"><input id="tvAnswer" placeholder="Type the answer…" maxlength="60" spellcheck="false" enterkeyhint="go">
          <button type="button" class="dbtn mic ${listening ? "on" : ""} ${SR ? "" : "nosr"}" data-act="act" data-v="listen:" aria-label="Answer by voice">${icon("mic")}</button><button class="dbtn gold" type="submit">Check</button></form>` : ""}
        ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}${emojiControls().map(x => `<button class="dbtn ${x.kind}" data-act="act" data-v="${x.a}:${x.v ?? ""}">${x.label}</button>`).join("")}`}
      </div>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
    E.fresh = -1;                     // a clue pops in once, never again on later redraws
  }
};
/* "Correct answer!" voice (falls back to "Great answer" until that file is added) */
function sayCorrect() { if (!audio.voice("vo-correct")) audio.voice("vo-great"); }

/* =========================================================
   EVERYONE ANSWERS: Fact or Fiction · Odd One Out
   Every phone taps an answer at once. Right + fast = more points; a team scores its players' average.
   No phones? The host taps each team's answer.
   ========================================================= */
let Q = null;
const QUIZ = {
  fact: { title: "Fact or Fiction", unit: "Statement", secs: 10, music: "game",
          deck: () => freshPick(themed(FACT_FICTION, "fact"), "ff-recent", 10, x => x.q).map(x => ({ q: x.q, choices: ["Fact", "Fiction"], answer: x.f ? 0 : 1, note: x.n })) },
  odd:  { title: "Odd One Out", unit: "Round", secs: 15, music: "game",
          deck: () => leveled(ODD_ONE_OUT, "odd-recent", x => x.i.join(), undefined, "odd").map(x => { const o = shuffle([0, 1, 2, 3]); return { q: "Which one doesn't belong?", choices: o.map(i => x.i[i]), answer: o.indexOf(x.o), note: x.n, d: x.d }; }) }
};
const qcfg = () => QUIZ[Q.kind];
const qNow = () => Q.deck[Q.i];
const quizPlayers = () => roster.filter(p => p.team === 0 || p.team === 1);
function startQuiz(kind) {
  audio.play("gong"); keepAwake();
  Q = { kind, deck: QUIZ[kind].deck(), i: 0, scores: [0, 0], stage: "intro", picks: {}, teamPick: [null, null], left: 0, total: {}, last: null };
  go("quiz");
  quizRound();
}
async function quizRound() {
  clearInterval(Q._iv);
  Object.assign(Q, { stage: "intro", picks: {}, teamPick: [null, null], last: null, left: qcfg().secs });
  resetClock(); freshScene = true; render();
  audio.music(qcfg().music);
  audio.play("whoosh");
  await card(`<div class="round-card"><div class="rc-kicker">${qcfg().unit} ${Q.i + 1} of ${Q.deck.length}${qNow().d ? ` · ${LEVEL_NAME[qNow().d]}` : ""}</div>
    <div class="rc-coin emo-coin"><span>${Q.kind === "fact" ? "✔" : "🧩"}</span></div><div class="rc-title">${esc(qcfg().title)}!</div><div class="rc-sub">Everyone answers on their phone</div></div>`, "round", 1800);
  if (screen !== "quiz") return;
  Q.stage = "open"; Q.t0 = Date.now(); render();
  const q = Q;
  showClock(q.left, qcfg().secs);
  q._iv = setInterval(() => {
    if (screen !== "quiz" || Q !== q || q.stage !== "open") return clearInterval(q._iv);
    q.left--;
    if (q.left <= 3 && q.left > 0) audio.tick(true);
    if (q.left <= 0) { audio.play("timeup"); return quizReveal(); }
    showClock(q.left, qcfg().secs);
  }, 1000);
}
function quizPick(pid, i) {
  if (Q?.stage !== "open" || Q.picks[pid]) return;
  const me = roster.find(p => p.pid === pid);
  if (!me || (me.team !== 0 && me.team !== 1) || i < 0 || i >= qNow().choices.length) return;
  Q.picks[pid] = { i, ms: Date.now() - Q.t0, team: me.team, name: me.name };
  audio.play("pop", { vol: 0.6 });
  quizMaybeDone();
  render();
}
/* everyone's in: every awake phone has answered, and the host has entered an answer for any team without phones */
function quizMaybeDone() {
  const live = quizPlayers().filter(p => !p.away);
  const phonesIn = live.every(p => Q.picks[p.pid]), hostIn = [0, 1].every(t => teamSeats(t).length || Q.teamPick[t] !== null);
  if ((live.length || Q.teamPick.some(x => x !== null)) && phonesIn && hostIn) { clearInterval(Q._iv); setTimeout(() => { if (screen === "quiz" && Q.stage === "open") quizReveal(); }, 700); }
}
function quizReveal() {
  if (Q.stage !== "open") return;
  clearInterval(Q._iv); resetClock();
  const c = qNow(), secs = qcfg().secs * 1000, gain = [0, 0], right = [], picks = Object.entries(Q.picks);
  picks.forEach(([pid, p]) => {
    const ok = p.i === c.answer, pts = ok ? 10 + Math.max(0, Math.round(10 * (1 - p.ms / secs))) : 0;
    if (ok) right.push(p);
    Q.total[pid] = { name: p.name, pts: (Q.total[pid]?.pts || 0) + pts };
    room?.sendTo(pid, ok ? { t: "result", kind: "correct", answer: c.choices[c.answer], pts } : { t: "result", kind: "wrong", text: c.choices[p.i], strikes: 0, msg: `It was ${c.choices[c.answer]}` });
    gain[p.team] += pts;
  });
  [0, 1].forEach(t => {
    const seats = teamSeats(t).length;
    if (seats) gain[t] = Math.round(gain[t] / seats);                         // average, so a bigger team has no edge
    else if (Q.teamPick[t] !== null) gain[t] = Q.teamPick[t] === c.answer ? 15 : 0;   // host-tapped team answer
    Q.scores[t] += gain[t];
  });
  right.sort((a, b) => a.ms - b.ms);
  Q.last = { gain, right: right.length, of: picks.length, fastest: right[0] || null };
  Q.stage = "reveal";
  audio.play("reveal");
  if (gain[0] || gain[1]) { setTimeout(() => audio.play("chime"), 300); confetti(60, { x: 0.5, y: 0.5 }); } else setTimeout(() => audio.wrong(), 300);
  render();
}
function quizNext() {
  if (Q.stage !== "reveal") return;
  if (Q.i === Q.deck.length - 1) {
    const sc = Q.scores, w = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
    const mvp = Object.values(Q.total).sort((a, b) => b.pts - a.pts)[0];
    return go("results", { kind: Q.kind, winner: w, scores: sc, mvp: mvp?.pts ? mvp : null, history: [], title: w === null ? "It's a TIE!" : `${tName(w)} wins!`, sub: `${qcfg().title} champions` });
  }
  Q.i++; quizRound();
}
function quizAct(a, v) {
  if (a === "qTeam" && Q.stage === "open") { const [t, i] = String(v).split(".").map(Number); Q.teamPick[t] = i; audio.play("pop"); quizMaybeDone(); render(); return; }
  if (a === "qReveal") return quizReveal();
  if (a === "qNext") return quizNext();
}
/* TV dock: "Team: A B C D" per team without phones, then Reveal / Next */
function quizDock() {
  const c = qNow();
  if (Q.stage !== "open") return quizControls().map(x => `<button class="dbtn ${x.kind}" data-act="act" data-v="${x.a}:${x.v ?? ""}">${esc(x.label)}</button>`).join("");
  return [0, 1].filter(t => !teamSeats(t).length).map(t => `<span class="tpick t${t}"><em>${esc(tName(t))}</em>${c.choices.map((ch, i) =>
    `<button class="${Q.teamPick[t] === i ? "on" : ""}" data-act="act" data-v="qTeam:${t}.${i}" title="${esc(ch)}">${c.choices.length > 2 ? "ABCD"[i] : i ? "✕" : "✓"}</button>`).join("")}</span>`).join("")
    + `<button class="dbtn ghost" data-act="act" data-v="qReveal:">Reveal now</button>`;
}
function quizControls() {
  if (!Q) return [];
  const c = qNow();
  if (Q.stage === "open") {
    const noPhones = [0, 1].filter(t => !teamSeats(t).length);
    return [...noPhones.flatMap(t => c.choices.map((ch, i) => ({ a: "qTeam", v: `${t}.${i}`, label: `${tName(t)}: ${c.choices.length > 2 ? "ABCD"[i] : ch}`, kind: `t${t} ${Q.teamPick[t] === i ? "on" : ""}` }))),
      { a: "qReveal", label: "Reveal now", kind: "ghost" }];
  }
  if (Q.stage === "reveal") return [{ a: "qNext", label: Q.i === Q.deck.length - 1 ? "Final results ▶" : "Next ▶", kind: "gold", main: true }];
  return [];
}
screens.quiz = {
  enter() { audio.music(qcfg().music); },
  render() {
    const c = qNow(), st = Q.stage, rem = remoteOn(), L = Q.last, n = Object.keys(Q.picks).length, of = quizPlayers().filter(p => !p.away).length;
    const two = c.choices.length === 2;
    stage.innerHTML = `<div class="scene quiz arcade k-${Q.kind}">
      <div class="spot-l"></div><div class="spot-r"></div>
      <header class="scorebar">${[0, 1].map(t => `<div class="pod t${t}"><div class="pod-name">${esc(tName(t))}</div><div class="pod-score"><span>${Q.scores[t]}</span></div></div>`).join(`<div class="bank-pod"><small class="unit">${qcfg().unit}</small><b>${Q.i + 1}</b><em>of ${Q.deck.length}</em></div>`)}</header>
      <section class="ac-card"><span class="ac-type">${esc(qcfg().title)}</span><h2>${esc(c.q)}</h2><div id="clockSlot" class="ac-clock">${timerHTML()}</div></section>
      <section class="ac-choices ${two ? "two ff" : ""}">${c.choices.map((ch, i) => {
        const cls = st !== "reveal" ? "" : i === c.answer ? "right" : "dim";
        const tp = [0, 1].filter(t => Q.teamPick[t] === i).map(t => `<em class="tp t${t}">${esc(tName(t))}</em>`).join("");
        return `<div class="ac-choice ${cls} ${two ? (i ? "fic" : "fac") : ""}" style="--d:${i}"><b>${two ? (i ? "✕" : "✓") : "ABCD"[i]}</b><span>${esc(ch)}</span>${tp}</div>`; }).join("")}</section>
      <footer class="lower-third"><div class="lt-left"><span class="lt-tag">${st === "reveal" ? "ANSWER" : "VOTE"}</span><p>${st === "open" ? (of ? `<b>${n}</b> of ${of} answered · faster = more points!` : "Each team: tell the host your answer!")
        : st === "reveal" ? `${L.of ? `<b>${L.right} of ${L.of}</b> got it${L.fastest ? ` · fastest: <b>${esc(L.fastest.name)}</b>` : ""} · ` : ""}${esc(c.note)}` : "Get ready…"}</p></div>
        ${st === "reveal" ? `<div class="q-gain">${[0, 1].map(t => `<span class="t${t}">+${L.gain[t]}</span>`).join("")}</div>` : ""}</footer>
      <div class="host-dock wide">
        ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}${quizDock()}`}
      </div>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
  }
};

/* =========================================================
   PUT IT IN ORDER: each team taps four steps into the right order on a phone
   5 points per step in the right spot, +10 for the fastest perfect team.
   ========================================================= */
let O = null;
const ORDER_SECS = 45;
function startOrder() {
  audio.play("gong"); keepAwake();
  O = { deck: leveled(ORDER_SETS, "order-recent", x => x.t, [[1, 2], [2, 2], [3, 2]], "order"), i: 0, scores: [0, 0], stage: "intro", sub: [null, null], left: ORDER_SECS, mix: [], last: null, rid: "" };
  go("order");
  orderRound();
}
const orderNow = () => O.deck[O.i];
async function orderRound() {
  clearInterval(O._iv);
  let mix; do { mix = shuffle([0, 1, 2, 3]); } while (mix.every((x, i) => x === i));     // never already in order
  Object.assign(O, { stage: "intro", sub: [null, null], left: ORDER_SECS, mix, last: null, rid: Math.random().toString(36).slice(2, 7), tvSeq: [0, 1, 2, 3] });
  resetClock(); freshScene = true; render();
  audio.music("game"); audio.play("timpani");
  await card(`<div class="round-card"><div class="rc-kicker">Round ${O.i + 1} of ${O.deck.length} · ${LEVEL_NAME[orderNow().d]}</div>
    <div class="rc-coin num"><span>1234</span></div><div class="rc-title">Put It in Order!</div><div class="rc-sub">${esc(orderNow().t)}</div></div>`, "round", 2000);
  if (screen !== "order") return;
  O.stage = "open"; O.t0 = Date.now(); render();
  const o = O;
  showClock(o.left, ORDER_SECS);
  o._iv = setInterval(() => {
    if (screen !== "order" || O !== o || o.stage !== "open") return clearInterval(o._iv);
    o.left--;
    if (o.left <= 5 && o.left > 0) audio.tick(o.left <= 3);
    if (o.left <= 0) { audio.play("timeup"); return orderReveal(); }
    showClock(o.left, ORDER_SECS);
  }, 1000);
}
/* v = the order the team chose, as indexes into the shuffled list shown on the TV */
function orderSubmit(t, v, who = null) {
  if (O?.stage !== "open" || O.sub[t] || !Array.isArray(v) || v.length !== 4 || new Set(v).size !== 4 || v.some(x => !(x >= 0 && x < 4))) return;
  O.sub[t] = { seq: v.map(x => O.mix[x]), ms: Date.now() - O.t0, name: who?.name || null, pid: who?.pid || null };
  audio.play("coin"); strobe("flash", 500);
  card(`<div class="banner-card t${t}"><small>Locked in!</small><b>${esc(tName(t))}</b></div>`, "banner", 1100);
  if (O.sub[0] && O.sub[1]) { clearInterval(O._iv); setTimeout(() => { if (screen === "order" && O.stage === "open") orderReveal(); }, 900); }
  else if (tvOrderTeam() !== null && !teamSeats(1 - t).length) {     // the next team on this screen gets a fresh shuffle
    let mix; do { mix = shuffle([0, 1, 2, 3]); } while (mix.every((x, i) => x === i));
    O.mix = mix; O.tvSeq = [0, 1, 2, 3];
  }
  render();
}
/* the team ordering on the TV itself: the first team with no phones that hasn't locked in yet */
function tvOrderTeam() { const t = [0, 1].find(t => !teamSeats(t).length && !O.sub[t]); return t === undefined ? null : t; }
function orderReveal() {
  if (O.stage !== "open") return;
  clearInterval(O._iv); resetClock();
  const gain = [0, 0], perfect = [];
  [0, 1].forEach(t => {
    const s = O.sub[t]; if (!s) return;
    if (s.host) { gain[t] = 20; perfect.push(t); return; }
    const hits = s.seq.filter((x, i) => x === i).length;
    gain[t] = hits * 5; if (hits === 4) perfect.push(t);
    if (s.pid) room?.sendTo(s.pid, hits ? { t: "result", kind: "correct", answer: hits === 4 ? "Perfect order!" : `${hits} of 4 in the right spot`, pts: hits * 5 } : { t: "result", kind: "wrong", text: "0 of 4 in the right spot", strikes: 0, msg: "Check the TV for the right order" });
  });
  const first = perfect.sort((a, b) => (O.sub[a].ms || 0) - (O.sub[b].ms || 0))[0];
  if (first !== undefined) gain[first] += 10;
  [0, 1].forEach(t => O.scores[t] += gain[t]);
  O.last = { gain, first };
  O.stage = "reveal";
  if (first !== undefined) { sayCorrect(); strobe("gold", 1600); confetti(80, { x: 0.5, y: 0.45 }); setTimeout(() => audio.play("applause", { vol: 0.6 }), 900); }
  else audio.play("chime");
  render();
}
function orderNext() {
  if (O.stage !== "reveal") return;
  if (O.i === O.deck.length - 1) {
    const sc = O.scores, w = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
    return go("results", { kind: "order", winner: w, scores: sc, title: w === null ? "It's a TIE!" : `${tName(w)} wins!`, sub: "Put It in Order champions" });
  }
  O.i++; audio.play("whoosh"); orderRound();
}
function orderAct(a, v) {
  if (a === "oGot" && O.stage === "open" && !O.sub[+v]) { O.sub[+v] = { seq: [0, 1, 2, 3], ms: Date.now() - O.t0, host: true }; audio.play("coin"); if (O.sub[0] && O.sub[1]) orderReveal(); else render(); return; }
  if (a === "oMove" && O.stage === "open") { const [pos, dir] = String(v).split(".").map(Number), to = pos + dir; if (to < 0 || to > 3) return; [O.tvSeq[pos], O.tvSeq[to]] = [O.tvSeq[to], O.tvSeq[pos]]; audio.play("pop", { vol: 0.4 }); return render(); }
  if (a === "oLockTv" && O.stage === "open") { const t = tvOrderTeam(); if (t !== null) orderSubmit(t, O.tvSeq.slice(), null); return; }
  if (a === "oReveal") return orderReveal();
  if (a === "oNext") return orderNext();
}
function orderControls() {
  if (!O) return [];
  if (O.stage === "open") return [...[0, 1].filter(t => !O.sub[t]).map(t => ({ a: "oGot", v: t, label: `✓ ${tName(t)} got it right`, kind: `t${t}` })), { a: "oReveal", label: "Reveal the order", kind: "ghost" }];
  if (O.stage === "reveal") return [{ a: "oNext", label: O.i === O.deck.length - 1 ? "Final results ▶" : "Next round ▶", kind: "gold", main: true }];
  return [];
}
screens.order = {
  enter() { audio.music("game"); },
  render() {
    const set = orderNow(), st = O.stage, rem = remoteOn(), L = O.last, tvT = st === "open" ? tvOrderTeam() : null;
    if (document.querySelector(".order-list[data-dragging]")) return;          // don't redraw under the mouse mid-drag
    const items = st === "reveal"
      ? set.s.map((x, i) => `<li class="oi right" style="--d:${i}"><em>${i + 1}</em><span>${esc(x)}</span>${[0, 1].map(t => O.sub[t] && !O.sub[t].host ? `<b class="ok t${t} ${O.sub[t].seq[i] === i ? "" : "no"}">${O.sub[t].seq[i] === i ? "✓" : "✕"}</b>` : "").join("")}</li>`).join("")
      : tvT !== null ? O.tvSeq.map((k, pos) => `<li class="oi drag" data-k="${k}"><em>${pos + 1}</em><span>${esc(set.s[O.mix[k]])}</span><i class="grip">⋮⋮</i>
          <button class="mv" data-act="act" data-v="oMove:${pos}.-1" ${pos ? "" : "disabled"}>▲</button><button class="mv" data-act="act" data-v="oMove:${pos}.1" ${pos < 3 ? "" : "disabled"}>▼</button></li>`).join("")
      : O.mix.map((x, i) => `<li class="oi" style="--d:${i}"><em>${"ABCD"[i]}</em><span>${esc(set.s[x])}</span></li>`).join("");
    stage.innerHTML = `<div class="scene order">
      <div class="spot-l"></div><div class="spot-r"></div>
      <header class="scorebar">${[0, 1].map(t => `<div class="pod t${t} ${O.sub[t] && st === "open" ? "lit" : ""}"><div class="pod-name">${esc(tName(t))}</div><div class="pod-score"><span>${O.scores[t]}</span></div></div>`).join(`<div class="bank-pod"><small class="unit">Round</small><b>${O.i + 1}</b><em>of ${O.deck.length}</em></div>`)}</header>
      <section class="order-stage ${st}">
        <div class="emoji-cat">${LEVEL_NAME[set.d]} · ${esc(set.t)}</div>
        <ol class="order-list ${tvT !== null ? "live" : ""}" id="tvOrder">${items}</ol>
        <div class="order-locks">${[0, 1].map(t => `<span class="lock t${t} ${O.sub[t] ? "on" : ""}">${O.sub[t] ? `🔒 ${esc(tName(t))} · ${Math.round(O.sub[t].ms / 1000)}s` : `${esc(tName(t))} thinking…`}</span>`).join("")}</div>
      </section>
      <footer class="lower-third"><div class="lt-left"><span class="lt-tag">${st === "reveal" ? "ANSWER" : "ORDER"}</span><p>${st === "open" ? (tvT !== null ? `<b>${esc(tName(tvT))}</b>: drag the steps into order (first at the top), then lock in` : "Drag the steps into order on your phone, then lock in · 5 pts per step")
        : st === "reveal" ? (L.first !== undefined ? `<b>${esc(tName(L.first))}</b> nailed it first! +10 bonus` : "Here's the right order") : "Get ready…"}</p></div>
        ${st === "reveal" ? `<div class="q-gain">${[0, 1].map(t => `<span class="t${t}">+${L.gain[t]}</span>`).join("")}</div>` : `<div class="lt-right"><div id="clockSlot">${timerHTML()}</div></div>`}</footer>
      <div class="host-dock wide">
        ${tvT !== null ? `<button class="dbtn gold" data-act="act" data-v="oLockTv:">Lock in for ${esc(tName(tvT))} ▶</button>` : ""}
        ${`${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : `<span class="dock-label">HOST</span>`}${orderControls().filter(x => x.a !== "oGot").map(x => `<button class="dbtn ${x.kind}" data-act="act" data-v="${x.a}:${x.v ?? ""}">${esc(x.label)}</button>`).join("")}`}
      </div>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
    const tl = document.getElementById("tvOrder");
    if (tl && tvT !== null) dragSort(tl, ids => { O.tvSeq = ids.map(Number); audio.play("pop", { vol: 0.4 }); render(); });
  }
};

/* =========================================================
   CELEBRATION (win screen): bouncing gifts, ornaments, stars, coins
   Drop transparent PNGs into assets/celebrate/ (gift.png, ornament.png, candycane.png,
   bell.png, star.png, coin.png) to replace the drawn ones automatically.
   ========================================================= */
const CELE = {
  gift: '<svg viewBox="0 0 60 60"><rect x="8" y="24" width="44" height="32" rx="3" fill="#d42a3c"/><rect x="5" y="17" width="50" height="11" rx="3" fill="#ff5b6a"/><rect x="26" y="17" width="8" height="39" fill="#f5c451"/><path d="M30 17c-6-12-18-10-14-2 2 3 8 3 14 2zm0 0c6-12 18-10 14-2-2 3-8 3-14 2z" fill="#f5c451"/></svg>',
  ornament: '<svg viewBox="0 0 60 60"><rect x="25" y="4" width="10" height="7" rx="2" fill="#f5c451"/><circle cx="30" cy="35" r="22" fill="#1fb878"/><path d="M10 32c13 6 27 6 40 0" stroke="#f5c451" stroke-width="4" fill="none"/><circle cx="22" cy="27" r="5" fill="#ffffff66"/></svg>',
  star: '<svg viewBox="0 0 60 60"><path d="M30 3l8 17 18 2-13 12 4 18-17-9-17 9 4-18L4 22l18-2z" fill="#ffd86a" stroke="#b07818" stroke-width="2"/></svg>',
  coin: '<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="25" fill="#f7cf5a" stroke="#b07818" stroke-width="4"/><circle cx="30" cy="30" r="17" fill="none" stroke="#fff3c4" stroke-width="2"/><path d="M30 18v24M24 24h12M24 36h12" stroke="#8a5a14" stroke-width="4" stroke-linecap="round"/></svg>',
  bell: '<svg viewBox="0 0 60 60"><path d="M30 6c-11 0-17 9-17 20v12l-6 8h46l-6-8V26C47 15 41 6 30 6z" fill="#f5c451" stroke="#b07818" stroke-width="2"/><circle cx="30" cy="50" r="6" fill="#d42a3c"/><path d="M18 8l-6-4M42 8l6-4" stroke="#1fb878" stroke-width="4"/></svg>',
  candycane: '<svg viewBox="0 0 60 60"><path d="M24 56V22a12 12 0 0 1 24 0" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M24 56V22a12 12 0 0 1 24 0" fill="none" stroke="#d42a3c" stroke-width="10" stroke-linecap="round" stroke-dasharray="6 7"/></svg>'
};
function celebration() {
  const kinds = Object.keys(CELE);
  const spots = [[6, 22], [14, 70], [4, 52], [22, 88], [88, 18], [94, 50], [80, 78], [72, 92], [30, 8], [66, 10], [38, 94], [56, 86]];
  return `<div class="cele">${spots.map(([x, y], i) => {
    const k = kinds[i % kinds.length];
    return `<div class="cele-item c${i % 4}" style="left:${x}%;top:${y}%;--i:${i}"><img src="assets/celebrate/${k}.webp" alt="" onerror="this.remove()">${CELE[k]}</div>`;
  }).join("")}</div>`;
}

/* =========================================================
   BIBLE CHALLENGE (multiple choice, teams alternate)
   ========================================================= */
let A = null;
function startArcade() {
  audio.play("gong"); keepAwake();
  const deck = freshPick(CHALLENGE_BANK, "ac-recent", 10, x => x.q).map(c => { const o = shuffle(c.choices.map((_, i) => i)); return { ...c, choices: o.map(i => c.choices[i]), answer: o.indexOf(c.answer) }; });
  A = { deck, i: 0, scores: [0, 0], picked: null, team: 0, stage: "claim", claimPid: null, by: null };
  go("arcade");
  arcOpen();
}
/* Bible Challenge, two steps: someone on the answering team taps CLAIM (first tap wins, locked by player id),
   then only that player's phone gets the choices. Nobody claims in time: the host picks who answers, or taps the answer. */
const ARC_CLAIM = 15;
function arcOpen() {
  A.stage = teamRoster(A.team).length ? "claim" : "host"; A.claimPid = null;
  if (A.stage === "claim") setTimer(S.settings.timer ? ARC_CLAIM : 0, () => { if (A.stage === "claim" && A.picked === null) { A.stage = "host"; audio.play("nope"); render(); } });
  else setTimer(S.settings.timer || 0, () => arcadeAct("arcPick", -1));
}
function arcClaim(pid, byHost = false) {
  if (!A || A.picked !== null || !(A.stage === "claim" || (byHost && A.stage === "host"))) return;
  const me = byPid(pid);
  if (!me || me.team !== A.team || me.away) return;
  A.claimPid = pid; A.stage = "answer"; A.by = me.name;
  audio.buzzer(A.team); strobe("flash", 600);
  card(`<div class="buzz-card t${A.team}"><div class="burst"></div><small>${byHost ? "Host picked" : "Claimed!"}</small><b>${esc(tName(A.team))}</b><em>${esc(me.name)} is answering</em></div>`, "buzz", 1300);
  render();
  setTimer(S.settings.timer || 0, () => arcadeAct("arcPick", -1));
}
screens.arcade = {
  enter() { audio.music("game"); },
  render() {
    const c = A.deck[A.i], rem = remoteOn();
    stage.innerHTML = `<div class="scene arcade">
      <div class="spot-l"></div><div class="spot-r"></div>
      <header class="scorebar">${[0, 1].map(t => `<div class="pod t${t} ${A.team === t ? "lit" : ""}"><div class="pod-name">${esc(tName(t))}</div><div class="pod-score"><span>${A.scores[t]}</span></div></div>`).join(`<div class="bank-pod"><small class="unit">Question</small><b>${A.i + 1}</b><em>of ${A.deck.length}</em></div>`)}</header>
      <section class="ac-card"><span class="ac-type">${esc(c.type)}</span><h2>${esc(c.q)}</h2><div id="clockSlot" class="ac-clock">${timerHTML()}</div></section>
      <section class="ac-choices ${c.choices.length === 2 ? "two" : ""}">${c.choices.map((ch, i) => {
        const cls = A.picked === null ? "" : i === c.answer ? "right" : i === A.picked ? "wrong" : "dim";
        return `<button class="ac-choice ${cls}" data-act="act" data-v="arcPick:${i}" style="--d:${i}"><b>${"ABCD"[i]}</b><span>${esc(ch)}</span></button>`; }).join("")}</section>
      <footer class="lower-third"><div class="lt-left"><span class="lt-tag">${A.picked === null ? esc(tName(A.team)) : "ANSWER"}</span><p>${A.picked !== null ? `${A.by ? `<b>${esc(A.by)}</b> picked ${"ABCD"[A.picked] || "nothing"}. ` : ""}${esc(c.note)}`
          : A.stage === "answer" ? `<b>${esc(tName(A.team))}</b> · <b>${esc(byPid(A.claimPid)?.name || A.by || "")}</b> answering…`
          : A.stage === "claim" ? `<b>${esc(tName(A.team))}</b>: tap <b>CLAIM</b> on your phone. First to claim answers for the team!`
          : `<b>${esc(tName(A.team))}</b>, say it out loud! Host: tap their answer${teamRoster(A.team).length ? " or pick who answers" : ""}`}</p></div>
        ${A.picked === null && A.stage !== "answer" && teamRoster(A.team).length ? `<div class="arc-nom">${teamRoster(A.team).map(p => `<button class="dbtn ghost" data-act="act" data-v="arcNom:${p.pid}">${esc(p.name)}</button>`).join("")}</div>` : ""}
        ${A.picked !== null ? `<button class="dbtn gold big" data-act="act" data-v="arcNext:">${A.i === A.deck.length - 1 ? "Final results ▶" : "Next question ▶"}</button>` : ""}</footer>
      ${rem ? `<div class="remote-badge">${icon("key")} Host remote</div>` : ""}
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button>
    </div>`;
  }
};
function arcadeAct(a, v, fromPhone = false) {
  if (a === "arcNom") return arcClaim(v, true);
  if (a === "arcPick" && A.picked === null) {
    stopClock();
    const c = A.deck[A.i], i = +v;
    if (!fromPhone && !A.claimPid) A.by = null;
    A.picked = i; A.stage = "done";
    if (i === c.answer) { A.scores[A.team] += 10; audio.play("chime"); setTimeout(() => audio.voice("vo-great"), 600); confetti(60, { x: 0.5, y: 0.6 }); }
    else { audio.wrong(); setTimeout(() => audio.voice("vo-wrong"), 1000); }
    return render();
  }
  if (a === "arcNext" && A.picked !== null) {
    if (A.i === A.deck.length - 1) {
      const sc = A.scores, w = sc[0] === sc[1] ? null : sc[0] > sc[1] ? 0 : 1;
      return go("results", { kind: "arcade", winner: w, scores: sc, title: w === null ? "It's a TIE!" : `${tName(w)} wins!`, sub: "Bible Challenge complete" });
    }
    A.i++; A.team = 1 - A.team; A.picked = null; A.by = null; A.claimPid = null; audio.play("whoosh", { vol: 0.5 }); audio.voice("vo-next-question"); freshScene = true;
    arcOpen(); render();
  }
}

/* =========================================================
   RESULTS
   ========================================================= */
let R = null;
screens.results = {
  enter(r) {
    R = r; closeCard(true); nightRecord(r);
    audio.music("win", { then: "menu" }); audio.play("victory");
    if (r.winner !== null && r.winner !== undefined || r.won) { setTimeout(() => audio.play("cheer", { vol: 0.6 }), 200); setTimeout(() => audio.play("applause", { vol: 0.6 }), 1200); strobe("party", 6000); }
    const champ = r.winner !== null && r.winner !== undefined;
    if (GN && r.kind !== "night") { if (champ) { if (!audio.voice("vo-game-won")) audio.play("levelup", { vol: 0.6 }); if (GN.i < NIGHT.length - 1) { audio.voice("vo-great-job", { maxWait: 8 }); setTimeout(() => screen === "results" && audio.play("cheer", { vol: 0.7 }), 2600); } } }      // games 1-5: "Great job!" + the crowd (game 6 leads to the champion reveal, which says "Congratulations")
    else if (r.kind === "night" && champ) { if (!audio.voice("vo-night-champions")) { setTimeout(() => audio.voice("vo-winner"), 700); setTimeout(() => audio.voice("vo-congrats"), 3500); } }
    else if (r.kind === "survey" && champ) { setTimeout(() => audio.voice("vo-winner"), 700); setTimeout(() => audio.voice("vo-congrats"), 3500); }
    else if (champ || r.won) setTimeout(() => audio.voice("vo-congrats"), 700);
    else if (r.kind === "fast") setTimeout(() => audio.voice(r.scores?.[0] >= 170 ? "vo-well-tried" : "vo-better-luck"), 900);
    setTimeout(() => { confetti(180); confettiRain(5); }, 400);
  },
  render() {
    const pods = R.kind === "fast" ? "" : R.kind === "night" ? [0, 1].map(t => `<div class="res-pod t${t} ${R.winner === t ? "champ" : ""}">${R.winner === t ? icon("crown") : ""}<span>${esc(tName(t))}</span><b>${R.scores[t]}</b><small class="stars">${"⭐".repeat(R.stars?.[t] || 0)} ${R.stars?.[t] || 0} game${R.stars?.[t] === 1 ? "" : "s"} won</small></div>`).join("") : [0, 1].map(t => `<div class="res-pod t${t} ${R.winner === t ? "champ" : ""}">${R.winner === t ? icon("crown") : ""}<span>${esc(tName(t))}</span><b>${R.scores[t]}</b></div>`).join("");
    stage.innerHTML = `<div class="scene results">
      ${rays()}
      <div class="trophy"><div class="trophy-glow"></div><img src="assets/trophy.jpg" alt=""></div>
      ${celebration()}
      <h1 class="res-title">${(i => R.title.split(" ").map(w => `<u>${[...w].map(ch => `<span style="--i:${i++}">${esc(ch)}</span>`).join("")}</u>`).join(" "))(0)}</h1>
      <p class="res-sub">${esc(R.sub)}</p>
      ${R.kind === "fast" && R.fmTeams ? `<div class="res-pods">${[0, 1].map(t => `<div class="res-pod t${t} ${R.winner === t ? "champ" : ""}">${R.winner === t ? icon("crown") : ""}<span>${esc(tName(t))}</span><b>${R.fmTeams[t]}</b></div>`).join("")}</div>`
        : R.kind === "fast" ? `<div class="res-pod solo ${R.won ? "champ" : ""}"><span>Fast Money total</span><b>${R.scores[0]}</b></div>` : `<div class="res-pods">${pods}</div>`}
      ${R.history?.length || R.mvp ? `<div class="res-rounds">${(R.history || []).map(h => `<span class="t${h.team}"><em>R${h.round}${h.mult > 1 ? ` ×${h.mult}` : ""}</em>${esc(tName(h.team))} +${h.pts}${h.stolen ? " (steal)" : ""}</span>`).join("")}
        ${R.mvp ? `<span class="mvp">${icon("star")} MVP: ${esc(R.mvp.name)} · ${R.mvp.pts} pts</span>` : ""}</div>` : ""}
      ${GN ? `<div class="night-tally"><span>${icon("crown")} Game Night</span>${[0, 1].map(t => `<b class="t${t}">${esc(tName(t))} ${GN.totals?.[t] ?? 0}</b>`).join("")}<em>total after game ${GN.i + 1} of ${NIGHT.length}</em></div>` : ""}
      ${R.kind === "night" ? `<div class="night-log">${R.nightLog.map(l => `<span class="${l.winner === null ? "" : "t" + l.winner}">${esc(gameName(l.k))}<em>${l.pts ? `${l.pts[0]} – ${l.pts[1]}` : l.winner === null ? "Tie" : esc(tName(l.winner))}</em></span>`).join("")}</div>` : ""}
      <div class="res-actions">
        ${GN ? `<button class="btn gold xl" data-act="nightNext">${icon("play")} ${GN.i < NIGHT.length - 1 ? `Next: ${esc(gameName(NIGHT[GN.i + 1]))}` : "Crown the champion"}</button>`
          : R.kind === "night" ? `<button class="btn gold xl" data-act="lobby" data-v="night">${icon("play")} New Game Night</button>` : `<button class="btn gold xl" data-act="again">${icon("play")} Play again</button>`}
        ${R.kind === "survey" && !GN ? `<button class="btn red xl" data-act="fastFromResults">${icon("bolt")} Fast Money</button>` : ""}
        ${R.kind === "fast" ? `<button class="btn red xl" data-act="fmAll">${icon("star")} See all the answers</button>` : ""}
        <button class="btn ghost xl" data-act="home" aria-label="Menu">${icon("home")} Menu</button>
      </div>
    </div>`;
  }
};
actions.fmAll = () => {
  if (!F) return;
  [0, 1].forEach(p => { for (let q = 0; q < 5; q++) if (F.ans[p][q] !== undefined) F.shown[p] = Math.max(F.shown[p], q + 1); });
  F.phase = "final"; F.tops = F.tops || 0;
  go("fast", null);
};
function startGameKind(k) {
  if (k === "fast") return startFast(F?.team ?? 0);
  if (k === "arcade") return startArcade();
  if (k === "carol") return startCarol();
  if (CLUE[k]) return startEmoji(k);
  if (QUIZ[k]) return startQuiz(k);
  if (k === "order") return startOrder();
  return startSurvey();
}
actions.again = () => startGameKind(R.kind);

/* =========================================================
   GAME NIGHT: six games in a row. Each game's winner earns a star; most stars = Game Night champion.
   ========================================================= */
let GN = null;
const NIGHT = ["survey", "fact", "emoji", "carol", "order", "who"];
function startNight() { GN = { i: 0, stars: [0, 0], totals: [0, 0], log: [] }; nightGame(); }
async function nightGame() {
  const k = NIGHT[GN.i];
  audio.play("timpani"); strobe("gold", 2200);
  await card(`<div class="round-card night-card"><div class="rc-kicker">Game Night · game ${GN.i + 1} of ${NIGHT.length}</div>
    <div class="rc-coin emo-coin"><span>⭐</span></div><div class="rc-title">${esc(gameName(k))}</div>
    <div class="rc-sub">${GN.i ? `Game Night total: ${esc(tName(0))} ${GN.totals[0]} · ${esc(tName(1))} ${GN.totals[1]}` : "Every point counts toward tonight's champion"}</div></div>`, "round", 2600);
  if (GN) { GN._moving = false; startGameKind(k); }
}
/* called when a game's results appear during Game Night (once per game): its points go on the running total,
   its winner gets a star. The Game Night champion is the team with the most points after game 6. */
function nightRecord(r) {
  if (!GN || r.kind === "night") return;
  GN.totals ||= [0, 0];
  if (!GN.log[GN.i]) {
    const pts = r.scores?.length === 2 ? r.scores.map(x => +x || 0) : [0, 0];
    GN.log[GN.i] = { k: NIGHT[GN.i], winner: r.winner ?? null, pts };
    if (r.winner === 0 || r.winner === 1) GN.stars[r.winner]++;
    GN.totals = GN.totals.map((t, i) => t + pts[i]);
  }
  // this is one game of six: no "champions" yet
  r.sub = `Wins game ${GN.i + 1} of ${NIGHT.length} · Game Night total: ${tName(0)} ${GN.totals[0]}, ${tName(1)} ${GN.totals[1]}`;
  if (r.winner === null || r.winner === undefined) r.sub = `Game ${GN.i + 1} of ${NIGHT.length} is a tie · Game Night total: ${tName(0)} ${GN.totals[0]}, ${tName(1)} ${GN.totals[1]}`;
}
actions.nightNext = () => {
  if (!GN || screen !== "results" || GN._moving) return;
  GN._moving = true;
  if (GN.i < NIGHT.length - 1) { GN.i++; audio.play("whoosh"); return nightGame(); }
  const tot = GN.totals || [0, 0], w = tot[0] === tot[1] ? null : tot[0] > tot[1] ? 0 : 1, log = GN.log, stars = GN.stars;
  GN = null;
  go("results", { kind: "night", winner: w, scores: tot, stars, nightLog: log, title: w === null ? "It's a TIE!" : `${tName(w)} win Christmas!`,
    sub: w === null ? `Both teams: ${tot[0]} points` : `Game Night champions · ${tot[w]} points to ${tot[1 - w]}` });
};
actions.fastFromResults = () => startFast(R.winner ?? 0);

/* =========================================================
   HOW TO PLAY
   ========================================================= */
screens.how = {
  render() {
    const steps = [
      [icon("phone"), "Set up", "Open the game on a laptop, tablet or smart TV, or cast your phone to the TV. Type your two team names."],
      [icon("star"), "Phones are buzzers", "Players scan the big code to join a team. In each face-off, two players' phones light up with a BUZZ button. Fastest finger answers!"],
      [icon("key"), "The host's secret remote", "The host scans the small code. Their phone shows every answer privately and has the buttons: reveal, ✕ strike, play/pass, next."],
      [icon("bolt"), "No phones? Still works", "The face-off players race to slap the table. The host taps who was first, taps tiles to reveal, and taps ✕ for a wrong answer."],
      [icon("crown"), "Strikes & steals", "Three wrong answers and the other team gets ONE steal answer to take the whole bank. Later rounds score double, then triple."],
      [icon("book"), "10 more games", "Fast Money, Bible Challenge, Name That Carol, Emoji Pictionary, Zoom Reveal, Fact or Fiction, Who Am I?, Finish the Verse, Put It in Order and Odd One Out. Pick one from the menu!"]
    ];
    stage.innerHTML = `<div class="scene how">${rays()}<h1 class="how-title">How to Play</h1>
      <div class="how-grid">${steps.map(([ic, h, p], i) => `<article style="--d:${i}">${ic}<h3>${h}</h3><p>${p}</p></article>`).join("")}</div>
      <p class="legal">Scripture quotations are from the King James Version (public domain). Other Bible references are summarized in our own words. · An original Bible Explorer Kids game, not affiliated with any TV program. Point values are for fun, not real survey results.</p>
      <button class="btn gold xl" data-act="lobby" data-v="survey">${icon("play")} Let's play</button>
      <button class="back-btn" data-act="home" aria-label="Menu">${icon("home")}</button></div>`;
  }
};

/* =========================================================
   PHONE VIEWS
   ========================================================= */
function playerView(pid) {
  const me = roster.find(p => p.pid === pid);
  const base = { screen, teams: [tName(0), tName(1)], scores: G && screen === "survey" ? G.scores : A && screen === "arcade" ? A.scores : C && screen === "carol" ? C.scores : E && screen === "emoji" ? E.scores : Q && screen === "quiz" ? Q.scores : O && screen === "order" ? O.scores : screen === "results" && R?.scores?.length === 2 ? R.scores : [0, 0], team: me?.team ?? null, name: me?.name || "" };
  let status = "Watch the TV!", buzz = "off", tone = "idle", buzzLabel = "", buzzMsg = "";
  if (screen === "lobby") status = me?.team === null || me?.team === undefined ? "Pick your team!" : "You're in! Waiting for the host to start…";
  if (screen === "survey" && G) {
    const fp = me && me.team !== null ? faceoffPlayer(me.team) : null;
    if (G.stage === "faceoff") {
      if (me && fp && fp.pid === pid) { buzz = "ready"; status = "YOU'RE IN THE FACE-OFF!"; tone = "hot"; }
      else status = fp ? `${fp.name} is in the face-off for your team. Cheer!` : "Face-off! Watch the TV";
    } else if (G.stage === "faceoffAnswer") {
      const t = G.fo.order[0], bz = byPid(G.fo.buzzPid);
      if (me && mayAnswer(me)) { buzz = G.fo.step === 0 ? "won" : "off"; status = G.fo.step === 0 ? "You buzzed first! Your answer?" : "Your chance! Can you beat it?"; tone = "win"; }
      else if (G.fo.buzzPid === pid) status = "Waiting for the other team…";
      else if (fp?.pid === pid) { buzz = "lost"; status = `${bz?.name || tName(t)} was faster!`; }
      else status = `${bz ? `${bz.name} (${tName(t)})` : tName(t)} buzzed in!`;
    } else if (G.stage === "play") {
      const tp = turnPlayer(G.control);
      if (tp?.pid === pid && !hostTook()) { status = "YOUR TURN! Type or say an answer"; tone = "hot"; }
      else status = me?.team === G.control ? `${tp?.name || "Your teammate"} is answering. Help them out!` : `${tName(G.control)} is playing${tp ? `: ${tp.name} is answering` : ""}.`;
    } else if (G.stage === "steal") {
      const sp = byPid(G.stealPid), mine = me?.team === 1 - G.control;
      if (mine && sp?.pid === pid) { status = G.stealOpen ? "STEAL! Your team's one answer. Send it!" : "STEAL! Huddle with your team: you give the answer"; tone = "hot"; }
      else if (mine) { status = `STEAL! Huddle up and help ${sp?.name || "your captain"}. They send the answer`; tone = "hot"; }
      else status = `${tName(1 - G.control)} is trying to steal!`;
    }
    else if (G.stage === "choose") { const w = byPid(G.fo.winnerPid); status = w?.pid === pid ? "You won the face-off! Play or pass?" : me?.team === G.fo.winner ? `${w?.name || "Your face-off player"} is choosing play or pass` : `${tName(G.fo.winner)} won the face-off!`; if (w?.pid === pid) tone = "hot"; }
    else if (G.stage === "roundEnd" || G.stage === "award" || G.stage === "reveal") status = G.awardMsg;
  }
  if (screen === "carol" && C) {
    const mine = me && me.team !== null;
    if (C.stage === "listen" && mine && !C.locked.includes(me.team)) { buzz = "ready"; status = "Name that carol! Buzz when you know it"; tone = "hot"; }
    else if (C.stage === "listen") status = mine ? "Your team already guessed. Listen!" : "Listen!";
    else if (C.stage === "claim") { if (mine && me.team === C.claimTeam) { buzz = "ready"; buzzLabel = "STEAL!"; status = "STEAL! First to tap answers for your team"; tone = "hot"; } else status = `${tName(C.claimTeam)} can steal!`; }
    else if (C.stage === "answer") { const bp = byPid(C.buzzPid); status = C.buzzPid === pid && !hostTook() ? (C.steal ? "You claimed the steal! Name that carol" : "You buzzed! What's the carol?") : bp && !hostTook() ? `${bp.name} (${tName(C.buzz)}) is answering` : `${tName(C.buzz ?? 0)} is answering`; }
    else if (C.stage === "reveal") status = C.result?.won ? `${tName(C.result.t)} got it: ${carolNow().title}!` : `It was ${carolNow().title}`;
  }
  if (screen === "emoji" && E) {
    const mine = me && me.team !== null;
    if (E.stage === "solve" && mine && !E.locked.includes(me.team)) { buzz = "ready"; status = `What is it? Buzz for ${emojiWorth()}!`; tone = "hot"; }
    else if (E.stage === "solve") status = mine ? "Your team already guessed. Watch!" : "Watch the clues!";
    else if (E.stage === "claim") { if (mine && me.team === E.claimTeam) { buzz = "ready"; buzzLabel = "STEAL!"; status = `STEAL for ${E.worth}! First to tap answers for your team`; tone = "hot"; } else status = `${tName(E.claimTeam)} can steal!`; }
    else if (E.stage === "answer") { const bp = byPid(E.buzzPid); status = E.buzzPid === pid && !hostTook() ? (E.steal ? "You claimed the steal! What is it?" : "You buzzed! What is it?") : bp && !hostTook() ? `${bp.name} (${tName(E.buzz)}) is answering` : `${tName(E.buzz ?? 0)} is answering`; }
    else if (E.stage === "reveal") status = E.result?.won ? `${tName(E.result.t)} got it: ${emojiNow().a}!` : `It was: ${emojiNow().a}`;
  }
  if (screen === "results") status = R?.title || "Game over!";
  let answer = screen === "survey" && G && me ? mayAnswer(me) : false;   // shows the type / mic box
  if (screen === "carol" && C?.stage === "answer" && me && C.buzz === me.team && C.buzzPid === pid && !hostTook() && !P) answer = true;
  if (screen === "emoji" && E?.stage === "answer" && me && E.buzz === me.team && E.buzzPid === pid && !hostTook() && !P) answer = true;
  const pp = screen === "survey" && G?.stage === "choose" && !!G.fo.winnerPid && G.fo.winnerPid === pid;
  let q = screen === "survey" && G ? G.round.q : "", mode = "survey", choices = null, answerNow = answer;
  if (screen === "fast" && F) {
    mode = "fast";
    const mine = !!me && fmMayAnswer(me), pl = fmPl(), slot = F.nom ? [0, 1].find(s => !F.manual[s] && F.nom[s] === pid) : undefined;
    q = mine ? F.qs[F.qi].q : "";                                  // the question goes ONLY to the player answering it
    answerNow = mine;
    if (mine) status = `FAST MONEY! Question ${F.qi + 1} of 5`;
    else if (fmReady() && slot === pl) { buzz = "ready"; buzzLabel = "I'M READY"; buzzMsg = "ready"; status = `You're Fast Money Player ${pl + 1}! Hold your phone and tap when you're ready`; }
    else if (slot === 1 && (F.phase === "intro" || F.phase === "ready1" || F.phase === "p1" || F.phase === "rev1")) status = "You're Player 2! Leave the room now (or face away and cover your ears) so you can't see or hear the questions. We'll call you back!";
    else if (slot === 0 && (F.phase === "ready2" || F.phase === "p2")) status = `${fmPlayer(1)} is playing now. No peeking, no hints!`;
    else if (fmLive() || fmReady()) status = `${fmPlayer(pl)} is playing Fast Money${me?.team === F.team ? ". No peeking, no hints!" : "!"}`;
    else if (F.phase === "intro") status = slot === 0 ? "You're Fast Money Player 1! Get ready" : `${tName(F.team)} is up for Fast Money!`;
    else status = "Survey says… watch the TV!";
    tone = mine || buzz === "ready" ? "hot" : "idle";
  }
  if (screen === "arcade" && A) {
    const c = A.deck[A.i];
    mode = "arcade"; q = c.q; answerNow = false;
    const onTeam = me && me.team === A.team, mine = A.stage === "answer" && A.claimPid === pid && A.picked === null && !P, cl = byPid(A.claimPid);
    choices = A.picked !== null ? c.choices.map((t, i) => ({ t, state: i === c.answer ? "right" : i === A.picked ? "wrong" : "dim" }))
      : mine ? c.choices.map(t => ({ t, state: "" })) : null;          // the choices go ONLY to the player who claimed
    if (A.picked !== null) status = A.picked === c.answer ? `Correct! +10${A.by ? ` (${A.by})` : ""}` : "Not quite!";
    else if (mine) status = "You claimed it! Pick your team's answer";
    else if (A.stage === "claim" && onTeam) { buzz = "ready"; buzzLabel = "CLAIM ANSWER"; buzzMsg = "claim"; status = "Your team's question! Know it? Claim it: first tap answers"; }
    else if (A.stage === "answer") status = `${tName(A.team)}: ${cl?.name || "a player"} is answering…`;
    else if (A.stage === "host") status = onTeam ? "Say your answer out loud: the host picks it" : `${tName(A.team)} is answering…`;
    else status = `${tName(A.team)}'s question. Watch!`;
    tone = mine || buzz === "ready" ? "hot" : "idle";
  }
  if (screen === "emoji" && E) { mode = E.kind; q = cfg().q(emojiNow(), E.shown); }
  let order = null;
  if (screen === "quiz" && Q) {
    const c = qNow(), mine = Q.picks[pid], playing = me && (me.team === 0 || me.team === 1);
    mode = "quiz"; q = c.q; answerNow = false;
    choices = c.choices.map((t, i) => ({ t, state: Q.stage === "reveal" ? (i === c.answer ? "right" : mine?.i === i ? "wrong" : "dim") : mine ? (mine.i === i ? "chosen" : "dim") : Q.stage === "open" && playing ? "" : "locked" }));
    status = Q.stage === "open" ? (mine ? "Locked in! Watch the TV" : "Your own answer: everyone answers. Quick!") : Q.stage === "reveal" ? (mine?.i === c.answer ? "You got it!" : "Answer's on the TV") : "Get ready…";
    tone = Q.stage === "open" && !mine ? "hot" : "idle";
  }
  if (screen === "order" && O && me && (me.team === 0 || me.team === 1)) {
    const set = orderNow();
    mode = "order"; answerNow = false;
    order = { rid: O.rid, stage: O.stage, items: O.mix.map(x => set.s[x]), locked: !!O.sub[me.team], title: set.t, right: O.stage === "reveal" ? set.s : null };
    status = O.stage === "open" ? (O.sub[me.team] ? `${O.sub[me.team].name || "Your team"} locked in for your team!` : "Team answer: the first lock-in counts for your whole team") : O.stage === "reveal" ? "The right order is on the TV" : "Get ready…";
    tone = O.stage === "open" && !O.sub[me.team] ? "hot" : "idle";
  }
  if (screen === "carol") mode = "carol";
  if (P && P.pid === pid) { status = "You were disconnected: you're back! The game continues"; }
  else if (P && me) status = `Paused: waiting for ${P.name} to reconnect`;
  // "it's you now": the phone plays its your-turn alert when this flips on
  const turn = !P && (answerNow || pp || buzzMsg === "ready" || (screen === "survey" && G?.stage === "steal" && G.stealPid === pid && !G.stealOpen) || (screen === "arcade" && choices?.some(c => c.state === "")));
  return { ...base, status, buzz, buzzLabel, buzzMsg, tone, turn, answer: answerNow, mode, choices, pp, order, pending: !!G?.pending && screen === "survey", q };
}
function hostView() {
  const v = { screen, teams: [tName(0), tName(1)] };
  if (screen === "survey" && G) Object.assign(v, {
    q: G.round.q, mult: G.mult, round: G.ri + 1, rounds: G.deck.length, scores: G.scores, bank: G.bank, strikes: G.strikes, stage: G.stage, pending: G.pending,
    answers: G.round.a.map(([t, p], i) => ({ t, p: p * G.mult, r: G.revealed.includes(i) })),
    canReveal: LIVE.includes(G.stage) || G.stage === "roundEnd", prompt: prompt().replace(/<[^>]+>/g, ""), controls: hostControls()
  });
  if (screen === "fast" && F) Object.assign(v, { stage: F.phase, prompt: fmLive() ? `Player ${fmPl() + 1}: ${fmPlayer(fmPl())} · Q${F.qi + 1}: ${F.qs[F.qi].q}` : fmReady() ? `Player ${fmPl() + 1}: ${fmPlayer(fmPl())}. ${F.manual[fmPl()] ? "Start when they're ready." : "Waiting for them to tap I'm ready (or start now)."}` : F.phase === "intro" ? `Pick Fast Money Player 1 and Player 2 for ${tName(F.team)}` : F.phase.startsWith("rev") ? "Reveal each answer. If a match looks wrong, fix it below." : "Fast Money", controls: fmControls(), total: fmTotal(),
    fmAnswers: fmLive() ? F.qs[F.qi].a.map(([t, p]) => `${t} · ${p}`) : null });
  if (screen === "arcade" && A) { const c = A.deck[A.i], cl = byPid(A.claimPid); Object.assign(v, { q: c.q, prompt: A.stage === "answer" ? `${tName(A.team)} · ${cl?.name || ""} answering` : A.stage === "claim" ? `${tName(A.team)}: waiting for a claim` : `${tName(A.team)} answering`, choices: c.choices.map((t, i) => ({ t, ok: i === c.answer })), picked: A.picked,
    controls: A.picked === null ? [...(A.stage !== "answer" ? teamRoster(A.team).map(p => ({ a: "arcNom", v: p.pid, label: `${p.name} answers`, kind: `t${A.team}` })) : []), ...c.choices.map((t, i) => ({ a: "arcPick", v: i, label: `${"ABCD"[i]}. ${t}${i === c.answer ? "  ★" : ""}`, kind: i === c.answer ? "ans ok" : "ans" }))] : [{ a: "arcNext", label: "Next question ▶", kind: "gold" }] }); }
  if (screen === "results") v.controls = GN ? [{ a: "nightNext", label: GN.i < NIGHT.length - 1 ? `Next: ${gameName(NIGHT[GN.i + 1])} ▶` : "Crown the champion ▶", kind: "gold" }, { a: "menu", label: "End Game Night", kind: "ghost" }]
    : R?.kind === "night" ? [{ a: "newNight", label: "New Game Night", kind: "gold" }, { a: "menu", label: "Menu", kind: "ghost" }]
    : [{ a: "again", label: "Play again", kind: "gold" }, ...(R?.kind === "survey" ? [{ a: "fastFromResults", label: "Fast Money", kind: "red" }] : []), { a: "menu", label: "Menu", kind: "ghost" }];
  if (screen === "lobby") v.controls = [{ a: "startGameRemote", label: "Start the show ▶", kind: "gold" }];
  if (screen === "carol" && C) Object.assign(v, { prompt: `Now playing (only you can see): ${carolNow().title}`, controls: carolControls() });
  if (screen === "emoji" && E) Object.assign(v, { prompt: `${cfg().title} · answer (only you can see): ${emojiNow().a}`, q: E.kind === "emoji" ? emojiNow().e.join(" ") : "", controls: emojiControls() });
  if (screen === "quiz" && Q) Object.assign(v, { prompt: `${qNow().q} · Answer: ${qNow().choices[qNow().answer]}`, controls: quizControls() });
  if (screen === "order" && O) Object.assign(v, { prompt: `${orderNow().t}: ${orderNow().s.join(" → ")}`, controls: orderControls() });
  if (screen === "fast" && F && (F.phase === "rev1" || F.phase === "rev2")) {
    const p = F.phase === "rev1" ? 0 : 1;
    v.fmFixRows = F.qs.slice(0, F.shown[p]).map((q, qi) => ({ p, q: qi, question: q.q, said: F.fixed?.[`${p}.${qi}`] ?? F.ans[p][qi] ?? "", pick: F.pick[p][qi], options: q.a.map(([t, pts], i) => ({ i, label: `${t} · ${pts}` })) }));
  }
  if (P) { v.prompt = `PAUSED: ${P.name} disconnected. ${v.prompt || ""}`; v.controls = [...pauseControls(), ...(v.controls || []).filter(c => c.a === "fmFixMenu")]; }
  return v;
}
/* ================= misc ================= */
let wakeLock = null;
async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {} }
document.addEventListener("visibilitychange", () => { if (!document.hidden && wakeLock) keepAwake(); });

/* boot */
savedGame = loadGame();
startSnow();
history.replaceState({ screen: "cover" }, "");
screen = "cover"; document.body.dataset.screen = "cover";
document.getElementById("cover").hidden = false;
if (Room.hasSaved()) ensureRoom();
setInterval(pauseCheck, 500);               // refreshed: reopen the same room right now so phones can rejoin
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js");
window.__CSS = { S, get G() { return G; }, get F() { return F; }, get A() { return A; }, get room() { return room; }, get E() { return E; }, get Q() { return Q; }, get O() { return O; }, get GN() { return GN; }, get R() { return R; }, get roster() { return roster; }, get C() { return C; }, get P() { return P; }, go, act, render };
