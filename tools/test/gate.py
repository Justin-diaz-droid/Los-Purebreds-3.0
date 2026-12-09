# The chat's join screen: Log in or sign up with email fills the name and password (pretend server).
exec(open(__file__.replace('gate.py','music.py'),encoding='utf-8').read().split('with sync_playwright() as p:')[0])
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    c=br.new_context(viewport={'width':1000,'height':900}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
    c.route('**/api/acct/*',lambda r:r.fulfill(body=J.dumps({'ok':True,'name':'TheBigJ'}),content_type='application/json'))
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(1500)
    g.evaluate("document.querySelectorAll('#pbs-host,#px-host').forEach(x=>x.remove()); document.documentElement.classList.remove('px-on','pb-skip','booting','autoload')")   # the start screen would catch the clicks
    check('join screen has the email button',g.locator('#g-email').count()==1)
    g.click('#g-email'); g.wait_for_timeout(300)
    S='.pt-sgcard '
    check('box has email choices only (no Google)',g.eval_on_selector_all(S+'.pt-sgbtn','a=>a.map(x=>x.textContent)')==['Log in with email','Create account with email','View rules'])
    g.screenshot(path='/home/claude/shots/gate-email.png')
    g.click(S+'.pt-sgbtn:has-text("Log in with email")'); g.fill(S+'input[type=email]','me@example.com'); g.fill(S+'input[type=password]','longpass99'); g.click(S+'.pt-sgbtn:text-is("Log in")'); g.wait_for_timeout(4500)
    check('no code yet: name and password are filled and it asks for the room code',g.input_value('#g-name')=='TheBigJ' and g.input_value('#g-pw').startswith('pb:') and 'room code' in g.inner_text('#gerr') and g.locator('.pt-sgn').count()==0)
    check('password typed by nobody and is not the account password','longpass99' not in g.input_value('#g-pw'))
    br.close()
check('no page errors '+str(errs[:3]),not errs)
sys.exit(1 if fails else 0)
