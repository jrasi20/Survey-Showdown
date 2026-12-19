"""Relay check: same-machine tests can't notice a dead TURN relay (they connect directly),
but real phones need it. This (1) asks the relay in docs/js/net.js for relay candidates and
(2) joins a phone to a lobby with BOTH sides forced through the relay (iceTransportPolicy=relay).
Usage:  python -I qa/turn_probe.py [--url https://jrasi20.github.io/<repo>]   (needs SHOWDOWN_CODE)"""
import argparse, os, re, socket, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
net = (ROOT / "docs/js/net.js").read_text(encoding="utf-8")
ice = re.search(r"const ICE = (\{.*?\n\});", net, re.S).group(1)
ice = re.sub(r"\bTURN_USER\b", '"%s"' % re.search(r'TURN_USER = "([^"]+)"', net).group(1), ice)
ice = re.sub(r"\bTURN_PASS\b", '"%s"' % re.search(r'TURN_PASS = "([^"]+)"', net).group(1), ice)
FORCE = "(()=>{const R=window.RTCPeerConnection;window.RTCPeerConnection=function(c={},...a){return new R({...c,iceTransportPolicy:'relay'},...a)};window.RTCPeerConnection.prototype=R.prototype;})();"
PROBE = "async()=>{const pc=new RTCPeerConnection(Object.assign(%s,{iceTransportPolicy:'relay'}));pc.createDataChannel('x');const c=[];pc.onicecandidate=e=>{if(e.candidate)c.push(e.candidate.candidate)};await pc.setLocalDescription(await pc.createOffer());await new Promise(r=>setTimeout(r,8000));pc.close();return c.length}" % ice

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--url"); a = ap.parse_args()
    code = os.environ.get("SHOWDOWN_CODE") or sys.exit("Set SHOWDOWN_CODE first.")
    base, srv = a.url, None
    if not base:
        s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close(); base = f"http://localhost:{port}"
        srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    bad = 0
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
            pg = br.new_page(); pg.goto(f"{base}/play.html"); n = pg.evaluate(PROBE)
            print(f"[{'PASS' if n else 'FAIL'}] relay hands out candidates: {n}"); bad += not n
            tvc = br.new_context(viewport={"width": 1400, "height": 900}); tvc.add_init_script(FORCE); tv = tvc.new_page()
            tv.goto(f"{base}/?k={code}"); tv.wait_for_function("()=>window.__CSS"); tv.click("#cover .btn"); time.sleep(1)
            tv.evaluate("document.querySelector('[data-v=survey]').click()")
            room = None
            for _ in range(60):
                room = tv.evaluate("document.querySelector('.join-card .qr svg') && window.__CSS.room.code")
                if room: break
                time.sleep(.5)
            phc = br.new_context(**pw.devices["Pixel 7"]); phc.add_init_script(FORCE); ph = phc.new_page(); logs = []; ph.on("console", lambda m: logs.append(m.text[:160])); ph.on("pageerror", lambda e: logs.append("ERR " + str(e)[:160]))
            ph.goto(f"{base}/play.html?r={room}"); ok = False
            for t in range(30):
                if ph.evaluate("document.body.innerText.includes('Connected')"): ok = True; break
                time.sleep(1)
            print(f"[{'PASS' if ok else 'FAIL'}] phone joins room {room} through the relay only" + (f" ({t}s)" if ok else "")); bad += not ok
            if not ok:
                time.sleep(3); help_ = ph.evaluate("!!document.querySelector('.link-help')")
                print(f"  phone shows the can't-connect help: {help_}")
                print("  phone text:", ph.evaluate("document.body.innerText.replace(/\\s+/g,' ').slice(0,300)").encode('ascii','replace').decode())
                print("  phone errors/logs:", [m.encode('ascii','replace').decode() for m in logs[-8:]])
    finally:
        if srv: srv.terminate()
    print(f"\n{bad} problem(s)"); sys.exit(1 if bad else 0)

if __name__ == "__main__": main()
