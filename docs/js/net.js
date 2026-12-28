// Room networking: the TV/host device is the "room"; phones connect to it.
// Peer-to-peer via PeerJS (free public signaling server, no account, no backend).
// Every phone feature is optional: if connecting fails, the host taps instead.

const PREFIX = "bekshow-v1-";
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
/* Phones usually can't reach the host directly (home routers, church/school Wi-Fi, mobile data),
   so a TURN relay is REQUIRED, not optional. TWO relays, tried together; the browser keeps whichever works:
   1. Cloudflare (PRIORITY, 1,000 GB/month free): a fresh 24-hour login is fetched from Jane's Worker
      "bible-party-relay" (code: Loaves-and-Laughs/relay-worker/worker.js), so no Cloudflare key is in this file.
   2. Metered (BACKUP): Jane's workspace "bibleexplorer", credential "Bible party games" (500 MB trial;
      overage comes out of the $30 top-up balance, auto-reload off). Also used alone if the Worker can't be reached.
   qa/turn_probe.py checks each relay on its own. */
const TURN_USER = "442742c0beaebed567e3c9ed", TURN_PASS = "fhZgy1jqis6mgs49";
const CF_ICE_URL = "https://bible-party-relay.bibleexplorerkids.workers.dev/";
const METERED = [
    { urls: ["stun:stun.relay.metered.ca:80", "stun:stun.l.google.com:19302"] },
    { urls: ["turn:global.relay.metered.ca:80", "turn:global.relay.metered.ca:80?transport=tcp",
             "turn:global.relay.metered.ca:443", "turns:global.relay.metered.ca:443?transport=tcp"],
      username: TURN_USER, credential: TURN_PASS }
];
// PeerJS keeps a reference to this object, so swapping iceServers below reaches peers made before it lands
const ICE = { iceServers: METERED };
const loadIce = async () => {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(CF_ICE_URL, { signal: ctl.signal, cache: "no-store" }); clearTimeout(t);
    const cf = r.ok && (await r.json()).iceServers;
    if (cf?.length) { ICE.iceServers = [...cf, ...METERED]; window.__RELAY = "cloudflare+metered"; return true; }
  } catch {}
  window.__RELAY = "metered"; return false;
};
export const iceReady = loadIce();
setInterval(loadIce, 12 * 3600e3);   // a TV left open all day keeps a valid Cloudflare login (each lasts 24 h)
const iceOrWait = () => Promise.race([iceReady, new Promise(r => setTimeout(r, 4000))]);
const PEER_OPTS = { config: ICE, debug: 0 };

const rnd = n => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a]; };
export const CODE_LEN = 5;                                  // 3.2 million codes; drawn with the browser's secure random generator
export const makeCode = () => rnd(CODE_LEN).map(x => LETTERS[x % LETTERS.length]).join("");
export const makeKey = () => rnd(3).map(x => x.toString(36)).join("").slice(0, 14);
const peerLib = () => window.Peer;

/* ---------------- HOST (TV) ---------------- */
export class Room {
  constructor({ onPlayers, onMessage, onStatus }) {
    this.code = null; this.key = null; this.peer = null; this.hostPid = null; this.locked = false;
    this.conns = new Map();      // pid -> {conn, role, name, team}
    this.onPlayers = onPlayers; this.onMessage = onMessage; this.onStatus = onStatus;
    this.status = "off";
    // Heartbeat both ways. A locked phone goes silent: we mark it "away" but KEEP its seat
    // (players 45s, host remote 12s) so it slips straight back in when the phone wakes.
    setInterval(() => {
      const now = Date.now(); let changed = false;
      for (const [pid, c] of this.conns) {
        const quiet = now - (c.seen || 0);
        if (c.open && quiet > 9000) { c.open = false; c.awaySince = now; try { c.conn.close(); } catch {} changed = true; }
        const grace = c.role === "host" ? 12000 : 45000;
        if (!c.open && now - (c.awaySince || 0) > grace) { this.conns.delete(pid); changed = true; }
        if (c.open && c.conn.open) { try { c.conn.send({ t: "ping" }); } catch {} }
      }
      if (changed) this.onPlayers?.(this.players);
    }, 3000);
  }
  /* players include anyone briefly away (locked phone) so turns and teams don't reshuffle */
  get players() { return [...this.conns.values()].filter(c => c.role === "player").map(({ pid, name, team, open }) => ({ pid, name, team, away: !open })); }
  get hostRemote() { return [...this.conns.values()].some(c => c.role === "host" && c.open); }

  open(preferred) {
    if (!peerLib()) { this.setStatus("unavailable"); return; }
    const saved = (() => { try { return JSON.parse(sessionStorage.getItem("css-room")); } catch { return null; } })();
    this.code = preferred || saved?.code || makeCode();
    const resuming = !preferred && saved?.code;       // the TV page was refreshed: phones are waiting on THIS code
    this.key = saved?.key || makeKey();
    this.setStatus("connecting");
    // once phones may know this code (it was opened, or the page was refreshed) the room keeps it for good
    this.keepCode = !!resuming;
    const start = (code, tries) => {
      clearTimeout(this._restart);
      this.code = code;
      const peer = new (peerLib())(PREFIX + code, PEER_OPTS);
      this.peer = peer; this.restarting = false;
      peer.on("open", () => {
        if (peer !== this.peer) return;
        this.keepCode = true; this.fails = 0;
        try { sessionStorage.setItem("css-room", JSON.stringify({ code: this.code, key: this.key })); } catch {}
        this.setStatus("ready");
      });
      peer.on("connection", conn => this.attach(conn));
      // lost the link to the matchmaking server (Wi-Fi blip, laptop slept): phones that are connected keep playing;
      // try a quick reconnect, and if that doesn't work rebuild the room with the SAME code
      peer.on("disconnected", () => {
        if (peer !== this.peer || peer.destroyed) return;
        this.setStatus("reconnecting");
        setTimeout(() => { if (peer === this.peer && peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch {} } }, 1000);
        this.scheduleRestart(6000);
      });
      peer.on("error", err => {
        if (peer !== this.peer) return;
        if (err.type === "peer-unavailable") return;                      // a phone that left: nothing wrong with the room
        if (err.type === "unavailable-id") {
          peer.destroy();
          if (this.keepCode) return this.scheduleRestart(1500);           // the server still holds our old link: wait for it, never strand phones
          if (tries < 48) return start(makeCode(), tries + 1);           // brand-new room and the code is taken: pick another
        }
        if (err.type === "browser-incompatible") return this.setStatus("unavailable");
        this.setStatus("reconnecting"); this.scheduleRestart();          // network, server-error, socket-error, socket-closed...
      });
    };
    this._start = start;
    start(this.code, 0);
    // watchdog: whatever went wrong, a dead room is rebuilt (same code) within a few seconds
    clearInterval(this._watch);
    this._watch = setInterval(() => { const p = this.peer; if (!p || p.destroyed || (p.disconnected && !this.restarting)) this.scheduleRestart(500); }, 4000);
    addEventListener("online", () => this.scheduleRestart(300));
  }
  /* rebuild the room on the same code; waits a little longer after each failure (max 10 s) */
  scheduleRestart(ms) {
    if (!this._start) return;
    const p = this.peer;
    if (p && p.open && !p.disconnected && !p.destroyed) return;          // healthy again
    if (this.restarting && ms === undefined) return;
    this.restarting = true; this.fails = (this.fails || 0) + 1;
    clearTimeout(this._restart);
    this._restart = setTimeout(() => {
      const q = this.peer;
      if (q && q.open && !q.disconnected && !q.destroyed) { this.restarting = false; return; }
      try { q?.destroy(); } catch {}
      this._start(this.code, 0);
    }, ms ?? Math.min(10000, 1500 * this.fails));
  }
  setStatus(s) { this.status = s; this.onStatus?.(s); }
  /** was a room open in this tab before the page reloaded? */
  static hasSaved() { try { return !!JSON.parse(sessionStorage.getItem("css-room"))?.code; } catch { return false; } }
  /** page is going away: hand the code back straight away so the reloaded page can take it */
  release() { try { this.peer?.destroy(); } catch {} }

  attach(conn) {
    conn.on("data", raw => {
      const msg = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (msg.t === "hello") {
        const old = this.conns.get(msg.pid);
        // only ONE host remote: the first phone with the key; it may reconnect, nobody else can take over while it's around
        const hostAway = !this.hostPid || this.hostPid === msg.pid || !this.conns.get(this.hostPid)?.open;
        const role = msg.role === "host" && msg.key === this.key && hostAway ? "host" : "player";
        if (msg.role === "host" && role !== "host") { try { conn.send({ t: "denied", why: "host" }); } catch {} setTimeout(() => { try { conn.close(); } catch {} }, 300); return; }
        // a locked room lets known phones back in (asleep, refreshed) but no new ones
        if (role === "player" && this.locked && !old) { try { conn.send({ t: "denied", why: "locked" }); } catch {} setTimeout(() => { try { conn.close(); } catch {} }, 300); return; }
        if (role === "host") this.hostPid = msg.pid;
        if (old && old.conn !== conn) { try { old.conn.close(); } catch {} }
        const team = msg.team === 1 ? 1 : msg.team === 0 ? 0 : (old?.team ?? null);   // returning phone keeps its team
        this.conns.set(msg.pid, { pid: msg.pid, conn, role, name: (msg.name || old?.name || "Player").slice(0, 14), team, open: true, seen: Date.now() });
        this.onPlayers?.(this.players);
        this.onMessage?.({ ...msg, role }, msg.pid);
        return;
      }
      const c = this.conns.get(msg.pid);
      if (!c) return;
      c.seen = Date.now();
      if (msg.t === "ping") return;
      if (msg.t === "team") { c.team = msg.team === 1 ? 1 : 0; this.onPlayers?.(this.players); }
      if (msg.t === "name") { c.name = String(msg.name || "Player").slice(0, 14); this.onPlayers?.(this.players); }
      this.onMessage?.({ ...msg, role: c.role }, msg.pid);
    });
    const drop = () => {   // connection closed: hold the seat (heartbeat removes it after the grace period)
      for (const c of this.conns.values()) if (c.conn === conn && c.open) { c.open = false; c.awaySince = Date.now(); }
      this.onPlayers?.(this.players);
    };
    conn.on("close", drop); conn.on("error", drop);
  }

  /** send each client its own view: viewFor(role, pid) -> object */
  broadcast(viewFor) {
    for (const c of this.conns.values()) {
      if (!c.open || !c.conn.open) continue;
      try { c.conn.send({ t: "state", ...viewFor(c.role, c.pid, c) }); } catch {}
    }
  }
  sendTo(pid, msg) { const c = this.conns.get(pid); try { c?.conn.open && c.conn.send(msg); } catch {} }
  kick(pid) { const c = this.conns.get(pid); try { c?.conn.close(); } catch {} this.conns.delete(pid); this.onPlayers?.(this.players); }
}

/* ---------------- PHONE (player or host remote) ---------------- */
export class Client {
  constructor({ code, role, key, onState, onStatus, onMessage }) {
    Object.assign(this, { code, role, key, onState, onStatus, onMessage });
    // one identity per browser tab: survives a refresh (reconnects as the same player), never shared between tabs
    this.pid = (() => { try { let p = sessionStorage.getItem("css-pid"); if (!p) { p = makeKey() + makeKey(); sessionStorage.setItem("css-pid", p); } return p; } catch { return makeKey() + makeKey(); } })();
    this.name = ""; this.team = null; this.conn = null; this.peer = null; this.retry = 0; this.lastHeard = Date.now();
    setInterval(() => {
      this.send({ t: "ping" });                                   // keeps our seat on the TV
      // TV pings every 3s: silence while "open" means the link died (phone slept, Wi-Fi switched)
      if (this.conn?.open && Date.now() - this.lastHeard > 9000) this.reconnectNow();
    }, 3000);
    const wake = () => { if (document.hidden) return; if (!this.conn?.open || Date.now() - this.lastHeard > 4000) this.reconnectNow(); };
    document.addEventListener("visibilitychange", wake);
    addEventListener("pageshow", wake);
    addEventListener("online", wake);
  }
  /* throw away the old link and join again as the same player (same pid, name, team) */
  reconnectNow() {
    clearTimeout(this._rt); clearTimeout(this._wd);
    try { this.conn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.conn = null; this.peer = null; this.retry = 0; this.lastHeard = Date.now();
    this.connect();
  }
  connect() {
    if (!peerLib()) { this.onStatus?.("unavailable"); return; }
    if (this.conn?.open) return;
    this.onStatus?.("connecting");
    // watchdog: a half-dead peer (TV refreshed, Wi-Fi blip) never fires "open", so start over cleanly
    clearTimeout(this._wd);
    this._wd = setTimeout(() => {
      if (this.conn?.open) return;
      try { this.conn?.close(); } catch {}
      try { this.peer?.destroy(); } catch {}
      this.peer = null; this.conn = null;
      this.scheduleRetry();
    }, 8000);
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) {
      try { this.peer?.destroy(); } catch {}
      this.peer = new (peerLib())(undefined, PEER_OPTS);
      this.peer.on("error", err => {
        if (err.type === "peer-unavailable") this.onStatus?.("noroom");
        else this.onStatus?.("lost");
        this.scheduleRetry();
      });
    }
    const peer = this.peer;
    const go = () => {
      if (peer !== this.peer) return;
      try { this.conn?.close(); } catch {}
      const conn = peer.connect(PREFIX + this.code, { reliable: true });
      this.conn = conn;
      conn.on("open", () => { if (conn !== this.conn) return; clearTimeout(this._wd); this.retry = 0; this.lastHeard = Date.now(); this.onStatus?.("connected"); this.hello(); });
      conn.on("data", raw => {
        this.lastHeard = Date.now();
        const m = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (m.t === "ping") return;
        if (m.t === "state") this.onState?.(m); else this.onMessage?.(m);
      });
      conn.on("close", () => { if (conn !== this.conn) return; this.onStatus?.("lost"); this.scheduleRetry(); });
    };
    const goReady = () => iceOrWait().then(go);
    if (peer.open) goReady(); else peer.once("open", goReady);
  }
  scheduleRetry() {
    clearTimeout(this._rt);
    this.retry = Math.min(this.retry + 1, 4);
    this._rt = setTimeout(() => { if (!this.conn?.open) this.connect(); }, 1000 * this.retry);
  }
  hello() { this.send({ t: "hello", role: this.role, key: this.key, name: this.name, team: this.team }); }
  send(msg) { try { if (this.conn?.open) { this.conn.send({ ...msg, pid: this.pid }); return true; } } catch {} return false; }
}

export function joinUrl(code, hostKey) {
  const base = location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "");
  return `${base}play.html?r=${code}${hostKey ? `&h=${hostKey}` : ""}`;
}
