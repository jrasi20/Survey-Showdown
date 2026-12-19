"""Fold/unfold an iPhone Duo (and rotate) with the game open: each layout must match a fresh load at that size.
Needs SHOWDOWN_CODE."""
import os, sys, time, socket, subprocess, pathlib
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parent.parent; code=os.environ["SHOWDOWN_CODE"]
s=socket.socket(); s.bind(("127.0.0.1",0)); port=s.getsockname()[1]; s.close()
srv=subprocess.Popen([sys.executable,"-m","http.server",str(port),"-d",str(ROOT/"docs")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
IOS="Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
STEPS=[("folded",(466,600)),("unfolded",(626,800)),("unfolded sideways",(890,560)),("folded sideways",(678,380)),("folded",(466,600)),("unfolded",(626,800))]
SNAP="""()=>{const st=getComputedStyle(document.documentElement);const box=e=>{const r=document.querySelector(e)?.getBoundingClientRect();return r?[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)].join(','):'-'};
return [st.getPropertyValue('--s').trim().slice(0,6),document.body.className.split(' ').filter(c=>['portrait','short','small-wide'].includes(c)).join('+')||'wide',box('.corner-tools'),box('.home-btns'),box('.home-logo')].join(' | ')}"""
bad=0
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch()
    def fresh(w,h,game):
      c=br.new_context(viewport={"width":w,"height":h},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent=IOS); p=c.new_page()
      p.goto(f"http://localhost:{port}/?k={code}"); p.wait_for_function("()=>window.__CSS"); time.sleep(.6); p.click("#cover .btn"); time.sleep(1.2)
      if game: p.evaluate("window.__CSS.go('home')")
      return c,p
    ctx,pg=fresh(*STEPS[0][1],False)
    for name,(w,h) in STEPS:
      pg.set_viewport_size({"width":w,"height":h}); time.sleep(.9)
      live=pg.evaluate(SNAP); c2,p2=fresh(w,h,False); ref=p2.evaluate(SNAP); c2.close()
      def same(a,b):
        A,B=a.split(' | '),b.split(' | ')
        if A[:4]!=B[:4]: return False
        return all(abs(int(x)-int(y))<=6 for x,y in zip(A[4].split(','),B[4].split(',')))   # the title floats (animation)
      ok=same(live,ref); bad+=not ok
      print(f"[{'PASS' if ok else 'FAIL'}] {name} {w}x{h}: " + ("matches a fresh load" if ok else f"\n   after fold: {live}\n   fresh load: {ref}"))
finally: srv.terminate()
print(f"\n{bad} problem(s)")
sys.exit(1 if bad else 0)
