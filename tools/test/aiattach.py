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
    posts=[]
    def aiapi(r):
        if r.request.method=='GET': return r.fulfill(body=J.dumps({'ok':True,'models':[{'id':'fast','label':'Fast · Llama 3.1 8B'},{'id':'llama4','label':'Llama 4 Scout','vision':True}]}),content_type='application/json')
        posts.append(J.loads(r.request.post_data)); r.fulfill(body='data: {"response":"It is a test."}\n\ndata: [DONE]\n\n',content_type='text/event-stream')
    c.route('**/api/ai',aiapi)
    c.route('**/api/yt/thumb*',lambda r:r.fulfill(status=404,body=''))
    c.add_init_script("localStorage.setItem('pb_admin','testownerkey')")
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
    g.evaluate("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); document.getElementById('g-go').click()}"""); g.wait_for_timeout(6000)
    import base64,zlib,struct,os
    def png():
        raw=b''.join(b'\x00'+b'\xff\x00\x00'*40 for _ in range(30))
        ch=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
        return b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',40,30,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw))+ch(b'IEND',b'')
    open('/tmp/pic.png','wb').write(png()); open('/tmp/notes.txt','w').write('The secret word is pineapple.\n'); open('/tmp/doc.pdf','wb').write(b'%PDF-1.4 x')
    g.evaluate("setChannel('games')"); g.wait_for_timeout(500)
    g.evaluate("document.querySelector('#games .gm-sub[data-sub=ai]').click()"); g.wait_for_timeout(1200)
    g.set_input_files('#ai-file',['/tmp/pic.png','/tmp/notes.txt','/tmp/doc.pdf']); g.wait_for_timeout(1200)
    chips=g.evaluate("[...document.querySelectorAll('#ai-atts .pb-att')].map(x=>x.className+'|'+x.textContent)")
    print('   chips:',chips)
    check('photo and text file are attached',g.evaluate("document.querySelectorAll('#ai-atts .pb-att:not(.err)').length")==2 and g.evaluate("!!document.querySelector('#ai-atts img')"))
    check('a PDF is refused with a reason',g.evaluate("[...document.querySelectorAll('#ai-atts .pb-att.err')].some(x=>x.textContent.includes('doc.pdf') && x.textContent.includes('can'))"))
    g.fill('#ai-in','what do these say?'); g.evaluate("document.getElementById('ai-send').click()"); g.wait_for_timeout(1500)
    check('question was sent',len(posts)==1)
    m=posts[0]['messages'][-1]
    check('file text travels inside the question',m['role']=='user' and 'pineapple' in m['content'] and 'notes.txt' in m['content'])
    check('photo travels as a small jpeg',len(m.get('images',[]))==1 and m['images'][0].startswith('data:image/jpeg;base64,'))
    check('sent message shows what was attached',g.evaluate("document.querySelectorAll('#ai-msgs .ai-m.me .pb-att.sent').length")==2)
    check('attachments are cleared after sending',g.evaluate("document.querySelectorAll('#ai-atts .pb-att').length")==0)
    check('the answer shows',g.evaluate("document.getElementById('ai-msgs').textContent.includes('It is a test.')"))
    g.fill('#ai-in','and now?'); g.evaluate("document.getElementById('ai-send').click()"); g.wait_for_timeout(1200)
    m2=posts[1]['messages']
    check('follow-up keeps the file text but not the photo data','pineapple' in m2[0]['content'] and not any(x.get('images') for x in m2) and 'pic.png' in m2[0]['content'])
    g.evaluate("window.__pureAI()"); g.wait_for_timeout(800)
    n0=len(posts)
    g.set_input_files('#pureai .pa-file',['/tmp/pic.png','/tmp/notes.txt']); g.wait_for_timeout(1200)
    check('Pure AI shows the attached files',g.evaluate("document.querySelectorAll('#pureai .pa-atts .pb-att').length")==2)
    g.evaluate("(()=>{const i=document.querySelector('#pureai input'); i.value='read these'; document.querySelector('#pureai form').requestSubmit()})()"); g.wait_for_timeout(2000)
    check('Pure AI sent the photo to a model that can see it',len(posts)>n0 and posts[n0]['model']=='llama4' and posts[n0]['style']=='pure' and len(posts[n0]['messages'][-1].get('images',[]))==1 and 'pineapple' in posts[n0]['messages'][-1]['content'])
    check('Pure AI shows the answer',g.evaluate("document.querySelector('#pureai .pa-a').textContent.includes('It is a test.')"))
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
