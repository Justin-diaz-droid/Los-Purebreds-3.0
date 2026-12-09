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


import json as J
fails=[]; errs=[]; calls=[]
def check(name,ok):
    print(('PASS ' if ok else 'FAIL ')+name)
    if not ok: fails.append(name)
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    c=br.new_context(viewport={'width':1200,'height':800}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
    def music(r):
        calls.append(r.request.url.split('/api/yt/')[1])
        items=[{'id':'dQw4w9WgXcQ','title':'Song One','author':'Artist A','len':200,'views':1000,'ch':'UC'+'a'*22},{'id':'9bZkp7q19f0','title':'Song Two','author':'Artist B','len':180,'views':500,'ch':'UC'+'b'*22}]
        r.fulfill(body=J.dumps({'items':items}),content_type='application/json')
    c.route('**/api/yt/music*',music)
    lyr=[]
    def lyrics(r):
        lyr.append(r.request.url)
        r.fulfill(body=J.dumps({'synced':[[0,'First line'],[10,'Second line'],[20,''],[30,'Third line'],[40,'Fourth line']],'plain':'x'}),content_type='application/json')
    c.route('**/api/yt/lyrics*',lyrics)
    c.route('**/api/yt/thumb*',lambda r:r.fulfill(status=404,body=''))
    c.add_init_script("localStorage.setItem('pb_admin','testownerkey')")
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
    g.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g.wait_for_timeout(6000)
    g.evaluate("setChannel('games')"); g.wait_for_timeout(500)
    g.evaluate("document.querySelector('#games .gm-sub[data-sub=utube]').click()"); g.wait_for_timeout(1500)
    tabs=g.evaluate("[...document.querySelectorAll('#utview .pt-tabs > .ut-btn')].map(b=>b.textContent)")
    print('   tabs:',tabs)
    check('PureTube has a PureTube Music tab',any('PureTube Music' in x for x in tabs))
    g.evaluate("document.querySelector('#utview .pt-tabs > .ut-btn[data-k=music]').click()"); g.wait_for_timeout(1500)
    n=g.evaluate("document.querySelectorAll('#ut-grid .ut-card').length")
    check('Music tab shows song mixes and albums (2 cards each)',n==4 and g.evaluate("document.querySelectorAll('#ut-grid .pt-mixes .ut-card').length===2 && document.querySelectorAll('#ut-grid .pt-albums .ut-card').length===2"))
    check('first load asks for the music chart',calls and calls[0]=='music')
    check('mood chips and a song search box are there',g.evaluate("document.querySelectorAll('#utview .pt-bar .pt-chips .ut-btn').length>=10 && !!document.querySelector('#utview .pt-msearch input')"))
    g.evaluate("[...document.querySelectorAll('#utview .pt-bar .pt-chips .ut-btn')].find(b=>b.textContent==='Relax').click()"); g.wait_for_timeout(1000)
    check('a mood chip searches music for that mood',calls[-1]=='music?q=relaxing%20music')
    g.evaluate("()=>{const i=document.querySelector('#utview .pt-msearch input'); i.value='taylor swift'; i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))}"); g.wait_for_timeout(1000)
    check('typing a song search calls the music route',calls[-1]=='music?q=taylor%20swift')
    check('heading names the search',g.evaluate("document.getElementById('ut-ht').textContent").startswith('Music results'))
    g.evaluate("document.querySelector('#ut-grid .ut-card').click()"); g.wait_for_timeout(1500)
    g.evaluate("window.__T=0; window.__seeks=[]; const P=window.__pt; P.ctl.get=()=>({t:window.__T,len:200,playing:true,muted:false}); P.ctl.seek=t=>window.__seeks.push(t); P.ctl.play=()=>{}")
    g.evaluate("[...document.querySelectorAll('#utview .pt-mside .pt-tabs button, #utview .pt-mtabs button')].find(b=>b.textContent==='LYRICS').click()"); g.wait_for_timeout(1200)
    check('asks for timed lyrics with title and artist',len(lyr)==1 and 'title=Song%20One' in lyr[0] and 'artist=Artist%20A' in lyr[0])
    n=g.evaluate("document.querySelectorAll('#utview .pt-ll').length")
    check('every lyric line is shown',n==5)
    now=lambda:g.evaluate("[...document.querySelectorAll('#utview .pt-ll')].findIndex(x=>x.classList.contains('now'))")
    check('first line is highlighted at 0s',now()==0)
    g.evaluate("window.__T=31"); g.wait_for_timeout(700)
    check('highlight follows the song',now()==3)
    g.evaluate("window.__T=12"); g.wait_for_timeout(700)
    check('highlight can go back',now()==1)
    check('current line is scrolled toward the middle',g.evaluate("(()=>{const b=document.querySelector('#utview .pt-lyr'),c=document.querySelector('#utview .pt-ll.now'); return Math.abs((c.offsetTop+c.offsetHeight/2)-(b.scrollTop+b.clientHeight/2))<60})()"))
    g.evaluate("document.querySelectorAll('#utview .pt-ll')[4].click()"); g.wait_for_timeout(300)
    check('clicking a line jumps the song there',g.evaluate("window.__seeks.at(-1)")==40)
    g.evaluate("[...document.querySelectorAll('#utview .pt-lyrbar button')].find(b=>b.textContent.includes('+0.5')).click()"); g.wait_for_timeout(200)
    g.evaluate("window.__T=39.6"); g.wait_for_timeout(700)
    check('timing nudge shifts the highlight',now()==4)
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
