"""Screen size + orientation sweep for Christmas Bible Survey Showdown.

TV page: checks the 16:9 board fits fully inside the window (no cut-off, no scrollbars) at
phone, tablet, laptop, TV and ultrawide sizes, portrait and landscape.
Phone page: joins real rooms and checks each phone screen (name, team, buzzer, answer box,
answer buttons, order list) at small/large phones and tablets, portrait and landscape:
no sideways scrolling and every button fully on screen (reachable by vertical scroll).
Screenshots go to qa/_shots/ for a visual check.

Usage:  SHOWDOWN_CODE=<code> python -I qa/layout_sweep.py [--engine chromium|firefox|webkit] [--url ...]
"""
import argparse, os, pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "qa" / "_shots"
TV_SIZES = {"phone-portrait": (390, 844), "phone-landscape": (844, 390), "tablet-portrait": (820, 1180), "tablet-landscape": (1180, 820),
            "laptop-4x3": (1024, 768), "laptop": (1366, 768), "tv-1080p": (1920, 1080), "ultrawide": (2560, 1080), "4k": (3840, 2160)}
PHONE_SIZES = {"small-portrait": (320, 568), "phone-portrait": (390, 844), "big-portrait": (430, 932), "small-landscape": (568, 320),
               "phone-landscape": (844, 390), "tablet-portrait": (768, 1024)}
FAILS = []

def check(name, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' - ' + str(detail) if detail else ''}", flush=True)
    if not ok: FAILS.append(name)

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

def wait(page, js, t=20):
    end = time.time() + t
    while time.time() < end:
        try:
            v = page.evaluate(js)
            if v: return v
        except Exception: pass
        time.sleep(0.25)

FIT_TV = """() => { const r = document.getElementById('stage').getBoundingClientRect();
  return { inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
           fill: Math.max(r.width / innerWidth, r.height / innerHeight),
           scroll: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1 }; }"""
FIT_PHONE = """() => { const W = innerWidth, bad = [];
  document.querySelectorAll('#app button, #app input').forEach(el => { const r = el.getBoundingClientRect();
    if (r.width && (r.left < -1 || r.right > W + 1)) bad.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); });
  return { side: document.documentElement.scrollWidth > W + 1, bad }; }"""

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--engine", default="chromium"); ap.add_argument("--url"); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    SHOTS.mkdir(parents=True, exist_ok=True)
    srv = None; base = a.url
    if not base:
        port = free_port(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        with sync_playwright() as pw:
            br = getattr(pw, a.engine).launch()
            print(f"\n=== TV page ({a.engine}) ===")
            for name, (w, h) in TV_SIZES.items():
                ctx = br.new_context(viewport={"width": w, "height": h}); pg = ctx.new_page()
                pg.goto(f"{base}/?k={code}"); pg.wait_for_function("() => window.__CSS", timeout=15000)
                pg.click("#cover .btn"); wait(pg, "document.body.dataset.screen === 'home'"); time.sleep(1.2)
                f = pg.evaluate(FIT_TV); pg.screenshot(path=str(SHOTS / f"{a.engine}-tv-{name}-menu.png"))
                pg.evaluate("window.__CSS.go('home')"); pg.click('[data-v="fact"]'); time.sleep(1); pg.click('[data-act="startGame"]'); time.sleep(2.6)
                g = pg.evaluate(FIT_TV); pg.screenshot(path=str(SHOTS / f"{a.engine}-tv-{name}-game.png"))
                check(f"TV {name} {w}x{h}: board fully visible, no scrollbars", f["inside"] and not f["scroll"] and g["inside"] and not g["scroll"], f"board fills {f['fill']:.0%} of the window")
                ctx.close()

            print(f"\n=== Phone page ({a.engine}) ===")
            tv_ctx = br.new_context(viewport={"width": 1600, "height": 900}); tv = tv_ctx.new_page()
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("() => window.__CSS", timeout=15000); tv.click("#cover .btn")
            wait(tv, "document.body.dataset.screen === 'home'"); tv.click('[data-v="fact"]')
            room = wait(tv, "window.__CSS.room && window.__CSS.room.code", 30)
            phones = []
            for i, (name, (w, h)) in enumerate(PHONE_SIZES.items()):
                ctx = br.new_context(viewport={"width": w, "height": h}, is_mobile=a.engine != "firefox", has_touch=True); pg = ctx.new_page()
                pg.goto(f"{base}/play.html?r={room}"); pg.wait_for_selector("#n", timeout=20000)
                r1 = pg.evaluate(FIT_PHONE); pg.screenshot(path=str(SHOTS / f"{a.engine}-phone-{name}-1name.png"))
                pg.fill("#n", f"P{i}"); pg.click("#f button"); pg.wait_for_selector(".team-btn", timeout=25000)
                r2 = pg.evaluate(FIT_PHONE); pg.screenshot(path=str(SHOTS / f"{a.engine}-phone-{name}-2team.png"))
                pg.click(f'.team-btn[data-team="{i % 2}"]')
                phones.append((name, w, h, pg, ctx, [r1, r2]))
            wait(tv, f"window.__CSS.roster.length === {len(PHONE_SIZES)}", 30)
            def snap(tag):
                for name, w, h, pg, ctx, res in phones:
                    time.sleep(0.2); res.append(pg.evaluate(FIT_PHONE)); pg.screenshot(path=str(SHOTS / f"{a.engine}-phone-{name}-{tag}.png"))
            snap("3lobby")
            tv.click('[data-act="startGame"]'); wait(tv, "window.__CSS.Q && window.__CSS.Q.stage === 'open'"); time.sleep(0.8); snap("4factchoices")
            tv.evaluate("window.__CSS.go('home')"); tv.click('[data-v="order"]'); time.sleep(0.8); tv.click('[data-act="startGame"]')
            wait(tv, "window.__CSS.O && window.__CSS.O.stage === 'open'"); time.sleep(0.8); snap("5order")
            tv.evaluate("window.__CSS.go('home')"); tv.click('[data-v="emoji"]'); time.sleep(0.8); tv.click('[data-act="startGame"]')
            wait(tv, "window.__CSS.E && window.__CSS.E.stage === 'solve'"); time.sleep(0.8); snap("6buzzer")
            tv.evaluate("window.__CSS.act('eBuzz', '0')"); time.sleep(1); snap("7answerbox")
            for name, w, h, pg, ctx, res in phones:
                side = any(r["side"] for r in res); bad = sorted({b for r in res for b in r["bad"]})
                check(f"Phone {name} {w}x{h}: no sideways scroll, every button on screen (7 screens)", not side and not bad, ", ".join(bad[:4]))
                ctx.close()
            tv_ctx.close(); br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{len(FAILS)} problem(s). Screenshots: {SHOTS}")
    sys.exit(1 if FAILS else 0)

if __name__ == "__main__":
    main()
