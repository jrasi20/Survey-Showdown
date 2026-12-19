"""One command for every check.  From the repo folder:

    pip install -r qa/requirements.txt && python -m playwright install chromium
    set SHOWDOWN_CODE=<access code>              (PowerShell: $env:SHOWDOWN_CODE="...")
    python -I qa/run_all.py            # everything (about 25 minutes)
    python -I qa/run_all.py --quick    # data + matcher + 1 player per team + control spec + iPhone host screens (about 8 minutes)

Checks, in order:
  data      every module loads without errors; survey boards total 100; ids unique; counts match README
  features  question theme, Fast Money fairness + spelling, face-off banner, host code hidden, one host, room lock
  matcher   every answer matches itself; filler words match nothing; typos/speech mix-ups still count; carol titles
  multi     real phones join and play (1, 3 and 5 per team)
  control   who may buzz / claim / choose / answer, with 6 phones per team (Fast Money, Survey, Bible Challenge, buzz rounds)
  refresh   TV refresh: same room, phones rejoin, game continues with scores
  dropouts  TV loses its server link 3 ways / host phone drops mid-Game-Night: room heals, TV keeps working
  host      every host screen at 8 screen sizes: buttons at least 44 px, on screen, not covered
  layout    TV board fits 9 window sizes; phone screens at 6 sizes
"""
import argparse, os, pathlib, re, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

def serve():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    return subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL), f"http://localhost:{port}"

def data_and_matcher():
    srv, base = serve(); time.sleep(1); ok = True
    try:
        with sync_playwright() as pw:
            pg = pw.chromium.launch().new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(base + "/qa/blank.html")
            r = pg.evaluate("""async () => {
              const out = [], mods = ['data','match','audio','fx','net','dragsort'];
              for (const m of mods) { try { await import(`../docs/js/${m}.js?${Date.now()}`); } catch (e) { out.push(`module ${m}: ${e.message}`); } }
              const d = await import('../docs/js/data.js');
              const ids = d.SURVEY_BANK.map(b => b.id); if (new Set(ids).size !== ids.length) out.push('duplicate survey ids');
              d.SURVEY_BANK.forEach(b => { const t = b.a.reduce((s, a) => s + a[1], 0); if (t !== 100) out.push(`survey ${b.id} totals ${t}`); });
              d.FAST_MONEY_BANK.forEach((b, i) => { if (b.a.length < 2) out.push(`fast money ${i} has ${b.a.length} answers`); });
              return { out, counts: { survey: d.SURVEY_BANK.length, fast: d.FAST_MONEY_BANK.length, challenge: d.CHALLENGE_BANK.length, carols: d.CAROLS.length, emoji: d.EMOJI_PUZZLES.length,
                fact: d.FACT_FICTION.length, who: d.WHO_AM_I.length, verses: d.VERSES.length, order: d.ORDER_SETS.length, odd: d.ODD_ONE_OUT.length, zoom: d.ZOOM_PICS.length } }; }""")
            app = ""                                   # app.js needs the real game page: the multiplayer and host-screen runs load it
            readme = (ROOT / "README.md").read_text(encoding="utf-8"); c = r["counts"]
            rows = {k: int(n) for k, n in re.findall(r"^\s*\|\s*(\w+)[^|\n]*\|\s*(\d+)\s*\|", readme, re.M)}   # "| survey boards | 63 |"
            for k, v in c.items():
                if rows.get(k) != v: r["out"].append(f"README says {rows.get(k)} for {k}; data has {v}")
            print("[data]", "counts:", c)
            for line in r["out"] + ([f"app.js: {app}"] if app else []) + errs[:3]: print("  FAIL", line); ok = False
            m = pg.evaluate("async () => { await import('./matcher_test.mjs?' + Date.now()); return window.__matcher; }")
            print("[matcher]", m["summary"])
            for f in m["fails"][:30]: print("  FAIL", f); ok = False
    finally:
        srv.terminate()
    return ok

def run(script, *args):
    print(f"\n[{script}] {' '.join(args)}", flush=True)
    p = subprocess.run([sys.executable, "-I", str(ROOT / "qa" / script), *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    lines = [l for l in p.stdout.splitlines() if "FAIL" in l or "problem" in l or "passed" in l or "checked" in l]
    print("\n".join(lines[-25:]) or p.stdout[-800:]); return p.returncode == 0

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--quick", action="store_true"); a = ap.parse_args()
    if not os.environ.get("SHOWDOWN_CODE"): sys.exit("Set SHOWDOWN_CODE to the game's access code first.")
    results = {"data + matcher": data_and_matcher(), "rules + safety": run("feature_checks.py"), "phone relay": run("turn_probe.py")}
    if a.quick:
        results["multiplayer"] = run("multiplayer_test.py", "--sizes", "1")
        results["control spec"] = run("control_spec_test.py")
        results["host screens"] = run("host_touch_test.py", "--sizes", "iphone")
    else:
        results["multiplayer"] = run("multiplayer_test.py", "--sizes", "1,3,5")
        results["control spec"] = run("control_spec_test.py")
        results["refresh"] = run("refresh_test.py")
        results["dropouts"] = run("dropout_test.py")
        results["host screens"] = run("host_touch_test.py")
        results["layout"] = run("layout_sweep.py")
        results["home on 26 screens"] = run("home_sizes_test.py")
        results["fold / unfold"] = run("fold_test.py")
    print("\n=== Summary ===")
    for k, v in results.items(): print(f"  {'PASS' if v else 'FAIL'}  {k}")
    sys.exit(0 if all(results.values()) else 1)

if __name__ == "__main__":
    main()
