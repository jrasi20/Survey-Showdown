"""Host screen on phones and tablets: walks EVERY host screen at each size and checks
 - every visible button/input is at least 44 x 44 real pixels,
 - every control is fully on screen and can really be tapped (nothing on top of it),
 - controls don't overlap each other.
Screenshots go to qa/_shots/host-<size>-<screen>.png.
Usage:  SHOWDOWN_CODE=<code> python -I qa/host_touch_test.py [--sizes a,b] [--url ...]"""
import argparse, os, pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent; SHOTS = ROOT / "qa" / "_shots"
SIZES = {"se": (320, 568), "iphone-safari": (390, 664), "iphone": (390, 844), "android": (412, 915), "ipad": (820, 1180), "ipadpro": (1024, 1366),
         "iphone-side": (844, 390), "ipad-side": (1180, 820)}
MEASURE = """() => { const bad = [], els = [...document.querySelectorAll('#card-layer button, #card-layer input')].filter(e => e.offsetWidth);
  const list = els.length ? els : [...document.querySelectorAll('#scene-root button:not(:disabled), #scene-root input')].filter(e => e.offsetWidth);
  const boxes = list.map(e => ({ e, r: e.getBoundingClientRect(), n: (e.innerText || e.placeholder || e.className || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 26) }));
  for (const b of boxes) { const { e, n } = b; e.scrollIntoView({ block: 'nearest' }); const r = b.r = e.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) bad.push(`small ${n} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`off-screen ${n} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`);
    else { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!t || !(e === t || e.contains(t) || t.contains(e) && t.closest('button') === e)) bad.push(`covered ${n} by ${t ? t.className || t.id : '?'}`); }
  }
  if (!document.querySelector('#card-layer .panel-card')) for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i].r, b = boxes[j].r;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2 && !boxes[i].e.contains(boxes[j].e) && !boxes[j].e.contains(boxes[i].e)) bad.push(`overlap ${boxes[i].n} / ${boxes[j].n}`); }
  return { bad, n: boxes.length }; }"""

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); ap.add_argument("--sizes", default=",".join(SIZES)); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    SHOTS.mkdir(parents=True, exist_ok=True)
    srv = None; base = a.url
    if not base:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    fails = total = 0
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            for size in a.sizes.split(","):
                w, h = SIZES[size]; print(f"\n=== {size} {w}x{h} ===", flush=True)
                ctx = br.new_context(viewport={"width": w, "height": h}, has_touch=True, reduced_motion="reduce"); pg = ctx.new_page()
                errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
                def see(tag):
                    nonlocal fails, total
                    pg.evaluate("document.querySelectorAll('canvas').forEach(c => c.style.visibility = 'hidden')")
                    # measure the screen at rest: entrance animations (rise / scale-in) make buttons look small or off-screen mid-flight
                    pg.evaluate("""() => Promise.race([Promise.all(document.getAnimations().filter(x => x.effect?.getComputedTiming().iterations !== Infinity).map(x => x.finished.catch(() => {}))), new Promise(r => setTimeout(r, 3000))])""")
                    m = pg.evaluate(MEASURE); pg.screenshot(path=str(SHOTS / f"host-{size}-{tag}.png")); total += 1
                    if m["bad"]: fails += 1; print(f"  [FAIL] {tag}: {'; '.join(m['bad'][:6])}", flush=True)
                def settle(js, t=15):
                    end = time.time() + t
                    while time.time() < end:
                        if pg.evaluate(js): break
                        time.sleep(.2)
                    time.sleep(.5)
                def clear(): pg.evaluate("document.getElementById('card-layer').innerHTML = ''"); time.sleep(.15)
                A = lambda x, v="": pg.evaluate(f"window.__CSS.act({x!r}, {str(v)!r})")
                def play(game):
                    pg.evaluate("window.__CSS.go('home')"); time.sleep(.5); pg.evaluate(f"document.querySelector('[data-act=lobby][data-v={game}]').click()"); time.sleep(.6)
                    pg.evaluate("document.querySelector('[data-act=startGame]').click()")
                pg.goto(base); pg.wait_for_function("() => window.__CSS"); time.sleep(2); pg.click("#cover .btn"); time.sleep(.8); see("00gate")
                pg.fill("#gateCode", code); pg.keyboard.press("Enter"); time.sleep(2); see("01menu")
                pg.evaluate("document.querySelector('[data-act=settings]').click()"); time.sleep(.6); see("02settings"); clear()
                pg.evaluate("document.querySelector('[data-act=how]').click()"); time.sleep(.8); see("03how")
                pg.evaluate("window.__CSS.go('home')"); time.sleep(.4); pg.evaluate("document.querySelector('[data-v=survey]').click()"); settle("!!document.querySelector('.join-card svg')"); see("04lobby")
                pg.evaluate("document.querySelector('[data-act=setPlay][data-v=screen]').click()"); time.sleep(.4); see("05lobby-solo")
                pg.evaluate("document.querySelector('[data-act=startGame]').click()"); settle("window.__CSS.G && window.__CSS.G.stage === 'faceoff'"); clear(); see("10survey-faceoff")
                A("buzz", 0); time.sleep(.3); clear(); see("11survey-answer")
                A("reveal", 0); time.sleep(3.2); see("12survey-choose"); A("choose", "play"); time.sleep(1.2); clear(); see("13survey-play")
                A("peek"); time.sleep(.3); see("14survey-peek"); A("strike"); time.sleep(3); clear(); see("15survey-strike")
                pg.evaluate("window.__CSS.G.revealed=[0,1,2,3]; window.__CSS.G.stage='roundEnd'; window.__CSS.render()"); time.sleep(1.2); see("16survey-end")
                pg.evaluate("document.querySelector('[data-act=home]').click()"); time.sleep(.6); see("17leave"); clear()
                play("fast"); time.sleep(1); see("20fast-intro"); A("fmStart", 0); time.sleep(2.2); clear(); see("21fast-live")
                pg.evaluate("""() => { const F = window.__CSS.F; F.ans=[["Luke","Says baa loudly","Train","Gifts","Fireworks"],["Matthew","Play","Pet","List","Music of a band playing carols"]]; F.pick=[[0,0,1,0,-1],[1,-1,2,1,2]]; F.shown=[5,5]; F.topWas=[0,1]; F.phase='rev2'; window.__CSS.go('fast', null, {push:false}); }"""); time.sleep(1); see("22fast-board")
                pg.evaluate("window.__CSS.F.tops=5; window.__CSS.render()"); time.sleep(.8); see("23fast-tops")
                play("arcade"); time.sleep(1); see("30arcade"); A("arcPick", 1); time.sleep(.8); see("31arcade-done")
                play("carol"); settle("window.__CSS.C.stage === 'listen'"); clear(); see("40carol"); A("cBuzz", 0); time.sleep(.3); clear(); see("41carol-answer"); A("cRight"); time.sleep(.8); see("42carol-done")
                for g in ("emoji", "who", "verse", "zoom"):
                    play(g); settle("window.__CSS.E.stage === 'solve'"); pg.evaluate("window.__CSS.E.shown = 9; window.__CSS.E.hint = true; window.__CSS.render()"); time.sleep(.4); see(f"50{g}")
                    A("eBuzz", 0); time.sleep(.3); clear(); see(f"51{g}-answer"); A("eRight"); time.sleep(.6); see(f"52{g}-done")
                for g in ("fact", "odd"):
                    play(g); settle("window.__CSS.Q.stage === 'open'"); see(f"60{g}"); A("qReveal"); time.sleep(.8); see(f"61{g}-done")
                play("order"); settle("window.__CSS.O.stage === 'open'"); see("70order"); A("oReveal"); time.sleep(.8); see("71order-done")
                pg.evaluate("window.__CSS.go('results', {kind:'survey', winner:0, scores:[412,305], title:'Bethlehem wins!', sub:'Champions of Christmas', history:[1,2,3,4,5].map(r=>({round:r,team:r%2,pts:80,mult:r>3?2:1})), mvp:{name:'Grandma Rose',pts:140}})"); time.sleep(1.5); see("80results")
                pg.evaluate("window.__CSS.go('results', {kind:'fast', fmTeams:[186,162], winner:0, scores:[186], title:'Bethlehem wins!', sub:'Nobody hit 200. Closest team wins!'})"); time.sleep(1.2); see("81fast-results")
                if errs: fails += 1; print("  [FAIL] JavaScript errors:", errs[:3])
                ctx.close()
            br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{total} screens checked, {fails} with problems"); sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
