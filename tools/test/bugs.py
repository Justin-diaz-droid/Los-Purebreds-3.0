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
    bugs=[]
    def bugapi(r):
        u=r.request.url; op=u.split('/api/bugs/')[1]
        if op=='list': return r.fulfill(body=J.dumps({'items':list(reversed(bugs))}),content_type='application/json')
        b=J.loads(r.request.post_data)
        if op=='add': bugs.append({'id':len(bugs)+1,'at':1,'name':b['name'] or 'Someone','title':b['title'],'body':b['body'],'info':b['info'],'status':'pending'})
        else:
            if b['pw']!='secret1': return r.fulfill(status=403,body=J.dumps({'error':'Wrong owner password.'}),content_type='application/json')
            x=[q for q in bugs if q['id']==b['id']][0]; x['status']={'accept':'accepted','deny':'denied','fixed':'fixed','reopen':'pending'}.get(b['act'],x['status'])
        r.fulfill(body='{"ok":true}',content_type='application/json')
    c.route('**/api/bugs/*',bugapi)
    c.route('**/api/yt/thumb*',lambda r:r.fulfill(status=404,body=''))
    c.add_init_script("localStorage.setItem('pb_admin','testownerkey')")
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
    g.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g.wait_for_timeout(6000)
    g.evaluate("document.getElementById('hmore-btn').click()"); g.wait_for_timeout(300)
    check('Bug reports is in the More menu',g.evaluate("!!document.querySelector('#hmore-menu #hdr-bug')"))
    g.evaluate("document.getElementById('hdr-bug').click()"); g.wait_for_timeout(600)
    check('panel opens',g.evaluate("document.getElementById('bg-modal').classList.contains('on')"))
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-head button')].find(b=>b.textContent==='Report a bug').click()")
    g.evaluate("()=>{const m=document.getElementById('bg-modal'); m.querySelector('input').value='Chat crashes'; m.querySelector('textarea').value='It crashes when I press send twice'}")
    g.evaluate("[...document.querySelectorAll('#bg-modal button')].find(b=>b.textContent==='Send report').click()"); g.wait_for_timeout(700)
    check('report shows up as waiting',g.evaluate("document.querySelector('#bg-modal .bg-card .bg-tag.pending')!==null") and g.evaluate("document.querySelector('#bg-modal .bg-card h4').textContent.includes('Chat crashes')"))
    check('owner sees Accept and Deny',g.evaluate("['Accept','Deny'].every(t=>[...document.querySelectorAll('#bg-modal .bg-acts button')].some(b=>b.textContent===t))"))
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-acts button')].find(b=>b.textContent==='Accept').click()"); g.wait_for_timeout(600)
    check('wrong/missing password is refused',bugs[0]['status']=='pending' and 'Wrong owner password' in g.evaluate("document.querySelector('#bg-modal .bg-err:not(:empty)').textContent"))
    g.evaluate("()=>{const p=document.querySelector('#bg-modal input[type=password]'); p.value='secret1'; p.dispatchEvent(new Event('input'))}")
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-acts button')].find(b=>b.textContent==='Accept').click()"); g.wait_for_timeout(700)
    check('accepted report stays open with a Copy button',bugs[0]['status']=='accepted' and g.evaluate("[...document.querySelectorAll('#bg-modal .bg-acts button')].some(b=>b.textContent==='Copy issue')") and g.evaluate("document.querySelectorAll('#bg-modal .bg-card:has(h4):not(.closed)').length")==1)
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-acts button')].find(b=>b.textContent==='Deny').click()"); g.wait_for_timeout(700)
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-chips button')].find(b=>b.textContent==='Open').click()"); g.wait_for_timeout(300)
    check('denied report is closed (hidden from Open)',bugs[0]['status']=='denied' and g.evaluate("document.querySelectorAll('#bg-modal .bg-card:has(h4)').length")==0)
    g.evaluate("[...document.querySelectorAll('#bg-modal .bg-chips button')].find(b=>b.textContent==='Closed').click()"); g.wait_for_timeout(300)
    check('Closed list shows it',g.evaluate("document.querySelectorAll('#bg-modal .bg-card.closed').length")==1)
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
