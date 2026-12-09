# Emoji pickers keep real, colourful emoji (the outline-icon swapper must leave them alone).
exec(open(__file__.replace('emojipick.py','music.py'),encoding='utf-8').read().split('with sync_playwright() as p:')[0])
with sync_playwright() as p:
    CHROME=shutil.which('google-chrome') or shutil.which('chromium')
    br=p.chromium.launch(**({'executable_path':CHROME} if CHROME else {}))
    c=br.new_context(viewport={'width':1100,'height':900}); c.route('**/*',serve); c.route_web_socket('**/ws?*',relay)
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto('http://localhost/'); g.wait_for_timeout(2500)
    r=g.evaluate("""async()=>{
      const mk=(host,t)=>{const b=document.createElement('button'); b.textContent=t; host.appendChild(b); return b};
      const tabs=document.createElement('div'); tabs.id='emo-tabs'; document.body.appendChild(tabs); mk(tabs,'\\u{1F44B}');
      const ctm=document.querySelector('#ct-modal .ctm-emo')||document.getElementById('ctm-emo'); mk(ctm,'\\u{1F4C4}');
      const cat=document.getElementById('ctm-ecat'); mk(cat,'\\u2764\\uFE0F');
      const ctrl=document.createElement('div'); ctrl.textContent='\\u{1F512}'; document.body.appendChild(ctrl);
      await new Promise(r=>setTimeout(r,600));
      const n=x=>x.querySelectorAll('.v4i').length;
      return {tabs:n(tabs),picker:n(ctm),cats:n(cat),control:n(ctrl)} }""")
    check('emoji tab row stays real emoji '+str(r),r['tabs']==0)
    check('custom-tab icon picker stays real emoji',r['picker']==0 and r['cats']==0)
    check('the swapper still works elsewhere (control)',r['control']==1)
    br.close()
check('no page errors '+str(errs[:3]),not errs)
sys.exit(1 if fails else 0)
