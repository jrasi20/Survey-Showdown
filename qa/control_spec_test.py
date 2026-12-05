"""Multiplayer control spec (v26): who may see, buzz, claim, choose and answer. Six phones per team.

Every rule is checked in what the TV ACCEPTS (raw messages from phones that shouldn't be allowed are sent
on purpose) and in what each phone RECEIVES (every state a phone got is logged and searched).

 Fast Money   nominate A1 + A6 from the TV and the host remote (one shared choice); only A1 gets player 1's
              questions; nobody else ever receives question text; A1 drops mid-round -> game pauses with
              recovery choices, resumes when A1 is back; handoff screen; A6 reloads during the handoff and
              keeps its seat; only A6 gets player 2's questions
 Survey       only A1 and B1 can buzz; only the face-off winner chooses Play/Pass; Play rotates A2..A6 -> A1;
              a duplicate answer and a TV+remote double strike count once; 3 strikes -> steal huddle with a
              designated answerer the host can change; Pass rotates B1 -> B2 -> B3; clearing the board ends
              the round at once
 Bible Chall. only the answering team can claim; all six claim at once -> one winner; only the winner gets the
              choices and can answer; TV names them first; next question goes to the other team
 Buzz rounds  all twelve buzz at once -> one winner, only they can answer; a wrong answer opens a steal claim
              for the other team only, exactly one player wins it and answers

Usage:  SHOWDOWN_CODE=<code> python -I qa/control_spec_test.py [--url ...] [--per-team 6]"""
import argparse, json, os, pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
FAILS = []
def check(name, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{' - ' + str(detail) if detail not in ('', None) else ''}", flush=True)
    if not ok: FAILS.append(name)
    return ok

def wait(page, js, t=20, arg=None):
    end = time.time() + t
    while time.time() < end:
        try:
            v = page.evaluate(js, arg) if arg is not None else page.evaluate(js)
            if v: return v
        except Exception: pass
        time.sleep(.2)
    return None

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); ap.add_argument("--per-team", type=int, default=6); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    N = a.per_team
    srv = None; base = a.url
    if not base:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
            tv = br.new_context(viewport={"width": 1600, "height": 900}).new_page(); errs = []
            tv.on("pageerror", lambda e: errs.append(str(e)[:200]))
            TV = lambda js, arg=None: tv.evaluate(js, arg) if arg is not None else tv.evaluate(js)
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("() => window.__CSS"); tv.click("#cover .btn"); wait(tv, "document.body.dataset.screen === 'home'")
            TV("window.__CSS.S.settings.timer = 0")
            def lobby(game):
                TV("window.__CSS.go('home')"); time.sleep(.3); TV(f"document.querySelector('[data-v={game}]').click()"); time.sleep(.6)
            lobby("survey")
            room = wait(tv, "document.querySelector('.join-card svg') && window.__CSS.room.code", 30); key = TV("window.__CSS.room.key")
            host = br.new_context(viewport={"width": 390, "height": 844}).new_page(); host.goto(f"{base}/play.html?r={room}&h={key}")
            check("Host remote connected", wait(tv, "window.__CSS.room.hostRemote", 30))

            # ---- 6 + 6 phones, joined in order A1, B1, A2, B2 ... (roster order within a team = A1..A6) ----
            P = {}
            for i in range(1, N + 1):
                for t, L in ((0, "A"), (1, "B")):
                    name = f"{L}{i}"
                    pg = br.new_context(viewport={"width": 390, "height": 844}).new_page()
                    pg.on("pageerror", lambda e, n=name: errs.append(f"{n}: {str(e)[:150]}"))
                    pg.goto(f"{base}/play.html?r={room}")
                    pg.wait_for_selector("#n", timeout=20000); pg.fill("#n", name); pg.click("#f button")
                    pg.wait_for_selector(f'.team-btn[data-team="{t}"]', timeout=20000); pg.click(f'.team-btn[data-team="{t}"]')
                    P[name] = {"page": pg, "team": t}
            ok = wait(tv, f"window.__CSS.roster.filter(p => !p.away && (p.team === 0 || p.team === 1)).length === {2 * N}", 40)
            check(f"{2 * N} phones joined ({N} per team)", ok, TV("window.__CSS.roster.length"))
            for n, p in P.items(): p["pid"] = p["page"].evaluate("sessionStorage.getItem('css-pid')")
            NAME = {p["pid"]: n for n, p in P.items()}
            A_ = [f"A{i}" for i in range(1, N + 1)]; B_ = [f"B{i}" for i in range(1, N + 1)]
            order_ok = TV("[0,1].map(t => window.__CSS.roster.filter(p => p.team === t).map(p => p.name))")
            check("Team rosters are in join order", order_ok == [A_, B_], order_ok)

            def st(n): return P[n]["page"].evaluate("window.__P.state")
            def states(): return {n: st(n) for n in P}
            def who(pred): return sorted(n for n, s in states().items() if s and pred(s))
            def send(n, m): P[n]["page"].evaluate("m => window.__P.send(m)", m)
            def send_all_at_once(names, m):              # every phone fires at the same wall-clock moment
                at = int(time.time() * 1000) + 900
                for n in names: P[n]["page"].evaluate("([m, at]) => setTimeout(() => window.__P.send(m), Math.max(0, at - Date.now()))", [m, at])
                time.sleep(1.6)
            def hact(a, v=""): host.evaluate("([a, v]) => { const b = [...document.querySelectorAll('[data-a]')].find(b => b.dataset.a === a && b.dataset.v === String(v)); if (b && !b.disabled) { b.click(); return true; } return false; }", [a, str(v)])
            def clear_logs():
                for p in P.values(): p["page"].evaluate("window.__P.log.length = 0")
            def settle(): time.sleep(.9)

            # =================== FAST MONEY ===================
            print("\n== Fast Money ==")
            lobby("fast"); TV("document.querySelector('[data-act=startGame]').click()")
            wait(tv, "window.__CSS.F && window.__CSS.F.phase === 'intro'", 20); TV("window.__CSS.act('fmTeam', '0')"); time.sleep(.5)
            pre = TV("window.__CSS.F.nom.slice()")
            check("Nomination starts with two different connected players", pre[0] and pre[1] and pre[0] != pre[1], [NAME.get(x) for x in pre])
            # TV taps A3 for Player 1 and A6 for Player 2 ...
            tv.click(f'[data-v="fmNom:0.{P["A3"]["pid"]}"]'); time.sleep(.3); tv.click(f'[data-v="fmNom:1.{P["A6"]["pid"]}"]'); time.sleep(.6)
            remote_sees = wait(host, "document.body.innerText.includes('P2: A6 ✓') && document.body.innerText.includes('P1: A3 ✓')", 8)
            check("TV nomination shows up on the host remote at once", remote_sees)
            # ... then the host remote changes Player 1 to A1, and the TV shows it
            hact("fmNom", f"0.{P['A1']['pid']}"); time.sleep(.8)
            nom = TV("window.__CSS.F.nom.slice()")
            check("Host remote nomination shows up on the TV (one shared choice: A1 + A6)", [NAME.get(x) for x in nom] == ["A1", "A6"] and TV(f"!!document.querySelector('.fm-chips button.on[data-v=\"fmNom:0.{P['A1']['pid']}\"]')"), [NAME.get(x) for x in nom])
            # Start is disabled while the choice is invalid (same player twice), and the TV refuses to start
            TV("(() => { const F = window.__CSS.F; F._keep = F.nom[1]; F.nom[1] = F.nom[0]; window.__CSS.render(); })()"); time.sleep(.6)
            dis = TV("document.querySelector('.host-dock [data-v^=\"fmStart:\"]')?.disabled") and wait(host, "[...document.querySelectorAll('[data-a=fmStart]')].every(b => b.disabled)", 5)
            TV("window.__CSS.act('fmStart', '0')"); time.sleep(.4)
            check("Start is disabled (TV + remote) until two different players are picked", dis and TV("window.__CSS.F.phase") == "intro")
            TV("(() => { const F = window.__CSS.F; F.nom[1] = F._keep; window.__CSS.render(); })()"); time.sleep(1.6)   # (a repeat press within 1.5 s counts as a double tap)
            clear_logs()
            hact("fmStart", 0); ready = wait(tv, "window.__CSS.F.phase === 'ready1'", 5); settle()
            s = states()
            check("Start -> 'get ready' screen; no clock, no question yet", ready and not TV("document.getElementById('clock')") and not TV("!!document.querySelector('.fm-q')"))
            check("Only A1 gets the private I'M READY button", who(lambda s: s.get("buzz") == "ready") == ["A1"] and s["A1"].get("buzzLabel") == "I'M READY", who(lambda s: s.get("buzz") == "ready"))
            check("Player 2 (A6) is told to leave the room / face away", "leave the room" in (s["A6"].get("status") or "").lower(), s["A6"].get("status"))
            P["A1"]["page"].dispatch_event("#bz", "pointerdown")
            live = wait(tv, "window.__CSS.F.phase === 'p1'", 5); settle()
            check("A1's I'M READY starts player 1's round", live)
            qtexts = TV("window.__CSS.F.qs.map(q => q.q)")
            def leaked(names):
                bad = []
                for n in names:
                    for s in P[n]["page"].evaluate("window.__P.log"):
                        blob = json.dumps(s)
                        if s.get("answer") or s.get("q") or any(q in blob for q in qtexts): bad.append(n); break
                return bad
            check("Only A1 gets the question and the answer box", who(lambda s: s.get("answer")) == ["A1"] and st("A1").get("q") == qtexts[TV("window.__CSS.F.qi")])
            for k in range(2):
                qi = TV("window.__CSS.F.qi"); send("A1", {"t": "answer", "text": TV(f"window.__CSS.F.qs[{qi}].a[0][0]")}); wait(tv, f"window.__CSS.F.qi !== {qi}", 5)
            send("A6", {"t": "answer", "text": "anything"}); send("B1", {"t": "answer", "text": "anything"}); time.sleep(.5)
            check("Other phones' answers are refused (A6, B1)", TV("window.__CSS.F.ans[0].filter(x => x !== undefined).length") == 2)
            # A1 drops mid-round
            P["A1"]["page"].goto("about:blank")
            paused = wait(tv, "window.__CSS.P && document.querySelector('.pause-card')", 15)
            T1 = TV("document.getElementById('clock')?.innerText"); time.sleep(2.2); T2 = TV("document.getElementById('clock')?.innerText")
            remote_pause = wait(host, "['pauseWait','pauseReplace','pauseHost'].every(a => document.querySelector(`[data-a=${a}]`))", 8)
            check("A1 disconnects mid-round: the game pauses (clock stopped) with wait / replace / host-types", paused and T1 == T2 and remote_pause, f"clock {T1} -> {T2}")
            P["A1"]["page"].goto(f"{base}/play.html?r={room}")
            check("A1 comes back: the round carries on by itself", wait(tv, "!window.__CSS.P && window.__CSS.F.phase === 'p1'", 25) and wait(P["A1"]["page"], "window.__P.state && window.__P.state.answer", 10))
            P["A1"]["page"].evaluate("window.__P.log.length = 0")
            for k in range(3):
                qi = TV("window.__CSS.F.qi"); send("A1", {"t": "answer", "text": "zzqx"}); wait(tv, f"window.__CSS.F.qi !== {qi} || window.__CSS.F.phase !== 'p1'", 5)
            wait(tv, "window.__CSS.F.phase === 'rev1'", 10)
            check("During player 1, A2-A6 and every Team B phone got NO question data", leaked([n for n in P if n != "A1"]) == [], leaked([n for n in P if n != "A1"]))
            for k in range(5):
                TV("window.__CSS.act('fmReveal')"); wait(tv, f"window.__CSS.F.shown[0] >= {k + 1} && !window.__CSS.F._revealing", 8); time.sleep(1.6)
            clear_logs()
            TV("window.__CSS.act('fmStart', '1')"); hand = wait(tv, "window.__CSS.F.phase === 'ready2'", 6); settle()
            check("Handoff: TV says bring Player 2 back, no question/clock yet", hand and "come back in" in TV("document.querySelector('.fm-center').innerText").lower() and not TV("!!document.querySelector('.fm-q')"))
            P["A6"]["page"].reload(); time.sleep(1)
            back = wait(P["A6"]["page"], "window.__P.state && window.__P.state.buzzLabel === \"I'M READY\"", 20)
            check("A6 reloads during the handoff: same player id, still Player 2, gets I'M READY", back and P["A6"]["page"].evaluate("sessionStorage.getItem('css-pid')") == P["A6"]["pid"] and TV("window.__CSS.F.nom[1]") == P["A6"]["pid"])
            P["A6"]["page"].dispatch_event("#bz", "pointerdown")
            wait(tv, "window.__CSS.F.phase === 'p2'", 5); settle()
            lbl = TV("document.querySelector('.fm-q small').textContent")
            check("TV shows 'Player 2: A6'", "Player 2: A6" in lbl, lbl)
            check("Only A6 gets player 2's questions and answer box", who(lambda s: s.get("answer")) == ["A6"])
            for k in range(5):
                qi = TV("window.__CSS.F.qi"); send("A6", {"t": "answer", "text": "zzqx"}); send("A1", {"t": "answer", "text": "zzqx"}); wait(tv, f"window.__CSS.F.qi !== {qi} || window.__CSS.F.phase !== 'p2'", 5)
            wait(tv, "window.__CSS.F.phase === 'rev2'", 10)
            check("During player 2, A1 and every other phone got NO question data", leaked([n for n in P if n != "A6"]) == [], leaked([n for n in P if n != "A6"]))

            # =================== SURVEY SHOWDOWN ===================
            print("\n== Survey Showdown ==")
            lobby("survey"); TV("document.querySelector('[data-act=startGame]').click()")
            wait(tv, "window.__CSS.G && window.__CSS.G.stage === 'faceoff'", 30)
            TV("(() => { const G = window.__CSS.G; if (G.round.a.length < 6) { const b = G.deck.find(r => r.a.length >= 6); if (b) G.round = b; } window.__CSS.render(); })()")
            settle()
            check("Round 1: only A1 and B1 have a buzzer", who(lambda s: s.get("buzz") == "ready") == ["A1", "B1"], who(lambda s: s.get("buzz") == "ready"))
            for n in ("A3", "B5"): send(n, {"t": "buzz"})
            time.sleep(.6)
            check("A buzz sent from A3 / B5 is refused", TV("window.__CSS.G.stage") == "faceoff")
            send_all_at_once(["A1", "B1"], {"t": "buzz"})
            bp = TV("window.__CSS.G.fo.buzzPid")
            check("Simultaneous A1 + B1 buzz: exactly one winner, locked by id", TV("window.__CSS.G.stage") == "faceoffAnswer" and NAME.get(bp) in ("A1", "B1"), NAME.get(bp))
            settle()
            if NAME.get(bp) != "A1":                                    # make A1 the winner for the scripted round
                send("B1", {"t": "answer", "text": "zzqx"}); wait(tv, "window.__CSS.G.fo.step === 1 && !window.__CSS.G.pending", 6); settle()
            check("Only the face-off player whose turn it is gets the answer box", who(lambda s: s.get("answer")) == ["A1"], who(lambda s: s.get("answer")))
            send("A1", {"t": "answer", "text": TV("window.__CSS.G.round.a[0][0]")})
            wait(tv, "window.__CSS.G.stage === 'choose'", 8); settle()
            check("Only A1 (face-off winner) gets Play/Pass", who(lambda s: s.get("pp")) == ["A1"], who(lambda s: s.get("pp")))
            send("A2", {"t": "choose", "v": "pass"}); send("B1", {"t": "choose", "v": "pass"}); time.sleep(.5)
            check("Play/Pass from A2 or B1 is refused", TV("window.__CSS.G.stage") == "choose")
            send("A1", {"t": "choose", "v": "play"}); wait(tv, "window.__CSS.G.stage === 'play'", 5); settle()
            cur = lambda: NAME.get(TV("window.__CSS.G.order[window.__CSS.G.pos % window.__CSS.G.order.length]"))
            seen = [cur()]
            def turn_ok(n):
                return who(lambda s: s.get("answer")) == [n] and n in TV("document.querySelector('.lower-third').innerText")
            check("Play: A2 goes first; only A2 can answer; TV names A2", seen[0] == "A2" and turn_ok("A2"))
            # A2: a wrong answer sent twice -> one strike, one step
            send("A2", {"t": "answer", "text": "zzqx"}); send("A2", {"t": "answer", "text": "zzqx"})
            wait(tv, "!window.__CSS.G.pending && window.__CSS.G.strikes === 1", 6); time.sleep(1.2)
            check("Duplicate answer from A2: one strike, the turn moves one seat", TV("window.__CSS.G.strikes") == 1 and cur() == "A3", (TV("window.__CSS.G.strikes"), cur()))
            seen.append(cur()); settle()
            send("A3", {"t": "answer", "text": TV("window.__CSS.G.round.a[1][0]")}); wait(tv, "!window.__CSS.G.pending && window.__CSS.G.revealed.length === 2", 6); settle(); seen.append(cur())
            # A4: host strikes from TV AND remote at the same moment -> counted once
            TV("window.__CSS.act('strike')"); hact("strike"); TV("window.__CSS.act('strike')")
            wait(tv, "!window.__CSS.G.pending && window.__CSS.G.strikes === 2", 6); time.sleep(1.6)
            check("Strike pressed on TV + remote together counts once", TV("window.__CSS.G.strikes") == 2 and cur() == "A5", (TV("window.__CSS.G.strikes"), cur()))
            seen.append(cur()); settle()
            send("A5", {"t": "answer", "text": TV("window.__CSS.G.round.a[2][0]")}); wait(tv, "!window.__CSS.G.pending && window.__CSS.G.revealed.length === 3", 6); settle(); seen.append(cur())
            check("Only A6 can answer now", turn_ok("A6"))
            send("A6", {"t": "answer", "text": TV("window.__CSS.G.round.a[3][0]")}); wait(tv, "!window.__CSS.G.pending && window.__CSS.G.revealed.length === 4", 6); settle(); seen.append(cur())
            check("Play rotates A2 -> A3 -> A4 -> A5 -> A6 -> A1", seen == ["A2", "A3", "A4", "A5", "A6", "A1"], seen)
            send("A1", {"t": "answer", "text": "zzqx"})
            steal = wait(tv, "window.__CSS.G.stage === 'steal'", 8); settle()
            g = TV("({open: window.__CSS.G.stealOpen, pid: window.__CSS.G.stealPid})")
            check("Three strikes open the steal huddle; B1 (B's face-off player) is the steal answerer; no answer box yet", steal and not g["open"] and NAME.get(g["pid"]) == "B1" and who(lambda s: s.get("answer")) == [], (g, who(lambda s: s.get("answer"))))
            hact("stealNext"); time.sleep(.7)
            check("Host changes the steal answerer to B2; TV names B2", NAME.get(TV("window.__CSS.G.stealPid")) == "B2" and "B2" in TV("document.querySelector('.lower-third').innerText"))
            hact("stealOpen"); wait(tv, "window.__CSS.G.stealOpen", 5); settle()
            check("Only B2 gets the steal answer box", who(lambda s: s.get("answer")) == ["B2"], who(lambda s: s.get("answer")))
            send("B3", {"t": "answer", "text": TV("window.__CSS.G.round.a[4][0]")}); time.sleep(.6)
            check("A steal answer from B3 is refused", TV("window.__CSS.G.stage") == "steal" and not TV("window.__CSS.G.pending"))
            send("B2", {"t": "answer", "text": "zzqx"}); wait(tv, "window.__CSS.G.stage === 'roundEnd'", 10)
            TV("window.__CSS.act('next')"); wait(tv, "window.__CSS.G.ri === 1 && window.__CSS.G.stage === 'faceoff'", 15); settle()
            check("Round 2: the face-off moves on to A2 and B2", who(lambda s: s.get("buzz") == "ready") == ["A2", "B2"], who(lambda s: s.get("buzz") == "ready"))
            send("A2", {"t": "buzz"}); wait(tv, "window.__CSS.G.stage === 'faceoffAnswer'", 5); settle()
            send("A2", {"t": "answer", "text": TV("window.__CSS.G.round.a[0][0]")}); wait(tv, "window.__CSS.G.stage === 'choose'", 8); settle()
            send("A2", {"t": "choose", "v": "pass"}); wait(tv, "window.__CSS.G.stage === 'play'", 5); settle()
            seen = [cur()]
            send(seen[-1], {"t": "answer", "text": "zzqx"}); wait(tv, "!window.__CSS.G.pending && window.__CSS.G.strikes === 1", 6); time.sleep(1.2); seen.append(cur())
            send(seen[-1], {"t": "answer", "text": "zzqx"}); wait(tv, "!window.__CSS.G.pending && window.__CSS.G.strikes === 2", 6); time.sleep(1.2); seen.append(cur())
            check("Pass rotates B1 -> B2 -> B3", seen == ["B1", "B2", "B3"], seen)
            # clear the board: each B player in turn gives the next hidden answer
            L = TV("window.__CSS.G.round.a.length"); t_end = None
            for i in range(1, L):
                n = cur(); settle()
                send(n, {"t": "answer", "text": TV(f"window.__CSS.G.round.a[{i}][0]")})
                if i == L - 1:
                    t0 = time.time(); ended = wait(tv, "['award','roundEnd'].includes(window.__CSS.G.stage)", 6); t_end = time.time() - t0
                else: wait(tv, f"!window.__CSS.G.pending && window.__CSS.G.revealed.length === {i + 1}", 6)
            check("Clearing the board ends the round at once (no more turns)", ended and t_end < 3 and TV("window.__CSS.G.history.length") == 2, f"{t_end:.1f}s" if t_end else "")

            # =================== BIBLE CHALLENGE ===================
            print("\n== Bible Challenge ==")
            lobby("arcade"); TV("document.querySelector('[data-act=startGame]').click()")
            wait(tv, "window.__CSS.A && window.__CSS.A.stage === 'claim'", 15); settle()
            check("Only Team A phones (the answering team) get CLAIM ANSWER", who(lambda s: s.get("buzzLabel") == "CLAIM ANSWER") == A_ and who(lambda s: s.get("choices")) == [])
            send("B1", {"t": "claim"}); send("B4", {"t": "pick", "i": 0}); time.sleep(.5)
            check("A claim / pick from Team B is refused", TV("window.__CSS.A.stage") == "claim" and TV("window.__CSS.A.picked") is None)
            send_all_at_once(A_, {"t": "claim"})
            cp = TV("window.__CSS.A.claimPid"); settle()
            check("All six Team A phones claim at once: exactly one winner", TV("window.__CSS.A.stage") == "answer" and NAME.get(cp) in A_, NAME.get(cp))
            winner = NAME.get(cp) or "A1"
            lt = TV("document.querySelector('.lower-third').innerText")
            check(f"TV names the answering player before the answer ('{winner} answering')", winner in lt and "answering" in lt and TV("window.__CSS.A.picked") is None, " ".join(lt.split())[:80])
            check("Only the claimer's phone gets the choices", who(lambda s: s.get("choices")) == [winner], who(lambda s: s.get("choices")))
            other = next(n for n in A_ if n != winner)
            send(other, {"t": "pick", "i": 0}); time.sleep(.5)
            check(f"A pick from {other} (not the claimer) is refused", TV("window.__CSS.A.picked") is None)
            send(winner, {"t": "pick", "i": TV("window.__CSS.A.deck[window.__CSS.A.i].answer")}); wait(tv, "window.__CSS.A.picked !== null", 5)
            check("The claimer's answer counts", TV("window.__CSS.A.scores[0]") == 10)
            TV("window.__CSS.act('arcNext')"); wait(tv, "window.__CSS.A.i === 1", 5); settle()
            check("Next question goes to Team B, the claim is cleared", TV("window.__CSS.A.team") == 1 and TV("window.__CSS.A.claimPid") is None and who(lambda s: s.get("buzzLabel") == "CLAIM ANSWER") == B_)

            # =================== OPEN BUZZER ROUND (Emoji Pictionary) ===================
            print("\n== Open buzzer round ==")
            lobby("emoji"); TV("document.querySelector('[data-act=startGame]').click()")
            wait(tv, "window.__CSS.E && window.__CSS.E.stage === 'solve'", 20); settle()
            check("Every phone on both teams has a buzzer", who(lambda s: s.get("buzz") == "ready") == sorted(A_ + B_))
            send_all_at_once(A_ + B_, {"t": "buzz"})
            bp = TV("window.__CSS.E.buzzPid"); w = NAME.get(bp); settle()
            check("All twelve buzz at once: exactly one winning player", TV("window.__CSS.E.stage") == "answer" and w is not None, w)
            check("Only the winner gets the answer box; every other buzzer is off", who(lambda s: s.get("answer")) == [w] and who(lambda s: s.get("buzz") == "ready") == [])
            lt = TV("document.querySelector('.emoji-hint').innerText")
            check("TV names the buzzing player", w in lt, " ".join(lt.split()))
            mate = next(n for n in (A_ if w in A_ else B_) if n != w)
            send(mate, {"t": "answer", "text": TV("window.__CSS.E.deck[window.__CSS.E.i].a")}); time.sleep(.5)
            check(f"An answer from teammate {mate} is refused", TV("window.__CSS.E.stage") == "answer")
            send(w, {"t": "answer", "text": "zebra pancakes"})
            wait(tv, "window.__CSS.E.stage === 'claim'", 6); settle()
            opp = B_ if w in A_ else A_
            check("Wrong answer: only the other team gets a STEAL buzzer, nobody has an answer box", who(lambda s: s.get("buzz") == "ready") == sorted(opp) and who(lambda s: s.get("answer")) == [])
            send_all_at_once(sorted(A_ + B_), {"t": "buzz"})
            sp = NAME.get(TV("window.__CSS.E.buzzPid")); settle()
            check("Everyone taps at once: exactly one player on the other team wins the steal", TV("window.__CSS.E.stage") == "answer" and sp in opp, sp)
            check("Only that player can answer the steal", who(lambda s: s.get("answer")) == [sp])
            send(sp, {"t": "answer", "text": TV("window.__CSS.E.deck[window.__CSS.E.i].a")})
            check("The steal answer scores for the other team", wait(tv, f"window.__CSS.E.stage === 'reveal' && window.__CSS.E.scores[{0 if sp in A_ else 1}] > 0", 6))

            check("No JavaScript errors (TV + phones)", not errs, errs[:4])
            br.close()
    finally:
        if srv: srv.terminate()
    print(f"\n{len(FAILS)} problem(s)"); sys.exit(1 if FAILS else 0)

if __name__ == "__main__":
    main()
