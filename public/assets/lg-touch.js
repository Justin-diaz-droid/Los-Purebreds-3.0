/* lg-touch: iOS 26 style press behaviour. Switches and sliders turn into a refracting glass lens
   while held; back / round buttons swell, brighten and spring back. LP layout only. */
(function(){
"use strict";
var D=document,H=D.documentElement;
var BTN=".sx-back,.sv-back,#ut-back,.cvp-back,#cam-btn,#tb7-act button,[data-lg-press]";
function on(){var l=H.getAttribute("data-lay");return (!l||l==="lp")&&!H.classList.contains("a11y-transp")&&!matchMedia("(prefers-reduced-motion:reduce)").matches;}
var css=D.createElement("style");
css.textContent="input[role=switch],input.sw,#stg.sx input[type=checkbox]{touch-action:pan-y!important}#lgt-lens{position:fixed;pointer-events:none;z-index:2147483647;left:0;top:0;display:none}";
D.head.appendChild(css);

/* ---- one shared WebGL lens ---- */
var cv=D.createElement("canvas");cv.id="lgt-lens";
var gl=cv.getContext("webgl",{premultipliedAlpha:true,antialias:false}),U={},W=120,Hh=90;
if(gl){
  var sh=function(t,s){var o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);return o;},pg=gl.createProgram();
  gl.attachShader(pg,sh(35633,"attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
  gl.attachShader(pg,sh(35632,[
  "precision highp float;",
  "uniform vec2 res,c,h;uniform vec4 tr;uniform float fx,g,dpr;uniform vec3 card,rail,fill;",
  "float box(vec2 p,vec2 b){float r=min(b.x,b.y);vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}",
  "float cap(vec2 p,float a,float b){return box(p-vec2((a+b)*.5,(tr.y+tr.w)*.5),vec2(max(b-a,0.)*.5,(tr.w-tr.y)*.5));}",
  "vec3 scene(vec2 p){vec3 k=mix(card,rail,clamp(.5-cap(p,tr.x,tr.z),0.,1.));return mix(k,fill,clamp(.5-cap(p,tr.x,fx),0.,1.));}",
  "void main(){",
  " vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr,q=p-c;",
  " float d=box(q,h),in_=clamp(.5-d*dpr,0.,1.);",
  " vec2 n=normalize(vec2(box(q+vec2(.5,0.),h)-box(q-vec2(.5,0.),h),box(q+vec2(0.,.5),h)-box(q-vec2(0.,.5),h))+1e-5);",
  " float R=h.y*.62,t=clamp(1.+d/R,0.,1.),bend=t*t*t*R*.95*g;",
  " vec2 s=c+q*(1.+.05*g);",
  " vec3 col=vec3(scene(s+n*bend*.9).r,scene(s+n*bend).g,scene(s+n*bend*1.1).b);",
  " col+=.025*g;",
  " col*=1.-.22*g*smoothstep(.45,1.,t)*(1.-abs(n.y)*.4);",
  " float line=exp(-pow((d+1.3)*1.4,2.));",
  " col+=line*g*(.08+.34*pow(abs(dot(n,normalize(vec2(.25,1.)))),3.));",
  " col*=1.-.55*g*exp(-pow((d+.2)*1.8,2.));",
  " col=mix(col,vec3(1.),pow(1.-g,1.6));",
  " float sd=(1.-in_)*.34*exp(-max(box(q-vec2(0.,3.),h),0.)/4.);",
  " gl_FragColor=vec4(col*in_,in_+sd);}"].join("\n")));
  gl.linkProgram(pg);gl.useProgram(pg);
  gl.bindBuffer(34962,gl.createBuffer());gl.bufferData(34962,new Float32Array([-1,-1,3,-1,-1,3]),35044);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,5126,false,0,0);
  "res c h tr fx g dpr card rail fill".split(" ").forEach(function(k){U[k]=gl.getUniformLocation(pg,k);});
}

/* ---- colours read from the page ---- */
function rgba(s){var m=(s||"").match(/[\d.]+/g);if(!m)return[0,0,0,0];var k=s.indexOf("color(")===0?1:255;return[m[0]/k,m[1]/k,m[2]/k,m[3]===undefined?1:+m[3]];}
function over(a,b){return[0,1,2].map(function(i){return a[i]*a[3]+b[i]*(1-a[3]);}).concat(1);}
function behind(el){var s=[],e=el.parentElement,c=[0,0,0,1];for(;e;e=e.parentElement){var x=rgba(getComputedStyle(e).backgroundColor);if(x[3]>0){s.push(x);if(x[3]>=1)break;}}while(s.length)c=over(s.pop(),c);return c;}
function hex(v,d){var m=/^#([0-9a-f]{6})$/i.exec((v||"").trim());if(m){var n=parseInt(m[1],16);return[(n>>16)/255,(n>>8&255)/255,(n&255)/255,1];}var x=rgba(v);return x[3]?x:d;}

function spring(x,k,z){return{x:x,v:0,to:x,step:function(dt){this.v+=(k*(this.to-this.x)-z*this.v)*dt;this.x+=this.v*dt;return this.x;}};}
var L=null,raf=0,last=0;

function isSwitch(e){if(!e.matches||!e.matches("input[type=checkbox]")||e.disabled)return false;return getComputedStyle(e).appearance==="none"&&e.offsetWidth>e.offsetHeight*1.4;}
function target(){ /* where the knob belongs, in client px */
  var e=L.el,r=e.getBoundingClientRect();
  if(L.sw){var a=r.left+r.height/2,b=r.right-r.height/2;
    return{r:r,y:r.top+r.height/2,x:L.drag?Math.max(a,Math.min(b,L.px)):(e.checked?b:a),a:a,b:b};}
  var lo=+e.min||0,hi=e.max===""?100:+e.max,f=(e.value-lo)/((hi-lo)||1),tw=+e.dataset.thumb||18;
  return{r:r,y:r.top+r.height/2,x:r.left+tw/2+(r.width-tw)*f};
}
function frame(now){
  raf=0;if(!L)return;
  if(!L.el.isConnected||!L.el.getClientRects().length)return stop();
  var dt=Math.min((now-last)/1000,.032),T=target(),i;last=now;
  L.pos.to=T.x;L.p.to=(L.held||now<L.until)?1:0;
  for(i=0;i<4;i++){L.pos.step(dt/4);L.p.step(dt/4);}
  var p=L.p.x,g=Math.max(0,Math.min(1,p)),r=T.r,x=L.sw?L.pos.x:T.x;
  var st=Math.max(-.16,Math.min(.2,Math.abs(L.pos.v)/1400));
  var w0=L.sw?r.height-4:24,h0=L.sw?r.height-4:20,w1=L.sw?r.height*1.9:60,h1=L.sw?r.height*1.36:40;
  var w=(w0+(w1-w0)*p)*(1+st),h=(h0+(h1-h0)*p)*(1-st*.5);
  var card=behind(L.el),cs=getComputedStyle(L.el),rail,fill,tr,fx,ox=x-W/2,oy=T.y-Hh/2;
  if(L.sw){rail=over(rgba(cs.backgroundColor),card);
    if(L.drag){var k=(x-T.a)/(T.b-T.a);rail=[0,1,2].map(function(j){return L.off[j]+(L.onC[j]-L.off[j])*k;});}
    fill=rail;tr=[r.left-ox,r.top-oy,r.right-ox,r.bottom-oy];fx=tr[2];}
  else{fill=hex(cs.getPropertyValue("--c")||(cs.accentColor!=="auto"?cs.accentColor:""),[0,.53,1,1]);
    rail=over([1,1,1,.14],card);tr=[r.left-ox,T.y-3-oy,r.right-ox,T.y+3-oy];fx=x-ox;}
  var dpr=Math.min(devicePixelRatio||1,3);
  if(cv.width!==W*dpr){cv.width=W*dpr;cv.height=Hh*dpr;cv.style.width=W+"px";cv.style.height=Hh+"px";}
  cv.style.display="block";cv.style.transform="translate("+ox+"px,"+oy+"px)";
  gl.viewport(0,0,cv.width,cv.height);
  gl.uniform2f(U.res,cv.width,cv.height);gl.uniform2f(U.c,W/2,Hh/2);gl.uniform2f(U.h,Math.max(w,1)/2,Math.max(h,1)/2);
  gl.uniform4fv(U.tr,tr);gl.uniform1f(U.fx,fx);gl.uniform1f(U.g,g);gl.uniform1f(U.dpr,dpr);
  gl.uniform3f(U.card,card[0],card[1],card[2]);gl.uniform3f(U.rail,rail[0],rail[1],rail[2]);gl.uniform3f(U.fill,fill[0],fill[1],fill[2]);
  gl.drawArrays(4,0,3);
  if(!L.held&&now>L.until&&Math.abs(p)<.03&&Math.abs(L.p.v)<.6&&Math.abs(T.x-L.pos.x)<.6)return stop();
  raf=requestAnimationFrame(frame);
}
function stop(){L=null;cv.style.display="none";}
function run(){if(!raf){last=performance.now();raf=requestAnimationFrame(frame);}}

/* ---- buttons: swell, brighten, spring back ---- */
function press(el){
  var s=spring(0,420,17),held=true,t=performance.now(),old=[el.style.transition,el.style.scale,el.style.filter];
  el.style.transition="none";
  function up(){held=false;removeEventListener("pointerup",up,true);removeEventListener("pointercancel",up,true);}
  addEventListener("pointerup",up,true);addEventListener("pointercancel",up,true);
  (function f(now){
    var dt=Math.min(Math.max(now-t,0)/1000,.032);t=now;s.to=held?1:0;s.step(dt/2);s.step(dt/2);
    if(!held&&Math.abs(s.x)<.004&&Math.abs(s.v)<.05){el.style.transition=old[0];el.style.scale=old[1];el.style.filter=old[2];el._lgt=0;return;}
    el.style.scale=1+.25*s.x;el.style.filter="brightness("+(1+1.1*Math.max(0,s.x))+")";requestAnimationFrame(f);
  })(t);
}

D.addEventListener("pointerdown",function(ev){
  if(ev.button||!on())return;
  var el=ev.target,b=el.closest&&el.closest(BTN);
  if(b&&!b._lgt){b._lgt=1;press(b);return;}
  if(!gl)return;
  var sw=isSwitch(el);
  if(!sw&&!(el.matches("input[type=range]")&&!el.disabled))return;
  if(!cv.isConnected)H.appendChild(cv);
  L={el:el,sw:sw,held:true,drag:false,px:ev.clientX,x0:ev.clientX,until:performance.now()+260,p:spring(0,380,24)};
  if(sw){var card=behind(el),now=over(rgba(getComputedStyle(el).backgroundColor),card);
    var gray=over([.47,.47,.5,.36],card),green=hex(el.dataset.on,[.19,.82,.35,1]);
    L.off=el.checked?gray:now;L.onC=el.checked?now:green;}
  var T=target();L.pos=spring(T.x,520,34);run();
},true);
addEventListener("pointermove",function(e){if(L&&L.held&&L.sw){L.px=e.clientX;if(Math.abs(e.clientX-L.x0)>6)L.drag=true;}},true);
function release(e){
  if(!L||!L.held)return;
  L.held=false;
  if(L.drag){var el=L.el,T=target(),want=T.x>(T.a+T.b)/2;L.drag=false;
    if(e.type==="pointerup"){
      var block=function(c){c.preventDefault();};el.addEventListener("click",block,{once:true});
      setTimeout(function(){el.removeEventListener("click",block);if(el.checked!==want){el.checked=want;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));}},60);
    }
    L&&(L.until=performance.now()+200);}
}
addEventListener("pointerup",release,true);addEventListener("pointercancel",release,true);
})();
