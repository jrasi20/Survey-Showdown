"""Multiplayer regression + load test for Christmas Bible Survey Showdown.

Opens one TV page plus N simulated phones per team (each phone is its own browser "device"
with its own identity) and plays real rounds through the real room connection.

Checks: lobby start check with empty teams, joining, duplicate names, ready counts,
reload-reconnect (same identity, no duplicate seat), a phone dropping offline (shown as
"reconnecting", then back), portrait <-> landscape rotation, Fact or Fiction with every
phone answering at once, Emoji Pictionary buzz + wrong answer + steal claim (one answerer),
Put It in Order from both teams, and a simultaneous face-off buzz in Survey Showdown.

Usage (from the repo folder):
  set SHOWDOWN_CODE=<your access code>          (PowerShell: $env:SHOWDOWN_CODE="...")
  python -I qa/multiplayer_test.py --sizes 1,3,5   [--headed] [--url https://...]
Without --url it serves ./docs on a free local port.
"""
import argparse, os, pathlib, random, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

class Suite:
    def __init__(self, browser, base, code, n):
        self.b, self.base, self.code, self.n = browser, base, code, n
        self.results, self.phones = [], []          # phones: dicts {ctx, page, team, name}

    # ---------- helpers ----------
    def check(self, name, ok, detail=""):
        self.results.append((name, bool(ok), detail)); mark = "PASS" if ok else "FAIL"
        print(f"  [{mark}] {name}{' - ' + str(detail) if detail else ''}", flush=True)
        return ok
    def tv_eval(self, js): return self.tv.evaluate(js)
    def wait_tv(self, js, timeout=25):
        end = time.time() + timeout
        while time.time() < end:
            try:
                v = self.tv.evaluate(js)
                if v: return v
            except Exception: pass
            time.sleep(0.25)
        return None
    def wait_page(self, page, js, timeout=20):
        end = time.time() + timeout
        while time.time() < end:
            try:
                v = page.evaluate(js)
                if v: return v
            except Exception: pass
            time.sleep(0.25)
        return None
    def lobby(self, game):
        self.tv_eval("window.__CSS.go('home')"); time.sleep(0.4)
        self.tv.click(f'[data-v="{game}"]'); time.sleep(0.6)
    def start(self):
        self.tv.click('[data-act="startGame"]')
    def team(self, t): return [p for p in self.phones if p["team"] == t]

    # ---------- scenarios ----------
    def open_tv(self):
        ctx = self.b.new_context(viewport={"width": 1600, "height": 900})
        self.tv = ctx.new_page()
        self.tv.goto(f"{self.base}/?k={self.code}")
        self.tv.wait_for_function("() => window.__CSS", timeout=15000)
        self.tv.click("#cover .btn")
        self.wait_tv("document.body.dataset.screen === 'home'")
        self.lobby("fact")
        code = self.wait_tv("window.__CSS.room && window.__CSS.room.code", 30)
        self.check("TV opens a room", code, code)
        btn = self.tv.inner_text('[data-act="startGame"]')
        self.check("Start check: empty teams say 'Start anyway'", "anyway" in btn.lower(), btn.strip())
        self.room = code

    def join(self):
        t0 = time.time()
        for i in range(2 * self.n):
            team = i % 2
            name = "Sam" if i < 2 else f"P{i + 1}"           # first player on each team is "Sam": duplicate names on purpose
            ctx = self.b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            pg = ctx.new_page()
            pg.goto(f"{self.base}/play.html?r={self.room}")
            pg.wait_for_selector("#n", timeout=20000)
            pg.fill("#n", name); pg.click("#f button")
            pg.wait_for_selector(f'.team-btn[data-team="{team}"]', timeout=25000)
            pg.click(f'.team-btn[data-team="{team}"]')
            self.phones.append({"ctx": ctx, "page": pg, "team": team, "name": name})
        ok = self.wait_tv(f"window.__CSS.roster.filter(p => p.team === 0 || p.team === 1).length === {2 * self.n}", 40)
        self.check(f"All {2 * self.n} phones joined", ok, f"{time.time() - t0:.1f}s")
        r = self.tv_eval("window.__CSS.roster.map(p => [p.pid, p.name, p.team])")
        self.check("Every phone has its own identity", len({x[0] for x in r}) == len(r), f"{len(r)} seats")
        self.check("Duplicate names both seated", sum(1 for x in r if x[1] == "Sam") == min(2, 2 * self.n))
        labels = self.tv_eval("[...document.querySelectorAll('.pod-label')].map(x => x.textContent)")
        self.check("Lobby shows ready counts", all(f"{self.n} ready" in l for l in labels), labels)
        btn = self.tv.inner_text('[data-act="startGame"]')
        self.check("Start check passes once both teams have phones", "start the show" in btn.lower(), btn.strip())

    def reconnect(self):
        p = self.phones[0]; pid0 = p["page"].evaluate("sessionStorage.getItem('css-pid')")
        p["page"].reload()
        ok = self.wait_page(p["page"], "/Connected/.test(document.body.innerText)", 25)
        time.sleep(1.5)
        r = self.tv_eval("window.__CSS.roster.map(p => p.pid)")
        self.check("Reload reconnects with the same identity (no duplicate seat)", ok and r.count(pid0) == 1 and len(r) == 2 * self.n, f"{len(r)} seats")

    def offline(self):
        if len(self.phones) < 2: return
        p = self.phones[1]; pid = p["page"].evaluate("sessionStorage.getItem('css-pid')")
        # phones talk to the TV over a live peer link that browser "offline" mode doesn't cut,
        # so drop the phone by leaving the page (like a closed tab / killed browser), then come back
        p["page"].goto("about:blank")
        away = self.wait_tv(f"window.__CSS.roster.some(x => x.pid === '{pid}' && x.away)", 40)
        time.sleep(0.5)
        label = self.tv_eval("[...document.querySelectorAll('.pod-label')].map(x => x.textContent).join(' | ')")
        self.check("Dropped phone shows as reconnecting (not counted ready)", away and "reconnecting" in label, label)
        p["page"].goto(f"{self.base}/play.html?r={self.room}")
        back = self.wait_tv(f"window.__CSS.roster.some(x => x.pid === '{pid}' && !x.away)", 45)
        n = self.tv_eval("window.__CSS.roster.length")
        self.check("Dropped phone comes back to the same seat", back and n == 2 * self.n, f"{n} seats")

    def rotate(self):
        p = self.phones[-1]["page"]
        p.set_viewport_size({"width": 844, "height": 390}); time.sleep(0.8)
        a = p.evaluate("/Connected/.test(document.body.innerText) && document.querySelector('#app').innerText.length > 20")
        p.set_viewport_size({"width": 390, "height": 844}); time.sleep(0.8)
        b = p.evaluate("/Connected/.test(document.body.innerText)")
        self.check("Phone survives portrait/landscape rotation", a and b)

    def fact_round(self):
        self.lobby("fact"); self.start()
        self.check("Fact or Fiction opens for answers", self.wait_tv("window.__CSS.Q && window.__CSS.Q.stage === 'open'", 20))
        t0 = time.time()
        for p in self.phones:
            p["page"].wait_for_selector(".opt:not([disabled])", timeout=15000)
            p["page"].locator(".opt").nth(random.randint(0, 1)).click()
        ok = self.wait_tv("window.__CSS.Q.stage === 'reveal'", 15)
        n = self.tv_eval("Object.keys(window.__CSS.Q.picks).length")
        self.check(f"Every phone's answer counted ({2 * self.n})", n == 2 * self.n, f"{n} answers")
        self.check("Reveals as soon as everyone answered", ok, f"{time.time() - t0:.1f}s after first tap")

    def emoji_round(self):
        self.lobby("emoji"); self.start()
        self.wait_tv("window.__CSS.E && window.__CSS.E.stage === 'solve'", 20)
        a0 = self.team(0)[0]["page"]
        a0.wait_for_selector("#bz", timeout=10000)
        a0.dispatch_event("#bz", "pointerdown")
        self.check("Phone buzz reaches the TV", self.wait_tv("window.__CSS.E.buzz === 0 && window.__CSS.E.stage === 'answer'", 10))
        if not self.wait_page(a0, "!!document.getElementById('ans')", 10):
            print("  DEBUG", self.tv_eval("({st: window.__CSS.E.stage, buzz: window.__CSS.E.buzz, pid: window.__CSS.E.buzzPid, P: window.__CSS.P && window.__CSS.P.name, away: window.__CSS.roster.filter(p => p.away).map(p => p.name)})"), a0.evaluate("[sessionStorage.getItem('css-pid'), window.__P.state && window.__P.state.status]"))
        a0.wait_for_selector("#ans", timeout=8000); a0.fill("#ans", "zebra pancakes"); a0.click(".send-btn")
        self.check("Wrong answer opens a STEAL claim for the other team", self.wait_tv("window.__CSS.E.steal && window.__CSS.E.stage === 'claim' && window.__CSS.E.claimTeam === 1", 10))
        b = self.team(1)[-1]["page"]; b.wait_for_selector("#bz", timeout=8000)
        b.dispatch_event("#bz", "pointerdown")
        bz = [bool(self.wait_page(p["page"], "window.__P.log.some(s => s.buzzLabel === 'STEAL!' && s.buzz === 'ready')", 3)) for p in self.team(1)]
        self.check("Every phone on the other team got the STEAL buzzer", all(bz), f"{sum(bz)}/{len(bz)}")
        self.wait_tv("window.__CSS.E.stage === 'answer' && window.__CSS.E.buzz === 1", 8)
        mine = bool(self.wait_page(b, "!!document.getElementById('ans')", 6))
        others = sum(p["page"].evaluate("!!document.getElementById('ans')") for p in self.team(1)[:-1])
        self.check("Only the player who claimed the steal can answer", mine and others == 0, f"claimer box {mine}, other boxes {others}")
        answer = self.tv_eval("window.__CSS.E.deck[window.__CSS.E.i].a")
        b.fill("#ans", answer); b.click(".send-btn")
        self.check("Second-chance team scores", self.wait_tv("window.__CSS.E.stage === 'reveal' && window.__CSS.E.scores[1] > 0", 10))

    def order_round(self):
        self.lobby("order"); self.start()
        self.wait_tv("window.__CSS.O && window.__CSS.O.stage === 'open'", 20)
        mix = self.tv_eval("window.__CSS.O.mix")
        target = [mix.index(c) for c in range(4)]                    # positions of the right steps in the shuffled list
        b = self.team(1)[0]["page"]; b.wait_for_selector("#ordList", timeout=10000)
        for pos in range(4):                                        # put the right step in each slot using the ▲ buttons
            keys = b.evaluate("[...document.querySelectorAll('#ordList > li')].map(li => +li.dataset.k)")
            at = keys.index(target[pos])
            for k in range(at, pos, -1): b.click(f'[data-mv="{k}:-1"]'); time.sleep(0.05)
        self.team(0)[0]["page"].click("#oLock"); b.click("#oLock")
        ok = self.wait_tv("window.__CSS.O.stage === 'reveal'", 10)
        g = self.tv_eval("window.__CSS.O.last && window.__CSS.O.last.gain")
        self.check("Both teams' orders arrive and score (perfect team gets 20+)", ok and g and g[1] >= 20, g)

    def faceoff(self):
        self.lobby("survey"); self.start()
        ok = self.wait_tv("window.__CSS.G && window.__CSS.G.stage === 'faceoff'", 30)
        live = [p for p in self.phones if self.wait_page(p["page"], "!!document.getElementById('bz')", 2)]
        self.check("Exactly one face-off player per team gets a buzzer", ok and len(live) == 2, f"{len(live)} buzzers")
        for p in live: p["page"].evaluate("document.getElementById('bz')?.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))")
        won = self.wait_tv("window.__CSS.G.stage === 'faceoffAnswer' && window.__CSS.G.fo.order && window.__CSS.G.fo.order.length >= 1", 10) is not None
        order = self.tv_eval("window.__CSS.G.fo.order")
        self.check("Simultaneous buzz picks one winner", won and order and len(set(order)) == len(order), order)

    def close(self):
        for p in self.phones: p["ctx"].close()
        self.tv.context.close()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sizes", default="1,3,5", help="players per team, comma separated")
    ap.add_argument("--url", default=None); ap.add_argument("--headed", action="store_true")
    a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE")
    if not code: sys.exit("Set SHOWDOWN_CODE to the game's access code first.")
    srv = None; base = a.url
    if not base:
        port = free_port()
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        base = f"http://localhost:{port}"; time.sleep(1)
    summary = []
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(headless=not a.headed)
            for n in [int(x) for x in a.sizes.split(",")]:
                print(f"\n=== {n} player(s) per team ({2 * n} phones) ===", flush=True)
                s = Suite(br, base, code, n)
                try:
                    s.open_tv(); s.join(); s.reconnect(); s.offline(); s.rotate()
                    s.fact_round(); s.emoji_round(); s.order_round(); s.faceoff()
                except Exception as e:
                    s.check("Scenario crashed", False, repr(e)[:200])
                finally:
                    s.close()
                summary.append((n, sum(ok for _, ok, _ in s.results), len(s.results)))
            br.close()
    finally:
        if srv: srv.terminate()
    print("\n=== Summary ===")
    for n, ok, tot in summary: print(f"  {n} per team: {ok}/{tot} passed")
    sys.exit(0 if all(ok == tot for _, ok, tot in summary) else 1)

if __name__ == "__main__":
    main()
