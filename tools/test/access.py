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

fails=[]; errs=[]
def check(name,ok):
    print(('PASS ' if ok else 'FAIL ')+name)
    if not ok: fails.append(name)
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    def open_page(name,owner=False):
        c=br.new_context(viewport={'width':1200,'height':800}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
        c.add_init_script("(()=>{const o=WebSocket.prototype.close;WebSocket.prototype.close=function(a,b){return o.call(this,a||1000,b||'x')}})()")
        if owner: c.add_init_script("localStorage.setItem('pb_admin','testownerkey')")
        g=c.new_page(); g.on('pageerror',lambda e:errs.append(name+': '+str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500); return g
    def go(g,name,pw,msg=''):
        g.evaluate("""([n,pw,m])=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name',n); v('g-pw',pw); v('g-msg',m); document.getElementById('g-go').click()}""",[name,pw,msg])
    inside=lambda g:g.evaluate("document.getElementById('gate').style.display==='none'")
    waiting=lambda g:g.evaluate("!document.getElementById('g-wait').hidden")
    gerr=lambda g:g.evaluate("document.getElementById('gerr').textContent")
    reqs=lambda g:g.evaluate("[...document.querySelectorAll('#amb .acc-req')].map(e=>e.innerText.replace(/\\s+/g,' '))")
    A=open_page('Alice',owner=True); go(A,'Alice','ownerpass1'); A.wait_for_timeout(6000)
    check('owner (host) gets in',inside(A))
    # 1) a brand new name asks for access, with a message
    B=open_page('Bob'); go(B,'Bob','bobpass1','hi, it is Bob from class'); B.wait_for_timeout(7000)
    check('new member is not let in',not inside(B))
    check('new member sees the "Request sent" waiting card',waiting(B))
    r=reqs(A); print('   owner sees:',r)
    check('owner sees the request with the message',len(r)==1 and 'Bob' in r[0] and 'hi, it is Bob from class' in r[0] and 'Requested access' in r[0])
    # 2) owner presses Approve, Bob is let in by himself
    A.evaluate("document.querySelector('#amb .acc-req button.ok').click()"); B.wait_for_timeout(16000)
    check('approved member is let in automatically',inside(B))
    check('request list is empty afterwards',reqs(A)==[])
    # 3) invited names need no approval
    A.evaluate("()=>{const i=document.querySelector('#amb .acc-inv input'); i.value='Carol, Eve'; document.querySelector('#amb .acc-inv button').click()}"); A.wait_for_timeout(1500)
    chips=A.evaluate("[...document.querySelectorAll('#amb .acc-chip')].map(e=>e.innerText.replace('✕','').trim())")
    check('invited names are listed',chips==['Carol','Eve'])
    C=open_page('Carol'); go(C,'Carol','carolpass1'); C.wait_for_timeout(7000)
    check('invited member gets straight in (no request)',inside(C) and reqs(A)==[])
    check('the invite is used up',A.evaluate("[...document.querySelectorAll('#amb .acc-chip')].map(e=>e.innerText.replace('✕','').trim())")==['Eve'])
    # 4) decline: the person is told and stops asking
    D=open_page('Dave'); go(D,'Dave','davepass1'); D.wait_for_timeout(7000)
    check('another request shows up',len(reqs(A))==1 and waiting(D))
    A.evaluate("[...document.querySelectorAll('#amb .acc-req button')].find(b=>b.textContent==='Decline').click()"); D.wait_for_timeout(15000)
    check('declined person is told and the waiting card goes away',(not waiting(D)) and 'declined' in gerr(D).lower() and not inside(D))
    # 5) a stranger cannot get in by guessing: wrong password for an existing account
    B2=open_page('Bob2'); go(B2,'Bob','wrongpass1'); B2.wait_for_timeout(7000)
    check('wrong password for an existing name is refused',not inside(B2) and 'password' in gerr(B2).lower())
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
