from pathlib import Path
import tempfile
"""Robot players for a live practice game: N phones per team join YOUR room and play by themselves.

You host on the TV (and your host phone). The robots buzz, claim, choose Play/Pass, tap I'M READY,
answer (some right, some wrong), vote, and lock in orders, all at human-ish speed.

    python -I qa/bots.py --room ABCDE [--per-team 6] [--url https://jrasi20.github.io/Survey-Showdown] [--smart 0.55]

Live PHONE WALL: http://localhost:8765  (every robot's screen + exactly what its phone was sent)

While it runs, type commands into qa/bots_cmd.txt (one per line, the file is read and emptied):
    drop Mary      the robot's phone loses its connection (tests the pause)
    back Mary      it reconnects (same player)
    pace 4         slower (1 = quick, 3 = default, 6 = very slow)
    quiet Mary     stops acting (holds the turn without answering) / wake Mary
    quit
"""
import argparse, functools, http.server, json, pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
NAMES = [["Mary", "Joseph", "Gabriel", "Anna", "Simeon", "Elizabeth", "Micah", "Ruth"],
         ["Caspar", "Melchior", "Balthazar", "Zechariah", "Lydia", "Hannah", "Silas", "Naomi"]]

BOT_JS = r"""
(() => {
  if (window.__botOn) return; window.__botOn = true;
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  let D = null; import('./js/data.js?v=' + Date.now()).then(m => D = m);
  const SMART = +(sessionStorage.getItem('bot-smart') || 0.55);
  const WRONG = ['pizza', 'a giraffe', 'socks', 'banana bread', 'my uncle', 'snow boots', 'tuba', 'pancakes'];
  const done = new Set(); let busy = false;
  const later = (key, ms, fn) => { if (done.has(key) || busy) return; done.add(key); busy = true; setTimeout(() => { busy = false; if (!window.__botQuiet) fn(); }, ms * +(sessionStorage.getItem('bot-pace') || 1)); };
  const send = m => window.__P && window.__P.send(m);
  const smart = (p = SMART) => Math.random() < p;
  function answerFor(s) {
    if (!D) return pick(WRONG);
    const q = s.q || '';
    if (s.mode === 'fast') { const b = D.FAST_MONEY_BANK.find(x => x.q === q); return b && smart(0.7) ? pick(b.a.slice(0, 4))[0] : pick(WRONG); }
    if (s.screen === 'survey') { const b = D.SURVEY_BANK.find(x => x.q === q); return b && smart() ? pick(b.a)[0] : pick(WRONG); }
    if (s.screen === 'carol') return smart(0.3) ? pick(D.CAROLS).title : pick(WRONG);
    const banks = { emoji: D.EMOJI_PUZZLES, who: D.WHO_AM_I, verse: D.VERSES, zoom: D.ZOOM_PICS }[s.mode] || [];
    let it = null;
    if (s.mode === 'emoji') it = banks.find(x => q && q.split(' ')[0] === x.e[0] && x.e.join(' ').startsWith(q));
    if (s.mode === 'who') it = banks.find(x => q && q.split(' · ')[0] === x.c[0]);
    if (s.mode === 'verse') it = banks.find(x => x.v === q);
    if (s.mode === 'zoom') it = smart(0.3) ? pick(banks) : null;
    return it && smart() ? it.a : pick(WRONG);
  }
  function choiceFor(s) {
    const n = s.choices.length, any = () => Math.floor(Math.random() * n);
    if (!D || !smart(0.65)) return any();
    const txt = s.choices.map(c => c.t);
    if (s.mode === 'arcade') { const c = D.CHALLENGE_BANK.find(x => x.q === s.q); const i = c ? txt.indexOf(c.choices[c.answer]) : -1; return i >= 0 ? i : any(); }
    const f = D.FACT_FICTION.find(x => x.q === s.q); if (f) return f.f ? 0 : 1;
    const o = D.ODD_ONE_OUT.find(x => txt.every(t => x.i.includes(t))); if (o) return txt.indexOf(o.i[o.o]);
    return any();
  }
  setInterval(() => {
    const s = window.__P && window.__P.state;
    if (!s || window.__botQuiet || s.team === null || s.team === undefined) return;
    if (s.buzz !== window.__lastBuzz) { window.__edge = (window.__edge || 0) + 1; window.__lastBuzz = s.buzz; }   // a new buzzer = a new chance (carol rounds all look alike)
    const id = [s.screen, s.q, s.status, window.__edge].join('|');
    if (s.buzz === 'ready' && s.buzzMsg === 'ready') return later('ready' + id, R(1500, 3500), () => send({ t: 'ready' }));
    if (s.buzz === 'ready') return later('bz' + id, s.buzzMsg === 'claim' ? R(800, 5000) : R(700, 6000), () => send({ t: s.buzzMsg || 'buzz' }));
    if (s.pp) return later('pp' + id, R(1500, 3000), () => send({ t: 'choose', v: Math.random() < 0.75 ? 'play' : 'pass' }));
    if (s.answer && !s.pending) return later('ans' + id + Math.floor(Date.now() / 7000), s.mode === 'fast' ? R(1500, 3500) : R(2000, 5000), () => send({ t: 'answer', text: answerFor(s) }));
    if (s.choices && s.choices.some(c => c.state === '')) return later('ch' + id, R(1200, 5000), () => send({ t: 'pick', i: choiceFor(s) }));
    if (s.order && s.order.stage === 'open' && !s.order.locked) return later('ord' + s.order.rid, R(6000, 16000), () => {
      const o = s.order, set = D && D.ORDER_SETS.find(x => x.t === o.title);
      const v = set && smart() ? set.s.map(step => o.items.indexOf(step)) : o.items.map((_, i) => i).sort(() => Math.random() - 0.5);
      send({ t: 'order', v });
    });
  }, 400);
})();
"""


WALL_HTML = """<!doctype html><meta charset="utf-8"><title>Robot phone wall</title>
<style>body{margin:0;font:14px Inter,Arial,sans-serif;background:#0b1020;color:#eee}h1{font-size:18px;margin:10px 14px}
#log{margin:0 14px 8px;padding:8px 10px;background:#141c36;border-radius:8px;max-height:150px;overflow:auto;font:13px Consolas,monospace;white-space:pre-wrap}
.teams{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 10px}.team h2{font-size:15px;margin:4px}
.t0 h2{color:#ff7a88}.t1 h2{color:#5fe0a5}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.ph{background:#141c36;border:3px solid #ffffff22;border-radius:10px;padding:6px;font-size:12px}
.ph.ans{border-color:#f5c451;box-shadow:0 0 14px #f5c451aa}.ph.away{opacity:.45}
.ph img{width:100%;border-radius:6px;display:block;aspect-ratio:390/600;object-fit:cover;object-position:top}
.nm{font-weight:800;font-size:14px;display:flex;justify-content:space-between}.tag{display:inline-block;padding:1px 6px;border-radius:6px;margin:2px 2px 0 0;font-weight:700}
.yes{background:#f5c451;color:#222}.no{background:#2a3459;color:#aab}.leak{background:#e3243a;color:#fff}.q{color:#9fd0ff;margin-top:3px}.st{color:#ccc;margin-top:3px}</style>
<h1>Robot phone wall <small id="t" style="color:#888"></small></h1><div id="log"></div><div class="teams"><div class="team t0"><h2>Team 1</h2><div class="grid" id="g0"></div></div><div class="team t1"><h2>Team 2</h2><div class="grid" id="g1"></div></div></div>
<script>
const esc=s=>String(s??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
async function tick(){try{const w=await (await fetch('wall.json?'+Date.now())).json();document.getElementById('t').textContent='updated '+w.at;
document.getElementById('log').textContent=w.log.slice().reverse().join('\\n');
[0,1].forEach(t=>{document.getElementById('g'+t).innerHTML=w.bots.filter(b=>b.team===t).map(b=>`<div class="ph ${b.answer?'ans':''} ${b.connected?'':'away'}">
<div class="nm"><span>${esc(b.name)}</span><span>${b.connected?'':'OFFLINE'}</span></div><img src="${esc(b.img)}?${w.n}">
<span class="tag ${b.q?(b.screen==='fast'?'leak':'yes'):'no'}">question: ${b.q?'YES':'no'}</span><span class="tag ${b.answer?'yes':'no'}">answer box: ${b.answer?'YES':'no'}</span>
${b.buzz==='ready'?`<span class="tag yes">${esc(b.buzzLabel||'BUZZ')}</span>`:''}${b.pp?'<span class="tag yes">PLAY/PASS</span>':''}${b.choices?`<span class="tag yes">choices: ${b.choices}</span>`:''}
${b.q?`<div class="q">“${esc(b.q)}”</div>`:''}<div class="st">${esc(b.status)}</div></div>`).join('')});}catch(e){}}
setInterval(tick,1000);tick();
</script>"""

def start_wall(folder):
    folder.mkdir(exist_ok=True); (folder / "index.html").write_text(WALL_HTML, encoding="utf-8")
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(folder))
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), functools.partial(Q, directory=str(folder)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()

def update_wall(folder, bots, log, last, n):
    out = []
    for key, (name, pg, team) in bots.items():
        b = {"name": name, "team": team, "img": f"{key}.jpg", "connected": False}
        try:
            if not pg.url.startswith("about:"):
                pg.screenshot(path=str(folder / f"{key}.jpg"), type="jpeg", quality=45, clip={"x": 0, "y": 0, "width": 390, "height": 600})
                s = pg.evaluate("window.__P && window.__P.state") or {}
                link = pg.evaluate("(document.querySelector('.link-line')||{}).className || ''")
                b.update({"connected": "connected" in link or bool(s), "screen": s.get("screen"), "status": s.get("status"), "q": s.get("q") or "",
                          "answer": bool(s.get("answer")), "buzz": s.get("buzz"), "buzzLabel": s.get("buzzLabel"), "pp": bool(s.get("pp")),
                          "choices": len(s["choices"]) if s.get("choices") and any(c.get("state") == "" for c in s["choices"]) else 0})
        except Exception: pass
        out.append(b)
    # one log line whenever who-has-what changes: easy to follow the turn order and the Fast Money secrecy
    ans = [b["name"] for b in out if b.get("answer")]; qs = [b["name"] for b in out if b.get("q")]
    scr = next((b.get("screen") for b in out if b.get("screen")), "")
    sig = (scr, tuple(ans), tuple(qs) if scr == "fast" else (), tuple(b["name"] for b in out if b.get("pp")), tuple(b["name"] for b in out if b.get("buzz") == "ready"))
    if sig != last[0]:
        last[0] = sig; t = time.strftime("%H:%M:%S")
        parts = [f"[{scr}]", f"answer box: {', '.join(ans) or 'nobody'}"]
        if scr == "fast": parts.append(f"question sent to: {', '.join(qs) or 'nobody'}")
        if sig[3]: parts.append(f"Play/Pass: {', '.join(sig[3])}")
        if sig[4]: parts.append(f"buzzer/button on: {', '.join(sig[4])}")
        log.append(f"{t} " + " · ".join(parts)); print(log[-1], flush=True)
        del log[:-60]
    (folder / "wall.json").write_text(json.dumps({"at": time.strftime("%H:%M:%S"), "n": n, "bots": out, "log": log}), encoding="utf-8")

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--room", required=True); ap.add_argument("--per-team", type=int, default=6)
    ap.add_argument("--url", default="https://jrasi20.github.io/Survey-Showdown"); ap.add_argument("--smart", type=float, default=0.55)
    ap.add_argument("--pace", type=float, default=3, help="1 = quick, 3 = slow enough to watch every step")
    a = ap.parse_args(); room = a.room.strip().upper()
    cmd = ROOT / "bots_cmd.txt"; cmd.write_text("", encoding="utf-8")
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        bots = {}
        for i in range(a.per_team):
            for t in (0, 1):
                name = NAMES[t][i % len(NAMES[t])] + ("" if i < len(NAMES[t]) else str(i))
                pg = br.new_context(viewport={"width": 390, "height": 844}).new_page()
                pg.add_init_script(f"sessionStorage.setItem('bot-smart', '{a.smart}'); if (!sessionStorage.getItem('bot-pace')) sessionStorage.setItem('bot-pace', '{a.pace}');" + BOT_JS)
                pg.goto(f"{a.url}/play.html?r={room}")
                pg.wait_for_selector("#n", timeout=30000); pg.fill("#n", name); pg.click("#f button")
                pg.wait_for_selector(f'.team-btn[data-team="{t}"]', timeout=30000); pg.click(f'.team-btn[data-team="{t}"]')
                bots[name.lower()] = (name, pg, t); print(f"joined: {name} (team {t + 1})", flush=True)
        print(f"\nAll {len(bots)} robots are in room {room}. Commands go in {cmd}", flush=True)
        wall = Path(tempfile.gettempdir()) / "showdown_wall"   # outside OneDrive: its sync locks files mid-write
        start_wall(wall); log, last, n = [], [None], 0
        print("Phone wall: http://localhost:8765", flush=True)
        while True:
            n += 1
            try: update_wall(wall, bots, log, last, n)
            except OSError as e: print("wall update skipped:", e, flush=True)
            try: lines = [l.strip() for l in cmd.read_text(encoding="utf-8").splitlines() if l.strip()]
            except Exception: lines = []
            if lines:
                try: cmd.write_text("", encoding="utf-8")
                except OSError: pass
            for l in lines:
                verb, _, who = l.partition(" "); verb = verb.lower()
                if verb == "quit": print("bye", flush=True); br.close(); return
                if verb == "pace":
                    for _n, _pg, _t in bots.values():
                        try: _pg.evaluate(f"sessionStorage.setItem('bot-pace', '{float(who)}')")
                        except Exception: pass
                    print(f"pace set to {who}", flush=True); continue
                b = bots.get(who.strip().lower())
                if not b: print(f"? {l}", flush=True); continue
                name, pg, _t = b
                if verb == "drop": pg.goto("about:blank"); print(f"{name}: phone disconnected", flush=True)
                elif verb == "back": pg.goto(f"{a.url}/play.html?r={room}"); print(f"{name}: reconnecting", flush=True)
                elif verb == "quiet": pg.evaluate("window.__botQuiet = true"); print(f"{name}: stops acting", flush=True)
                elif verb == "wake": pg.evaluate("window.__botQuiet = false"); print(f"{name}: acting again", flush=True)

if __name__ == "__main__":
    main()
