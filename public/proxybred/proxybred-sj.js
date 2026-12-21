var $scramjetController;(()=>{var e={403(e,t,r){let o=r(887),{MAX_LENGTH:s,MAX_SAFE_INTEGER:i}=r(549),{safeRe:n,t:a}=r(431),c=r(948),{compareIdentifiers:l}=r(628);class h{constructor(e,t){if(t=c(t),e instanceof h)if(!!t.loose===e.loose&&!!t.includePrerelease===e.includePrerelease)return e;else e=e.version;else if("string"!=typeof e)throw TypeError(`Invalid version. Must be a string. Got type "${typeof e}".`);if(e.length>s)throw TypeError(`version is longer than ${s} characters`);o("SemVer",e,t),this.options=t,this.loose=!!t.loose,this.includePrerelease=!!t.includePrerelease;const r=e.trim().match(t.loose?n[a.LOOSE]:n[a.FULL]);if(!r)throw TypeError(`Invalid Version: ${e}`);if(this.raw=e,this.major=+r[1],this.minor=+r[2],this.patch=+r[3],this.major>i||this.major<0)throw TypeError("Invalid major version");if(this.minor>i||this.minor<0)throw TypeError("Invalid minor version");if(this.patch>i||this.patch<0)throw TypeError("Invalid patch version");r[4]?this.prerelease=r[4].split(".").map(e=>{if(/^[0-9]+$/.test(e)){let t=+e;if(t>=0&&t<i)return t}return e}):this.prerelease=[],this.build=r[5]?r[5].split("."):[],this.format()}format(){return this.version=`${this.major}.${this.minor}.${this.patch}`,this.prerelease.length&&(this.version+=`-${this.prerelease.join(".")}`),this.version}toString(){return this.version}compare(e){if(o("SemVer.compare",this.version,this.options,e),!(e instanceof h)){if("string"==typeof e&&e===this.version)return 0;e=new h(e,this.options)}return e.version===this.version?0:this.compareMain(e)||this.comparePre(e)}compareMain(e){return(e instanceof h||(e=new h(e,this.options)),this.major<e.major)?-1:this.major>e.major?1:this.minor<e.minor?-1:this.minor>e.minor?1:this.patch<e.patch?-1:+(this.patch>e.patch)}comparePre(e){if(e instanceof h||(e=new h(e,this.options)),this.prerelease.length&&!e.prerelease.length)return -1;if(!this.prerelease.length&&e.prerelease.length)return 1;if(!this.prerelease.length&&!e.prerelease.length)return 0;let t=0;do{let r=this.prerelease[t],s=e.prerelease[t];if(o("prerelease compare",t,r,s),void 0===r&&void 0===s)return 0;if(void 0===s)return 1;if(void 0===r)return -1;else if(r===s)continue;else return l(r,s)}while(++t)}compareBuild(e){e instanceof h||(e=new h(e,this.options));let t=0;do{let r=this.build[t],s=e.build[t];if(o("build compare",t,r,s),void 0===r&&void 0===s)return 0;if(void 0===s)return 1;if(void 0===r)return -1;else if(r===s)continue;else return l(r,s)}while(++t)}inc(e,t,r){if(e.startsWith("pre")){if(!t&&!1===r)throw Error("invalid increment argument: identifier is empty");if(t){let e=`-${t}`.match(this.options.loose?n[a.PRERELEASELOOSE]:n[a.PRERELEASE]);if(!e||e[1]!==t)throw Error(`invalid identifier: ${t}`)}}switch(e){case"premajor":this.prerelease.length=0,this.patch=0,this.minor=0,this.major++,this.inc("pre",t,r);break;case"preminor":this.prerelease.length=0,this.patch=0,this.minor++,this.inc("pre",t,r);break;case"prepatch":this.prerelease.length=0,this.inc("patch",t,r),this.inc("pre",t,r);break;case"prerelease":0===this.prerelease.length&&this.inc("patch",t,r),this.inc("pre",t,r);break;case"release":if(0===this.prerelease.length)throw Error(`version ${this.raw} is not a prerelease`);this.prerelease.length=0;break;case"major":(0!==this.minor||0!==this.patch||0===this.prerelease.length)&&this.major++,this.minor=0,this.patch=0,this.prerelease=[];break;case"minor":(0!==this.patch||0===this.prerelease.length)&&this.minor++,this.patch=0,this.prerelease=[];break;case"patch":0===this.prerelease.length&&this.patch++,this.prerelease=[];break;case"pre":{let e=+!!Number(r);if(0===this.prerelease.length)this.prerelease=[e];else{let o=this.prerelease.length;for(;--o>=0;)"number"==typeof this.prerelease[o]&&(this.prerelease[o]++,o=-2);if(-1===o){if(t===this.prerelease.join(".")&&!1===r)throw Error("invalid increment argument: identifier already exists");this.prerelease.push(e)}}if(t){let o=[t,e];!1===r&&(o=[t]),0===l(this.prerelease[0],t)?isNaN(this.prerelease[1])&&(this.prerelease=o):this.prerelease=o}break}default:throw Error(`invalid increment argument: ${e}`)}return this.raw=this.format(),this.build.length&&(this.raw+=`+${this.build.join(".")}`),this}}e.exports=h},425(e,t,r){let o=r(403);e.exports=(e,t,r=!1)=>{if(e instanceof o)return e;try{return new o(e,t)}catch(e){if(!r)return null;throw e}}},549(e){e.exports={MAX_LENGTH:256,MAX_SAFE_COMPONENT_LENGTH:16,MAX_SAFE_BUILD_LENGTH:250,MAX_SAFE_INTEGER:Number.MAX_SAFE_INTEGER||0x1fffffffffffff,RELEASE_TYPES:["major","premajor","minor","preminor","patch","prepatch","prerelease"],SEMVER_SPEC_VERSION:"2.0.0",FLAG_INCLUDE_PRERELEASE:1,FLAG_LOOSE:2}},887(e){e.exports="object"==typeof process&&process.env&&process.env.NODE_DEBUG&&/\bsemver\b/i.test(process.env.NODE_DEBUG)?(...e)=>console.error("SEMVER",...e):()=>{}},628(e){let t=/^[0-9]+$/,r=(e,r)=>{if("number"==typeof e&&"number"==typeof r)return e===r?0:e<r?-1:1;let o=t.test(e),s=t.test(r);return o&&s&&(e*=1,r*=1),e===r?0:o&&!s?-1:s&&!o?1:e<r?-1:1};e.exports={compareIdentifiers:r,rcompareIdentifiers:(e,t)=>r(t,e)}},948(e){let t=Object.freeze({loose:!0}),r=Object.freeze({});e.exports=e=>e?"object"!=typeof e?t:e:r},431(e,t,r){let{MAX_SAFE_COMPONENT_LENGTH:o,MAX_SAFE_BUILD_LENGTH:s,MAX_LENGTH:i}=r(549),n=r(887),a=(t=e.exports={}).re=[],c=t.safeRe=[],l=t.src=[],h=t.safeSrc=[],d=t.t={},p=0,E="[a-zA-Z0-9-]",f=[["\\s",1],["\\d",i],[E,s]],u=(e,t,r)=>{let o=(e=>{for(let[t,r]of f)e=e.split(`${t}*`).join(`${t}{0,${r}}`).split(`${t}+`).join(`${t}{1,${r}}`);return e})(t),s=p++;n(e,s,t),d[e]=s,l[s]=t,h[s]=o,a[s]=new RegExp(t,r?"g":void 0),c[s]=new RegExp(o,r?"g":void 0)};u("NUMERICIDENTIFIER","0|[1-9]\\d*"),u("NUMERICIDENTIFIERLOOSE","\\d+"),u("NONNUMERICIDENTIFIER",`\\d*[a-zA-Z-]${E}*`),u("MAINVERSION",`(${l[d.NUMERICIDENTIFIER]})\\.(${l[d.NUMERICIDENTIFIER]})\\.(${l[d.NUMERICIDENTIFIER]})`),u("MAINVERSIONLOOSE",`(${l[d.NUMERICIDENTIFIERLOOSE]})\\.(${l[d.NUMERICIDENTIFIERLOOSE]})\\.(${l[d.NUMERICIDENTIFIERLOOSE]})`),u("PRERELEASEIDENTIFIER",`(?:${l[d.NONNUMERICIDENTIFIER]}|${l[d.NUMERICIDENTIFIER]})`),u("PRERELEASEIDENTIFIERLOOSE",`(?:${l[d.NONNUMERICIDENTIFIER]}|${l[d.NUMERICIDENTIFIERLOOSE]})`),u("PRERELEASE",`(?:-(${l[d.PRERELEASEIDENTIFIER]}(?:\\.${l[d.PRERELEASEIDENTIFIER]})*))`),u("PRERELEASELOOSE",`(?:-?(${l[d.PRERELEASEIDENTIFIERLOOSE]}(?:\\.${l[d.PRERELEASEIDENTIFIERLOOSE]})*))`),u("BUILDIDENTIFIER",`${E}+`),u("BUILD",`(?:\\+(${l[d.BUILDIDENTIFIER]}(?:\\.${l[d.BUILDIDENTIFIER]})*))`),u("FULLPLAIN",`v?${l[d.MAINVERSION]}${l[d.PRERELEASE]}?${l[d.BUILD]}?`),u("FULL",`^${l[d.FULLPLAIN]}$`),u("LOOSEPLAIN",`[v=\\s]*${l[d.MAINVERSIONLOOSE]}${l[d.PRERELEASELOOSE]}?${l[d.BUILD]}?`),u("LOOSE",`^${l[d.LOOSEPLAIN]}$`),u("GTLT","((?:<|>)?=?)"),u("XRANGEIDENTIFIERLOOSE",`${l[d.NUMERICIDENTIFIERLOOSE]}|x|X|\\*`),u("XRANGEIDENTIFIER",`${l[d.NUMERICIDENTIFIER]}|x|X|\\*`),u("XRANGEPLAIN",`[v=\\s]*(${l[d.XRANGEIDENTIFIER]})(?:\\.(${l[d.XRANGEIDENTIFIER]})(?:\\.(${l[d.XRANGEIDENTIFIER]})(?:${l[d.PRERELEASE]})?${l[d.BUILD]}?)?)?`),u("XRANGEPLAINLOOSE",`[v=\\s]*(${l[d.XRANGEIDENTIFIERLOOSE]})(?:\\.(${l[d.XRANGEIDENTIFIERLOOSE]})(?:\\.(${l[d.XRANGEIDENTIFIERLOOSE]})(?:${l[d.PRERELEASELOOSE]})?${l[d.BUILD]}?)?)?`),u("XRANGE",`^${l[d.GTLT]}\\s*${l[d.XRANGEPLAIN]}$`),u("XRANGELOOSE",`^${l[d.GTLT]}\\s*${l[d.XRANGEPLAINLOOSE]}$`),u("COERCEPLAIN",`(^|[^\\d])(\\d{1,${o}})(?:\\.(\\d{1,${o}}))?(?:\\.(\\d{1,${o}}))?`),u("COERCE",`${l[d.COERCEPLAIN]}(?:$|[^\\d])`),u("COERCEFULL",l[d.COERCEPLAIN]+`(?:${l[d.PRERELEASE]})?`+`(?:${l[d.BUILD]})?`+"(?:$|[^\\d])"),u("COERCERTL",l[d.COERCE],!0),u("COERCERTLFULL",l[d.COERCEFULL],!0),u("LONETILDE","(?:~>?)"),u("TILDETRIM",`(\\s*)${l[d.LONETILDE]}\\s+`,!0),t.tildeTrimReplace="$1~",u("TILDE",`^${l[d.LONETILDE]}${l[d.XRANGEPLAIN]}$`),u("TILDELOOSE",`^${l[d.LONETILDE]}${l[d.XRANGEPLAINLOOSE]}$`),u("LONECARET","(?:\\^)"),u("CARETTRIM",`(\\s*)${l[d.LONECARET]}\\s+`,!0),t.caretTrimReplace="$1^",u("CARET",`^${l[d.LONECARET]}${l[d.XRANGEPLAIN]}$`),u("CARETLOOSE",`^${l[d.LONECARET]}${l[d.XRANGEPLAINLOOSE]}$`),u("COMPARATORLOOSE",`^${l[d.GTLT]}\\s*(${l[d.LOOSEPLAIN]})$|^$`),u("COMPARATOR",`^${l[d.GTLT]}\\s*(${l[d.FULLPLAIN]})$|^$`),u("COMPARATORTRIM",`(\\s*)${l[d.GTLT]}\\s*(${l[d.LOOSEPLAIN]}|${l[d.XRANGEPLAIN]})`,!0),t.comparatorTrimReplace="$1$2$3",u("HYPHENRANGE",`^\\s*(${l[d.XRANGEPLAIN]})\\s+-\\s+(${l[d.XRANGEPLAIN]})\\s*$`),u("HYPHENRANGELOOSE",`^\\s*(${l[d.XRANGEPLAINLOOSE]})\\s+-\\s+(${l[d.XRANGEPLAINLOOSE]})\\s*$`),u("STAR","(<|>)?=?\\s*\\*"),u("GTE0","^\\s*>=\\s*0\\.0\\.0\\s*$"),u("GTE0PRE","^\\s*>=\\s*0\\.0\\.0-0\\s*$")},286(e,t,r){r.d(t,{I:()=>o});let o=Symbol.for("controller frame handle")},355(e,t,r){r.d(t,{O:()=>a,T:()=>n});var o=r(423),s=r(425),i=r.n(s);let n={version:"0.1.0",build:"2b2adc6",date:"2026-11-21T03:49:58.249Z"};function a(){if(void 0===o.Tc)throw Error("@mercuryworkshop/scramjet is not loaded. Load scramjet before the controller.");!function(e,t,r){let o,s;if(o=i()(t),s=i()(r),!o||!s||(o.prerelease.length>0||s.prerelease.length>0?0!==o.compare(s):o.major!==s.major||o.minor!==s.minor)){let o;throw Error(`${e} version mismatch: this build expects ${!(o=i()(t))?t:o.prerelease.length>0?o.version:`${o.major}.${o.minor}.x`}, but the loaded runtime is ${r}`)}}("@mercuryworkshop/scramjet","2.1.0",o.Tc.version)}},805(e,t,r){r.d(t,{C:()=>o});class o{methods;id;sendRaw;counter=0;promiseCallbacks=new Map;constructor(e,t,r){this.methods=e,this.id=t,this.sendRaw=r}recieve(e){if(null==e||"object"!=typeof e)return;let t=e[this.id];if(null==t||"object"!=typeof t)return;let r=t.$type;if("response"===r){let e=t.$token,r=t.$data,o=t.$error,s=this.promiseCallbacks.get(e);if(!s)return;this.promiseCallbacks.delete(e),void 0!==o?s.reject(Error(o)):s.resolve(r)}else if("request"===r){let e=t.$method,r=t.$args;this.methods[e](r).then(e=>{this.sendRaw({[this.id]:{$type:"response",$token:t.$token,$data:e?.[0]}},e?.[1])}).catch(e=>{console.error(e),this.sendRaw({[this.id]:{$type:"response",$token:t.$token,$error:e?.toString()||"Unknown error"}},[])})}}call(e,t,r=[]){let o=this.counter++;return new Promise((s,i)=>{this.promiseCallbacks.set(o,{resolve:s,reject:i}),this.sendRaw({[this.id]:{$type:"request",$method:e,$args:t,$token:o}},r)})}}},986(e){let t=Object.getPrototypeOf({});function r(){return function(e){return"object"==typeof e&&null!==e&&!(e instanceof RegExp)&&!(e instanceof Date)}}function o(e){function o(e){return"constructor"!==e&&"prototype"!==e&&"__proto__"!==e}let s=Object.prototype.propertyIsEnumerable,i=e?.symbols?function(e){let t=Object.keys(e),r=Object.getOwnPropertySymbols(e);for(let o=0,i=r.length;o<i;++o)s.call(e,r[o])&&t.push(r[o]);return t}:Object.keys,n="function"==typeof e?.cloneProtoObject?e.cloneProtoObject:void 0,a="function"==typeof e?.isMergeableObject?e.isMergeableObject:r(),c=e?.onlyDefinedProperties===!0,l=e&&"function"==typeof e.mergeArray?e.mergeArray({clone:h,deepmerge:d,getKeys:i,isMergeableObject:a}):function(e,t){let r=e.length,o=t.length,s=0,i=Array(r+o);for(;s<r;++s)i[s]=h(e[s]);for(s=0;s<o;++s)i[s+r]=h(t[s]);return i};function h(e){return a(e)?Array.isArray(e)?function(e){let t=0,r=e.length,o=Array(r);for(;t<r;++t)o[t]=h(e[t]);return o}(e):function(e){let r,s,a,c={};if(n&&Object.getPrototypeOf(e)!==t)return n(e);let l=i(e);for(r=0,s=l.length;r<s;++r)o(a=l[r])&&(c[a]=h(e[a]));return c}(e):e}function d(e,r){if(c&&void 0===r)return h(e);let s=Array.isArray(r),p=Array.isArray(e);return"object"!=typeof r||null===r?r:a(e)?s&&p?l(e,r):s!==p?h(r):function(e,r){let s,l,p,E={},f=i(e),u=i(r);for(s=0,l=f.length;s<l;++s)o(p=f[s])&&-1===u.indexOf(p)&&(E[p]=h(e[p]));for(s=0,l=u.length;s<l;++s)if(o(p=u[s]))if(p in e)-1!==f.indexOf(p)&&(n&&a(r[p])&&Object.getPrototypeOf(r[p])!==t?E[p]=n(r[p]):E[p]=d(e[p],r[p]));else{if(c&&void 0===r[p])continue;E[p]=h(r[p])}return E}(e,r):h(r)}return e?.all?function(){let e;switch(arguments.length){case 0:return{};case 1:return h(arguments[0]);case 2:return d(arguments[0],arguments[1])}for(let t=0,r=arguments.length;t<r;++t)e=d(e,arguments[t]);return e}:d}e.exports=o,e.exports.default=o,e.exports.deepmerge=o,Object.defineProperty(e.exports,"isMergeableObject",{get:r})},235(e,t,r){r.d(t,{Sr:()=>s}),WebSocket.CLOSED,WebSocket.CONNECTING,WebSocket.OPEN,EventTarget;let o=[101,204,205,304];class s extends Response{url;rawHeaders;redirected=!1;static fromTransferrableResponse(e,t){let r=new s(o.includes(e.status)?void 0:e.body,{headers:new Headers(e.headers),status:e.status,statusText:e.statusText});return r.url=t,r.redirected=e.status>=300&&e.status<400&&void 0!==e.headers.location,r.rawHeaders=e.headers,r}static fromNativeResponse(e){let t=new s(o.includes(e.status)?void 0:e.body,{headers:e.headers,status:e.status,statusText:e.statusText});return t.url=e.url,t.rawHeaders=[...e.headers],t.redirected=e.redirected,t}}},423(e,t,r){r.d(t,{Cx:()=>p,Oy:()=>J,Tc:()=>Q,cP:()=>o,ht:()=>V,k_:()=>i,mK:()=>l,sb:()=>f,uh:()=>d});let{CookieJar:o,IncrementalHtmlRewriter:s,Plugin:i,SCRAMJETCLIENT:n,SCRAMJETCLIENTNAME:a,ScramjetClient:c,ScramjetFetchHandler:l,ScramjetFetchTrackedClient:h,ScramjetHeaders:d,Tap:p,createLocationProxy:E,defaultConfig:f,defaultConfigDev:u,flagEnabled:m,getOwnPropertyDescriptorHandler:R,getRewriter:I,getScriptBlockTypeString:y,htmlRules:g,isArchiveMimeType:$,isAudioOrVideoMimeType:O,isFontMimeType:L,isHtmlMimeType:N,isImageMimeType:S,isInlineDisplayableMimeType:w,isJavascriptMimeType:A,isJavascriptMimeTypeEssenceMatch:C,isModuleScriptType:v,isScriptType:b,isScriptableMimeType:T,isXmlMimeType:j,isZipBasedMimeType:k,isdedicated:P,isshared:x,issw:D,iswindow:U,isworker:M,parseMimeType:F,rewriteBlob:G,rewriteCss:_,rewriteHtml:X,rewriteJs:W,rewriteJsInner:B,rewriteSrcset:H,rewriteUrl:J,rewriteWorkers:q,setWasm:V,unrewriteBlob:z,unrewriteCss:K,unrewriteHtml:Y,unrewriteUrl:Z,versionInfo:Q}=globalThis.$scramjet}},t={};function r(o){var s=t[o];if(void 0!==s)return s.exports;var i=t[o]={exports:{}};return e[o](i,i.exports,r),i.exports}r.n=e=>{var t=e&&e.__esModule?()=>e.default:()=>e;return r.d(t,{a:t}),t},r.d=(e,t)=>{for(var o in t)r.o(t,o)&&!r.o(e,o)&&Object.defineProperty(e,o,{enumerable:!0,get:t[o]})},r.o=(e,t)=>Object.prototype.hasOwnProperty.call(e,t),r.r=e=>{"undefined"!=typeof Symbol&&Symbol.toStringTag&&Object.defineProperty(e,Symbol.toStringTag,{value:"Module"}),Object.defineProperty(e,"__esModule",{value:!0})};var o={};(()=>{r.r(o),r.d(o,{Controller:()=>O,Frame:()=>L,ManagedPlugin:()=>h,config:()=>c,versionInfo:()=>a.T});var e=r(805),t=r(235),s=r(986),i=r(423),n=r(286),a=r(355);let c={prefix:"/~/sj/",scramjetPath:"/scramjet/scramjet.js",injectPath:"/controller/controller.inject.js",wasmPath:"/scramjet/scramjet.wasm",virtualWasmPath:"scramjet.wasm.js",codec:{encode:e=>e?encodeURIComponent(e):e,decode:e=>e?decodeURIComponent(e):e}},l={flags:{...i.sb.flags,allowFailedIntercepts:!0},maskedfiles:["inject.js","scramjet.wasm.js"]};class h extends i.k_{frame=null;dependencies=[];constructor(e,t){super(e),this.dependencies=t}install(e){this.frame=e}}let d="state",p="cookies",E=null;function f(e){return"object"==typeof e&&null!==e&&"number"==typeof e.updatedAt&&Number.isFinite(e.updatedAt)&&"string"==typeof e.cookies?e:null}function u(e){return new Promise((t,r)=>{e.onsuccess=()=>t(e.result),e.onerror=()=>r(e.error??Error("IndexedDB request failed"))})}function m(e){return new Promise((t,r)=>{e.oncomplete=()=>t(),e.onabort=()=>r(e.error??Error("IndexedDB transaction aborted")),e.onerror=()=>r(e.error??Error("IndexedDB transaction failed"))})}function R(){return E||(E=new Promise((e,t)=>{let r=indexedDB.open("__scramjet_controller",1);r.onupgradeneeded=()=>{let e=r.result;e.objectStoreNames.contains(d)||e.createObjectStore(d)},r.onsuccess=()=>e(r.result),r.onerror=()=>t(r.error??Error("Failed to open cookie database"))}))}async function I(){try{let e=(await R()).transaction(d,"readonly"),t=e.objectStore(d),r=await u(t.get(p));return await m(e),f(r)}catch(e){return console.error("Failed to read persisted controller cookies:",e),null}}async function y(e,t){try{let r=(await R()).transaction(d,"readwrite"),o=r.objectStore(d),s=f(await u(o.get(p))),i=Math.max(Date.now(),t+1,(s?.updatedAt??0)+1);return o.put({updatedAt:i,cookies:e},p),await m(r),i}catch(e){return console.error("Failed to persist controller cookies:",e),t}}function g(){return Math.random().toString(36).substring(2,10)}let $=(0,s.deepmerge)();class O{init;id;config;scramjetConfig;prefix;cookieJar=new i.cP;frames=[];serviceWorkerController;guardServiceWorkerRevive=!0;ready;readyResolve;isReady=!1;rpc;port=null;transport;cookieUpdatedAt=0;cookieSyncPromise=null;cookieSyncDirty=!0;cookieSyncChannel=new BroadcastChannel("__scramjet_controller_channel");wasmAlreadyFetched=!1;wasmPayload=null;onTabChannelMessage=e=>{this.rpc.recieve(e.data)};onCookieSyncMessage=e=>{let t="object"==typeof e.data&&null!==e.data?e.data.updatedAt:void 0;"number"!=typeof t||t<=this.cookieUpdatedAt||(this.cookieSyncDirty=!0,this.loadSavedCookies())};async loadScramjetWasm(){if(this.wasmAlreadyFetched)return;let e=await fetch(this.config.wasmPath);(0,i.ht)(await e.arrayBuffer()),this.wasmAlreadyFetched=!0}methods={ready:async()=>{this.readyResolve(),setTimeout(()=>{this.guardServiceWorkerRevive=!1},5e3)},request:async e=>{let t=new URL(e.rawUrl).pathname,r=this.frames.find(e=>t.startsWith(e.prefix));if(!r)throw Error("No frame found for request");try{if(await this.loadSavedCookies(),t===r.prefix+this.config.virtualWasmPath){if(!this.wasmPayload){let e=await fetch(this.config.wasmPath),t=await e.arrayBuffer(),r=btoa(new Uint8Array(t).reduce((e,t)=>(e.push(String.fromCharCode(t)),e),[]).join(""));this.wasmPayload=`self.WASM = '${r}';`}return[{body:this.wasmPayload,status:200,statusText:"OK",headers:[["Content-Type","application/javascript"]]},[]]}let o=i.uh.fromRawHeaders(e.initialHeaders),s=await r.fetchHandler.handleFetch({initialHeaders:o,rawClientUrl:e.rawClientUrl?new URL(e.rawClientUrl):void 0,rawUrl:new URL(e.rawUrl),rawReferrer:e.rawReferrer,rawDestination:e.destination,method:e.method,mode:e.mode,referrer:e.referrer,body:e.body,cache:e.cache,clientId:e.clientId});return[{body:s.body,status:s.status,statusText:s.statusText,headers:s.headers.toRawHeaders()},s.body instanceof ReadableStream||s.body instanceof ArrayBuffer?[s.body]:[]]}catch(o){let t={setResponse:void 0,suppressError:!1};if(await i.Cx.dispatch(r.hooks.error.request,{rawrequest:e,error:o},t),t.suppressError||console.error("Error in controller request handler:",o),t.setResponse)return[t.setResponse,[]];throw o}},initRemoteTransport:async t=>{let r=new e.C({request:async({remote:e,method:t,body:r,headers:o})=>{let s=await this.transport.request(new URL(e),t,r,o,void 0);return[s,[s.body]]},sendSetCookie:async({cookies:e,options:t})=>{await this.loadSavedCookies(!0),t?.clear&&this.cookieJar.clear(),this.applyCookieSyncEntries(e),await this.persistCookies(),await this.propagateCookieSync(e,t)},connect:async({url:e,protocols:t,requestHeaders:r,port:o})=>{let s,i=new Promise(e=>s=e),[n,a]=this.transport.connect(new URL(e),t,r,(e,t)=>{s({result:"success",protocol:e,extensions:t})},e=>{o.postMessage({type:"data",data:e},e instanceof ArrayBuffer?[e]:[])},(e,t)=>{o.postMessage({type:"close",code:e,reason:t})},e=>{s({result:"failure",error:e})});return o.onmessageerror=e=>{console.error("Transport port messageerror (this should never happen!)",e)},o.onmessage=({data:e})=>{"data"===e.type?n(e.data):"close"===e.type&&a(e.code,e.reason)},[await i,[]]}},"transport",(e,r)=>t.postMessage(e,r));t.onmessageerror=e=>{console.error("Transport port messageerror (this should never happen!)",e)},t.onmessage=e=>{r.recieve(e.data)},r.call("ready",void 0,[])}};constructor(t){this.init=t,(0,a.O)(),this.id=g(),this.config=$(c,t.config||{}),this.scramjetConfig=$(l,i.sb),this.scramjetConfig=$(this.scramjetConfig,t.scramjetConfig||{}),this.prefix=this.config.prefix+this.id+"/",this.serviceWorkerController=t.serviceworker,this.ready=Promise.all([new Promise(e=>{this.readyResolve=e}),this.loadScramjetWasm(),this.loadSavedCookies(!0)]).then(()=>void 0),this.rpc=new e.C(this.methods,"tabchannel-"+this.id,(e,t)=>{if(!this.port)throw Error("Port not found");this.port.postMessage(e,t)}),this.transport=t.transport,this.cookieSyncChannel.addEventListener("message",this.onCookieSyncMessage),this.setupMessagePort(),navigator.serviceWorker.addEventListener("message",e=>{if(e.data?.$controller$setCookie&&"object"==typeof e.data.$controller$setCookie){let t=e.data.$controller$setCookie;t.options?.clear&&this.cookieJar.clear(),this.applyCookieSyncEntries(t.cookies),"string"==typeof t.id&&this.serviceWorkerController.postMessage({$sw$setCookieDone:{id:t.id}});return}if(e.data.$controller$swrevive){if(this.guardServiceWorkerRevive)return;this.setupMessagePort()}})}setupMessagePort(){if(this.port){this.port.removeEventListener("message",this.onTabChannelMessage);try{this.port.close()}catch{}this.port=null}let e=new MessageChannel;this.port=e.port1,this.port.addEventListener("message",this.onTabChannelMessage),this.port.start(),this.serviceWorkerController.postMessage({$controller$init:{prefix:this.prefix,id:this.id}},[e.port2])}applyCookieSyncEntries(e){if(Array.isArray(e))for(let t of e)"string"==typeof t?.url&&"string"==typeof t.cookie&&this.cookieJar.setCookies(t.cookie,new URL(t.url))}async propagateCookieSync(e,t={}){this.port&&await this.rpc.call("sendSetCookie",{cookies:e,options:t})}async loadSavedCookies(e=!1){if(e||this.cookieSyncDirty)return this.cookieSyncPromise||(this.cookieSyncPromise=(async()=>{let e=await I();e&&e.updatedAt>this.cookieUpdatedAt&&(this.cookieJar.load(e.cookies),this.cookieUpdatedAt=e.updatedAt),this.cookieSyncDirty=!1})().finally(()=>{this.cookieSyncPromise=null})),this.cookieSyncPromise}async persistCookies(){let e=await y(this.cookieJar.dump(),this.cookieUpdatedAt);e<=this.cookieUpdatedAt||(this.cookieUpdatedAt=e,this.cookieSyncDirty=!1,this.cookieSyncChannel.postMessage({updatedAt:e}))}setTransport(e){for(let t of(this.transport=e,this.frames))t.controller.transport=e,t.fetchHandler.client.transport=e}createFrame(e,t={}){if(!this.ready)throw Error("Controller is not ready! Try awaiting controller.wait()");let r=new L(this,e??=document.createElement("iframe"),t);return this.frames.push(r),r}async wait(){await this.ready}}class L{controller;element;options;id;prefix;fetchHandler;hooks;get context(){return{config:this.controller.scramjetConfig,prefix:new URL(this.prefix,location.href),cookieJar:this.controller.cookieJar,interface:{getInjectScripts:function e(t,r,o,s,i,n){return(a,c,l,h)=>{var d;return[h(t.scramjetPath),h(o.href+t.virtualWasmPath),h(t.injectPath),h("data:text/javascript;charset=utf-8;base64,"+(d=`
					document.querySelectorAll("script[scramjet-injected]").forEach(script => script.remove());
					$scramjetController.load({
						config: ${JSON.stringify(t)},
						sjconfig: ${JSON.stringify(r)},
						prefix: new URL("${o.href}"),
						cookies: ${JSON.stringify(s.dump())},
						yieldGetInjectScripts: ${e.toString()},
						codecEncode: ${i.toString()},
						codecDecode: ${n.toString()},
						initHeaders: ${JSON.stringify(l.headers??[])},
						history: ${JSON.stringify(l.history??[])},
					})
				`,btoa(new TextEncoder().encode(d).reduce((e,t)=>(e.push(String.fromCharCode(t)),e),[]).join(""))))]}}(this.controller.config,this.controller.scramjetConfig,new URL(this.prefix,location.href),this.controller.cookieJar,this.controller.config.codec.encode,this.controller.config.codec.decode),getWorkerInjectScripts:(e,t,r)=>{var o;let s="";return s+=r(this.controller.config.scramjetPath),s+=r(this.prefix+this.controller.config.virtualWasmPath),s+=r("data:text/javascript;charset=utf-8;base64,"+(o=`
					(()=>{
						const { ScramjetClient, CookieJar, setWasm } = $scramjet;

						setWasm(Uint8Array.from(atob(self.WASM), (c) => c.charCodeAt(0)));
						delete self.WASM;

						const sjconfig = ${JSON.stringify(this.controller.scramjetConfig)};
						const prefix = new URL("${this.prefix}", location.href);

						const context = {
							config: sjconfig,
							prefix,
							interface: {
								codecEncode: ${this.controller.config.codec.encode.toString()},
								codecDecode: ${this.controller.config.codec.decode.toString()},
							},
						};

						const client = new ScramjetClient(globalThis, {
							context,
							transport: null,
						});

						client.hook();
					})();
					`,btoa(new TextEncoder().encode(o).reduce((e,t)=>(e.push(String.fromCharCode(t)),e),[]).join(""))))},codecEncode:this.controller.config.codec.encode,codecDecode:this.controller.config.codec.decode}}}plugins=[];constructor(e,r,o={}){for(const s of(this.controller=e,this.element=r,this.options=o,this.id=g(),this.prefix=this.controller.prefix+this.id+"/",this.fetchHandler=new i.mK({crossOriginIsolated:self.crossOriginIsolated,context:this.context,transport:e.transport,async sendSetCookie(t,r){await e.persistCookies(),await e.propagateCookieSync(t.map(({url:e,cookie:t})=>({url:e.href,cookie:t})),r)},fetchBlobUrl:async e=>t.Sr.fromNativeResponse(await fetch(e)),fetchDataUrl:async e=>t.Sr.fromNativeResponse(await fetch(e))}),this.hooks={fetch:this.fetchHandler.hooks.fetch,init:i.Cx.create(),error:i.Cx.create()},r[n.I]=this,this.plugins=o.plugins??[],this.plugins)){for(const e of s.dependencies)if(!this.plugins.find(t=>t.name===e))throw Error(`Dependency ${e} not found for plugin ${s.name}`);s.install(this)}}getPlugin(e){let t=this.plugins.find(t=>t.name===e);if(!t)throw Error(`Plugin ${e} not found`);return t}back(){this.element.contentWindow?.history.back()}forward(){this.element.contentWindow?.history.forward()}reload(){this.element.contentWindow?.location.reload()}go(e){let t=(0,i.Oy)(e,this.context,{origin:new URL(location.href),base:new URL(location.href)});this.element.src=t}}})(),$scramjetController=o})();
//# sourceMappingURL=controller.api.js.map
;
// ProxyBred's Scramjet layer (AGPL-3.0). Scramjet tabs get their own iframe laid over GUST's frame.
// Anything that fails returns false (or calls host.fallback), and GUST loads the page as before.
(() => {
  const BASE = "/proxybred/", PREFIX = BASE + "~/sj/";
  const SETUP_MS = 30000, PAGE_MS = 35000, RETRY_MS = 45000; // free relays can take ~30 s to wake
  const BAD = (s) => s === 403 || s === 429 || s >= 500;
  const SANDBOX = "allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads allow-presentation allow-storage-access-by-user-activation";
  const tabs = new Map();       // tab id -> entry
  const gustOnly = new Set();   // "tabId host" pairs that should use GUST this session
  let host, setup, Transport, controller, wisp, broken = "", brokenAt = 0;

  const within = (p, ms, what) => new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error(what + " timed out")), ms);
    p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); });
  });
  const key = (id, url) => { try { return id + " " + new URL(url).hostname; } catch { return id + " " + url; } };

  async function start() {
    if (!("serviceWorker" in navigator)) throw new Error("no service worker support");
    if (!window.$scramjet || !window.$scramjetController) throw new Error("Scramjet files did not load");
    // Listen before registering: on a first visit the worker can take over the page before we start waiting.
    const sw = navigator.serviceWorker;
    sw.getRegistration("/purest/").then(r => r && r.scope.endsWith("/purest/") && r.unregister()).catch(() => {});
    const tookOver = new Promise((r) => sw.addEventListener("controllerchange", r, { once: true }));
    const reg = await sw.register(BASE + "sw.js", { scope: BASE });
    await sw.ready;
    // Best effort only: the worker still serves Scramjet frames if it hasn't claimed this page yet.
    if (!sw.controller) await Promise.race([tookOver, new Promise((r) => setTimeout(r, 3000))]);
    Transport = (await import(BASE + "sj/libcurl-transport.mjs")).default;
    wisp = host.wisp();
    controller = new $scramjetController.Controller({
      serviceworker: reg.active,
      transport: new Transport({ wisp }),
      config: { prefix: PREFIX, scramjetPath: BASE + "sj/scramjet.js", injectPath: BASE + "sj/controller.inject.js", wasmPath: BASE + "sj/scramjet.wasm" },
    });
    await controller.wait();
  }

  function decode(entry) {
    try {
      const href = entry.el.contentWindow.location.href;
      if (!href.includes(PREFIX)) return null;
      return $scramjet.unrewriteUrl(href, entry.frame.context);
    } catch { return null; }
  }

  function drop(id) {
    const e = tabs.get(id);
    if (!e) return;
    tabs.delete(id);
    const i = controller.frames.indexOf(e.frame);
    if (i !== -1) controller.frames.splice(i, 1);
    e.box.remove();
  }

  function create(id) {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;z-index:3;display:none;background:#fff";
    const el = document.createElement("iframe");
    el.setAttribute("sandbox", SANDBOX);
    el.setAttribute("allow", "clipboard-read *; clipboard-write *; fullscreen *; autoplay *; encrypted-media *; camera *; microphone *; gamepad *");
    el.style.cssText = "width:100%;height:100%;border:0;background:#fff;color-scheme:light";
    const chip = document.createElement("button");
    chip.textContent = "Use backup engine";
    chip.title = "This page is running on Scramjet. Reload it with the backup engine if it looks broken.";
    chip.style.cssText = "position:absolute;right:10px;bottom:10px;padding:6px 12px;border-radius:999px;border:1px solid var(--ac);background:#111c;color:#fff;font:12px system-ui;cursor:pointer;opacity:.75";
    box.append(el, chip);
    host.parent().appendChild(box);
    const entry = { id, box, el, frame: controller.createFrame(el), url: "", title: "", waiting: null, live: false, status: new Map() };

    const note = (request, status) => {
      if (!["iframe", "document", "frame"].includes(request.rawDestination) || (status >= 300 && status < 400)) return;
      let url = "";
      try { url = $scramjet.unrewriteUrl(request.rawUrl.href, entry.frame.context); } catch {}
      entry.status.set(url, status);
      if (entry.waiting) entry.waiting(!BAD(status), "HTTP " + status);
    };
    entry.frame.hooks.fetch.response && $scramjet.Plugin && (() => {
      const plugin = new $scramjet.Plugin("proxybred-watch");
      plugin.tap(entry.frame.hooks.fetch.response, (ctx, props) => note(ctx.request, props.response.status));
      plugin.tap(entry.frame.hooks.error.request, (ctx) => note({ rawDestination: ctx.rawrequest.destination, rawUrl: new URL(ctx.rawrequest.rawUrl) }, 599));
    })();

    // Later navigations (link clicks, form posts) that end badly also go to GUST.
    el.addEventListener("load", () => {
      if (!entry.live) return;
      const url = decode(entry);
      if (url && BAD(entry.status.get(url))) giveUp(id, url);
    });
    chip.onclick = () => giveUp(id, decode(entry) || entry.url);
    tabs.set(id, entry);
    return entry;
  }

  function giveUp(id, url) {
    gustOnly.add(key(id, url));
    drop(id);
    host.fallback(id, url);
  }

  // Resolves true once Scramjet has the page, false if the caller should use GUST.
  async function open(id, url, signal) {
    if (broken && Date.now() - brokenAt > RETRY_MS) { broken = ""; setup = null; }   // try Scramjet again after a while instead of giving up for the whole session
    if (broken || gustOnly.has(key(id, url))) { drop(id); return false; }
    try {
      await (setup ||= within(start(), SETUP_MS, "Scramjet setup"));
    } catch (e) {
      broken = e.message; brokenAt = Date.now(); setup = null;
      host.log("Scramjet unavailable (" + broken + "), using the backup engine");
      return false;
    }
    if (signal.aborted) return false;
    try {
      if (host.wisp() !== wisp) controller.setTransport(new Transport({ wisp: (wisp = host.wisp()) }));
      const entry = tabs.get(id) || create(id);
      entry.live = false;
      entry.url = url;
      entry.status.clear();
      entry.title = "";
      await within(new Promise((ok, no) => {
        entry.waiting = (good, why) => (good ? ok() : no(new Error(why)));
        signal.addEventListener("abort", () => no(new Error("stopped")), { once: true });
        entry.frame.go(url);
      }), PAGE_MS, "page load");
      entry.waiting = null;
      entry.live = true;
      sync();
      return true;
    } catch (e) {
      // A newer navigation in the same tab owns the frame now; leave it alone.
      if (tabs.get(id)?.url === url) drop(id);
      if (!signal.aborted) host.log("Scramjet could not load " + url + " (" + e.message + "), using the backup engine");
      return false;
    }
  }

  // DuckDuckGo result links point at a redirect page. Open the real address instead.
  function unwrap(url) {
    try {
      const u = new URL(url), t = u.searchParams.get("uddg");
      if (/(^|\.)duckduckgo\.com$/.test(u.hostname) && u.pathname === "/l/" && /^https?:/i.test(t)) return t;
    } catch {}
    return url;
  }

  // Catch the click itself, so a result that asks for a new window or the top frame still opens.
  function watchLinks(id, entry) {
    let doc;
    try { doc = entry.el.contentDocument; } catch { return; }
    if (!doc || doc.proxyBredWatched) return;
    doc.proxyBredWatched = true;
    doc.addEventListener("click", (ev) => {
      const a = ev.target.closest?.("a[href]");
      if (!a) return;
      let link = "";
      try { link = new URL(a.getAttribute("scramjet-attr-href") ?? a.href, entry.url).href; } catch { return; }
      const real = unwrap(link);
      if (real === link) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      host.visit(id, real);
    }, true);
  }

  // Open search-result and new-tab links inside ProxyBred.
  function onClick(entry, e) {
    const a = e.target.closest?.("a[href]");
    if (!a || (e.button !== 0 && e.button !== 1)) return;
    let url = a.href;
    try { if (url.includes(PREFIX)) url = $scramjet.unrewriteUrl(url, entry.frame.context); } catch { return; }
    if (!/^https?:/i.test(url)) return;
    const real = host.unwrap(url);
    const newTab = a.target === "_blank" || e.button === 1 || e.ctrlKey || e.metaKey;
    if (!newTab && real === url) return; // ordinary link: leave it to the page
    e.preventDefault();
    e.stopImmediatePropagation();
    if (newTab) host.newTab(real);
    else entry.frame.go(real);
  }

  function hookLinks(entry) {
    try {
      const doc = entry.el.contentDocument;
      if (!doc || doc === entry.hooked) return;
      entry.hooked = doc;
      for (const type of ["click", "auxclick"]) doc.addEventListener(type, (e) => onClick(entry, e), true);
    } catch {}
  }

  // GUST's own frames: open DuckDuckGo results from here, ahead of any handler inside the page.
  const gustDocs = new WeakSet();
  function hookGust() {
    for (const f of host.parent()?.querySelectorAll("iframe") || []) {
      if ([...tabs.values()].some((e) => e.el === f)) continue;
      let doc;
      try { doc = f.contentDocument; } catch { continue; }
      if (!doc?.defaultView || gustDocs.has(doc)) continue;
      gustDocs.add(doc);
      doc.defaultView.addEventListener("click", (ev) => {
        const a = ev.target.closest?.("a[href]");
        const id = host.active(), tab = host.tab(id);
        if (!a || !tab || ev.button !== 0) return;
        let link = "";
        try { link = new URL(a.getAttribute("href"), tab.url).href; } catch { return; }
        const real = unwrap(link);
        if (real === link) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (ev.ctrlKey || ev.metaKey) host.newTab(real);
        else host.visit(id, real);
      }, true);
    }
  }

  // Show the right frame, and copy in-page navigation back to GUST's address bar.
  function sync() {
    hookGust();
    for (const [id, e] of tabs) {
      const tab = host.tab(id);
      if (!tab || !/^https?:/i.test(tab.url)) { drop(id); continue; }
      e.box.style.display = id === host.active() ? "block" : "none";
      if (!e.live) continue;
      hookLinks(e);
      watchLinks(id, e);
      const url = decode(e);
      let title = "";
      try { title = e.el.contentDocument.title; } catch {}
      if (url && url !== e.url) { e.url = url; host.navigated(id, url); }
      if (title && title !== e.title) { e.title = title; host.titled(id, title); }
    }
  }

  window.ProxyBredSJ = {
    unwrap,
    init(h) { host = h; setInterval(sync, 250); setup = within(start(), SETUP_MS, "Scramjet setup"); setup.catch(() => {}); },
    open, drop, sync,
    has: (id, url) => tabs.get(id)?.live && tabs.get(id).url === url,
  };
})();
