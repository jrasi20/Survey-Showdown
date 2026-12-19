"""Home page on 26 screens (phones incl. iPhone Duo + Galaxy Fold, tablets, laptops, TVs). Every button must be
on screen and clear of the status bar / camera cutout / home bar (simulated per device). Needs SHOWDOWN_CODE."""
import os, sys, time, socket, subprocess, pathlib
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parent.parent; OUT=ROOT/"qa/_shots/home_sizes"; OUT.mkdir(parents=True,exist_ok=True); code=os.environ["SHOWDOWN_CODE"]
s=socket.socket(); s.bind(("127.0.0.1",0)); port=s.getsockname()[1]; s.close()
srv=subprocess.Popen([sys.executable,"-m","http.server",str(port),"-d",str(ROOT/"docs")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
IOS="Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
# name: (w, h, dpr, mobile, safe-area top,right,bottom,left)
S={
 "iPhone SE":(375,667,2,1,(20,0,0,0)), "iPhone SE sideways":(667,375,2,1,(0,0,0,0)),
 "iPhone 16":(393,760,3,1,(59,0,34,0)), "iPhone 16 sideways":(852,340,3,1,(0,59,21,59)),
 "iPhone 16 Pro Max":(440,860,3,1,(62,0,34,0)), "iPhone 16 Pro Max sideways":(956,380,3,1,(0,62,21,62)),
 "iPhone Duo inside":(626,800,3,1,(32,0,20,0)), "iPhone Duo inside sideways":(890,560,3,1,(32,0,20,0)),
 "iPhone Duo outside":(466,600,3,1,(52,0,30,0)), "iPhone Duo outside sideways":(678,380,3,1,(0,52,21,52)),
 "Galaxy Z Fold outside":(344,780,3,1,(28,0,0,0)), "Galaxy Z Fold inside":(673,780,3,1,(28,0,0,0)), "Galaxy Z Fold inside sideways":(841,620,3,1,(28,0,0,0)),
 "Pixel 9":(412,830,3,1,(30,0,0,0)), "Pixel 9 sideways":(915,380,3,1,(0,30,0,30)),
 "iPad mini":(744,1050,2,1,(24,0,20,0)), "iPad mini sideways":(1133,700,2,1,(24,0,20,0)),
 "iPad 11in":(820,1100,2,1,(24,0,20,0)), "iPad 11in sideways":(1180,760,2,1,(24,0,20,0)),
 "iPad Pro 13in sideways":(1366,950,2,1,(24,0,20,0)),
 "Small laptop":(1280,650,1,0,(0,0,0,0)), "Laptop 1366":(1366,680,1,0,(0,0,0,0)), "MacBook 1440":(1440,800,2,0,(0,0,0,0)),
 "Full HD TV":(1920,1080,1,0,(0,0,0,0)), "Ultrawide":(2560,1080,1,0,(0,0,0,0)), "4K TV":(3840,2160,1,0,(0,0,0,0)),
}
CHECK="""(sa)=>{const [T,R,B,L]=sa,W=innerWidth,H=innerHeight,out=[];
for(const el of document.querySelectorAll('.corner-tools button,.brand-corner,[data-act],.btn')){const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity===0)continue;
 const name=(el.innerText||el.getAttribute('aria-label')||el.className).trim().replace(/\\s+/g,' ').slice(0,22);
 if(r.top<T-1||r.left<L-1||r.right>W-R+1||r.bottom>H-B+1)out.push(`${name} [top ${Math.round(r.top)} bottom ${Math.round(r.bottom)} / ${H}]`);}
return out.slice(0,6)}"""
bad=0
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch()
    for name,(w,h,d,m,sa) in S.items():
      kw=dict(viewport={"width":w,"height":h},device_scale_factor=d)
      if m: kw.update(is_mobile=True,has_touch=True,user_agent=IOS)
      ctx=br.new_context(**kw); pg=ctx.new_page(); cdp=ctx.new_cdp_session(pg)
      try: cdp.send("Emulation.setSafeAreaInsetsOverride",{"insets":{"top":sa[0],"right":sa[1],"bottom":sa[2],"left":sa[3]}}); emu=True
      except Exception as e: emu=False
      pg.goto(f"http://localhost:{port}/?k={code}"); pg.wait_for_function("()=>window.__CSS"); time.sleep(.8)
      pg.click("#cover .btn"); time.sleep(1.4)
      cut=pg.evaluate(CHECK, list(sa) if emu else [0,0,0,0]); bad+=bool(cut)
      pg.screenshot(path=str(OUT/(name.replace(' ','_')+".png")))
      print(f"[{'FAIL' if cut else 'PASS'}] {name} {w}x{h}" + ("" if emu else " (no notch sim)") + (f"  cut: {cut}" if cut else ""))
      ctx.close()
finally: srv.terminate()
print(f"\n{bad} screen size(s) with problems")
sys.exit(1 if bad else 0)
