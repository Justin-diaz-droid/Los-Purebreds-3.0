# Touch drawing still works when the browser sends NO pointer events for touch (pretend: they are blocked before the board sees them).
exec(open(__file__.replace('touchfb.py','music.py'),encoding='utf-8').read().split('with sync_playwright() as p:')[0])
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    for block in (False,True):
        c=br.new_context(viewport={'width':820,'height':1180},has_touch=True,is_mobile=True); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
        if block: c.add_init_script("for(const t of ['pointerdown','pointermove','pointerup','pointercancel']) window.addEventListener(t,e=>{ if(e.pointerType==='touch'&&e.pointerId!==9911) e.stopImmediatePropagation() },true)")
        g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
        ev=g.evaluate; wait=g.wait_for_timeout
        ev("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); wait(6000)
        ev("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove()); setChannel('draw')"); wait(1200)
        cd=c.new_cdp_session(g)
        def touch(kind,pts): cd.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in pts]}); wait(40)
        n=lambda:ev("window.__pbBoardDebug()[0].strokes")
        r=ev("(()=>{const r=document.getElementById('dcv').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()"); x,y=r
        k=n(); touch('touchStart',[(0,x,y)]); wait(100)
        for d in range(1,6): touch('touchMove',[(0,x+d*20,y+d*8)])
        touch('touchEnd',[]); wait(400)
        check('one finger draws one line (pointer events %s)'%('blocked' if block else 'normal'),n()==k+1)
        k=n(); touch('touchStart',[(0,x,y)]); wait(100); touch('touchStart',[(0,x,y),(1,x+80,y)]); touch('touchMove',[(0,x-30,y),(1,x+110,y)]); touch('touchEnd',[]); wait(400)
        check('a second finger does not add a line or break the first (%s)'%('blocked' if block else 'normal'),n()==k+1)
        c.close()
    br.close()
check('no page errors '+str(errs[:3]),not errs)
sys.exit(1 if fails else 0)
