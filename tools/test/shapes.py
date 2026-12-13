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
    ev("document.getElementById('dsize') && (document.getElementById('dsize').value=14, document.getElementById('dsize').dispatchEvent(new Event('input')))")
    # --- shapes
    kinds=ev("[...document.querySelectorAll('#dshsel option')].map(o=>o.value)")
    check('there are many shapes',len(kinds)>=20)
    ev("document.getElementById('dshape').click()")
    ev("document.getElementById('dshfill').checked=true; document.getElementById('dshfill').dispatchEvent(new Event('change'))")
    bad=[]
    for k in kinds:
        ev("(k)=>{const s=document.getElementById('dshsel'); s.value=k; s.dispatchEvent(new Event('change'))}",k)
        k0=n(); drag(L+Wd*.3,T+Hd*.3,L+Wd*.6,T+Hd*.7); 
        if n()!=k0+1: bad.append(k+':count')
        cnt=ev("(()=>{const c=document.getElementById('dcv'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<250||d[i+1]<250||d[i+2]<250)n++;return n})()")
        if cnt<150: bad.append(k+':blank')
        ev("document.getElementById('dundo') && document.getElementById('dundo').click()"); wait(150)
    check('every shape draws something '+str(bad),not bad)
    ev("window.__pbBoardClear()"); wait(300)
    # --- shade
    ev("document.getElementById('dshade').click()")
    ev("(()=>{const c=document.getElementById('dcol')||document.querySelector('#dpal .dsw'); })()")
    k0=n(); drag(L+Wd*.2,T+Hd*.5,L+Wd*.5,T+Hd*.5,6)
    mid=px(L+Wd*.35,T+Hd*.5); edge=px(L+Wd*.35,T+Hd*.5+26)
    check('shade makes a soft mark (not solid, not blank)',n()==k0+1 and 20<mid[0]<250 and mid[0]<edge[0]+1)
    drag(L+Wd*.2,T+Hd*.5,L+Wd*.5,T+Hd*.5,6); drag(L+Wd*.5,T+Hd*.5,L+Wd*.2,T+Hd*.5,6)
    mid2=px(L+Wd*.35,T+Hd*.5)
    check('going over it again makes it darker',mid2[0]<mid[0]-10)
    ev("window.__pbBoardClear()"); wait(300)
    # --- blend: a hard edge between black and white gets softer
    ev("document.getElementById('dpen').click()"); ev("document.getElementById('dsize').value=60; document.getElementById('dsize').dispatchEvent(new Event('input'))")
    drag(L+Wd*.3,T+Hd*.3,L+Wd*.3,T+Hd*.7,6)
    edge=ev("(y=>{const c=document.getElementById('dcv'),d=c.getContext('2d').getImageData(0,Math.round(y*c.height),c.width,1).data;let last=-1;for(let x=0;x<c.width;x++)if(d[x*4]<128)last=x;return [last,c.width]})(.5)")
    ex=L+(edge[0]+1)/edge[1]*Wd          # screen x of the right edge of the black bar
    ps=Wd/edge[1]
    sharp=[px(ex-3*ps,T+Hd*.5)[0],px(ex+3*ps,T+Hd*.5)[0]]
    ev("document.getElementById('dblend').click()"); ev("document.getElementById('dsize').value=20; document.getElementById('dsize').dispatchEvent(new Event('input'))")
    k0=n(); drag(ex-40,T+Hd*.4,ex+40,T+Hd*.4,6); drag(ex+40,T+Hd*.45,ex-40,T+Hd*.45,6); drag(ex-40,T+Hd*.5,ex+40,T+Hd*.5,6); drag(ex+40,T+Hd*.55,ex-40,T+Hd*.55,6)
    soft=[px(ex-3*ps,T+Hd*.5)[0],px(ex+3*ps,T+Hd*.5)[0]]
    check('blend softens the edge between two areas %s -> %s'%(sharp,soft),n()==k0+4 and sharp[1]-sharp[0]>200 and soft[1]-soft[0]<sharp[1]-sharp[0]-40)
    # --- the picture is rebuilt the same way after a repaint
    before=ev("document.getElementById('dcv').toDataURL()"); ev("window.__pbBoardTime()"); after=ev("document.getElementById('dcv').toDataURL()")
    check('replaying the strokes gives the same picture',before==after)
    g2=c.new_page(); g2.on('pageerror',lambda e:errs.append(str(e))); g2.goto('http://localhost/'); g2.wait_for_timeout(1500)
    g2.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Bob'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g2.wait_for_timeout(6000)
    g2.evaluate("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())"); g2.evaluate("setChannel('draw')"); g2.wait_for_timeout(1500)
    g.bring_to_front()
    for tl in ('dshade','dblend','dshape'):
        ev("document.getElementById('%s').click()"%tl)
        if tl=='dshape': ev("(()=>{const s=document.getElementById('dshsel'); s.value='heart'; s.dispatchEvent(new Event('change'))})()")
        drag(L+Wd*.3,T+Hd*.3,L+Wd*.6,T+Hd*.6)
        if tl=='dshade': ev("document.getElementById('dpen').click()"); drag(L+Wd*.3,T+Hd*.8,L+Wd*.6,T+Hd*.8)
    g2.wait_for_timeout(1500)
    a=ev("document.getElementById('dcv').toDataURL()"); b=g2.evaluate("document.getElementById('dcv').toDataURL()")
    st1=ev("window.__pbBoardDebug()[0].strokes"); st2=g2.evaluate("window.__pbBoardDebug()[0].strokes")
    check('other person gets the shade, blend and shape strokes (%s/%s)'%(st1,st2),st1==st2 and st1>=4)
    ev("window.__pbBoardTime()"); g2.evaluate("window.__pbBoardTime()")
    a2=ev("document.getElementById('dcv').toDataURL()"); b2=g2.evaluate("document.getElementById('dcv').toDataURL()")
    diff=lambda x,y:g.evaluate("async([x,y])=>{const L=u=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=u});const [p,q]=await Promise.all([L(x),L(y)]);const c=document.createElement('canvas');c.width=p.width;c.height=p.height;const t=c.getContext('2d');t.drawImage(p,0,0);const A=t.getImageData(0,0,c.width,c.height).data;t.clearRect(0,0,c.width,c.height);t.drawImage(q,0,0);const B=t.getImageData(0,0,c.width,c.height).data;let n=0,m=0;for(let i=0;i<A.length;i+=4){const d=Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2]);if(d>12)n++;if(d>m)m=d}return [n,m]}",[x,y])
    print('   live-vs-peer diff',diff(a,b),' after replay on both',diff(a2,b2))
    check('after both replay, the picture is identical',a2==b2)
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
