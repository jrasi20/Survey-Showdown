"""Relay check: same-machine tests can't notice a dead TURN relay (they connect directly),
but real phones need it. For EACH relay in docs/js/net.js on its own (Cloudflare via Jane's Worker = priority,
Metered = backup): (1) ask it for relay candidates, (2) join a phone to a lobby with BOTH sides forced through
only that relay. Also checks the game page itself picked up the Cloudflare login (window.__RELAY).
Usage:  python -I qa/turn_probe.py [--url https://jrasi20.github.io/<repo>]   (needs SHOWDOWN_CODE)"""
import argparse, json, os, re, socket, subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
net = (ROOT / "docs/js/net.js").read_text(encoding="utf-8")
USER = re.search(r'TURN_USER = "([^"]+)"', net).group(1); PASS = re.search(r'TURN_PASS = "([^"]+)"', net).group(1)
METERED = [{"urls": re.findall(r'"(stun:[^"]*metered[^"]*)"', net)},
           {"urls": re.findall(r'"(turns?:global\.relay\.metered\.ca[^"]*)"', net), "username": USER, "credential": PASS}]
CF_URL = re.search(r'CF_ICE_URL = "([^"]+)"', net).group(1)
# force relay-only AND keep only one provider's servers (match on the server URLs)
FORCE = """(()=>{const R=window.RTCPeerConnection;window.__ice=[];window.RTCPeerConnection=function(c={},...a){const only='%s';
const s=(c.iceServers||[]).map(x=>({...x,urls:[].concat(x.urls).filter(u=>u.includes(only))})).filter(x=>x.urls.length);
window.__ice.push(s.flatMap(x=>x.urls));return new R({...c,iceServers:s,iceTransportPolicy:'relay'},...a)};window.RTCPeerConnection.prototype=R.prototype;})();"""
PROBE = """async(servers)=>{const pc=new RTCPeerConnection({iceServers:servers,iceTransportPolicy:'relay'});pc.createDataChannel('x');const c=[];
pc.onicecandidate=e=>{if(e.candidate)c.push(e.candidate.candidate)};await pc.setLocalDescription(await pc.createOffer());
await new Promise(r=>setTimeout(r,8000));pc.close();return c.length}"""
CF_FETCH = "async(u)=>{try{const r=await fetch(u,{cache:'no-store'});return r.ok?(await r.json()).iceServers:null}catch(e){return null}}"

def join(pw, br, base, code, name, only):
    force = FORCE % only
    tvc = br.new_context(viewport={"width": 1400, "height": 900}); tvc.add_init_script(force); tv = tvc.new_page()
    tv.goto(f"{base}/?k={code}"); tv.wait_for_function("()=>window.__CSS"); tv.click("#cover .btn"); time.sleep(1)
    tv.evaluate("document.querySelector('[data-v=survey]').click()")
    room = None
    for _ in range(60):
        room = tv.evaluate("document.querySelector('.join-card .qr svg') && window.__CSS.room.code")
        if room: break
        time.sleep(.5)
    phc = br.new_context(**pw.devices["Pixel 7"]); phc.add_init_script(force); ph = phc.new_page(); logs = []
    ph.on("console", lambda m: logs.append(m.text[:160])); ph.on("pageerror", lambda e: logs.append("ERR " + str(e)[:160]))
    ph.goto(f"{base}/play.html?r={room}"); ok = False
    for t in range(30):
        if ph.evaluate("document.body.innerText.includes('Connected')"): ok = True; break
        time.sleep(1)
    used = ph.evaluate("(window.__ice||[]).at(-1)") or []
    print(f"[{'PASS' if ok else 'FAIL'}] phone joins room {room} through {name} only" + (f" ({t}s)" if ok else "") + f"  [{len(used)} {name} server URLs]")
    if not ok:
        time.sleep(3)
        print("  phone shows the can't-connect help:", ph.evaluate("!!document.querySelector('.link-help')"))
        print("  phone errors/logs:", [m.encode("ascii", "replace").decode() for m in logs[-8:]])
    tvc.close(); phc.close()
    return ok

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
            pg = br.new_page(); pg.goto(f"{base}/play.html")
            cf = pg.evaluate(CF_FETCH, CF_URL)
            print(f"[{'PASS' if cf else 'FAIL'}] Cloudflare Worker hands out a login"); bad += not cf
            try: pg.wait_for_function("()=>window.__RELAY", timeout=8000)
            except Exception: pass
            relay = pg.evaluate("window.__RELAY || 'not loaded'")
            print(f"[{'PASS' if relay == 'cloudflare+metered' else 'FAIL'}] game page uses Cloudflare first, Metered backup: {relay}"); bad += relay != "cloudflare+metered"
            for name, only, servers in [("Cloudflare", "cloudflare.com", cf or []), ("Metered", "metered.ca", METERED)]:
                n = pg.evaluate(PROBE, servers) if servers else 0
                print(f"[{'PASS' if n else 'FAIL'}] {name} relay hands out candidates: {n}"); bad += not n
                bad += not join(pw, br, base, code, name, only)
    finally:
        if srv: srv.terminate()
    print(f"\n{bad} problem(s)"); sys.exit(1 if bad else 0)

if __name__ == "__main__": main()
