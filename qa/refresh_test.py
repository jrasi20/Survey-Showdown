"""TV refresh test: reload the host page at different moments; the room code must stay the same,
phones must come back by themselves (same seat, same team) and the game must be resumable with its scores.
Usage:  SHOWDOWN_CODE=<code> python -I qa/refresh_test.py [--url https://...]"""
import argparse, os, pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
FAILS = []
def check(name, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' - ' + str(detail) if detail != '' else ''}", flush=True)
    if not ok: FAILS.append(name)
def wait(page, js, t=25):
    end = time.time() + t
    while time.time() < end:
        try:
            v = page.evaluate(js)
            if v: return v
        except Exception: pass
        time.sleep(0.25)

# game tile -> (state var, js that puts points on the board, js reading the scores, js: round under way)
GAMES = {
  "survey": ("G", "window.__CSS.G.scores[0] = 70", "window.__CSS.G.scores[0]", "window.__CSS.G && window.__CSS.G.stage === 'faceoff'"),
  "carol":  ("C", "window.__CSS.C.scores[0] = 70", "window.__CSS.C.scores[0]", "window.__CSS.C && window.__CSS.C.stage === 'listen'"),
  "emoji":  ("E", "window.__CSS.E.scores[0] = 70", "window.__CSS.E.scores[0]", "window.__CSS.E && window.__CSS.E.stage === 'solve'"),
  "fact":   ("Q", "window.__CSS.Q.scores[0] = 70", "window.__CSS.Q.scores[0]", "window.__CSS.Q && window.__CSS.Q.stage === 'open'"),
  "order":  ("O", "window.__CSS.O.scores[0] = 70", "window.__CSS.O.scores[0]", "window.__CSS.O && window.__CSS.O.stage === 'open'"),
  "arcade": ("A", "window.__CSS.A.scores[0] = 70", "window.__CSS.A.scores[0]", "window.__CSS.A && document.querySelector('.ac-choice')"),
  "fast":   ("F", "0", "window.__CSS.F.phase === 'intro' ? 70 : 0", "window.__CSS.F && window.__CSS.F.phase === 'intro'"),
}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); ap.add_argument("--games", default=",".join(GAMES)); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    srv = None; base = a.url
    if not base:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
            tv = br.new_context(viewport={"width": 1600, "height": 900}).new_page()
            errs = []; tv.on("pageerror", lambda e: errs.append(str(e)[:160]))
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("() => window.__CSS", timeout=15000)
            tv.click("#cover .btn"); wait(tv, "document.body.dataset.screen === 'home'"); time.sleep(.5)
            tv.click('[data-v="fact"]'); room = wait(tv, "document.querySelector('.join-card svg') && window.__CSS.room.code", 30)
            phones = []
            for i in range(4):
                pg = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page()
                pg.goto(f"{base}/play.html?r={room}"); pg.wait_for_selector("#n", timeout=20000); pg.fill("#n", f"P{i}"); pg.click("#f button")
                pg.wait_for_selector(f'.team-btn[data-team="{i % 2}"]', timeout=25000); pg.click(f'.team-btn[data-team="{i % 2}"]'); phones.append(pg)
            check("4 phones joined", wait(tv, "window.__CSS.roster.filter(p => p.team !== null && !p.away).length === 4"))
            seats = lambda: sorted(map(tuple, tv.evaluate("window.__CSS.roster.map(p => [p.pid, p.name, p.team])")))
            before = seats()
            def refreshed(label):
                tv.reload(); tv.wait_for_function("() => window.__CSS", timeout=15000); t0 = time.time()
                back = wait(tv, "window.__CSS.roster.filter(p => p.team !== null && !p.away).length === 4", 45)      # nobody touches the TV
                took = time.time() - t0
                check(f"{label}: same room code", tv.evaluate("window.__CSS.room && window.__CSS.room.code") == room)
                check(f"{label}: all phones back on their own, same seats", back and seats() == before, f"{took:.1f}s")
                check(f"{label}: no phone stuck on 'Room not found'", back and not any("not found" in p.inner_text("#app").lower() for p in phones))
            refreshed("Refresh in the lobby")
            for game in a.games.split(","):
                var, put, get, live = GAMES[game]
                if tv.evaluate("document.body.dataset.screen") == "cover":
                    tv.click("#cover .btn"); time.sleep(1)
                    if tv.query_selector('[data-act="dropSaved"]'): tv.click('[data-act="dropSaved"]'); time.sleep(.6)
                tv.evaluate("window.__CSS.go('home')"); time.sleep(.5); tv.click(f'[data-v="{game}"]'); time.sleep(.8); tv.click('[data-act="startGame"]')
                check(f"{game}: started", wait(tv, live, 30)); tv.evaluate(put); tv.evaluate("window.__CSS.render && window.__CSS.render()"); time.sleep(1)
                refreshed(f"Refresh during {game}")
                tv.click("#cover .btn"); time.sleep(1)
                btn = tv.query_selector('[data-act="resumeSaved"]')
                check(f"{game}: TV offers to continue", btn)
                if btn:
                    btn.click()
                    check(f"{game}: round is playable again with scores kept", wait(tv, live, 30) and tv.evaluate(get) == 70, tv.evaluate(get))
            check("No JavaScript errors", not errs, errs[:3])
            br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{len(FAILS)} problem(s)"); sys.exit(1 if FAILS else 0)

if __name__ == "__main__":
    main()
