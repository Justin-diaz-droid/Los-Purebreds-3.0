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
    if op.startswith('comments'):
        c=lambda i:{'n':'@viewer%d'%i,'t':'Comment number %d <b>not bold</b>'%i,'likes':i,'at':1700000000000,'total':1 if i==0 else 0,'replies':[{'n':'@reply','t':'A reply','likes':0,'at':1700000001000}] if i==0 else []}
        return r.fulfill(body=J.dumps({'next':'','comments':[c(i) for i in range(8)]}),content_type='application/json')
    if op.startswith('video'): body={'description':'words from the uploader','title':'','author':'','len':200,'streams':[],'related':[]}
    elif op.startswith('chpics'): body={'pics':{}}
    elif op.startswith('channel'): body={'items':[dict(x,author='Channel 0') for x in ITEMS]}
    else: body={'items':ITEMS}
    r.fulfill(body=J.dumps(body),content_type='application/json')
SHOT=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else None
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    c=br.new_context(viewport={'width':1440,'height':860}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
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
    def wait(ms=900): g.wait_for_timeout(ms)
    def shot(n):
        if SHOT: g.screenshot(path=str(SHOT/(n+'.png')))
    def tab(k): ev("k=>document.querySelector('#utview .pt-tabs > .ut-btn[data-k='+k+']').click()",k); wait()
    count=lambda sel:ev("s=>document.querySelectorAll(s).length",sel)
    ev("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())")   # the test signs in behind the start screen
    ev("setChannel('games')"); wait(500); ev("document.querySelector('#games .gm-sub[data-sub=utube]').click()"); wait(1500)
    check('first visit shows the welcome box, no videos',count('#ut-grid .pt-welcome')==1 and count('#ut-grid .ut-card')==0)
    check('Sign in button is shown',g.is_visible('#utview .pt-head .pt-signin')); shot('1-welcome')
    g.click('#utview .pt-head .pt-signin'); wait(); check('Sign in opens the sign-in box',count('.pt-sgcard')==1); ev("document.querySelector('.pt-sgx').click()"); ev("document.querySelector('#utview .pt-head .pt-signin')&&0"); ev("(()=>{const t=[...document.querySelectorAll('#utview .pt-tabs button')].find(b=>/sync/i.test(b.textContent)); t&&t.click()})()"); wait(); check('Sync & data still has the passcode form',count('#utview .pt-bar input[type=password]')==1)
    g.fill('#ut-q','cats'); g.press('#ut-q','Enter'); wait(); tab('foryou'); wait(1500)
    check('after a search, Home shows a feed',count('#ut-grid .pt-welcome')==0 and count('#ut-grid > .ut-card')>0)
    g.hover('#ut-grid > .ut-card >> nth=0'); wait(1800)
    check('hovering a card plays a preview',count('#ut-grid .pt-pv.on')==1); shot('2-hover')
    g.click('#utview .pt-pvmute'); check('the sound button does not open the video',ev("document.getElementById('ut-watch').hidden"))
    g.mouse.move(5,5); wait(300); check('preview goes away when the mouse leaves',count('#utview .pt-pv')==0)
    check('Watch later starts empty',(tab('saved') or True) and 'Nothing here yet' in ev("document.getElementById('ut-grid').textContent"))
    ev("""(items)=>{const now=Date.now(), d={w:0,hc:0,h:{},r:{},s:{},c:{}}; items.forEach((v,n)=>{const t=now-(n%3)*864e5-n*1000; d.h[v.id]={t,v}; d.s[v.id]={t,on:true,v}; d.r[v.id]={t,r:1,v}}); localStorage.setItem('pt_lib:alice',JSON.stringify(d))}""",ITEMS)
    g.reload(); wait(1500)
    ev("""()=>{const v=(i,x)=>{const e=document.getElementById(i); if(e&&e.offsetParent) e.value=x}; v('g-code',ROOM_CODE); v('g-name','Alice'); v('g-pw','ownerpass1'); const b=document.getElementById('g-go'); if(b&&b.offsetParent) b.click()}"""); wait(5000)
    ev("document.querySelectorAll('#pbs-host,#px-host').forEach(e=>e.remove())")   # the test signs in behind the start screen
    ev("setChannel('games')"); wait(500); ev("document.querySelector('#games .gm-sub[data-sub=utube]').click()"); wait(1500)
    tab('saved'); check('Watch later: cover panel and 8 numbered rows',count('#ut-grid .pt-cover')==1 and count('#ut-grid .pt-line')==8); shot('3-watch-later')
    g.click('#utview .pt-playall'); wait(1200)
    title=lambda:ev("document.getElementById('ut-title').textContent")
    check('Play all opens the first video',title()=='Test video 0')
    ev("document.querySelector('#ut-pl iframe').contentWindow.postMessage('end','*')"); wait(1500)
    check('the next video starts when one ends',title()=='Test video 3')   # list order is newest saved first
    tab('liked'); g.click('#utview .pt-lines .pt-chips >> text=Shorts'); wait(300)
    check('Liked videos: the Shorts chip filters',count('#ut-grid .pt-line')==2); g.click('#utview .pt-lines .pt-chips >> text=All'); wait(300); shot('4-liked')
    g.click('#utview .pt-dots >> nth=0'); g.click('#utview .pt-menu >> text=Remove from Liked videos'); wait()
    check('the menu removes a liked video',count('#ut-grid .pt-line')==7)
    tab('history'); check('history is grouped by day with a Shorts row and tools',count('#ut-grid .pt-day')>=2 and count('#ut-grid .pt-row')>=1 and count('#ut-grid .pt-histtools input')==1); shot('5-history')
    g.fill('#utview .pt-histtools input','video 3'); wait(300); check('history search filters',count('#ut-grid .pt-histmain .ut-card')==1)
    g.click('#utview .pt-histtools >> text=Pause watch history'); wait()
    before=ev("localStorage.getItem('pt_lib:alice')")
    g.fill('#utview .pt-histtools input',''); g.click('#ut-grid .pt-line .ut-card >> nth=0'); wait(1200)
    stamps="s=>JSON.stringify(Object.entries(JSON.parse(s).h).map(([k,e])=>[k,e.x||0]))"
    check('paused history records nothing new',ev(stamps,before)==ev(stamps,ev("localStorage.getItem('pt_lib:alice')")))
    ev("localStorage.setItem('pt_pause:alice','false')")
    tab('music'); wait(1000); check('music home has mixes and albums',count('#ut-grid .pt-mixes .ut-card')==8 and count('#ut-grid .pt-albums .ut-card')==8); shot('6-music')
    g.click('#ut-grid .pt-mixes .ut-card >> nth=0'); wait(1200); check('a song opens the music player',ev("document.getElementById('utview').classList.contains('pt-mplay')") and not ev("document.getElementById('ut-watch').hidden"))
    wait(1500); title2=lambda:ev("document.getElementById('ut-title').textContent")
    check('music player keeps the PureTube sidebar, with side tabs and bottom bar',g.is_visible('#utview .pt-tabs') and g.is_visible('#utview .pt-mbar') and count('#utview .pt-mtabs button')==3 and count('#utview .pt-mpane .pt-qrow')==8)
    shot('9-music-player')
    check('the player box is video-shaped and the player fills it',ev("(()=>{const p=document.getElementById('ut-pl').getBoundingClientRect(),f=document.querySelector('#ut-pl iframe,#ut-pl video').getBoundingClientRect();return Math.abs(p.width/p.height-16/9)<.05&&Math.abs(f.height-p.height)<2&&Math.abs(f.width-p.width)<2})()"))
    played=ev("Object.values(JSON.parse(localStorage.getItem('pt_lib:alice'))['h']).filter(e=>e.v.music).length")
    check('a played song is remembered as music',played>0)
    tab('music'); wait(2500)
    heads=ev("Array.from(document.querySelectorAll('#ut-grid .pt-shelfhead h2')).map(e=>e.textContent)")
    check('music home leads with Made for you and Listen again',heads[:2]==['Made for you','Listen again'])
    shot('17-music-foryou'); g.click('#ut-grid .pt-mixes >> nth=1 >> .ut-card >> nth=0'); wait(1500)
    check('cover and bottom-bar pictures load without the Worker thumbnail',ev("document.querySelector('#utview .pt-mnow img').naturalWidth>0 && document.getElementById('ut-pl').style.getPropertyValue('--art').includes('i.ytimg.com')"))
    first=title2(); g.click('#utview .pt-mbar [aria-label=Next]'); wait(1200); check('Next plays the following song',title2()!=first)
    g.click('#utview .pt-mbar [aria-label="Play or pause"]'); wait(50)
    g.click('#utview .pt-mbar [aria-label=Like]'); wait(300); g.click('#utview .pt-mbar [aria-label=Like]'); wait(300);   # the test data already likes it: off, then on check('a song liked here is marked as music',ev("Object.values(JSON.parse(localStorage.getItem('pt_lib:alice')).r).some(e=>e.r===1&&e.v.music)"))
    g.once('dialog',lambda d:d.accept('Road trip')); g.click('#utview .pt-msave'); wait(500); check('Save makes a playlist',ev("Object.values(JSON.parse(localStorage.getItem('pt_lib:alice')).p).some(p=>p.n==='Road trip')"))
    g.click('#utview .pt-mtabs >> text=LYRICS'); wait(200); check('Lyrics tab has captions button, uploader text and web search',count('#utview .pt-mlink')==1 and 'words from the uploader' in ev("document.querySelector('#utview .pt-mpane').textContent") and 'captions' in ev("document.querySelector('#utview .pt-mpane').textContent"))
    tab('music'); g.click('#utview .pt-mrail >> text=Library'); wait(400); g.click('#ut-grid >> text=Road trip'); wait(900); check('the playlist opens from Library with its songs',count('#ut-grid .pt-qrow')==8 and not g.is_visible('#utview .pt-mbar'))
    shot('12-music-library')
    g.set_viewport_size({'width':900,'height':900}); g.click('#ut-grid .pt-qmain >> nth=0'); wait(1200); shot('10-music-player-medium'); g.set_viewport_size({'width':1440,'height':860})
    tab('foryou'); check('the sidebar leads back to videos',g.is_visible('#utview .pt-tabs') and not g.is_visible('#utview .pt-mbar') and not g.is_visible('#utview .pt-mrail'))
    shot('11-icons')
    g.fill('#ut-q','cats'); g.press('#ut-q','Enter'); wait(1200); g.click('#ut-grid > .ut-card >> nth=0'); wait(1800)
    authors=ev("[...document.querySelectorAll('#utview .pt-rel .ut-card .ut-tx .ut-ch:nth-child(2)')].map(e=>e.textContent)")
    check('related "All" mixes channels',len(set(authors))>=3 and len(set(authors[:3]))==3)
    g.set_viewport_size({'width':420,'height':800}); tab('music'); shot('7-music-narrow'); tab('saved'); shot('8-later-narrow')
    g.set_viewport_size({'width':1440,'height':860}); tab('history'); g.click('#ut-grid .pt-line .ut-card >> nth=0'); wait(1500); check('a video page opens',g.is_visible('#ut-watch'))
    check('comments are shown under a video as plain text',count('#utview .pt-comments .pt-com')>=5 and '<b>not bold</b>' in ev("document.querySelector('#utview .pt-comments').textContent") and count('#utview .pt-comments .pt-combody p b')==0)
    g.click('#utview .pt-reptog >> nth=0'); check('replies open',g.is_visible('#utview .pt-replies >> text=A reply'))
    g.click('#utview .pt-comments >> text=Show more comments'); check('more comments appear',count('#utview .pt-comments > div > .pt-com')==8)
    ev("document.querySelector('#utview .pt-comments').scrollIntoView()"); shot('18-comments')
    g.set_viewport_size({'width':1440,'height':860}); tab('sync')
    text=lambda:ev("document.querySelector('#utview .pt-google').textContent")
    check('Sync page offers Google sign-in','Sign in with Google' in text()); shot('14-google')
    g.click('#utview .pt-google >> text=Sign in with Google'); wait(800)
    check('shows the code and the address to type it at, with no link that opens a tab',ev("document.querySelector('#utview .pt-gcode').textContent")=='ABCD-EFGH' and ev("!document.querySelector('#utview .pt-glink')") and 'google.com/device' in ev("document.querySelector('#utview .pt-google').textContent"))
    wait(6000)
    check('signs in and copies subscriptions and likes','Signed in as Test Person' in text() and 'Added 1 new subscriptions and 1 new liked videos' in text()); shot('16-google-in')
    tab('liked'); check('the copied like is in Liked videos','Liked on YouTube' in ev("document.getElementById('ut-grid').textContent"))
    tab('sync'); g.click('#utview .pt-google >> text=Sign out of Google'); wait(800); check('sign out returns to the sign-in button','Sign in with Google' in text())
    check('no page errors',not errs)
    for e in errs: print('   ',e)
    print('FAILED: %d'%len(fails) if fails else 'ALL PASSED')
    br.close()
sys.exit(1 if fails else 0)
