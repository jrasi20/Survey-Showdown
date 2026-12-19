// Phone controller: a player's team buzzer, or the host's secret answer remote.
import { Client } from "./net.js?v=28";
import { dragSort } from "./dragsort.js?v=28";

const $ = s => document.querySelector(s);
const app = $("#app");
const qs = new URLSearchParams(location.search);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// per-tab identity (sessionStorage); the last name used is remembered (localStorage) only to pre-fill the box
const store = { get(k, d) { try { return JSON.parse(sessionStorage.getItem("cssp-" + k)) ?? d; } catch { return d; } }, set(k, v) { try { sessionStorage.setItem("cssp-" + k, JSON.stringify(v)); if (k === "name") localStorage.setItem("cssp-lastname", JSON.stringify(v)); } catch {} } };
const lastName = () => { try { return JSON.parse(localStorage.getItem("cssp-lastname")) || ""; } catch { return ""; } };

let code = (qs.get("r") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
const hostKey = qs.get("h");
const role = hostKey ? "host" : "player";
let client = null, state = null, link = "idle", step = "name", fixOpen = false, fixRow = null;
window.__P = { get state() { return state; }, log: [], send: m => client?.send(m) };   // read by the QA tests

/* ---------- tiny phone audio (synth, no files) ---------- */
let ctx = null;
function unlock() { if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } if (ctx?.state !== "running") ctx?.resume(); }
function beep(f1, f2, dur = 0.25, type = "square", vol = 0.15) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
const vib = p => { try { navigator.vibrate?.(p); } catch {} };

/* ---------- connect ---------- */
/* a phone that can't link up within 15s gets told what to try, instead of "Connecting…" forever */
let slowSince = 0, slowTimer = 0;
function trackSlow() {
  if (link === "connecting" || link === "lost") { if (!slowSince) { slowSince = Date.now(); clearTimeout(slowTimer); slowTimer = setTimeout(render, 15500); } }
  else { slowSince = 0; clearTimeout(slowTimer); }
}
const slowHelp = () => slowSince && Date.now() - slowSince > 15000 && (link === "connecting" || link === "lost")
  ? `<small class="link-help">Still connecting? Make sure the game is still open on the TV, then switch this phone between Wi-Fi and mobile data and refresh. If it still won't connect, the host can choose <b>One screen, no phones</b>.</small>` : "";
function connect() {
  client = new Client({
    code, role, key: hostKey,
    onStatus: s => { link = s; trackSlow(); render(); },
    onState: s => { const prev = state; state = s; (window.__P.log ||= []).push(s); if (window.__P.log.length > 400) window.__P.log.shift(); react(prev, s); if (!s.answer || prev?.q !== s.q) sent = false; render(); },
    onMessage: m => { if (m.t === "result") showResult(m); if (m.t === "denied") { denied = m.why; render(); } }
  });
  client.name = store.get("name", "");
  client.team = store.get("team-" + code, null);
  client.connect();
}
function react(prev, s) {
  if (role !== "player") return;
  if (prev?.buzz !== "ready" && s.buzz === "ready") { vib([60, 40, 60]); beep(500, 900, 0.18, "triangle", 0.12); }
  if (prev?.buzz !== "won" && s.buzz === "won") { vib(300); beep(660, 1320, 0.35, "triangle", 0.18); }
  if (prev?.buzz !== "lost" && s.buzz === "lost") { vib(80); beep(220, 140, 0.3, "sawtooth", 0.1); }
  if (prev?.tone !== "hot" && s.tone === "hot" && !s.turn) vib(120);
  if (!prev?.turn && s.turn) yourTurn(s);
}
/* it's this player's turn: a rising chime, a strong buzz and a big flash, so nobody misses it */
function yourTurn(s) {
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, f * 1.01, 0.22, "triangle", 0.2), i * 110));
  vib([120, 60, 120, 60, 260]);
  const msg = s.pp ? "PLAY OR PASS?" : s.buzzMsg === "ready" ? "GET READY!" : s.screen === "survey" && !s.answer ? "STEAL: YOU ANSWER!" : s.screen === "arcade" ? "YOU'RE ANSWERING!" : "YOUR TURN!";
  const el = document.createElement("div"); el.className = "your-turn"; el.innerHTML = `<b>${esc(msg)}</b>`;
  document.body.appendChild(el); setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 400); }, 1500);
}

/* ---------- screens ---------- */
let denied = "";
function render() {
  if (!code) return renderCode();
  if (denied) { app.className = "screen center"; app.innerHTML = `<div class="brand">Christmas Bible<b>Survey Showdown</b></div><h1>${denied === "host" ? "Another phone is already the host remote" : "This room is locked"}</h1><p class="muted">${denied === "host" ? "Only one host remote at a time. Ask the host to scan from their phone." : "The host locked the room after everyone joined. Ask them to unlock it on the TV."}</p>`; return; }
  if (role === "host") return renderHost();
  if (step === "name" && !store.get("name", "")) return renderName();
  if (state && (state.team === null || state.team === undefined) && link === "connected") return renderTeam();
  renderPlayer();
}

function renderCode() {
  app.className = "screen center";
  app.innerHTML = `<div class="brand">Christmas Bible<b>Survey Showdown</b></div>
    <h1>Enter the room code</h1><p class="muted">It's on the TV screen</p>
    <form id="f"><input id="c" maxlength="5" autocapitalize="characters" autocomplete="off" placeholder="ABCDE" class="code-in"><button class="big-btn gold">Join</button></form>`;
  $("#f").onsubmit = e => { e.preventDefault(); const v = $("#c").value.toUpperCase().replace(/[^A-Z]/g, ""); if (v.length === 5) { code = v; history.replaceState(null, "", `?r=${code}`); connect(); render(); } };
}
function renderName() {
  const typing = $("#n"), keep = typing ? typing.value : null, focused = document.activeElement === typing;   // a redraw (link status) must not wipe what's typed
  app.className = "screen center";
  app.innerHTML = `<div class="brand">Christmas Bible<b>Survey Showdown</b></div>
    <h1>What's your name?</h1>
    <form id="f"><input id="n" maxlength="14" autocomplete="off" placeholder="Your name" value="${esc(store.get("name", "") || lastName())}"><button class="big-btn gold">Next</button></form>
    ${linkLine()}`;
  if (keep !== null) $("#n").value = keep;
  if (focused || keep === null) $("#n").focus();
  $("#f").onsubmit = e => { e.preventDefault(); unlock(); const v = $("#n").value.trim().slice(0, 14) || "Player"; store.set("name", v); client.name = v; client.hello(); step = "team"; render(); };
}
function renderTeam() {
  app.className = "screen center";
  const t = state?.teams || ["Team 1", "Team 2"];
  app.innerHTML = `<h1>Pick your team</h1>
    <button class="team-btn t0" data-team="0"><small>Team 1</small><b>${esc(t[0])}</b></button>
    <button class="team-btn t1" data-team="1"><small>Team 2</small><b>${esc(t[1])}</b></button>
    ${linkLine()}`;
  app.querySelectorAll("[data-team]").forEach(b => b.onclick = () => { unlock(); const team = +b.dataset.team; store.set("team-" + code, team); client.team = team; client.send({ t: "team", team }); client.hello(); vib(40); });
}
function renderPlayer() {
  const s = state || {};
  const team = s.team, teams = s.teams || ["", ""];
  // keep whatever the player is typing across live updates
  const prevBox = $("#ans"), keep = prevBox && !sent && renderedQ === s.q;
  const typed = keep ? prevBox.value : "", hadFocus = document.activeElement === prevBox;
  renderedQ = s.q;
  app.className = `screen player ${team === 0 ? "t0" : team === 1 ? "t1" : ""} tone-${s.tone || "idle"}`;
  if (s.answer) return renderAnswer(s, teams, typed, hadFocus);
  if (s.order) return renderOrder(s, teams);
  if (s.choices) return renderChoices(s, teams);
  if (s.pp) {
    app.innerHTML = `<header class="p-top"><div class="me"><small>${esc(teams[s.team] || "")}</small><b>${esc(s.name || "")}</b></div></header>
      <p class="status">${esc(s.status)}</p>${s.q ? `<div class="ans-q small-q">${esc(s.q)}</div>` : ""}
      <div class="pp-phone"><button class="pp-btn play" data-v="play">PLAY</button><button class="pp-btn pass" data-v="pass">PASS</button></div>
      <footer class="p-foot">${linkLine()}</footer>`;
    app.querySelectorAll(".pp-btn").forEach(b => b.onclick = () => { unlock(); vib(50); client.send({ t: "choose", v: b.dataset.v }); app.querySelectorAll(".pp-btn").forEach(x => x.disabled = true); b.classList.add("chosen"); });
    return;
  }
  const btn = s.buzz === "ready" ? `<button class="buzzer live ${s.buzzLabel ? "lbl" : ""}" id="bz"><span>${esc(s.buzzLabel || "BUZZ!")}</span></button>`
    : s.buzz === "won" ? `<div class="buzzer won"><span>FIRST!</span></div>`
    : s.buzz === "lost" ? `<div class="buzzer lost"><span>Too slow</span></div>`
    : `<div class="buzzer idle"><span>${team === null || team === undefined ? "…" : "Watch<br>the TV"}</span></div>`;
  app.innerHTML = `
    <header class="p-top"><div class="me"><small>${esc(teams[team] || "")}</small><b>${esc(s.name || store.get("name", ""))}</b></div>
      <div class="mini-score"><span class="s0">${s.scores?.[0] ?? 0}</span><span class="s1">${s.scores?.[1] ?? 0}</span></div></header>
    <p class="status">${esc(s.status || (link === "connected" ? "Connected!" : "Connecting…"))}</p>
    ${s.q ? `<div class="ans-q small-q ${s.mode === "emoji" ? "emoji" : ""}">${esc(s.q)}</div>` : ""}
    ${s.screen === "lobby" && team !== null && team !== undefined ? micTestHTML() : `<div class="buzz-wrap">${btn}</div>`}
    <footer class="p-foot">${linkLine()}<button class="link" id="sw">Switch team</button></footer>`;
  $("#micTest")?.addEventListener("click", micTest);
  const bz = $("#bz");
  if (bz) bz.addEventListener("pointerdown", e => { e.preventDefault(); unlock(); bz.classList.add("hit"); vib(70); beep(330, 660, 0.15); client.send({ t: s.buzzMsg || "buzz" }); }, { once: true });
  $("#sw").onclick = () => { store.set("team-" + code, null); client.team = null; state = { ...state, team: null }; renderTeam(); };
}

/* ---------- mic check before the game: one tap, say anything ---------- */
let micState = store.get("mic", ""), micHeard = "";             // "" | listening | ok | blocked | none
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function micHelp() {
  if (isIOS) return `<b>To turn the mic on (iPhone / iPad):</b><ol><li>Open the <b>Settings</b> app</li><li>Tap <b>${/CriOS/.test(navigator.userAgent) ? "Chrome" : "Safari"}</b> → <b>Microphone</b> → <b>Allow</b></li><li>Also check <b>General → Keyboard → Enable Dictation</b> is on</li><li>Come back and tap <b>Test my mic</b> again</li></ol>`;
  if (/Android/i.test(navigator.userAgent)) return `<b>To turn the mic on (Android):</b><ol><li>Tap the <b>lock icon</b> next to the web address</li><li>Tap <b>Permissions → Microphone → Allow</b></li><li>Tap <b>Test my mic</b> again</li></ol>`;
  return `<b>To turn the mic on:</b> click the icon next to the web address → <b>Microphone → Allow</b>, then test again.`;
}
function micTestHTML() {
  const st = micState;
  const title = st === "ok" ? "✓ Your mic works!" : st === "listening" ? "Listening… say “Merry Christmas!”" : st === "blocked" ? "The mic is turned off for this browser" : st === "none" ? "This browser can't listen" : "Check your mic before the game";
  return `<div class="mic-test ${st}">
    <p class="mt-title">${title}</p>
    ${st === "ok" && micHeard ? `<p class="mt-heard">We heard: “${esc(micHeard)}”</p>` : ""}
    ${st === "blocked" ? `<div class="mt-help">${micHelp()}</div>` : ""}
    ${st === "none" ? `<div class="mt-help">You can still use your keyboard's 🎤 to talk, or just type your answers.</div>` : ""}
    ${st !== "listening" ? `<button class="mic-btn big" id="micTest">🎤 ${st === "ok" ? "Test again" : "Test my mic"}</button>` : ""}
    <p class="mt-note">Optional. Typing answers always works.</p></div>`;
}
function micTest() {
  unlock();
  if (!SR) { micState = "none"; store.set("mic", "none"); client.send({ t: "mic", ok: false }); return render(); }
  const r = new SR(); r.lang = "en-US"; r.interimResults = true;
  let heard = false;
  r.onresult = ev => {
    const t = ev.results[ev.results.length - 1][0].transcript;
    if (!t.trim() || heard) return;
    heard = true; micHeard = t.trim().slice(0, 40); micState = "ok"; store.set("mic", "ok");
    try { r.stop(); } catch {}
    client.send({ t: "mic", ok: true }); vib([40, 30, 40]); render();
  };
  r.onerror = e => {
    if (["not-allowed", "service-not-allowed"].includes(e.error)) { micState = "blocked"; store.set("mic", "blocked"); client.send({ t: "mic", ok: false }); }
    else if (!heard) micState = "";
    render();
  };
  r.onend = () => { if (micState === "listening") { micState = ""; toast("We didn't hear anything. Tap Test my mic and speak right away."); render(); } };
  micState = "listening"; render();
  try { r.start(); } catch { micState = ""; render(); }
  setTimeout(() => { if (micState === "listening") { try { r.stop(); } catch {} } }, 6000);
}

/* ---------- answering: type it or say it ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let sent = false, listening = false, recog = null, renderedQ = null;
function renderAnswer(s, teams, typed, hadFocus) {
  app.innerHTML = `
    <header class="p-top"><div class="me"><small>${esc(teams[s.team] || "")}</small><b>${esc(s.name || "")}</b></div>
      <div class="mini-score"><span class="s0">${s.scores?.[0] ?? 0}</span><span class="s1">${s.scores?.[1] ?? 0}</span></div></header>
    <p class="status">${esc(sent || s.pending ? (s.mode === "fast" ? "Locked in!" : (s.screen === "carol" || s.screen === "emoji") ? "Checking…" : "Survey says…") : s.status)}</p>
    <div class="ans-q ${s.mode === "emoji" ? "emoji" : ""}">${esc(s.q || "")}</div>
    <form id="af" class="ans-form ${sent || s.pending ? "waiting" : ""}" autocomplete="off">
      <input id="ans" maxlength="60" placeholder="Type your answer" value="${esc(typed)}" ${sent || s.pending ? "disabled" : ""} enterkeyhint="send" autocapitalize="sentences" spellcheck="false">
      <div class="ans-row">
        ${true ? `<button type="button" id="mic" class="mic-btn ${listening ? "on" : ""} ${SR ? "" : "nosr"}" ${sent || s.pending ? "disabled" : ""}><svg class="mic-ico" viewBox="0 0 24 24"><rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><b>${listening ? "Listening…" : "Say it"}</b></button>` : ""}
        <button class="send-btn" ${sent || s.pending ? "disabled" : ""}>${sent || s.pending ? (s.mode === "fast" ? "Next…" : "Checking…") : (s.mode === "fast" ? "Lock in ▶" : "Send ▶")}</button>
      </div>
    </form>
    <footer class="p-foot">${linkLine()}</footer>`;
  const box = $("#ans");
  if (hadFocus && !sent) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  $("#af").onsubmit = e => { e.preventDefault(); sendAnswer(box.value); };
  $("#mic")?.addEventListener("click", toggleMic);
}
let micSid = 0;
function sendAnswer(text, alts = []) {
  text = String(text || "").trim();
  if (!text || sent) return;
  micSid++; if (listening) { listening = false; try { recog?.stop(); } catch {} }   // this recording is used up
  unlock();
  const box = $("#ans"); if (box) box.value = "";
  if (client.send({ t: "answer", text, alts })) { sent = true; vib(40); beep(520, 780, 0.12, "triangle", 0.1); render(); }
}
function toggleMic() {
  unlock();
  if (!SR) {          // e.g. Firefox: no built-in speech, but the phone keyboard's own mic types into the box
    const box = $("#ans"); box?.focus();
    toast(/iPhone|iPad|Android/i.test(navigator.userAgent) ? "Tap the 🎤 on your keyboard and say your answer, then press Send." : "Use your device's voice typing (Windows: Win + H · Mac: press Fn twice), then press Send.");
    return;
  }
  if (listening) { try { recog?.stop(); } catch {} return; }
  recog = new SR(); recog.lang = "en-US"; recog.interimResults = true; recog.maxAlternatives = 3;
  const sid = ++micSid, q0 = state?.q;
  recog.onresult = ev => {
    if (sid !== micSid || state?.q !== q0) return;      // already sent by hand, or the next question is up
    const r = ev.results[ev.results.length - 1], text = r[0].transcript;
    const box = $("#ans"); if (box) box.value = text;
    if (r.isFinal) sendAnswer(text, [...r].slice(1).map(x => x.transcript));
  };
  recog.onend = () => { listening = false; render(); };
  recog.onerror = e => { listening = false; if (["not-allowed", "service-not-allowed"].includes(e.error)) { micState = "blocked"; toast("The mic is turned off for this browser. Type for now; the lobby shows how to turn it on."); } render(); };
  listening = true; vib(30); render();
  try { recog.start(); } catch { listening = false; render(); }
}

/* ---------- Put It in Order: drag the steps (or use ▲▼), then lock in ---------- */
let orderSeq = [0, 1, 2, 3], orderRid = "";
function renderOrder(s, teams) {
  const o = s.order;
  if (o.rid !== orderRid) { orderRid = o.rid; orderSeq = o.items.map((_, i) => i); }
  if ($(".ord-list[data-dragging]")) return;                 // never redraw under a finger mid-drag
  const open = o.stage === "open" && !o.locked;
  app.innerHTML = `
    <header class="p-top"><div class="me"><small>${esc(teams[s.team] || "")}</small><b>${esc(s.name || "")}</b></div>
      <div class="mini-score"><span class="s0">${s.scores?.[0] ?? 0}</span><span class="s1">${s.scores?.[1] ?? 0}</span></div></header>
    <p class="status">${esc(s.status)}</p>
    <div class="ans-q small-q">${esc(o.title)}${open ? `<small class="ord-help">Drag to move · first at the top</small>` : ""}</div>
    ${o.right ? `<ol class="ord-list">${o.right.map((t, i) => `<li class="ord-btn on"><em>${i + 1}</em><span>${esc(t)}</span></li>`).join("")}</ol>`
      : `<ol class="ord-list ${open ? "live" : "done"}" id="ordList">${orderSeq.map((k, pos) => `<li class="ord-btn ${open ? "" : "on"}" data-k="${k}"><em>${pos + 1}</em><span>${esc(o.items[k])}</span>
          ${open ? `<i class="grip" aria-hidden="true">⋮⋮</i><button class="mv" data-mv="${pos}:-1" ${pos ? "" : "disabled"} aria-label="Move up">▲</button><button class="mv" data-mv="${pos}:1" ${pos < 3 ? "" : "disabled"} aria-label="Move down">▼</button>` : ""}</li>`).join("")}</ol>
      ${open ? `<button class="send-btn" id="oLock">Lock in this order ▶</button>` : ""}`}
    <footer class="p-foot">${linkLine()}</footer>`;
  if (!open) return;
  dragSort($("#ordList"), ids => { orderSeq = ids.map(Number); vib(20); render(); });
  app.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => {
    const [pos, dir] = b.dataset.mv.split(":").map(Number), to = pos + dir;
    [orderSeq[pos], orderSeq[to]] = [orderSeq[to], orderSeq[pos]]; vib(15); render();
  });
  $("#oLock").onclick = () => { unlock(); vib([40, 30, 80]); client.send({ t: "order", v: orderSeq }); };
}

/* ---------- Bible Challenge: tap an option ---------- */
function renderChoices(s, teams) {
  const locked = s.choices.every(c => c.state === "locked");
  app.innerHTML = `
    <header class="p-top"><div class="me"><small>${esc(teams[s.team] || "")}</small><b>${esc(s.name || "")}</b></div>
      <div class="mini-score"><span class="s0">${s.scores?.[0] ?? 0}</span><span class="s1">${s.scores?.[1] ?? 0}</span></div></header>
    <p class="status">${esc(s.status)}</p>
    <div class="ans-q">${esc(s.q || "")}</div>
    <div class="choice-list">${s.choices.map((c, i) => `<button class="opt ${c.state}" data-i="${i}" ${c.state ? "disabled" : ""}><em>${s.mode === "quiz" && s.choices.length === 2 ? (i ? "✕" : "✓") : "ABCD"[i]}</em><span>${esc(c.t)}</span></button>`).join("")}</div>
    <footer class="p-foot">${locked ? `<p class="muted small">Only the answering team can pick</p>` : ""}${linkLine()}</footer>`;
  app.querySelectorAll(".opt[data-i]").forEach(b => b.onclick = () => { if (b.disabled) return; unlock(); vib(40); client.send({ t: "pick", i: +b.dataset.i }); app.querySelectorAll(".opt").forEach(x => x.disabled = true); b.classList.add("chosen"); });
}
function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 400); }, 3200);
}

/* ---------- CORRECT / INCORRECT result screen ---------- */
const sfx = {};
function playFile(name) { try { (sfx[name] ||= new Audio(`assets/audio/${name}.mp3`)); sfx[name].currentTime = 0; sfx[name].play().catch(() => {}); } catch {} }
function showResult(m) {
  sent = false;
  const el = document.createElement("div");
  if (m.kind === "correct") {
    el.className = "result ok";
    el.innerHTML = `<div class="r-ico">✓</div><b>${m.top ? "TOP ANSWER!" : "CORRECT!"}</b><span>${esc(m.answer)}</span><em>+${m.pts}</em>`;
    playFile(m.top ? "top" : "reveal"); vib([60, 40, 160]);
  } else if (m.kind === "wrong") {
    el.className = "result bad";
    el.innerHTML = `<div class="r-ico">✕</div><b>INCORRECT</b>${m.text ? `<span>“${esc(m.text)}”</span>` : ""}<small>${esc(m.msg || "Not on the board")}</small>
      ${m.strikes ? `<div class="r-strikes">${Array.from({ length: Math.min(3, m.strikes) }, () => "<i>✕</i>").join("")}</div><em>Strike ${m.strikes}</em>` : ""}`;
    playFile("incorrect"); vib([200, 80, 200]);
  } else {
    el.className = "result again";
    el.innerHTML = `<div class="r-ico">↻</div><b>Try again!</b><small>${esc(m.msg || "")}</small>`;
    vib(60);
  }
  document.body.appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 400); }, m.kind === "again" ? 1500 : 2600);
  render();
}

function renderHost() {
  const s = state || {};
  app.className = "screen host";
  if (link !== "connected" || !state) { app.innerHTML = `<div class="brand">Host Remote</div><p class="status">${link === "noroom" ? "Waiting for the TV. Check the game is open there." : "Connecting to the TV…"}</p>${linkLine()}
    <button class="big-btn gold" id="retry">Try again now</button><p class="muted small">You can keep playing from the TV meanwhile: every button is there too.</p>`; $("#retry").onclick = () => { vib(30); client.reconnectNow(); }; return; }
  const ctl = (s.controls || []).filter(c => !(s.screen === "survey" && c.a === "strike"));
  let body = "";
  if (s.screen === "survey") {
    body = `<div class="h-score"><span class="s0">${esc(s.teams[0])} <b>${s.scores[0]}</b></span><span class="bank">Bank <b>${s.bank}</b> ×${s.mult}</span><span class="s1">${esc(s.teams[1])} <b>${s.scores[1]}</b></span></div>
      <p class="h-prompt">${esc(s.prompt)}</p>
      <div class="h-q">R${s.round}/${s.rounds} · ${esc(s.q)}</div>
      <div class="h-answers">${s.answers.map((a, i) => `<button class="h-ans ${a.r ? "done" : ""}" data-a="reveal" data-v="${i}" ${a.r || !s.canReveal || s.pending ? "disabled" : ""} title="${s.stage === "roundEnd" ? "Reveal on TV (no points)" : "Award this answer"}"><em>${i + 1}</em><span>${esc(a.t)}</span><b>${a.p}</b></button>`).join("")}</div>
      ${s.stage === "roundEnd" ? `<p class="muted small">Tap answers to reveal them on the TV</p>` : ""}
      ${s.canReveal && s.stage !== "roundEnd" ? `<button class="h-strike" data-a="strike" ${s.pending ? "disabled" : ""}>✕ NOT ON THE BOARD</button><p class="muted small">${"✕".repeat(s.strikes)}${"·".repeat(Math.max(0, 3 - s.strikes))} strikes</p>` : ""}`;
  } else if (s.screen === "fast" || s.screen === "arcade" || s.screen === "carol" || s.screen === "emoji" || s.screen === "quiz" || s.screen === "order") {
    body = `<p class="h-prompt">${esc(s.prompt || "")}</p>${s.total !== undefined ? `<div class="h-score"><span class="bank">Total <b>${s.total}</b> / 200</span></div>` : ""}
      ${s.screen === "emoji" && s.q ? `<div class="h-q emoji">${esc(s.q)}</div>` : ""}
      ${s.fmAnswers ? `<div class="h-q">Survey answers (only you can see these):<br>${s.fmAnswers.map(esc).join(" · ")}</div>` : ""}`;
  } else body = `<p class="h-prompt">${s.screen === "lobby" ? "Players are joining. Start when everyone's in!" : s.screen === "results" ? "Game over! Pick what's next:" : "Use the TV to choose a game."}</p>`;
  app.innerHTML = `<header class="h-top"><b>Host Remote</b><small>Answers are only on your phone</small></header>
    ${body}
    <div class="h-ctl">${ctl.map(c => `<button class="h-btn ${c.kind || ""}" data-a="${c.a}" data-v="${esc(c.v ?? "")}" ${c.off ? "disabled" : ""}>${esc(c.label)}</button>`).join("")}</div>
    ${linkLine()}`;
  if (fixOpen && s.fmFixRows?.length) {   // deliberate correction panel (never mixed in with the reveal button)
    const row = s.fmFixRows.find(r => r.q === fixRow);
    app.innerHTML = `<header class="h-top"><b>Fix an answer's match</b><small>Only if the game matched an answer wrongly</small></header>
      ${row ? `<p class="h-prompt">Q${row.q + 1}: ${esc(row.question)}</p><div class="h-q">Player said: <b>“${esc(row.said || "(pass)")}”</b><br>Pick what it really matches:</div>
        <div class="h-ctl">${row.options.map(o => `<button class="h-btn ans ${o.i === row.pick ? "ok" : ""}" data-fix="${row.p}.${row.q}.${o.i}">${esc(o.label)}</button>`).join("")}<button class="h-btn x" data-fix="${row.p}.${row.q}.-1">Not on the board · 0</button></div>`
        : `<p class="h-prompt">Which answer?</p><div class="h-ctl">${s.fmFixRows.map(r => `<button class="h-btn" data-row="${r.q}">Q${r.q + 1}: “${esc(r.said || "(pass)")}”</button>`).join("")}</div>`}
      <div class="h-ctl"><button class="h-btn ghost" data-close="1">Cancel</button></div>`;
    app.querySelectorAll("[data-row]").forEach(b => b.onclick = () => { fixRow = +b.dataset.row; render(); });
    app.querySelectorAll("[data-fix]").forEach(b => b.onclick = () => { vib(30); client.send({ t: "act", a: "fmFix", v: b.dataset.fix }); fixOpen = false; fixRow = null; render(); });
    app.querySelector("[data-close]").onclick = () => { fixOpen = false; fixRow = null; render(); };
    return;
  }
  app.querySelectorAll("[data-a]").forEach(b => b.onclick = () => {
    if (b.disabled) return; vib(25);
    if (b.dataset.a === "fmFixMenu") { fixOpen = true; fixRow = null; return render(); }
    client.send({ t: "act", a: b.dataset.a, v: b.dataset.v }); b.classList.add("sent");
  });
}
const linkLine = () => `<p class="link-line ${link}">${{ connected: "● Connected", connecting: "Connecting…", lost: "Reconnecting…", noroom: state ? "Waiting for the TV to come back…" : "Room not found. Check the code on the TV", unavailable: "Can't connect. Ask the host to tap for you" }[link] || ""}</p>${slowHelp()}`;

/* ---------- boot ---------- */
document.addEventListener("pointerdown", unlock, { once: true });
/* keep the screen awake while playing, so phones don't lock mid-game (re-acquired when the page comes back) */
let wakeLock = null;
async function stayAwake() { try { if (!document.hidden && !wakeLock) { wakeLock = await navigator.wakeLock?.request("screen"); wakeLock?.addEventListener("release", () => { wakeLock = null; }); } } catch {} }
document.addEventListener("visibilitychange", () => { if (!document.hidden) stayAwake(); });
document.addEventListener("pointerdown", stayAwake);
stayAwake();
if (code) { addEventListener("load", connect); }
render();
