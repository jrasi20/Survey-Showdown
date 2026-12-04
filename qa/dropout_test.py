"""Connection dropout test (the Game Night "host phone stuck reconnecting" bug).
 - TV loses its link to the matchmaking server three ways (quick blip, room destroyed, socket dies):
   the room must heal by itself with the SAME code, and a phone that drops meanwhile must get back in
 - the host phone drops mid-Game-Night: the TV must still have its own Next button, and it must work
 - "Next" pressed twice (TV + host phone) must not skip a game
Usage:  SHOWDOWN_CODE=<code> python -I qa/dropout_test.py [--url ...]"""
import argparse, os, pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
FAILS = []
def check(name, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' - ' + str(detail) if detail != '' else ''}", flush=True)
    if not ok: FAILS.append(name)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    srv = None; base = a.url
    if not base:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
            tv = br.new_context(viewport={"width": 1600, "height": 900}).new_page(); errs = []; tv.on("pageerror", lambda e: errs.append(str(e)[:150]))
            def wait(page, js, t=30):
                end = time.time() + t
                while time.time() < end:
                    try:
                        v = page.evaluate(js)
                        if v: return v
                    except Exception: pass
                    time.sleep(.25)
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("() => window.__CSS"); tv.click("#cover .btn"); wait(tv, "document.body.dataset.screen === 'home'")
            tv.evaluate("document.querySelector('[data-v=night]').click()")
            room = wait(tv, "document.querySelector('.join-card svg') && window.__CSS.room.code"); key = tv.evaluate("window.__CSS.room.key")
            host = br.new_context(viewport={"width": 390, "height": 844}).new_page(); host.goto(f"{base}/play.html?r={room}&h={key}")
            p = br.new_context(viewport={"width": 390, "height": 844}).new_page(); p.goto(f"{base}/play.html?r={room}")
            p.wait_for_selector("#n", timeout=20000); p.fill("#n", "Ava"); p.click("#f button"); p.wait_for_selector('.team-btn[data-team="0"]', timeout=20000); p.click('.team-btn[data-team="0"]')
            check("Host remote + player connected", wait(tv, "window.__CSS.room.hostRemote && window.__CSS.roster.some(x => x.team === 0 && !x.away)"))
            pid = p.evaluate("sessionStorage.getItem('css-pid')")

            BREAKS = {"quick blip (server link drops)": "window.__CSS.room.peer.disconnect()",
                      "room destroyed": "window.__CSS.room.peer.destroy()",
                      "network socket dies": "window.__CSS.room.peer.socket._socket && window.__CSS.room.peer.socket._socket.close()"}
            for label, js in BREAKS.items():
                tv.evaluate(js); time.sleep(1.5)
                p.goto("about:blank"); time.sleep(1); p.goto(f"{base}/play.html?r={room}")     # a phone drops while the room is broken
                t0 = time.time()
                ok = wait(tv, f"window.__CSS.room.peer && window.__CSS.room.peer.open && !window.__CSS.room.peer.disconnected && window.__CSS.roster.some(x => x.pid === '{pid}' && !x.away)", 45)
                check(f"TV {label}: room heals, same code, the dropped phone gets back in", ok and tv.evaluate("window.__CSS.room.code") == room, f"{time.time() - t0:.1f}s")
            check("Host remote is back too", wait(tv, "window.__CSS.room.hostRemote", 30))

            # ---- Game Night: host phone drops; the TV keeps working on its own ----
            tv.evaluate("document.querySelector('[data-act=startGame]').click()"); time.sleep(3.5)
            tv.evaluate("window.__CSS.go('results', {kind:'survey', winner:0, scores:[200,100], title:'t', sub:'s'})"); time.sleep(1)
            check("Game Night results: the TV shows its own Next button while the host remote is connected", tv.evaluate("!!document.querySelector('[data-act=nightNext]') && window.__CSS.room.hostRemote"))
            host.goto("about:blank"); time.sleep(.5)                                             # host phone gone (locked, lost Wi-Fi)
            tv.click('[data-act="nightNext"]'); time.sleep(.15)
            host_clicked = False
            tv.evaluate("window.__CSS.act('nightNext')")                                          # the same press arriving from the phone
            gi = wait(tv, "window.__CSS.GN && window.__CSS.GN.i === 1 && document.body.dataset.screen === 'quiz' && window.__CSS.GN.i", 15)
            time.sleep(2)
            check("TV's Next works with the host phone gone, and a double press doesn't skip a game", gi == 1 and tv.evaluate("window.__CSS.GN.i") == 1, tv.evaluate("window.__CSS.GN && window.__CSS.GN.i"))
            check("Fact or Fiction (game 2) is playable from the TV", wait(tv, "window.__CSS.Q && window.__CSS.Q.stage === 'open' && !!document.querySelector('[data-act=act][data-v^=qReveal]')", 15))
            host.goto(f"{base}/play.html?r={room}&h={key}")
            check("Host phone rejoins as host", wait(tv, "window.__CSS.room.hostRemote", 30))
            check("Host phone shows the game's controls again", wait(host, "/Reveal now/i.test(document.body.innerText)", 15))
            check("No JavaScript errors on the TV", not errs, errs[:3])
            br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{len(FAILS)} problem(s)"); sys.exit(1 if FAILS else 0)

if __name__ == "__main__":
    main()
