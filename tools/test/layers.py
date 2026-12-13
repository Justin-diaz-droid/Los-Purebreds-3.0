import json,sys,time,hashlib,itertools
from playwright.sync_api import sync_playwright
from playwright._impl._network import WebSocketRoute as W
for nm in ("_channel_close_page","_channel_close_server"):
    if hasattr(W,nm): setattr(W,nm,(lambda o:lambda self,e:o(self,{"code":None,"reason":None,**e}))(getattr(W,nm)))
import re,pathlib,shutil
ROOT=pathlib.Path(__file__).resolve().parents[2]
HTML=(ROOT/'public/index.html').read_text(encoding='utf-8')
# test only: swap the owner key for a dummy one, so owner actions can be exercised without the real one
HTML,N=re.subn(r'ADMIN_KEY="[0-9a-f]+"','ADMIN_KEY="testownerkey"',HTML)
assert N==1,N
rooms={}; ids=itertools.count()
def relay(ws):
    room=rooms.setdefault(ws.url.split('room=')[1],[])
    me={'ws':ws,'cid':'c%d'%next(ids),'host':not any(x['host'] for x in room)}
    host=next((x for x in room if x['host']),None); room.append(me)
    def msg(m):
        if m=='ping': return
        if me not in room: return
        if not me['host']:
            h=next((x for x in room if x['host']),None)
            if h: h['ws'].send('d'+me['cid']+'\n'+m)
        elif m[0]=='d':
            cid,p=m[1:].split('\n',1)
            for x in room:
                if x['cid']==cid: x['ws'].send('d'+p)
    def gone(*a):
        if me not in room: return
        room.remove(me)
        if me['host']:
            for x in list(room): room.remove(x); x['ws'].close(code=1012)
        else:
            h=next((x for x in room if x['host']),None)
            if h: h['ws'].send('x'+me['cid'])
    me['gone']=gone; ws.on_message(msg); ws.on_close(gone)
    ws.send('c'+json.dumps({'k':'hello','cid':me['cid'],'host':me['host']},separators=(',',':')))
    if host: host['ws'].send('o'+me['cid'])
# Linux tab: a pretend emulator and disc (the real ones need the internet, so real booting is NOT tested here)
FAKE_ISO=b'pretend disc'
VM,N=re.subn(r'sha: "[0-9a-f]+"','sha: "%s"'%hashlib.sha256(FAKE_ISO).hexdigest(),(ROOT/'public/vm/index.html').read_text(encoding='utf-8'))
assert N==1,N
FAKE_V86='''window.V86=class{constructor(o){window.vmOpts=o;this.l={};this.typed="";this.keys="";this.f={};window.fake=this;this.fs9p={read_dir:()=>Object.keys(this.f)};
setTimeout(()=>{this.l["emulator-started"]();this.out("ISOLINUX 6.04\\r\\nboot: ")},100)}
out(s){for(const c of s)this.l["serial0-output-byte"](c.charCodeAt(0))}
add_listener(n,f){this.l[n]=f} keyboard_send_text(t){this.keys+=t;setTimeout(()=>this.out("\\r\\n\\x1b[1;32mlocalhost login: "),50)}
serial0_send(t){this.typed+=t;if(t==="root\\n")setTimeout(()=>this.out("root\\r\\nlocalhost:~# "),50)}
async save_state(){return new ArrayBuffer(2097152)} async destroy(){} restart(){} lock_mouse(){}
async create_file(n,d){this.f[n.slice(1)]=d} async read_file(n){return this.f[n.slice(1)]}}'''
def serve(r):
    u=r.request.url
    if u.split('?')[0].rstrip('/')=='http://localhost': r.fulfill(body=HTML,content_type='text/html')
    elif u.split('?')[0].endswith('/vm/'): r.fulfill(body=VM,content_type='text/html')
    elif u.endswith('/api/vm/libv86.js'): r.fulfill(body=FAKE_V86,content_type='application/javascript')
    elif u.endswith('/api/vm/alpine.iso'): r.fulfill(body=FAKE_ISO,content_type='application/octet-stream')
    elif 'peerjs' in u: r.fulfill(body='window.Peer=function(){return {id:"",open:false,connections:{},on(){},destroy(){},call(){}}}',content_type='application/javascript')
    elif '/db/' in u: r.fulfill(body='null',content_type='application/json')
    else: r.fulfill(status=404,body='')


import base64, json as J
fails=[]; errs=[]
def check(name,ok):
    print(('PASS ' if ok else 'FAIL ')+name)
    if not ok: fails.append(name)
vids=['aaaaaaaaaa%s'%c for c in 'abcdefgh']
ITEMS=[{'id':i,'title':'Test video %d'%n,'author':'Channel %d'%(n%3),'len':45 if n>5 else 200+n,'views':1000*(n+1),'ch':'UC'+'a'*22} for n,i in enumerate(vids)]
# a pretend embedded player: reports that it is playing, and says "ended" when the test asks
PLAYER="""<body style="background:#246;margin:0"><script>let t=0;addEventListener('message',e=>{if(String(e.data).includes('listening')){setInterval(()=>parent.postMessage(JSON.stringify({info:{playerState:1,currentTime:++t,duration:200}}),'*'),200)}
if(e.data==='end')parent.postMessage(JSON.stringify({info:{playerState:0}}),'*')})</script>"""
def api(r):
    op=r.request.url.split('/api/yt/')[1]
    if op.startswith('thumb') or op.startswith('stream'): return r.fulfill(status=404,body='')
    if op.startswith('video'): body={'description':'words from the uploader','title':'','author':'','len':200,'streams':[],'related':[]}
    elif op.startswith('chpics'): body={'pics':{}}
    elif op.startswith('channel'): body={'items':[dict(x,author='Channel 0') for x in ITEMS]}
    else: body={'items':ITEMS}
    r.fulfill(body=J.dumps(body),content_type='application/json')
SHOT=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else None
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    c=br.new_context(viewport={'width':1440,'height':860},has_touch=True); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
    c.route('**/api/yt/**',api)
    gs={'in':False}
    def google(r):
        op=r.request.url.split('/api/google/')[1]
        body={'status':{'ready':True,'signedIn':gs['in'],'name':'Test Person'},'start':{'code':'ABCD-EFGH','url':'https://www.google.com/device','ticket':'t','interval':5,'expires':600},
              'poll':{'signedIn':True,'name':'Test Person'},'signout':{'ok':True},
              'import':{'subs':[{'id':'UC'+'g'*22,'n':'From Google'}],'liked':[{'id':'googlelike1','title':'Liked on YouTube','author':'From Google','len':100,'views':1,'ch':'UC'+'g'*22}],'missed':[]}}[op]
        if op=='poll': gs['in']=True
        if op=='signout': gs['in']=False
        r.fulfill(body=J.dumps(body),content_type='application/json')
    c.route('**/api/google/**',google)
    c.route('https://i.ytimg.com/**',lambda r:r.fulfill(body=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),content_type='image/png'))
    c.route('https://www.youtube-nocookie.com/**',lambda r:r.fulfill(body=PLAYER,content_type='text/html'))
    c.add_init_script("if(location.hostname==='localhost') localStorage.setItem('pb_admin','testownerkey')")
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
    g.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g.wait_for_timeout(6000)
    ev=g.evaluate
    def wait(ms=500): g.wait_for_timeout(ms)
    ev("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())")
    ev("setChannel('draw')"); wait(1200)
    box=lambda:ev("(()=>{const r=document.getElementById('dstage').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
    n=lambda:ev("window.__pbBoardDebug()[0].strokes")
    spot=lambda x,y:ev("([x,y])=>{const c=document.getElementById('dcv'),r=c.getBoundingClientRect();return [(x-r.left)*c.width/r.width,(y-r.top)*c.height/r.height]}",[x,y])
    px=lambda x,y:ev("(([x,y])=>{const c=document.getElementById('dcv');return Array.from(c.getContext('2d').getImageData(Math.round(x),Math.round(y),1,1).data)})",spot(x,y))
    def drag(x1,y1,x2,y2,steps=8):
        g.mouse.move(x1,y1); g.mouse.down(); g.mouse.move(x2,y2,steps=steps); g.mouse.up(); wait(250)
    b0=box(); L,T,Wd,Hd=b0
    g.on('dialog',lambda d:d.accept())
    def px(fx,fy): return ev("(([fx,fy])=>{const c=document.getElementById('dcv');return Array.from(c.getContext('2d').getImageData(Math.round(fx*c.width),Math.round(fy*c.height),1,1).data)})",[fx,fy])
    dark=lambda p:p[0]<80 and p[1]<80 and p[2]<80
    white=lambda p:p[0]>240 and p[1]>240 and p[2]>240
    def at(fx,fy): return (L+Wd*fx,T+Hd*fy)
    def line(fy,x1=.2,x2=.5): drag(*at(x1,fy),*at(x2,fy),steps=6)
    def lay(): return ev("window.__pbBoardDebug()[0].layers")
    def rows(): return ev("[...document.querySelectorAll('#dlayers .dly')].map(r=>r.querySelector('.dly-n').textContent)")
    def newlayer(name):
        g.click('#dlnew'); wait(150); g.keyboard.press('Control+a'); g.keyboard.type(name); g.keyboard.press('Enter'); wait(250)
    ev("document.getElementById('dsize').value=20; document.getElementById('dsize').dispatchEvent(new Event('input'))")
    check('starts with just the Background layer',rows()==['Background'])
    # --- eraser only rubs out the layer it is on
    line(.3)                                    # on Background
    newlayer('Sketch'); check('new layer is listed on top and active',rows()[0].startswith('Sketch (you)') and ev("document.querySelector('#dlayers .dly.on .dly-n').textContent").startswith('Sketch'))
    line(.5)                                    # on Sketch
    ev("document.getElementById('der').click()")
    g.mouse.move(*at(.35,.3)); g.mouse.down(); g.mouse.move(*at(.35,.5),steps=10); g.mouse.up(); wait(300)
    check('eraser on Sketch erased the Sketch line',white(px(.35,.5)))
    check('eraser did not touch the Background line',dark(px(.35,.3)))
    # --- background layer erasing works too and reveals the paper
    ev("document.querySelector('#dlayers .dly:last-child').click()"); wait(150)
    g.mouse.move(*at(.3,.25)); g.mouse.down(); g.mouse.move(*at(.3,.35),steps=8); g.mouse.up(); wait(300)
    check('eraser on Background rubs out Background',white(px(.3,.3)))
    # --- paper: dark shows through where nothing is drawn, and a see-through erase is not white
    g.click('#dbgs button[data-bg=dark]'); wait(200)
    p=px(.8,.8); check('dark paper shows %s'%p,p[0]<60)
    check('erased spot shows the dark paper',px(.3,.3)[0]<60)
    g.click('#dbgs button[data-bg=grid]'); wait(150); g.click('#dbgs button[data-bg=white]'); wait(150)
    # --- hide and lock
    ev("document.getElementById('dpen').click()")
    ev("document.querySelector('#dlayers .dly:first-child').click()"); wait(100)
    line(.7); check('drew on Sketch at .7',dark(px(.35,.7)))
    ev("document.querySelector('#dlayers .dly:first-child .dly-eye').click()"); wait(200)
    check('hiding Sketch hides its drawing',white(px(.35,.7)))
    k0=n(); line(.8); check('cannot draw on a hidden layer',n()==k0)
    ev("document.querySelector('#dlayers .dly:first-child .dly-eye').click()"); wait(200)
    check('showing it brings it back',dark(px(.35,.7)))
    ev("document.querySelector('#dlayers .dly:first-child .dly-lk').click()"); wait(200)
    k0=n(); line(.85); check('cannot draw on a locked layer',n()==k0 and lay()[0]['k']==1)
    ev("document.querySelector('#dlayers .dly:first-child .dly-lk').click()"); wait(200)
    # --- order: moving a layer down puts the other one on top
    ev("document.querySelector('#dlayers .dly:last-child').click()"); wait(100)
    ev("document.getElementById('dsize').value=30; document.getElementById('dsize').dispatchEvent(new Event('input'))")
    ev("document.getElementById('dcolor').value='#ff0000'; document.getElementById('dcolor').dispatchEvent(new Event('input'))")
    drag(*at(.6,.2),*at(.6,.4),steps=6)          # red bar on Background...
    ev("document.querySelector('#dlayers .dly:first-child').click()"); wait(100)
    ev("document.getElementById('dcolor').value='#0000ff'; document.getElementById('dcolor').dispatchEvent(new Event('input'))")
    drag(*at(.55,.3),*at(.65,.3),steps=6)        # ...blue bar on Sketch, crossing it
    p=px(.6,.3); check('upper layer paints over lower (blue) %s'%p,p[2]>200 and p[0]<60)
    newlayer('Two'); check('a new layer goes on top',rows()[0].startswith('Two'))
    g.click('#dldn'); wait(300)
    check('move down puts it under Sketch, Background stays at the bottom',rows()[0].startswith('Sketch') and rows()[1].startswith('Two') and rows()[-1]=='Background')
    g.click('#dlup'); wait(300); check('move up puts it back on top',rows()[0].startswith('Two'))
    g.click('#dldel'); wait(300); check('delete removes the layer',[r.split(' ')[0] for r in rows()]==['Sketch','Background'])
    # --- bucket fill stays on its own layer and respects lines of lower layers
    ev("window.__pbBoardClear()"); wait(300)
    ev("document.getElementById('dcolor').value='#111111'; document.getElementById('dcolor').dispatchEvent(new Event('input'))")
    ev("document.getElementById('dsize').value=8; document.getElementById('dsize').dispatchEvent(new Event('input'))")
    ev("document.getElementById('dshape').click()"); ev("(()=>{const s=document.getElementById('dshsel'); s.value='rect'; s.dispatchEvent(new Event('change'))})()")
    ev("document.querySelector('#dlayers .dly:last-child').click()"); wait(100)
    drag(*at(.2,.2),*at(.5,.6))
    ev("document.querySelector('#dlayers .dly:first-child').click()"); wait(100)
    ev("document.getElementById('dcolor').value='#00aa00'; document.getElementById('dcolor').dispatchEvent(new Event('input'))")
    ev("document.getElementById('dfill').click()"); k0=n(); g.mouse.click(*at(.35,.4)); wait(300)
    check('fill on an upper layer stops at the lines of the Background layer',n()==k0+1 and px(.35,.4)[1]>140 and px(.7,.4)[0]>240)
    ev("document.querySelector('#dlayers .dly:first-child .dly-eye').click()"); wait(200)
    check('hiding that layer removes the fill but keeps the box',white(px(.35,.4)) and dark(px(.2,.4)))
    ev("document.querySelector('#dlayers .dly:first-child .dly-eye').click()"); wait(200)
    # --- undo is per stroke, layer survives
    ev("document.getElementById('dundo').click()"); wait(250)
    check('undo removes the fill',white(px(.35,.4)))
    # --- selecting a shape and restyling it
    ev("document.getElementById('dselect').click()"); g.mouse.click(*at(.2,.4)); wait(250)
    check('select tool picks the box and shows Fill / Stroke / Radius',ev("['fill','stroke','radius','width'].every(f=>!document.querySelector('.dopt[data-f='+f+']').hidden)"))
    ev("document.getElementById('dshfill').click()"); wait(300)
    p=px(.35,.4); check('Fill switches the selected shape to filled %s'%p,not white(p))
    ev("document.getElementById('ddash').click()"); wait(300)
    ev("document.getElementById('dundo').click()"); ev("document.getElementById('dundo').click()"); wait(300)
    check('undo takes the restyles back',white(px(.35,.4)))
    # --- a second person sees layers, strokes, locks and deletions
    g2=c.new_page(); g2.on('pageerror',lambda e:errs.append(str(e))); g2.on('dialog',lambda d:d.accept()); g2.goto('http://localhost/'); g2.wait_for_timeout(1500)
    g2.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Bob'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g2.wait_for_timeout(6000)
    g2.evaluate("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())"); g2.evaluate("setChannel('draw')"); g2.wait_for_timeout(2500)
    g.bring_to_front()
    check('Bob got the layer list',g2.evaluate("[...document.querySelectorAll('#dlayers .dly .dly-n')].map(e=>e.textContent)")[0].startswith('Sketch (Alice)'))
    ev("document.getElementById('dpen').click()"); drag(*at(.8,.2),*at(.9,.2),steps=5); g2.wait_for_timeout(800)
    both=lambda:(ev("window.__pbBoardDebug()[0].layers"),g2.evaluate("window.__pbBoardDebug()[0].layers"))
    a,b=both(); check('same strokes on the same layers for both %s | %s'%(a,b),a==b and a[0]['strokes']>=1)
    g.bring_to_front(); ev("document.querySelector('#dlayers .dly:first-child .dly-lk').click()"); g2.wait_for_timeout(800)
    check('lock reaches Bob',g2.evaluate("window.__pbBoardDebug()[0].layers[0].k")==1)
    g2.bring_to_front(); k0=g2.evaluate("window.__pbBoardDebug()[0].strokes")
    g2.click('#dlayers .dly:first-child'); g2.wait_for_timeout(200)
    check('Bob cannot rename or delete or unlock Alice\'s layer',g2.evaluate("document.querySelector('#dlayers .dly:first-child .dly-lk').disabled && document.getElementById('dldel').disabled"))
    g.bring_to_front(); ev("document.querySelector('#dlayers .dly:first-child .dly-lk').click()"); wait(300)
    ev("document.querySelector('#dlayers .dly:first-child').click()"); wait(100)
    ev("document.getElementById('dldel').click()"); g2.wait_for_timeout(1000)
    check('deleting a layer removes it and its drawings for both',len(lay())==0 and len(g2.evaluate("window.__pbBoardDebug()[0].layers"))==0 and n()==g2.evaluate("window.__pbBoardDebug()[0].strokes"))
    # --- layers and what is on them survive a reload
    newlayer('Keeper'); line(.9,.1,.3); wait(900)
    before=ev("window.__pbBoardDebug()[0].layers")
    g.reload(); g.wait_for_timeout(1500)
    g.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g.wait_for_timeout(6000)
    ev("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())"); ev("setChannel('draw')"); wait(1500)
    after=ev("window.__pbBoardDebug()[0].layers")
    check('layers are still there after a reload %s -> %s'%(before,after),[x['n'] for x in after]==['Keeper'] and after[0]['strokes']==before[0]['strokes'])
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    g.screenshot(path='tools/test/last-layers.png')
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
