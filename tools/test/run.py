import json,sys,time,hashlib,itertools
from playwright.sync_api import sync_playwright
from playwright._impl._network import WebSocketRoute as W
for nm in ("_channel_close_page","_channel_close_server"):
    if hasattr(W,nm): setattr(W,nm,(lambda o:lambda self,e:o(self,{"code":None,"reason":None,**e}))(getattr(W,nm)))
import re,pathlib,shutil
ROOT=pathlib.Path(__file__).resolve().parents[2]
HTML,N=re.subn(r'(function nameBlocked\([^)]*\){)',r'\1return"";',(ROOT/'public/index.html').read_text(encoding='utf-8'))
assert N==1,N
# test only: skip the account/password system
for a,b in (("if(isHost&&!adminMode&&!window.__pbSandbox){const l=low(usr),v=own","if(false){const l=low(usr),v=own"),('!own(reg.acc,low(from.userName)))return deny(from,"setpw")','false)return deny(from,"setpw")')):
    assert a in HTML,a
    HTML=HTML.replace(a,b)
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
errs=[]; fails=[]
tmvis=lambda P:P.evaluate("()=>{const b=document.getElementById('tm-btn');return !!b&&getComputedStyle(b).display!=='none'}")   # Test Mode lives in the More dropdown
def check(name,ok):
    print(('PASS ' if ok else 'FAIL ')+name)
    if not ok: fails.append(name)
CHROME=shutil.which('google-chrome') or shutil.which('chromium')
with sync_playwright() as p:
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    def join(name,init=None):
        c=br.new_context(viewport={'width':1200,'height':800}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
        c.add_init_script("(()=>{const o=WebSocket.prototype.close;WebSocket.prototype.close=function(a,b){return o.call(this,a||1000,b||'x')}})()")
        if init: c.add_init_script(init)
        g=c.new_page(); g.on('pageerror',lambda e:errs.append(name+': '+str(e))); g.on('dialog',lambda d:d.accept('Memes' if d.type=='prompt' else None))
        g.goto('http://localhost/'); g.wait_for_timeout(1500)
        g.evaluate("""n=>{const v=(i,x)=>{const e=document.getElementById(i); if(e) e.value=x}; v('g-code',ROOM_CODE); v('g-name',n); v('g-pw','pass1234'); document.getElementById('g-go').click()}""",name)
        g.wait_for_timeout(8000)
        g.evaluate("document.querySelectorAll('body>div').forEach(e=>{const s=getComputedStyle(e); if(e.id!=='tm-box'&&s.position==='fixed'&&e.offsetWidth>1000&&e.offsetHeight>700&&!e.querySelector('#dcv')) e.style.setProperty('display','none','important')})")
        g.evaluate("setChannel('draw')"); g.wait_for_timeout(800); return g
    def line(g,y):
        b=g.locator('#dcv').bounding_box(); g.mouse.move(b['x']+b['width']*.1,b['y']+b['height']*y); g.mouse.down()
        g.mouse.move(b['x']+b['width']*.4,b['y']+b['height']*y,steps=15); g.mouse.up()
    strokes=lambda g,name='Public':g.evaluate("n=>(window.__pbBoardDebug().find(b=>b.name===n)||{}).strokes",name)
    # "tess" is seeded as a tester on the first (host) device
    A=join('Alice',"if(!localStorage.getItem('pb_reg'))localStorage.setItem('pb_reg',JSON.stringify({tst:['tess'],acc:{cara:'a'.repeat(64),tess:'b'.repeat(64)},v:1}))")
    B=join('Tess'); C=join('Cara')
    line(A,.2); line(B,.4); A.wait_for_timeout(2000)
    check('drawings reach everyone',[strokes(g) for g in (A,B,C)]==[2,2,2])
    A.click('#dsubs .dchip.add'); A.wait_for_timeout(2000)
    check('new sub-tab reaches everyone',all(strokes(g,'Memes')==0 for g in (A,B,C)))
    check('tester sees Test Mode',tmvis(B))
    check('regular user does not',not tmvis(C) and C.evaluate('window.__pbTestMode.state()') is None)
    B.click('#hmore-btn'); B.click('#tm-btn'); r=B.evaluate('window.__pbTestMode.selfCheck()'); B.wait_for_timeout(500); print('   '+'\n   '.join(r))
    check('tester self-check: host answers',any(x.startswith('\u2705 Host answers') for x in r))
    B.screenshot(path=str(ROOT/'tools/test/last-run.png'))
    probe="""()=>{if(!document.getElementById('probe')){const i=document.createElement('img');i.id='probe';document.body.appendChild(i);const f=document.createElement('iframe');f.id='probef';f.srcdoc='<p>x</p>';document.body.appendChild(f)}}"""
    for g in (B,C): g.evaluate(probe)
    vis=lambda g:g.evaluate("[getComputedStyle(document.getElementById('probe')).visibility,document.getElementById('probef').hasAttribute('srcdoc')]")
    for k in ('img','emb'): B.check('#tm-off-'+k)
    B.wait_for_timeout(1500)
    check('switches turn images and embeds off for the tester',vis(B)==['hidden',False])
    check('other people are unaffected',vis(C)==['visible',True])
    check('regular user cannot flip switches',C.evaluate("window.__pbTestMode.set('img',true)") is False)
    B.screenshot(path=str(ROOT/'tools/test/last-run.png'))
    B.click('#tm-reset'); B.wait_for_timeout(500); check('turn all back on restores',vis(B)==['visible',True])
    B.check('#tm-off-lag'); B.click('#tm-x'); line(B,.8); B.wait_for_timeout(300); early=strokes(A); B.wait_for_timeout(4000)
    print('   strokes on host: early',early,'later',strokes(A)); check('slow connection delays sending',early==2 and strokes(A)==3); B.click('#hmore-btn'); B.click('#tm-btn'); B.click('#tm-reset')
    # practice copy
    before=[g.evaluate('logs.length') for g in (A,C)]; saved=B.evaluate("JSON.stringify([localStorage.getItem('pb_reg'),localStorage.getItem('chat_usr'),logs.length])")
    if not B.is_visible('#tm-box'): B.click('#hmore-btn'); B.click('#tm-btn')
    B.click('#tm-practice'); B.wait_for_timeout(14000)
    fr=B.frame_locator('#tm-sbx-frame'); F=next(f for f in B.frames if 'pbsandbox' in f.url)
    count=lambda:F.evaluate("logs.filter(l=>String(l.c).startsWith('bot-')&&!l.del).length")
    check('practice copy loads with fake messages',F.evaluate('window.__sbx.ready()') and count()==8)
    B.click('#tm-sbx button:text-is("Message")'); B.click('#tm-sbx button:text-is("Picture")'); B.wait_for_timeout(1500); check('buttons add messages',count()==10)
    B.click('#tm-sbx button:text-is("Delete newest")'); B.wait_for_timeout(1500); check('delete removes one',count()==9)
    B.click('#tm-sbx button:text-is("Announcement")'); B.wait_for_timeout(800); check('announcement shows',F.is_visible('#anb'))
    B.click('#tm-sbx button:text-is("Shake")'); B.wait_for_timeout(300); check('animation runs',F.evaluate("document.body.classList.contains('tr-shake')"))
    B.click('#tm-sbx button:text-is("Sound")'); B.wait_for_timeout(7000)
    B.screenshot(path=str(ROOT/'tools/test/last-run.png'))
    check('practice copy has its own switches',tmvis(F))
    B.click('#tm-sbx-close'); B.wait_for_timeout(1000)
    check('nothing reached other people',[g.evaluate('logs.length') for g in (A,C)]==before)
    check('real saved data untouched',B.evaluate("JSON.stringify([localStorage.getItem('pb_reg'),localStorage.getItem('chat_usr'),logs.length])")==saved)
    owner=lambda a:C.evaluate("a=>send({t:'M',i:newId(),k:'testownerkey',a,name:'Cara'})",a)
    owner('addtester'); C.wait_for_timeout(2500); check('owner can add a tester',tmvis(C))
    owner('deltester'); C.wait_for_timeout(2500); check('owner can remove a tester',not tmvis(C))
    # Skip loading: the sign-in keeps going in the background
    cx=br.new_context(viewport={'width':1200,'height':800}); cx.route('**/*',serve); cx.route_web_socket('**/ws?*',relay)
    cx.add_init_script("(()=>{const o=WebSocket.prototype.close;WebSocket.prototype.close=function(a,b){return o.call(this,a||1000,b||'x')}})()")
    D=cx.new_page(); D.goto('http://localhost/'); D.wait_for_timeout(1500)
    D.evaluate("document.getElementById('pbs-host')&&document.getElementById('pbs-host').remove()"); D.evaluate("()=>{const b=document.getElementById('g-go'),real=b.click.bind(b);b.click=()=>{window.__entering=true;setTimeout(()=>{window.__entering=false;real()},5000)}}")   # make the join take ~5 s so Skip lands in the middle of it
    D.evaluate("window.__pbJoin('Dana','pass1234')"); D.locator('#sk').click(timeout=4000); D.wait_for_timeout(500)
    st=D.evaluate("()=>({skip:document.documentElement.classList.contains('pb-skip'),vis:getComputedStyle(document.getElementById('gate')).visibility,host:getComputedStyle(document.getElementById('px-host')).display,entering:!!window.__entering,gate:document.getElementById('gate').style.display})")
    print('   right after Skip:',st)
    check('Skip hides the loading screen and the sign-in screen while joining',st['skip'] and st['vis']=='hidden' and st['host']=='none' and st['gate']!='none')
    D.wait_for_timeout(9000)
    st=D.evaluate("()=>({skip:document.documentElement.classList.contains('pb-skip'),gate:document.getElementById('gate').style.display,online:typeof isHost!=='undefined'})")
    print('   later:',st)
    check('the join still finishes in the background and the chat opens',(not st['skip']) and st['gate']=='none')
    D.screenshot(path='/tmp/skip.png'); cx.close()
    # Emulator sub-tab (Games & Media)
    check('emulator is not built or requested at page load',C.evaluate("!document.getElementById('vm-frame')&&!document.getElementById('emuview')&&!performance.getEntriesByType('resource').some(e=>e.name.includes('/vm/'))"))
    C.evaluate("setChannel('main')"); C.evaluate('window.__pbVm.open()'); C.wait_for_timeout(2500)
    V=next(f for f in C.frames if f.url.endswith('/vm/')); vf=C.frame_locator('#vm-frame'); shot=lambda n:C.screenshot(path=str(ROOT/('tools/test/vm-%s.png'%n)))
    var=lambda:V.evaluate("['--bg','--accent','--text'].map(k=>getComputedStyle(document.documentElement).getPropertyValue(k))")
    print('   linux colors (current theme):',var()); shot('start')
    vf.locator('#start').click(); C.wait_for_timeout(2500)
    f=V.evaluate('[fake.keys,fake.typed,document.getElementById("state").textContent,document.getElementById("out").textContent]')
    check('machine starts and the boot line is sent',f[0]=='virt console=tty0 console=ttyS0,115200\n' and f[2]=='Running')
    check('auto login and shared folder mount',f[1].startswith('root\n') and 'mount -t 9p' in f[1])
    check('console shows text without color codes','localhost login: root' in f[3] and '[1;32m' not in f[3])
    vf.locator('#kb').focus(); C.keyboard.type('ls'); C.keyboard.press('Enter'); C.wait_for_timeout(200)
    check('typing reaches the machine',V.evaluate('fake.typed').endswith('ls\r'))
    shot('console')
    vf.locator('nav [data-tab=files]').click(); vf.locator('#files').set_input_files({'name':'hi.txt','mimeType':'text/plain','buffer':b'hi'}); C.wait_for_timeout(500); shot('files')
    check('sent file is listed',vf.locator('#from .frow').count()==1)
    C.click('#emuview .gm-sub[data-sub=games]'); C.wait_for_timeout(300); check('the Emulator bar can switch back to Games',C.evaluate("document.getElementById('games').classList.contains('sub-games')||!document.getElementById('games').classList.contains('sub-emu')")); C.click('#games .gm-sub[data-sub=emu] >> visible=true'); C.wait_for_timeout(300)
    C.evaluate('window.__pbVm.close()'); check('leaving the sub-tab keeps it running',not C.is_visible('#vm-frame') and V.evaluate('run.state')=='Running'); C.click('#games .gm-sub[data-sub=emu] >> visible=true')
    vf.locator('#save').click(); C.wait_for_timeout(800); vf.locator('#stop').click(); C.wait_for_timeout(800)
    vf.locator('nav [data-tab=machine]').click(); C.wait_for_timeout(300); shot('machine')
    check('saved state is kept after stop','2 MB' in vf.locator('#f-saved').inner_text())
    vf.locator('#start').click(); C.wait_for_timeout(1500); check('next start restores it',V.evaluate('!!vmOpts.initial_state')); vf.locator('#stop').click(); C.wait_for_timeout(500)
    vf.locator('#new').click(); shot('new'); vf.locator('[data-new=own]').click(); check('can add a second machine',vf.locator('#list .m').count()==2)
    # big images (the real 5 GB limit and a 1.5 GB image were checked by hand in a normal browser profile; the test browsers here only allow ~300 MB):
    # refuse over 5 GB; store a large one as a file and give the emulator the file (not a copy in memory)
    import tempfile, os, time
    vf.locator('nav [data-tab=machine]').click(); tmp=tempfile.mkdtemp()
    huge=os.path.join(tmp,'huge.iso'); open(huge,'wb').truncate(5*1024**3+1048576)
    vf.locator('#isofile').set_input_files(huge); C.wait_for_timeout(800)
    check('image over 5 GB is refused','over 5 GB' in V.evaluate('document.getElementById("msg").textContent') and V.evaluate('!sel.diskName'))
    big=os.path.join(tmp,'big.iso'); open(big,'wb').truncate(150*1048576); t0=time.time()
    vf.locator('#isofile').set_input_files(big); V.wait_for_function('sel.diskName==="big.iso"',timeout=60000); print('   stored 150 MB in %.1f s'%(time.time()-t0))
    vf.locator('#start').click(); C.wait_for_timeout(2500)
    check('large image goes to the emulator as a file',V.evaluate('vmOpts.cdrom.buffer instanceof File && vmOpts.cdrom.buffer.size===150*1048576'))
    vf.locator('#stop').click(); C.wait_for_timeout(500); os.remove(big); os.remove(huge)
    for th in ('discord','gdocs'):
        C.evaluate("t=>{window.__pbVm.close();document.body.dataset.theme=t;window.__pbVm.open()}",th); C.wait_for_timeout(400); print('   linux colors',th,var()); shot(th)
    C.set_viewport_size({'width':390,'height':800}); C.wait_for_timeout(300); shot('phone')
    # saving a very large chat history must not freeze the page (it used to take 17+ s for ~6000 messages)
    r=A.evaluate("""()=>{ logs.length=0; const N=6000;
      for(let i=0;i<N;i++) logs.push({i:'m'+i,u:'Bot',c:'bot',b:('message number '+i+' ').repeat(25),ts:1000+i,v:1});
      logs[0].pn=1; logs.push({i:'dm1',u:'Bot',c:'bot',to:'someone',b:'private '.repeat(30),ts:1000+N+1,v:1});
      const t0=performance.now(); persistNow(); const ms=performance.now()-t0, saved=JSON.parse(localStorage.getItem('chat_history'));
      return {ms:Math.round(ms),kept:logs.length,saved:saved.length,pinned:logs.some(m=>m.i==='m0'),newest:logs.some(m=>m.i==='m'+(N-1)),oldest:logs.some(m=>m.i==='m1'),dm:logs.some(m=>m.i==='dm1'),chars:JSON.stringify(logs).length}}""")
    print('   saving 6000 messages:',r)
    check('saving a huge history is fast',r['ms']<1500)
    check('it keeps the newest, pinned and private messages and drops the oldest public ones',r['newest'] and r['pinned'] and r['dm'] and not r['oldest'] and r['saved']==r['kept'] and r['chars']<=2000000)
    check('no page errors',not errs)
    for e in errs[:5]: print('  ',e)
    br.close()
print('FAILED: %d'%len(fails) if fails else 'ALL PASSED'); sys.exit(1 if fails else 0)
