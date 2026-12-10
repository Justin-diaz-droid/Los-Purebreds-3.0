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
    b0=box(); cx,cy=b0[0]+b0[2]*.3,b0[1]+b0[3]*.4
    g.mouse.move(cx,cy)
    for i in range(2): g.mouse.wheel(0,-100); wait(80)
    before=spot(cx,cy)          # from here the board is wider than the pane, so it no longer has to stay centred
    for i in range(2): g.mouse.wheel(0,-100); wait(80)
    b1=box(); after=spot(cx,cy)
    check('mouse wheel zooms the drawing',b1[2]>b0[2]*1.8)
    check('the point under the mouse stays put',abs(before[0]-after[0])<3 and abs(before[1]-after[1])<3)
    check('reset button appears',g.is_visible('#dzoom'))
    k=n(); g.mouse.move(700,500); g.mouse.down(); g.mouse.move(760,520,steps=6); g.mouse.up(); wait()
    want=spot(700,500)
    got=ev("(([x,y])=>{const c=document.getElementById('dcv');return Array.from(c.getContext('2d').getImageData(Math.round(x),Math.round(y),1,1).data)})",want)
    check('drawing while zoomed lands under the pointer',n()==k+1 and got[0]<80)
    k=n(); p=box(); g.mouse.move(700,500); g.mouse.down(button='middle'); g.mouse.move(790,560,steps=5); g.mouse.up(button='middle'); wait(200)
    check('middle-drag moves around without drawing',n()==k and (box()[0]!=p[0] or box()[1]!=p[1]))
    shot=lambda name: g.screenshot(path=str(SHOT/(name+'.png'))) if SHOT else None
    shot('draw-zoomed')
    g.click('#dzoom'); wait(200); check('reset returns to the whole board',abs(box()[2]-b0[2])<1 and not g.is_visible('#dzoom'))
    g.mouse.move(cx,cy)
    g.mouse.wheel(0,500); wait(200); check('cannot zoom out smaller than the board',abs(box()[2]-b0[2])<1)
    cd=c.new_cdp_session(g)
    def touch(kind,pts): cd.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in pts]}); wait(40)
    def pinch():
        touch('touchStart',[(0,600,450)]); touch('touchStart',[(0,600,450),(1,700,450)])
        for d in range(1,9): touch('touchMove',[(0,600-d*12,450),(1,700+d*12,450)])
        touch('touchEnd',[(1,796,450)]); touch('touchMove',[(1,780,480)]); touch('touchEnd',[]); wait(400)
    def zreset():
        if g.is_visible('#dzoom'): g.click('#dzoom'); wait(200)
    k=n(); pinch()
    check('pinch zooms the drawing',box()[2]>b0[2]*2)
    check('pinching leaves no stray lines, even with one finger left',n()==k)
    zreset(); ev("document.getElementById('dfill').click()"); k=n(); pinch()
    check('pinching with the fill tool does not fill',n()==k and box()[2]>b0[2]*2)
    touch('touchStart',[(0,650,450)]); touch('touchEnd',[]); wait(500); check('a single tap still fills',n()==k+1)
    ev("document.getElementById('dpen').click()"); k=n()
    touch('touchStart',[(0,600,450)]); touch('touchMove',[(0,640,470)]); touch('touchMove',[(0,680,490)]); touch('touchEnd',[]); wait(400)
    check('one finger still draws',n()==k+1)
    zreset(); k=n(); w0=box()[2]
    touch('touchStart',[(0,300,600)]); wait(800)                                   # a hand resting on the board
    touch('touchStart',[(0,300,600),(1,600,450)])
    for d in range(1,6): touch('touchMove',[(0,300,600),(1,600+d*20,450+d*8)])
    touch('touchEnd',[(0,300,600)]); touch('touchEnd',[]); wait(400)
    check('you can draw while a hand rests on the board',n()==k+1 and abs(box()[2]-w0)<1)
    k=n(); pts=lambda:ev("window.__pbBoardDebug()[0].points"); p0=pts()
    touch('touchStart',[(0,500,420)])
    for d in range(1,6): touch('touchMove',[(0,500+d*15,420)])
    wait(700); touch('touchStart',[(0,575,420),(1,300,600)])
    for d in range(1,6): touch('touchMove',[(0,575+d*15,420),(1,300,600)])
    touch('touchEnd',[(1,300,600)]); touch('touchEnd',[]); wait(400)
    check('a palm landing mid-line does not stop or zoom it',n()==k+1 and pts()-p0>=9 and abs(box()[2]-w0)<1)
    zreset(); pinch(); pinch(); k=n(); ev("document.getElementById('dpen').click()")
    touch('touchStart',[(0,500,420)]); touch('touchMove',[(0,540,440)]); touch('touchMove',[(0,580,460)]); touch('touchEnd',[]); wait(400)
    check('drawing still works after pinching in twice',n()==k+1)
    touch('touchStart',[(0,500,420)]); touch('touchMove',[(0,520,430)]); touch('touchStart',[(0,520,430),(1,600,430)]); touch('touchMove',[(0,500,430),(1,640,430)]); touch('touchEnd',[(1,640,430)]); wait(100); touch('touchEnd',[]); wait(300)
    k=n(); touch('touchStart',[(0,450,400)]); touch('touchMove',[(0,500,420)]); touch('touchMove',[(0,560,440)]); touch('touchEnd',[]); wait(400)
    check('drawing works right after a pinch that ended with one finger',n()==k+1)
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
