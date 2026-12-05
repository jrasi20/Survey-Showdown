"""Focused checks for game rules and safety:
 - Bible / Holiday question setting reaches every round that has both kinds
 - Fast Money: team 1 reaching 200 still hands over to team 2; the board shows answers spelled right
 - Face-off: the second player's chance is announced
 - The host's secret code is never on the lobby screen unless asked for; only one host remote; Lock room works
 - Room codes are 5 letters; hidden survey answers are not in the page (screen readers can't read them early)
Usage:  SHOWDOWN_CODE=<code> python -I qa/feature_checks.py [--url ...]"""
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
            def wait(js, t=20):
                end = time.time() + t
                while time.time() < end:
                    try:
                        v = tv.evaluate(js)
                        if v: return v
                    except Exception: pass
                    time.sleep(.2)
            def start(game):
                tv.evaluate("window.__CSS.go('home')"); time.sleep(.4); tv.evaluate(f"document.querySelector('[data-v={game}]').click()"); time.sleep(.7)
                tv.evaluate("document.querySelector('[data-act=startGame]').click()")
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("() => window.__CSS"); tv.click("#cover .btn"); wait("document.body.dataset.screen === 'home'")

            # ---- question theme ----
            for theme in ("Holiday", "Bible"):
                tv.evaluate(f"window.__CSS.S.settings.mix = '{theme}'")
                bad = []
                start("emoji"); wait("window.__CSS.E"); d = tv.evaluate("window.__CSS.E.deck.map(x => x.c)")
                bad += [f"emoji:{c}" for c in d if (theme == "Holiday") == bool(__import__('re').search('Christmas Story|Bible', c))]
                start("zoom"); wait("window.__CSS.E && window.__CSS.E.kind === 'zoom'"); d = tv.evaluate("window.__CSS.E.deck.map(x => x.id)")
                bib = {"sheep", "camel", "angel", "crown", "star", "candle"}
                if theme == "Holiday": bad += [f"zoom:{x}" for x in d if x in bib]
                start("odd"); wait("window.__CSS.Q && window.__CSS.Q.kind === 'odd'"); n = tv.evaluate("window.__CSS.Q.deck.length")
                start("order"); wait("window.__CSS.O"); d = tv.evaluate("window.__CSS.O.deck.map(x => x.d)")
                if theme == "Holiday": bad += [f"order-level-{x}" for x in d[:3] if x != 1]
                start("fast"); wait("window.__CSS.F"); q = tv.evaluate("window.__CSS.F.qs.map(x => x.q)")
                rx = __import__('re').compile(r"bible|jesus|mary|joseph|shepherd|angel|wise men|bethlehem|stable|manger|gospel|donkey|herod|nativity|isaiah|prophet|christmas story|heaven|god\b|church|pray|psalm|scripture", __import__('re').I)
                bad += [f"fast:{x}" for x in q if (theme == "Holiday") == bool(rx.search(x))]
                check(f"'{theme}' questions honored in Emoji, Zoom, Order, Fast Money", not bad, bad[:5])
            tv.evaluate("window.__CSS.S.settings.mix = 'Mixed'")

            # ---- Fast Money: team 1 hits 200 -> team 2 still plays; spelling ----
            start("fast"); wait("window.__CSS.F && window.__CSS.F.phase === 'intro'")
            tv.evaluate("""() => { const F = window.__CSS.F; F.qs = F.qs.map((q, i) => ({ q: 'Q' + i, a: [['Hay', 60], ['Frankincense', 40], ['B', 10]] }));
              F.ans = [['hey','frankincence','hey','hey','hey'], ['frankincence','x','x','x','x']]; F.pick = [[0,1,0,0,0],[1,-1,-1,-1,-1]]; F.shown = [5, 4]; F.phase = 'rev2'; window.__CSS.render(); }""")
            cells = tv.evaluate("[...document.querySelectorAll('.fm-cell .said')].map(e => e.textContent)")
            check("Fast Money board shows the right spelling (hey -> Hay, frankincence -> Frankincense)", "Hay" in cells and "Frankincense" in cells and "hey" not in cells, cells[:4])
            tv.evaluate("window.__CSS.act('fmReveal')")
            nxt = wait("window.__CSS.F && window.__CSS.F.prev ? 'team2' : document.body.dataset.screen === 'results' ? 'results' : ''", 20)
            check("Team 1 reaching 200 hands over to team 2 (no instant win)", nxt == "team2", nxt)

            # ---- face-off: second chance is announced ----
            start("survey"); wait("window.__CSS.G && window.__CSS.G.stage === 'faceoff'", 25)
            tv.evaluate("window.__CSS.act('buzz', '0')"); time.sleep(.4); tv.evaluate("window.__CSS.act('reveal', '2')")
            said = wait("[...document.querySelectorAll('#card-layer .banner-card')].map(e => e.innerText).join(' ').match(/can you beat it/i)", 6)
            check("Face-off: 'can you beat it?' banner for the other player", said)
            hidden = tv.evaluate("[...document.querySelectorAll('.slat:not(.rev)')].filter(s => s.querySelector('.ans')).length")
            check("Hidden answers are not in the page before they're revealed", hidden == 0, f"{hidden} hidden tiles with text")

            # ---- lobby: host code hidden, room code length, one host, lock ----
            start("survey"); time.sleep(.2); tv.evaluate("window.__CSS.go('home')"); time.sleep(.3); tv.evaluate("document.querySelector('[data-v=survey]').click()")
            room = wait("document.querySelector('.join-card svg') && window.__CSS.room.code", 30)
            check("Room code is 5 letters", room and len(room) == 5, room)
            check("Host's secret code is not on the lobby screen", tv.evaluate("!document.querySelector('.host-qr .qr') && !!document.querySelector('[data-act=showHostQr]')"))
            tv.click('[data-act="showHostQr"]'); time.sleep(.5)
            check("'Show host code' shows it on request", tv.evaluate("!!document.querySelector('.qr-big.host svg')")); tv.evaluate("document.getElementById('card-layer').innerHTML = ''")
            key = tv.evaluate("window.__CSS.room.key")
            h1 = br.new_context().new_page(); h1.goto(f"{base}/play.html?r={room}&h={key}"); ok1 = wait("window.__CSS.room.hostRemote", 25)
            h2 = br.new_context().new_page(); h2.goto(f"{base}/play.html?r={room}&h={key}"); time.sleep(6)
            check("First host remote connects", ok1)
            check("A second phone with the host code is refused", "already the host remote" in h2.inner_text("#app"), h2.inner_text("#app")[:80])
            p1 = br.new_context().new_page(); p1.goto(f"{base}/play.html?r={room}"); p1.wait_for_selector("#n", timeout=20000); p1.fill("#n", "Ann"); p1.click("#f button"); p1.wait_for_selector(".team-btn", timeout=20000)
            tv.evaluate("document.querySelector('[data-act=lockRoom]').click()"); time.sleep(.3)
            p2 = br.new_context().new_page(); p2.goto(f"{base}/play.html?r={room}"); time.sleep(6)
            check("Locked room refuses a new phone", "locked" in p2.inner_text("#app").lower(), p2.inner_text("#app")[:60])
            p1.reload(); back = False
            end = time.time() + 20
            while time.time() < end and not back: back = "Pick your team" in p1.inner_text("#app") or "Connected" in p1.inner_text("#app"); time.sleep(.5)
            check("Locked room still lets a phone that was already in come back", back)

            # ---- Fast Money with ONE phone on the team: that phone must not answer for player 2 ----
            tv.evaluate("window.__CSS.go('home')"); time.sleep(.3); tv.evaluate("document.querySelector('[data-v=fast]').click()")
            room2 = wait("document.querySelector('.join-card svg') && window.__CSS.room.code", 30)
            tv.evaluate("window.__CSS.room.locked && document.querySelector('[data-act=lockRoom]').click()"); time.sleep(.3)
            solo = br.new_context().new_page(); solo.goto(f"{base}/play.html?r={room2}"); solo.wait_for_selector("#n", timeout=20000); solo.fill("#n", "Ava"); solo.click("#f button")
            solo.wait_for_selector('.team-btn[data-team="0"]', timeout=20000); solo.click('.team-btn[data-team="0"]'); wait("window.__CSS.roster.some(p => p.team === 0 && !p.away)", 20)
            tv.evaluate("document.querySelector('[data-act=startGame]').click()"); wait("window.__CSS.F && window.__CSS.F.phase === 'intro'"); tv.evaluate("window.__CSS.F.team = 0")
            tv.evaluate("window.__CSS.act('fmStart', '0')"); time.sleep(1.2)
            ready = solo.evaluate("window.__P.state && window.__P.state.buzzLabel === \"I'M READY\"") and not solo.evaluate("!!document.getElementById('ans')")
            check("Fast Money: Player 1's phone gets I'M READY first, no question before that", ready)
            solo.dispatch_event("#bz", "pointerdown"); time.sleep(1.5)
            p1 = solo.evaluate("!!document.getElementById('ans')")
            tv.evaluate("window.__CSS.F.phase = 'p2'; window.__CSS.F.qi = 0; window.__CSS.render()"); time.sleep(1.5)
            p2box = solo.evaluate("!!document.getElementById('ans')"); p2txt = solo.inner_text("#app")
            check("Fast Money: player 1's phone answers player 1's questions", p1)
            check("Fast Money: player 1's phone can NOT answer for player 2 (no second phone)", not p2box and "No peeking" in p2txt, " ".join(p2txt[:70].split()))
            tv.evaluate("window.__CSS.go('home')")

            # ---- Game Night: points add up, the host phone gets Next, champions only at the end ----
            hostp = h1                                   # the host remote that's already connected (only one is allowed)
            tv.evaluate("window.__CSS.go('home')"); time.sleep(.3); tv.evaluate("document.querySelector('[data-v=night]').click()")
            room3 = wait("document.querySelector('.join-card svg') && window.__CSS.room.code", 30); key3 = tv.evaluate("window.__CSS.room.key")
            wait("window.__CSS.room.hostRemote", 25)
            tv.evaluate("document.querySelector('[data-act=startGame]').click()"); wait("window.__CSS.GN && document.body.dataset.screen !== 'lobby'", 10); time.sleep(3.5)
            games = [[300, 120], [40, 95], [60, 60], [20, 90], [35, 30], [50, 70]]
            for i, sc in enumerate(games):
                tv.evaluate(f"window.__CSS.go('results', {{kind: window.__CSS.GN ? ['survey','fact','emoji','carol','order','who'][window.__CSS.GN.i] : 'x', winner: {0 if sc[0] > sc[1] else 1 if sc[1] > sc[0] else 'null'}, scores: {sc}, title: 't', sub: 'Champions of Christmas'}})"); time.sleep(1.2)
                if i == 0:
                    sub = tv.evaluate("window.__CSS.R.sub"); btns = hostp.inner_text("#app")
                    check("Game Night game 1: says 'Wins game 1 of 6', not 'Champions'", "game 1 of 6" in sub and "Champions" not in sub, sub)
                    check("Game Night: host phone shows 'Next: Fact or Fiction'", "Next: Fact or Fiction" in btns, " | ".join(btns[-90:].split("\n")))
                hostp.evaluate("[...document.querySelectorAll('[data-a]')].find(b => b.dataset.a === 'nightNext')?.click()") if i == 0 else tv.evaluate("document.querySelector('[data-act=nightNext]').click()")
                time.sleep(3.2)
            R = tv.evaluate("({k: window.__CSS.R.kind, s: window.__CSS.R.scores, w: window.__CSS.R.winner, t: window.__CSS.R.title})")
            want = [sum(g[0] for g in games), sum(g[1] for g in games)]
            check("Game Night: final scores are the six games added up, highest total wins", R["k"] == "night" and R["s"] == want and R["w"] == (0 if want[0] > want[1] else 1), R)
            check("No JavaScript errors on the TV", not errs, errs[:3])
            br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{len(FAILS)} problem(s)"); sys.exit(1 if FAILS else 0)

if __name__ == "__main__":
    main()
