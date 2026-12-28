(()=>{var re={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};function at(t){return String(t??"").replace(/[&<>"']/g,(e)=>re[e])}var ie=/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/;function tt(t,{allowHttp:e=!1}={}){let s=String(t??"").trim();if(!s||ie.test(s)||/[\\"'<>]/.test(s)||s.startsWith("//"))return"";if(/&#/i.test(s))return"";if(/^https?:\/\//i.test(s))try{let n=new URL(s);if(n.username||n.password)return"";return(e?["http:","https:"]:["https:"]).includes(n.protocol)?n.href:""}catch{return""}if(/^[a-z][a-z0-9+.-]*:/i.test(s)||s.includes(":"))return"";return s}function oe(t){let e=Number(t);if(!Number.isFinite(e))return"--:--:--";let s=Math.max(0,Math.floor(e)),n=Math.floor(s/86400);s%=86400;let o=Math.floor(s/3600);s%=3600;let a=Math.floor(s/60),r=s%60,d=[o,a,r].map((g)=>String(g).padStart(2,"0")).join(":");return n?`${n}天 ${d}`:d}function le(t,e=0){let s=Number(t);if(!Number.isFinite(s))return"—";return new Intl.NumberFormat("zh-CN",{maximumFractionDigits:e}).format(s)}function ce(t,e=200){let s;return function(...o){clearTimeout(s),s=setTimeout(()=>t.apply(this,o),Math.max(0,Number(e)||0))}}function de(...t){let e=[],s=(n)=>{if(!n)return;if(Array.isArray(n))n.forEach(s);else if(typeof n==="object")Object.entries(n).forEach(([o,a])=>a&&e.push(o));else e.push(String(n))};return t.forEach(s),e.join(" ")}var _t={escapeHtml:at,safeUrl:tt,formatCountdown:oe,formatNumber:le,debounce:ce,clsx:de};var ue=new Set(["__proto__","constructor","prototype"]),pe=/^[A-Za-z0-9._:-]{1,80}$/,he=new TextEncoder;function nt(t){return he.encode(typeof t==="string"?t:JSON.stringify(t)).length}function Q(t,e=0){if(e>32)throw Error("导入数据嵌套过深");if(t===null||["string","number","boolean"].includes(typeof t))return t;if(Array.isArray(t))return t.map((n)=>Q(n,e+1));if(typeof t!=="object")throw Error("导入数据包含不支持的值");let s={};for(let[n,o]of Object.entries(t)){if(ue.has(n))continue;s[n]=Q(o,e+1)}return s}function fe(){let t=new Map;return{get length(){return t.size},key(e){return[...t.keys()][e]??null},getItem(e){return t.has(e)?t.get(e):null},setItem(e,s){t.set(String(e),String(s))},removeItem(e){t.delete(String(e))}}}class rt{constructor(t,e={}){this.storage=t||fe(),this.namespace=String(e.namespace||"solrelay"),this.maxValueBytes=e.maxValueBytes||524288,this.maxImportBytes=e.maxImportBytes||1048576}_physicalKey(t){if(typeof t!=="string"||!pe.test(t))throw TypeError("存储键必须是 1-80 位安全字符");return`${this.namespace}:${t}`}get(t,e=null){try{let s=this.storage.getItem(this._physicalKey(t));if(s==null)return e;let n=JSON.parse(s);return Q(n)}catch{return e}}set(t,e){try{let s=JSON.stringify(Q(e));if(nt(s)>this.maxValueBytes)return!1;return this.storage.setItem(this._physicalKey(t),s),!0}catch{return!1}}remove(t){try{return this.storage.removeItem(this._physicalKey(t)),!0}catch{return!1}}keys(){let t=`${this.namespace}:`,e=[];for(let s=0;s<this.storage.length;s+=1){let n=this.storage.key(s);if(n?.startsWith(t))e.push(n.slice(t.length))}return e}exportAll(){let t={};for(let e of this.keys()){let s=this.get(e);if(s!==null)t[e]=s}return t}importAll(t,{replace:e=!1}={}){try{if(typeof t==="string"&&nt(t)>this.maxImportBytes)throw Error("导入文件超过体积限制");let s=typeof t==="string"?JSON.parse(t):t;if(!s||Array.isArray(s)||typeof s!=="object")throw Error("导入内容必须是 JSON 对象");let n=Q(s),o=Object.entries(n),a=[],r=0;for(let[g,i]of o){let v=this._physicalKey(g),w=JSON.stringify(i),l=nt(w);if(l>this.maxValueBytes)throw Error(`键 ${g} 超过单项体积限制`);if(r+=l,r>this.maxImportBytes)throw Error("导入文件超过体积限制");a.push([g,v,w])}if(e)this.keys().forEach((g)=>this.remove(g));let d=[];for(let[g,i,v]of a)this.storage.setItem(i,v),d.push(g);return{ok:d.length===a.length,imported:d,error:""}}catch(s){return{ok:!1,imported:[],error:s.message||"导入失败"}}}}class it{constructor({win:t,fetcher:e,basePath:s="../../"}={}){this.win=t||globalThis.window||globalThis,this.fetcher=e||this.win.fetch?.bind(this.win)||globalThis.fetch?.bind(globalThis),this.basePath=String(s||"./").replace(/\/?$/,"/"),this.sources={}}getStaticData(){let t=this.win.WF_DATA;if(!t||typeof t!=="object")throw Error("window.WF_DATA 未加载");return{generatedAt:t.generatedAt||"",items:Array.isArray(t.items)?t.items:[],quests:Array.isArray(t.quests)?t.quests:[],groups:Array.isArray(t.groups)?t.groups:[],questArcs:Array.isArray(t.questArcs)?t.questArcs:[],ampParts:t.ampParts||{},modular:t.modular||{}}}async fetchJson(t,{optional:e=!1}={}){if(typeof this.fetcher!=="function"){if(e)return null;throw Error("当前环境不支持 fetch")}try{let s=await this.fetcher(t,{headers:{Accept:"application/json"}});if(!s?.ok)throw Error(`HTTP ${s?.status||"error"}`);let n=await s.json();if(!n||typeof n!=="object")throw Error("响应不是 JSON 对象");return n}catch(s){if(e)return null;throw s}}async _firstJson(t,e,s=!1){for(let[n,o]of e)try{let a=await this.fetchJson(n);return this.sources[t]=o,a}catch{}if(this.sources[t]="unavailable",s)throw Error(`${t} 数据不可用`);return null}async initialize(){return this.getStaticData()}_embedded(t){let e=this.win?.__SOLRELAY_EMBED__;return e&&typeof e==="object"?e[t]??null:null}async loadMarketJunk({refresh:t=!1}={}){let e=t?"?refresh=1":"";if(this.win?.location?.protocol!=="file:"){let o=await this._firstJson("junk",[[`/api/market/junk${e}`,"api"],[`${this.basePath}market/junk.json`,"static"]]);if(o)return o}let n=this._embedded("junk");if(n)return this.sources.junk="embedded",n;return null}async loadMarketBaro({refresh:t=!1}={}){let e=t?"?refresh=1":"";if(this.win?.location?.protocol!=="file:"){let o=await this._firstJson("baro",[[`/api/market/baro${e}`,"api"],[`${this.basePath}market/baro.json`,"static"]]);if(o)return o}let n=this._embedded("baro");if(n)return this.sources.baro="embedded",n;return null}async loadBounties({refresh:t=!1}={}){let e=t?"?refresh=1":"";if(this.win?.location?.protocol!=="file:"){let o=await this._firstJson("bounties",[[`/api/bounties${e}`,"api"],[`${this.basePath}market/bounties.json`,"static"]]);if(o)return o}let n=this._embedded("bounties");if(n)return this.sources.bounties="embedded",n;return null}async loadOfficialNews(){if(this.win?.location?.protocol!=="file:"){let s=await this._firstJson("news",[[`${this.basePath}news/official-zh.json`,"static"],[`${this.basePath}market/news.json`,"static"]]);if(s)return s}let e=this._embedded("news");if(e)return this.sources.news="embedded",e;return null}async loadWeeklyBrief(){if(this.win?.location?.protocol!=="file:"){let s=await this._firstJson("weeklyBrief",[[`${this.basePath}market/weekly-brief.json`,"static"]]);if(s)return s}let e=this._embedded("weeklyBrief");if(e)return this.sources.weeklyBrief="embedded",e;return null}async loadWorldState(){if(this.win?.location?.protocol==="file:")return this.sources.worldstate="offline",null;return await this._firstJson("worldstate",[["/api/worldstate","api"]])}async loadAssetConfigs(){let t=this.win?.location?.protocol==="file:",e=null;if(!t)e=await this.fetchJson(`${this.basePath}assets/manifest.json`,{optional:!0});return e=e||this._embedded("manifest")||{},{manifest:e}}async loadShowcaseMeta(){if(this.win?.location?.protocol!=="file:"){let e=await this.fetchJson(`${this.basePath}assets/showcase-meta.json`,{optional:!0});if(e)return e}return this._embedded("showcaseMeta")||null}sourceOf(t){return this.sources[t]||"unavailable"}async refreshAll({force:t=!1}={}){let e=this.getStaticData(),[s,n,o,a,r,d,g]=await Promise.all([this.loadMarketJunk({refresh:t}),this.loadMarketBaro({refresh:t}),this.loadBounties({refresh:t}),this.loadWorldState(),this.loadOfficialNews(),this.loadWeeklyBrief(),this.loadAssetConfigs()]);return{data:e,junk:s,baro:n,bounties:o,worldState:a,officialNews:r,weeklyBrief:d,assets:g}}}var xt=Date.UTC(2018,0,1,0,0,38,81),At=Date.UTC(2018,10,10,8,13,48),ge=[["sorrow","悲伤"],["fear","恐惧"],["joy","喜悦"],["anger","愤怒"],["envy","嫉妒"]];function st(t){return new Date(t).toISOString().replace(".000Z","Z")}function et(t,e,s,n,o,a,r,d){return{key:t,name:e,state:s,label:n,startedAt:st(o),expiresAt:st(a),remainingSeconds:Math.max(0,Math.ceil((a-d)/1000)),durationSeconds:r,progress:Math.max(0,Math.min(1,(d-o)/(r*1000)))}}class ot{constructor({clock:t=()=>Date.now(),dataRepo:e}={}){this.clock=t,this.dataRepo=e}computeCycles(t=this.clock()){let e=Number(t),s=Math.floor((e-xt)/9000000),n=xt+s*9000000,o=e-n<6000000,a=n+(o?6000000:9000000),r=et("cetus","希图斯 / 夜灵平野",o?"day":"night",o?"白昼":"黑夜",n,a,9000,e),d=et("cambion","魔胎之境",o?"fass":"vome",o?"Fass":"Vome",n,a,9000,e),g=Math.floor((e-At)/1600000),i=At+g*1600000,v=e-i<400000,w=i+(v?400000:1600000),l=et("vallis","奥布山谷",v?"warm":"cold",v?"温暖":"寒冷",i,w,1600,e),x=Math.floor(e/7200000),R=x*7200000,[F,N]=ge[(x%5+5)%5],E=et("duviri","双衍王境",F,N,R,R+7200000,7200,e);return{cetus:r,vallis:l,cambion:d,duviri:E}}getCycles(t){return this.computeCycles(t)}async getSnapshot(t){let e=t;if(e===void 0)try{e=await this.dataRepo?.loadWorldState?.()}catch{e=null}let s=this.clock(),n=this.computeCycles(s),o=e?.cycles&&typeof e.cycles==="object"?e.cycles:{},a={};for(let g of Object.keys(n)){let i=o[g];a[g]=i&&i.state&&i.expiresAt?{...n[g],...i}:n[g]}let r=Boolean(e),d=r?Array.isArray(e.notices)?[...e.notices]:["周期由确定性公式计算，可离线使用。"]:["未连接实时世界状态，当前显示完整离线周期推算。","突击、执刑官猎杀、裂缝与奸商摘要需连接本地服务。"];return{generatedAt:st(s),fetchedAt:e?.fetchedAt||st(s),source:r?e.source||"hybrid":"offline",cycleSource:"formula",offline:Boolean(e?.offline)||!r,stale:Boolean(e?.stale),cycles:a,sortie:e?.sortie||null,archonHunt:e?.archonHunt||null,fissures:e?.fissures||{count:0,active:[],available:!1},voidTrader:e?.voidTrader||null,news:Array.isArray(e?.news)?e.news:[],notices:d}}}var lt=new Set([0,1,2]),Ct=new Set(["__proto__","constructor","prototype"]);function me(t,e){let s=String(t.en||t.name||"").toLowerCase(),n=String(e.en||e.name||"").toLowerCase();if(s<n)return-1;if(s>n)return 1;return 0}function be(t,e,s){if(s==="name")return String(t.name||"").localeCompare(String(e.name||""),"zh-CN");return Number(t[s]||0)-Number(e[s]||0)}class ct{constructor({storage:t,items:e=[],groups:s=[]}={}){this.storage=t,this._v=0,this._cache=new Map,this._stats=null,this._groupStats=null,this.states={},this.setCatalog(e,s),this.states=this._load()}setCatalog(t=[],e=[]){if(this.items=Array.isArray(t)?t:[],this.groups=Array.isArray(e)?e:[],this.byId=new Map(this.items.map((s)=>[s.id,s])),this.groupOrder=new Map(this.groups.map((s,n)=>[s.k,n])),this.states)this._prune();this._invalidate(),this._used=new Map;for(let s of this.items)for(let n of s.deps||[]){let o=this._used.get(n[0])||[];o.push({item:s,count:n[1]||1}),this._used.set(n[0],o)}}_load(){let t=this.storage?.get?.("masteryProgress",{})||{},e=t.states&&typeof t.states==="object"?t.states:t,s={};for(let[n,o]of Object.entries(e))if(!Ct.has(n)&&this.byId.has(n)&&lt.has(Number(o)))s[n]=Number(o);return s}_prune(){for(let t of Object.keys(this.states))if(!this.byId.has(t))delete this.states[t]}_save(){return this.storage?.set?.("masteryProgress",{version:1,states:this.states})??!1}_invalidate(){this._v+=1,this._cache.clear(),this._stats=null,this._groupStats=null}getState(t){return this.states[t]||0}setState(t,e){let s=Number(e);if(!this.byId.has(t)||!lt.has(s))return!1;if(s===0)delete this.states[t];else this.states[t]=s;return this._save(),this._invalidate(),!0}cycleState(t){if(!this.byId.has(t))return-1;let e=(this.getState(t)+1)%3;return this.setState(t,e),e}getStats(){if(this._stats)return{...this._stats};let t={total:this.items.length,untouched:0,built:0,mastered:0,masteryPoints:0};for(let s of this.items){let n=this.getState(s.id);if(n===0)t.untouched+=1;if(n>=1)t.built+=1;if(n===2)t.mastered+=1,t.masteryPoints+=Number(s.points||0)}let e=t.masteryPoints;if(e<2250000)t.mr=Math.floor(Math.sqrt(e/2500)),t.nextMrPoints=2500*(t.mr+1)*(t.mr+1),t.mrLabel=`MR ${t.mr}`;else{let s=Math.floor((e-2250000)/147500);t.mr=30+s,t.nextMrPoints=2250000+(s+1)*147500,t.mrLabel=s>0?`LR ${s}`:"MR 30"}return t.nextMrRemaining=Math.max(0,t.nextMrPoints-e),this._stats=t,{...t}}getGroupStats(){if(this._groupStats)return this._groupStats;let t={};for(let e of this.groups)t[e.k]={key:e.k,name:e.n,total:0,built:0,mastered:0,points:0};for(let e of this.items){let s=e.group||"other";t[s]||={key:s,name:s,total:0,built:0,mastered:0,points:0};let n=this.getState(e.id);if(t[s].total+=1,n>=1)t[s].built+=1;if(n===2)t[s].mastered+=1,t[s].points+=Number(e.points||0)}return this._groupStats=t,t}getMissingDependencies(t){let e=this.byId.get(t);if(!e)return[];return(e.deps||[]).filter(([s])=>this.getState(s)<1).map(([s,n])=>({id:s,count:n,item:this.byId.get(s)||null}))}query({group:t="all",status:e="all",search:s="",sort:n="ingame",order:o="asc"}={}){let a=`${this._v}|${t}|${e}|${s}|${n}|${o}`,r=this._cache.get(a);if(r)return r;let d=String(s||"").trim().toLowerCase(),g=this.items.filter((w)=>{let l=this.getState(w.id);if(t!=="all"&&w.group!==t)return!1;if(e==="untouched"&&l!==0)return!1;if(e==="built"&&l!==1)return!1;if(e==="mastered"&&l!==2)return!1;if(e==="notMastered"&&l===2)return!1;if(e==="needsDependency"&&!this.getMissingDependencies(w.id).length)return!1;if(e==="craftable"&&this.getMissingDependencies(w.id).length)return!1;if(!d)return!0;return[w.name,w.en,w.type,w.sub,w.owner].some((x)=>String(x||"").toLowerCase().includes(d))}),i=o==="desc"?-1:1,v=g.sort((w,l)=>{if(n==="ingame"){if(t==="all"){let R=this.groupOrder?.get(w.group)??999,F=this.groupOrder?.get(l.group)??999;if(R!==F)return(R-F)*i}return me(w,l)*i||String(w.name||"").localeCompare(String(l.name||""),"zh-CN")}let x;if(n==="state")x=this.getState(w.id)-this.getState(l.id);else if(n==="dependencies")x=(w.deps?.length||0)-(l.deps?.length||0);else x=be(w,l,n);return x*i||String(w.name).localeCompare(String(l.name),"zh-CN")});return this._cache.set(a,v),v}getDependencyTree(t,e=new Set){let s=this.byId.get(t);if(!s)return null;if(e.has(t))return{item:s,count:1,state:this.getState(t),children:[],cyclic:!0};let n=new Set(e).add(t),o=(s.deps||[]).map(([a,r])=>({...this.getDependencyTree(a,n),count:r,state:this.getState(a)}));return{item:s,count:1,state:this.getState(t),children:o}}getUsedFor(t){return(this._used?.get(t)||[]).map((e)=>({item:e.item,count:e.count,state:this.getState(e.item.id)}))}exportJSON(){return JSON.stringify({version:1,states:this.states},null,2)}importJSON(t){try{if(typeof t==="string"&&t.length>1048576)throw Error("导入文件超过 1MB 限制");let e=typeof t==="string"?JSON.parse(t):t,s=e?.states&&typeof e.states==="object"?e.states:e;if(!s||Array.isArray(s)||typeof s!=="object")throw Error("进度格式无效");let n={},o=0;for(let[a,r]of Object.entries(s)){let d=typeof r==="number"&&Number.isInteger(r)&&lt.has(r);if(Ct.has(a)||!this.byId.has(a)||!d){o+=1;continue}if(r>0)n[a]=r}return this.states=n,this._save(),this._invalidate(),{ok:!0,imported:Object.keys(n).length,skipped:o,error:""}}catch(e){return{ok:!1,imported:0,skipped:0,error:e.message||"导入失败"}}}}function U(t){if(t===null||t===void 0||t==="")return null;let e=Number(t);return Number.isFinite(e)?e:null}function Mt(t,e){if(e==="name")return String(t.zh||t.en||"").toLowerCase();if(e==="tier")return String(t.tier||"");return U(t[e])}class dt{constructor({storage:t}={}){this.storage=t,this._cache=new Map,this._baroLast=null}ingestJunk(t){if(!t||!Array.isArray(t.items))return!1;return this._cache.clear(),this.storage?.set?.("market.junk",t)??!1}getJunkSnapshot(){return this.storage?.get?.("market.junk",null)||null}ingestBaro(t){if(!t||!Array.isArray(t.inventory))return!1;return this.storage?.set?.("market.baro",t)??!1}getBaroSnapshot(){return this.storage?.get?.("market.baro",null)||null}filterJunk(t,{tier:e="all",search:s="",sort:n="dpp",order:o="desc"}={}){if(!t||!Array.isArray(t.items))return{...t||{},items:[],visibleCount:0};let a=`${e}|${s}|${n}|${o}`,r=this._cache.get(a);if(r&&r.snapshot===t)return r.result;let d=String(s||"").trim().toLowerCase(),g=t.items.filter((w)=>{if(e!=="all"&&w.tier!==e)return!1;if(!d)return!0;return[w.zh,w.en,w.rootZh,w.slug].some((l)=>String(l||"").toLowerCase().includes(d))}),i=o==="asc"?1:-1;g.sort((w,l)=>{let x=Mt(w,n),R=Mt(l,n);if(typeof x==="string"||typeof R==="string")return String(x??"").localeCompare(String(R??""),"zh-CN")*i;if(x==null&&R==null)return 0;if(x==null)return 1;if(R==null)return-1;return(x-R)*i});let v={...t,items:g,visibleCount:g.length};return this._cache.set(a,{snapshot:t,result:v}),v}suggestedRate(t=this.getJunkSnapshot()){let e=U(t?.suggestedRate);if(e&&e>0)return e;let s=t?.tiers?.find?.((o)=>o.key==="gold"),n=U(s?.refPrice);return n&&n>0?Math.round(100/n*100)/100:null}compareBaro(t,{rate:e=null,junkSnapshot:s=null,auto:n=!1}={}){let o=U(e)>0?U(e):n?"auto":null,a=`${t?.fetchedAt||""}|${t?.inventory?.length||0}|${o}`;if(this._baroLast?.key===a&&(!n||this._baroLast.junk===s||!s))return this._baroLast.result;let r=U(e)>0?U(e):n?this.suggestedRate(s||this.getJunkSnapshot()):null,d=(t?.inventory||[]).map((v)=>{let w=U(v.ducats),l=U(v.market?.lowestSell),x=w>0&&l>0?w/l:null,R=w!=null&&r?w/r:null,F="unknown";if(R!=null&&l!=null&&x!=null)if(Math.abs(r-x)<=0.01)F="even";else F=r>x?"coin":"plat";let N=R!=null&&l!=null?l-R:null,E=String(v.slug||"").trim(),C=Boolean(E),D=C?`https://warframe.market/zh-hans/items/${encodeURIComponent(E)}`:"";return{...v,slug:E,tradable:C,wfmUrl:D,coinCost:R==null?null:Math.round(R*100)/100,platCost:l,criticalRate:x==null?null:Math.round(x*100)/100,savings:N==null?null:Math.round(N*100)/100,conclusion:F,conclusionLabel:{coin:"币买更省",plat:"白金更省",even:"两者相当",unknown:"不可交易"}[F]}});d.sort((v,w)=>Number(w.tradable)-Number(v.tradable)||(w.savings??-9999)-(v.savings??-9999));let g={coin:0,plat:0,even:0,unknown:0,tradable:0};d.forEach((v)=>{if(g[v.conclusion]+=1,v.tradable)g.tradable+=1});let i={rate:r,auto:n,rows:d,summary:g};return this._baroLast={key:a,junk:s,result:i},i}getTopTradableBaro(t,{rate:e=null,junkSnapshot:s=null,limit:n=5}={}){let o=this.compareBaro(t,{rate:e,junkSnapshot:s,auto:!(Number(e)>0)}),a=o.rows.filter((g)=>g.tradable&&g.platCost!=null&&g.ducats>0),r=a.filter((g)=>(g.savings??-1)>0),d=r.length>=n?r:a;return{...o,rows:d.slice(0,n)}}}class ut{constructor({storage:t,quests:e=[],questArcs:s=[]}={}){this.storage=t,this.quests=Array.isArray(e)?e:[],this.questArcs=Array.isArray(s)?s:[],this.byId=new Map(this.quests.map((o)=>[o.id,o]));let n=this.storage?.get?.("quests.completed",[]);this.completed=new Set((Array.isArray(n)?n:[]).filter((o)=>this.byId.has(o))),this._v=0,this._cache=new Map,this._stats=null}setCatalog(t=[],e=[]){this.quests=Array.isArray(t)?t:[],this.questArcs=Array.isArray(e)?e:[],this.byId=new Map(this.quests.map((s)=>[s.id,s])),this.completed=new Set([...this.completed].filter((s)=>this.byId.has(s))),this._invalidate(),this._save()}_invalidate(){this._v+=1,this._cache.clear(),this._stats=null}_save(){return this.storage?.set?.("quests.completed",[...this.completed])??!1}isDone(t){return this.completed.has(t)}getStatus(t){let e=this.byId.get(t);if(!e)return"blocked";if(this.isDone(t))return"done";return(e.prereqs||[]).filter((n)=>!this.isDone(n)).length?"blocked":"ready"}getMissingPrerequisites(t){return(this.byId.get(t)?.prereqs||[]).filter((s)=>!this.isDone(s))}list({arc:t="all",cat:e="all",status:s="all",search:n=""}={}){let o=`${this._v}|${t}|${e}|${s}|${n}`,a=this._cache.get(o);if(a)return a;let r=String(n||"").trim().toLowerCase(),d=this.quests.filter((g)=>{if(t!=="all"&&g.arc!==t)return!1;if(e!=="all"&&g.cat!==e)return!1;if(s!=="all"&&this.getStatus(g.id)!==s)return!1;if(!r)return!0;return[g.name,g.en,g.desc].some((i)=>String(i||"").toLowerCase().includes(r))}).map((g)=>({...g,status:this.getStatus(g.id),missingPrerequisites:this.getMissingPrerequisites(g.id)}));return this._cache.set(o,d),d}_collectPrerequisites(t,e,s){let n=this.byId.get(t);if(!n||this.completed.has(t)||s.has(t))return;s.add(t);for(let o of n.prereqs||[])this._collectPrerequisites(o,e,s);s.delete(t),e.push(t)}complete(t,{withPrerequisites:e=!0}={}){if(!this.byId.has(t))return{ok:!1,completed:[]};if(this.completed.has(t))return{ok:!0,completed:[]};let s=[];if(e)this._collectPrerequisites(t,s,new Set);else if(this.getStatus(t)==="ready")s.push(t);if(!s.length)return{ok:!1,completed:[]};return s.forEach((n)=>this.completed.add(n)),this._invalidate(),this._save(),{ok:!0,completed:s}}uncomplete(t){if(!this.completed.has(t))return{ok:!0,removed:[]};let e=[],s=(n)=>{if(!this.completed.has(n))return;e.push(n),this.completed.delete(n);for(let o of this.quests)if((o.prereqs||[]).includes(n))s(o.id)};return s(t),this._invalidate(),this._save(),{ok:!0,removed:e}}completeAllMainQuests(){let t=[];for(let n of this.quests)if(n.cat==="main"&&!this.completed.has(n.id))this._collectPrerequisites(n.id,t,new Set);let e=[],s=new Set;for(let n of t)if(!s.has(n)&&!this.completed.has(n))s.add(n),e.push(n),this.completed.add(n);if(e.length)this._invalidate(),this._save();return{ok:!0,completed:e}}nextMainQuest(){return this.quests.find((t)=>t.cat==="main"&&this.getStatus(t.id)==="ready")||null}getStats(){if(this._stats)return{...this._stats};let t={total:this.quests.length,done:0,ready:0,blocked:0};return this.quests.forEach((e)=>{t[this.getStatus(e.id)]+=1}),this._stats=t,{...t}}}var ye=[{id:"shop",label:"每周必换商店"},{id:"activity",label:"高难周常与副本"},{id:"limited",label:"限时活动与轮换"}],ve=[{id:"teshin-steel-path",category:"shop",title:"Teshin · 钢铁之路荣誉",where:"中继站 · Teshin",todo:"消耗钢铁精华兑换本周轮换奖励",rewards:["每周轮换荣誉奖励"]},{id:"iron-wake-palladino",category:"shop",title:"地球 · 钢铁守望（Palladino）",where:"地球 · 钢铁守望",todo:"消耗裂罅碎块兑换本周限购物品",rewards:["未开裂罅 MOD ×2","35,000 赤毒","裂罅破解器","现金"]},{id:"archon-hunt",category:"activity",title:"执刑官猎杀",where:"星图 · 三阶段连战",todo:"完成本周三阶段执刑官猎杀任务",rewards:["执刑官源力石"]},{id:"deep-archimedea",category:"activity",title:"深层科研",where:"火卫二 · 解剖圣所（消耗 2 次衰退室脉冲）",todo:"连续完成本周三阶段深层科研任务",rewards:["执刑官源力石","高阶近战赋能","衰退室奖池"]},{id:"duviri-circuit",category:"activity",title:"双衍王境 · 无尽回廊",where:"双衍王境（普通 / 钢铁之路）",todo:"推进本周普通战甲轨道与钢铁灵化轨道",rewards:["战甲蓝图","灵化之源"]},{id:"nightwave-weekly",category:"activity",title:"午夜电波 · 本周行动",where:"轨道飞行器 · 午夜电波",todo:"完成本周主要周常行动累积声望",rewards:["泥炭萃取物","奥罗金催化剂","奥罗金反应堆"]}];function It(t){if(!t||typeof t!=="object"||!t.id)return null;let e=Array.isArray(t.details)?t.details.filter((s)=>s&&typeof s==="object"&&s.label&&Array.isArray(s.items)).map((s)=>({label:String(s.label),items:s.items.map((n)=>String(n))})):null;return{id:String(t.id),category:String(t.category||"activity"),title:String(t.title||t.id),where:String(t.where||""),todo:String(t.todo||t.description||""),rewards:Array.isArray(t.rewards)?t.rewards.map((s)=>String(s)):[],note:t.note?String(t.note):"",details:e&&e.length?e:null}}function Tt(t){let e=Array.isArray(t?.tasks)?t.tasks.map(It).filter(Boolean):[],s=e.length?e:ve.map(It),n=Array.isArray(t?.categories)?t.categories.filter((o)=>o&&typeof o==="object"&&o.id&&o.label).map((o)=>({id:String(o.id),label:String(o.label)})):[];return{weekKey:String(t?.weekKey||""),edition:String(t?.edition||"国际服每周必做速查"),updatedAt:String(t?.updatedAt||""),categories:n.length?n:ye.map((o)=>({...o})),tasks:s}}function Et(t){let e=new Date(Number(t)),s=(e.getUTCDay()+6)%7,n=Date.UTC(e.getUTCFullYear(),e.getUTCMonth(),e.getUTCDate()-s);return{key:new Date(n).toISOString().slice(0,10),resetAt:new Date(n).toISOString(),nextResetAt:new Date(n+604800000).toISOString()}}class pt{constructor({storage:t,clock:e=()=>Date.now(),brief:s=null}={}){this.storage=t,this.clock=e,this.brief=Tt(s)}setBrief(t){if(!t||!Array.isArray(t.tasks)||!t.tasks.length)return!1;return this.brief=Tt(t),!0}getWeekKey(t=this.clock()){return Et(t).key}_load(){let t=this.storage?.get?.("weekly.state",{})||{};return{weekKey:String(t.weekKey||""),done:Array.isArray(t.done)?t.done:[],history:Array.isArray(t.history)?t.history:[]}}_save(t){return this.storage?.set?.("weekly.state",t)??!1}_currentState(){let t=Et(this.clock()),e=this._load();if(e.weekKey===t.key)return{state:e,info:t};if(e.weekKey)e.history=[{weekKey:e.weekKey,done:e.done},...e.history.filter((s)=>s.weekKey!==e.weekKey)].slice(0,12);return e.weekKey=t.key,e.done=[],this._save(e),{state:e,info:t}}getSnapshot(){let{state:t,info:e}=this._currentState(),s=this.brief.tasks,n=new Set(t.done.filter((o)=>s.some((a)=>a.id===o)));return{...e,weekKey:e.key,briefWeekKey:this.brief.weekKey||e.key,edition:this.brief.edition,updatedAt:this.brief.updatedAt||e.key,categories:this.brief.categories.map((o)=>({...o})),tasks:s.map((o)=>({...o,done:n.has(o.id)})),completed:n.size,total:s.length,history:t.history}}setDone(t,e=!0){let s=this.brief.tasks;if(!s.some((a)=>a.id===t))return!1;let{state:n}=this._currentState(),o=new Set(n.done);if(e)o.add(t);else o.delete(t);return n.done=s.map((a)=>a.id).filter((a)=>o.has(a)),this._save(n),!0}toggle(t){let s=this.getSnapshot().tasks.find((n)=>n.id===t);return s?this.setDone(t,!s.done):!1}archiveCurrent(){let{state:t}=this._currentState();return t.history=[{weekKey:t.weekKey,done:t.done},...t.history].slice(0,12),t.done=[],this._save(t),t.history[0]}}var we={edition:"暖阳中继站 · SolRelay",version:"官方公告",updatedAt:"2026-12",summary:"聚合 Warframe 官方公告、四界实时时钟、全平原赏金监控、军械库精通与虚空市集行情。",highlights:[{title:"Prime 重生新年活动即将上线",url:"https://www.warframe.com/en/news/prime-resurgence-new-years-event-2027",date:"2026-12-22",tag:"Prime"},{title:"在线收听《Warframe：Tau》官方原声带",url:"https://www.warframe.com/news/warframe-tau-official-soundtrack",date:"2026-12-15",tag:"官方影音"},{title:"在《Warframe：Tau》中觉醒于一个新的星系",url:"https://www.warframe.com/tau",date:"2026-12-09",tag:"官方公告"}]},ke=[{id:"revenant",frame:"Revenant Prime",role:"无敌生存 / 高难通用",mods:["催眠护盾","盲怒","瞬时坚毅","持久力 Prime","川流不息 Prime","简化"],arcanes:["蜕化·升腾","赋能·充沛"],playstyle:"核心堆技能强度拉高「催眠皮肤」免伤层数，配集团卡「催眠护盾」为全队兜底，仲裁、执刑官与钢铁之路最稳生存位。"},{id:"wisp",frame:"Wisp Prime",role:"全能辅助 / 移速攻速",mods:["暗影 聚精会神","盲怒","持久力 Prime","川流不息 Prime","适应","融合储能池"],arcanes:["蜕化·升腾","蜕化·效能"],playstyle:"三色储能池提供生命上限、回复、射速攻速与控场电击，兼顾团队生存、跑图效率与裂隙速刷。"},{id:"saryn",frame:"Saryn Prime",role:"大范围清图 / 武器增伤",mods:["延伸","过度延展","暗影 聚精会神","持久力 Prime","川流不息 Prime","翻滚防护"],arcanes:["蜕化·升腾","赋能·充沛"],playstyle:"以「毒性孢子」配合「剧毒鞭笞」持续扩散腐蚀伤害，精英圣殿突袭与防御清图标杆。"},{id:"mesa",frame:"Mesa Prime",role:"自动锁敌爆发",mods:["心志偏狭","弹指瞬技","瞬时坚毅","持久力 Prime","川流不息 Prime","适应"],arcanes:["赋能·迅速","赋能·充沛"],playstyle:"2 技能「靶场」+ 3 技能「破碎护盾」提供 95% 弹道减伤，4 技能「和平使者」极速倾泻火力清理全场。"}],$e={principle:"主线剧情 + 星球接合点绝对优先：先把普通星图一路推到塞德娜与虚空，不要在前 20 小时死磕夜灵平野或奥布山谷声望。",mustUnlockEarly:[{title:"① 第一时间加入满研究氏族道场",when:"开局 MR 0–2 立刻做",detail:"建造氏族钥匙进入道场，直接用现金复制 Wukong、Nezha、伊格尼斯·亡魂、各类武器蓝图与龙钥（开火卫二遗迹腐化 MOD 必备）。"},{title:"② 主线优先推进《第二场梦》→《内战》",when:"打通天王星 / 塞德娜接合点",detail:"这两条主线是 Warframe 真正的分水岭：解锁指挥官、专精学派、每日突击与裂罅（紫卡）系统，并白送强力近战「破碎的战争之剑」。"},{title:"③ 提前筹备《新纪之战》双硬前置",when:"进入冥王星前就顺手准备",detail:"开启《新纪之战》必须先完成《澎湃狂潮》（造出「航道星舰」）并完成《惊惧之心》（造出「虚空锐将」殁世机甲，材料可在火卫二殁世幽都刷取或交易部件）。提前准备可避免主线卡关！"},{title:"④ 支线《僵局协议》与主线《新纪之战》白送神器",when:"MR 4 起 / 通关新纪之战",detail:"《僵局协议》直接送「驱魔之刃」（全星图通杀回旋刃）；《新纪之战》送「太始弓」（无限弹药高暴击，可直接打钢铁之路）。"}],starterFrames:[{name:"Wukong",en:"Wukong",mr:0,role:"首选全能生存甲",source:"氏族道场「Tenno 实验室」直接复制蓝图",reason:"1 技能「天圣双身」自动帮打、2 技能「筋斗游云」高速飞行无视激光并回血、3 技能「三头六臂」高护甲 + 3 次被动免死，公认萌新开图最强保姆甲。"},{name:"Rhino",en:"Rhino",mr:0,role:"零门槛护盾坦克",source:"金星「Fossa」刺杀 Boss 豺狼掉落部件",reason:"2 技能「钢化皮肤」提供独立无敌护盾与完全免控，3 技能「战吼」稳定增伤，不吃稀有 MOD 也能平推整个普通星图。"},{name:"Nezha",en:"Nezha",mr:0,role:"高机动免控生存",source:"氏族道场「Tenno 实验室」直接复制蓝图",reason:"3 技能「混天火绫」提供 90% 减伤并免疫异常与击倒，2 技能「乾坤火圈」产血蓝球续航极强，手感轻快。"}],starterWeapons:[{name:"海克",en:"Hek",mr:4,slot:"主武器 · 霰弹枪",source:"轨道飞行器商店 25,000 现金买蓝图",reason:"前期单发伤害最扎实的霰弹枪，装上基础伤害与多重射击（进阶配钢铁防线「散射正义」），轻松秒杀全部星球接合点魅影。"},{name:"驱魔之刃",en:"Xoris",mr:4,slot:"近战 · 回旋刃",source:"金星支线《僵局协议》通关直接赠送",reason:"蓄力投掷后按重击空中引爆，超大范围必触电击异常，一套基础暴击/重击卡即可清穿整个普通星图。"},{name:"伊格尼斯·亡魂",en:"Ignis Wraith",mr:9,slot:"主武器 · 火焰喷射器",source:"氏族道场「化学实验室」直接复制蓝图",reason:"大范围穿透火焰扫图，不用精准瞄准、推图开箱效率极高，MR 9 必做的主力清图武器。"},{name:"太始弓",en:"Nataruk",mr:0,slot:"主武器 · 弓箭（进阶）",source:"主线《新纪之战》通关直接赠送（自带催化剂）",reason:"完美蓄力具备极高暴击、无限弹药与无限穿透，拿到后可直接胜任仲裁、执刑官与钢铁之路开荒。"}]},Se=[{stage:"1 · 启程开图",goal:"地球 → 金星 → 水星 → 火星（主线优先）",tasks:["完成《觉醒》《沃尔的战利品》，立刻加入满研氏族","刷金星「豺狼」做 Rhino 或道场直接拿 Wukong","升到 MR 4 造「海克」，做支线《僵局协议》拿「驱魔之刃」"]},{stage:"2 · 接合点平推",goal:"火卫一 / 谷神星 → 木星 → 土星 → 天王星",tasks:["沿接合点任务直推主线，火卫二刷遗迹攒基础腐化 MOD（盲怒/瞬时坚毅/弹指瞬技/心志偏狭）","同步开启《第二场梦》与《内战》，解锁指挥官与突击","升到 MR 9 在道场复制「伊格尼斯·亡魂」提升清图效率"]},{stage:"3 · 新纪筹备",goal:"提前完成《澎湃狂潮》与《惊惧之心》",tasks:["建造「航道星舰」并顺手造出「虚空锐将」殁世机甲","打通冥王星与塞德娜接合点，完成《牺牲》拿 Excalibur Umbra","推进《新纪之战》领取主力神器「太始弓」"]},{stage:"4 · 扎里曼与仲裁",goal:"清空全部普通星图节点，解锁仲裁与钢铁之路",tasks:["完成《扎里曼的天使》获取「奏凯」等灵化武器与「蜕化」系列赋能","打仲裁换取全套「镀层」MOD（如「镀层 分裂膛室」）与「翻滚防护」「适应」","开启钢铁之路，用 Teshin 每周轮换与无尽回廊获取灵化之源"]},{stage:"5 · 终局周常",goal:"稳定收割高价值周常与终局配装",tasks:["每周清执刑官猎杀、解剖圣所衰退室 ×5、深层科研 / 时光科研","地球·钢铁守望向 Palladino 换未开裂罅，无尽回廊拿核心灵化武器（如灵化托里德）","结合虚空市集比价与全平原赏金监控按需补齐收藏"]}],Lt=[{category:"MOD 基石",title:"优先升满核心基础卡与镀层卡",detail:"膛线/黄蜂螫刺/压迫点先升到 8 级即可省大量内融核心；进仲裁后第一时间换齐「镀层 分裂膛室」「适应」「翻滚防护」。"},{category:"阿耶精华",title:"高效率刷阿耶精华靠平原赏金",detail:"希图斯/奥布山谷/魔胎之境高阶赏金均掉落「阿耶精华」（用于瓦奇娅兑换出库 Prime 遗物），可在「平原赏金」页添加监控。"},{category:"遗物",title:"金部件一定四人光辉轮换",detail:"用虚空光体将遗物精炼至「光辉」后，在招募频道组 4 人同遗物车队，稀有金部件掉率从 10% 跃升至约 34.4%。"},{category:"交易",title:"国际服优先以 Warframe Market 为准",detail:"买卖 Prime 部件、P 卡与赋能先查 WFM 中文站实时在线最低卖单；巴罗在港时高于临界汇率选杜卡德币买更划算。"}],_e=[{id:"guide-archimedea-tactics",audience:"veteran",tag:"高难打法",audienceLabel:"老仓鼠",readTime:"约 4 分钟",date:"打法攻略",title:"深层科研 & 时光科研：词条拆解与稳过打法",summary:"针对性拆解超宏衰减、能量缩减、弹药亏空、如履刀尖与咫尺之限五大个人减益，附镜像防御、传承种收割与刺杀分关打法及 34 分取舍思路。",thumbItem:"Revenant Prime",thumbIcon:"solrelay-mark",translationSource:"editorial-guide",highlights:["个人减益应对","分关打法","34 分取舍"],contentMd:"## 深层科研 & 时光科研：词条拆解与稳过打法\n> 解剖圣所「深层科研」与霍瓦尼亚「时光科研」真正决定翻车率的不是敌人等级，而是**个人减益与随机备选装备的叠加限制**。进本前先逐条拆解减益、把生存与续航兜底，再安排输出手段。\n## 个人减益针对性拆解\n- **超宏衰减（护盾/超宏防护大幅削弱或受限）**：不要硬扛白字伤害，改用机制无敌或高频率盾闸循环。最稳方案是自带 `Revenant Prime`（2 技能「催眠皮肤」按层数完全免疫伤害，配集团卡「催眠护盾」顺手给全队兜底），或用「简短喘息」搭配「翻滚防护」卡无敌帧。\n- **能量缩减（能量上限压缩或回蓝受阻）**：避开高耗蓝站桩流派，改用 `Zenurik` 专精井、`赋能·充沛`、`平衡`（配产球同伴或技能）、`猎人肾上腺素`（血甲受击回蓝），或直接切自充能/无蓝耗机制战甲（如 Hildryn、Lavos、Protea、Garuda）。\n- **弹药亏空（备弹与拾取大幅缩减）**：直接绕开常规弹药池。优先用高倍率近战（如电击扩散体系），或带电池类无限回复武器与灵化武器（充能后使用独立灵化弹匣，如 `托里德`、`奏凯`、`毒囊双枪`）。\n- **如履刀尖（触地持续掉血/挂负面）**：全程保持子弹跳、空中滞空滑翔与抓墙重置滞空的节奏，搭配指挥官「魔导·修复」或生命窃取类回复手段兜底，切忌长时间贴地站桩。\n- **咫尺之限（技能范围严重缩水）**：放弃依赖大范围控场或清图的技能甲，直接换成不吃范围的**武器增益甲**（如 Rhino 战吼、Mirage 黯然失色、Chroma 怨怒护甲、Saryn 毒伤增幅、Gauss 射速装填）。\n## 分关实战打法要点\n1. **镜像防御**：防守目标血线压力大且多方向刷怪。核心是提前控场、积极拾取地图符文为目标回血，并优先点杀卓越者与重型单位；队友切忌分散跑远把怪拉散，导致符文刷新偏远且漏捡。\n2. **传承种收割**：护送阶段紧跟目标节奏、及时清掉周围干扰怪；进入收割战斗后用高单体爆发武器（如灵化 `奏凯`、`毒囊双枪`、`托里德`）迅速压低传承种血线，留好保命位移应对突进与范围技能。\n3. **刺杀关**：Boss 普遍带有动态伤害衰减与多阶段机制，单纯堆单发大数字容易被衰减吞掉。优先准备高射速、多段触发或稳定剥甲手段，全队保持持续机动规避高伤技能，队友倒地时切指挥官虚空模式安全拉人。\n## 为什么建议舍弃最后 1 个词条（34 分 vs 37 分）\n- 科研奖池中全部核心高价值奖励（执刑官源力石、高阶赋能与关键掉落）在 **34 分**即已拿满；拉满 **37 分**通常只多出一笔少量附带代币，性价比极低。\n- 只要随机池里战甲或武器不顺手，**果断放弃 1 个最恶心的限制位**（例如放弃限定战甲位改带 `Revenant Prime`，或放弃限定武器位改带毕业灵化武器），保住 34 分核心奖池一把稳过，是最理性的周常打法。"},{id:"guide-incarnon-sp-builds",audience:"veteran",tag:"终局配装",audienceLabel:"老仓鼠",readTime:"约 4 分钟",date:"打法攻略",title:"钢铁之路毕业配卡公式与灵化之源武器梯度",summary:"吃透基伤、多重、双暴、元素与派系歧视独立乘区，掌握主武器与近战电击扩散通用配卡骨架，并梳理无尽回廊与扎里曼核心灵化武器定位。",thumbItem:"Torid",thumbIcon:"solrelay-mark",translationSource:"editorial-guide",highlights:["伤害乘区公式","近战·侵染体系","灵化武器梯度"],contentMd:"## 钢铁之路毕业配卡公式与灵化之源武器梯度\n> 钢铁之路敌人血量与护甲大幅抬升，配卡最忌讳把同一乘区堆到严重稀释。理解独立乘区，一套通用骨架就能轻松配通 90% 的终局武器。\n## 伤害乘区核心公式\n- 最终输出遵循乘法结构：**基础伤害 × 多重射击 × 暴击倍率期望 × 元素伤害 × 派系歧视（或异况增伤）× 射速/攻速**。\n- 尽量让 8 个卡槽分别占据独立乘区，而不是同时塞入多张同类基伤卡或多余元素卡。\n## 主武器与副武器通用框架\n1. **多重与异况打底**：主武器核心必带 `镀层 分裂膛室` + `镀层 步枪才能`（按目标异常种数补独立基伤；注意直击弹道类吃满加成，纯范围爆炸段通常不吃）；副武器对应换成 `镀层 弹头扩散` + 镀层触发卡。\n2. **双暴与清甲手段**：暴击几率 + 暴击伤害拉满期望，配合病毒（冰 + 毒）触发放大生命伤害；高暴击步枪可带 `猎人 战备` 稳定挂切割流血无视护甲，或用腐蚀/火焰做剥甲直伤。\n3. **基伤位交给武器赋能**：主武器装 `主要·无情`（清图轻松叠满 360% 基伤并送装填/备弹）或 `主要·死首`（精准爆头武器更高爆头倍率），即可省下传统基伤卡槽改插射速、元素或派系歧视卡。\n## 近战电击扩散流（侵染体系）\n- 围绕赋能 **`近战·侵染`**（触发电击异常时有几率将自身元素异常大范围扩散至周围敌人）构建，是目前清图最省心的高波近战模板。\n- **核心骨架**：`异况超量` + `急进猛突` + `创口溃烂` + 攻速 + 攻击范围 + 单电击元素（可搭配毒气或爆炸，保持电击权重稳定触发赋能）。\n- 实战叠高连击倍率后，配合同伴或副武器铺底异常，一刀即可连锁融化整片怪群。\n## 无尽回廊与扎里曼核心灵化武器推荐\n- **`托里德`（无尽回廊）**：当前泛用度最高的清图王者。击中身体即可充能无需爆头，灵化形态为高双暴连锁光束，通杀钢铁之路、中断与科研。\n- **`奏凯`（扎里曼）**：自带 2000% 非暴击增伤进化分支，单体爆发秒伤极其恐怖，执刑官、精英重怪与科研刺杀首选。\n- **`毒囊双枪`（无尽回廊）**：爆头激活被动后巨幅提升射速与毒伤，灵化形态自带自动跳弹连锁，副武器天花板之一。\n- **`拉特昂`（无尽回廊）**：灵化发射高伤弹跳火球，兼顾进化剥甲能力，窄地形与高波防御清场效率极高。\n- **`伯斯顿`（无尽回廊）**：超大灵化弹匣与高速连发火球，手感顺滑、续航极佳，适合持久战与中断压制。\n- **`斯特朗`（无尽回廊）**：霰弹基底叠加超高基础暴击与触发，灵化范围爆炸干脆利落，清图与破盾兼顾。\n- **`陶瓷匕首`（无尽回廊）**：自带超高初始连击叠层进化，既是强力重击近战，也是各类吃近战卡槽技能甲的顶级白板底材。\n## 配卡避坑要点\n- 灵化进化务必匹配流派（如 `奏凯` 走非暴击高伤路线时不要堆暴击率，以免稀释 2000% 增伤期望）。\n- 镀层卡与 `主要·无情` 需要击杀暖机，开局先集火脆皮单位或用技能补刀叠起前两层，后续即可一路滚雪球秒怪。"},{id:"guide-endgame-farms",audience:"veteran",tag:"高效农场",audienceLabel:"老仓鼠",readTime:"约 4 分钟",date:"打法攻略",title:"高效资源农场：利润收割者、夜灵三傻与虚空洪流打法",summary:"三大终局高收益农场实战拆解：Chroma 利润收割者 3–4 分钟现金速刷、Volt + 绝路 Prime 夜灵三傻破盾节奏，以及扎里曼全能虚空洪流一鱼三吃。",thumbItem:"Volt Prime",thumbIcon:"solrelay-mark",translationSource:"editorial-guide",highlights:["利润收割者现金","夜灵三傻破盾","全能虚空洪流"],contentMd:"## 高效资源农场：利润收割者、夜灵三傻与虚空洪流打法\n> 终局阶段刷资源拼的不是肝度，而是**单小时单位收益**。把利润收割者、夜灵三傻与扎里曼全能虚空洪流三条线跑顺，现金、赋能、专精与钢铁精华都能成倍提速。\n## 一、利润收割者（现金速刷天花板）\n- **收益翻倍机制**：利润收割者固定掉落 `125,000` 现金。在其倒地吐钱点附近放 **Chroma 4 技能「利欲龙骸」**（稳定现金 ×2），配合同伴 MOD **`丰裕寻回者`**（概率额外翻倍）、商城现金加成与中继站现金祝福，熟练后 **3–4 分钟一把**，单局轻松进账 `500,000–1,000,000` 现金。\n- **全元素覆盖配装**：Boss 护盾每次只吃 1 种特定元素。用**主武器 + 副武器 + 近战武器**尽量铺齐全部物理、单元素与复合元素；遇到未覆盖元素立刻切指挥官用增幅器射击，可强制刷新下一轮护盾元素。\n- **速刷流程**：召唤重武器配辐射高双暴速拆四腿与本体；护盾塔阶段用高机动快速打掉全部护盾塔，避免拖入增援消耗战。\n## 二、夜灵平野三傻（赋能与专精）\n- **核心框架**：首选 **`Volt Prime`**，3 技能「电磁屏障」既能大幅提高指挥官增幅器暴击伤害，也能叠加电伤与暴伤协助主武器一枪破关节。主武器推荐 **`绝路 Prime`** 走辐射（火 + 电）高双暴配卡，狙击镜倍率稳定一枪秒关节。\n- **破盾节奏**：专精绑定 **`Madurai`**，开「虚空重击」拿高额增伤，配合 **`177` 或 `777` 增幅器**（搭永恒根除 / 永恒猛攻赋能）瞬间打穿三傻护盾。\n- **气球充能要点**：进门第一时间抓 1 个诱饵气球并打小夜灵充能变蓝，确保兆力使破第一个关节前已锁住不瞬移；其余气球在推进途中补齐（兆力使 2 球、巨力使 3 球、水力使 3 球），保证三连捕获吃满光辉碎块与赋能。\n## 三、扎里曼全能虚空洪流（赋能 + 钢铁精华 + 破遗物）\n- **一鱼三吃逻辑**：当钢铁之路「全能裂缝」刷在扎里曼「虚空洪流」时，单局可同时收割 **扎里曼赋能 + 钢铁精华 + 遗物开箱**，是目前综合价值最高的常驻高难农场之一。\n- **实战效率要点**：\n1. 吃维托质球封闭驱魔器优先选高机动甲（Titania、Volt、Gauss、Wukong），明显压缩单轮耗时。\n2. 每封完 3 个驱魔器会刷出 2 只 Thrax 单位（掉落蜕化/永恒系列赋能），打掉肉身后立刻切指挥官用增幅器收掉灵体，避免拖慢刷怪节奏。\n3. 顺手唤醒并击杀地图里的**虚空天使**多拿一份赋能与羽翎；溢出的低价赋能可去解剖圣所分解为沃斯弗，定向兑换高价赋能包变现白金。\n## 实战避坑要点\n- 利润收割者需要奥布山谷「索拉里斯联盟」声望达到 5 级才能接赏金，未满级前可先用指数之场过渡现金。\n- 进三傻或全能洪流队前提前分工（破盾 / 破关节 / 抓气球，或跑球 / 守点 / 清天使），效率能直接翻倍。"},{id:"guide-star-chart-route",audience:"newbie",tag:"萌新开图",audienceLabel:"萌新",readTime:"约 3 分钟",date:"打法攻略",title:"萌新开图总纲：主线优先与必开前置避坑指南",summary:"规划从 MR 0 到通关《新纪之战》的最短开图路径：优先推星球接合点与核心主线、立刻加满研氏族、提前备齐航道星舰与虚空锐将防止卡关。",thumbItem:"Wukong",thumbIcon:"solrelay-mark",translationSource:"editorial-guide",highlights:["主线优先","满研氏族","新纪双前置"],contentMd:`## 萌新开图总纲：主线优先与必开前置避坑指南
> 萌新前 20 小时最容易踩的坑，就是在地球夜灵平野或金星奥布山谷死磕声望与赏金。前期开放世界怪物偏硬、声望上限低，正确做法是**沿着星球接合点一路把主线推到塞德娜与虚空**，等核心系统全部解锁再回头刷平原。
## 开图必做四步走
1. **MR 0–2 立刻加入满研究氏族道场**
- 在招募频道找一个无门槛满研氏族，造好氏族钥匙进道场后，直接用现金复制 **\`Wukong\`**、**\`Nezha\`**、**\`伊格尼斯·亡魂\`** 蓝图，以及刷火卫二遗迹腐化 MOD 必备的 4 把**龙钥**蓝图。
2. **直推三大分水岭主线：《第二场梦》→《内战》→《牺牲》**
- 紧盯接合点条件解锁天王星与塞德娜。通关《第二场梦》解锁指挥官与专精学派；通关《内战》解锁每日突击、裂罅（紫卡）系统并白送近战「破碎的战争之剑」；通关《牺牲》直接白嫖 \`Excalibur Umbra\` 与暗影系列 MOD。
3. **提前筹备《新纪之战》双硬前置（严防卡关）**
- 开启大型主线《新纪之战》必须同时具备两件装备：完成支线 **《澎湃狂潮》建造「航道星舰」**，以及完成火卫二任务 **《惊惧之心》建造「虚空锐将」殁世机甲**。
- 推到土星、天王星时就顺手推进这两条支线并攒材料（虚空锐将损坏部件也可直接低价交易收齐），能避免主线进度临门一脚被制造时间卡死。
4. **顺手白嫖两把通杀星图的神器**
- **MR 4 起做金星支线《僵局协议》**：通关白送回旋刃 **「驱魔之刃」**，蓄力重击引爆清图效率极高，能一路打穿普通星图。
- **通关主线《新纪之战》**：直接白送自带催化剂的 **「太始弓」**，完美蓄力高暴击且无限弹药，拿到就能直接进仲裁和钢铁之路开荒。
## 新手避坑清单
- 开局送的 **50 不可交易白金**全部留着买**战甲槽位与武器槽位**，千万不要用来加速制造或买商店现金包。
- 任何装备在练满 **30 级拿完精通经验**前不要卖；出售前先在本站「军械库 → 武器依赖图」查一下它是不是其他武器的合成材料，省得二次重造。`},{id:"guide-starter-builds",audience:"newbie",tag:"开荒配装",audienceLabel:"萌新",readTime:"约 4 分钟",date:"打法攻略",title:"零氪开荒配卡入门：高生存战甲与主输出武器养成",summary:"精选 3 款零门槛生存开图甲与 4 把平民推图主力武器，手把手讲清 MOD 升阶省内融核心铁律、火卫二腐化卡刷取与仲裁镀层卡衔接路线。",thumbItem:"Hek",thumbIcon:"solrelay-mark",translationSource:"editorial-guide",highlights:["三款生存甲","四把平民神器","8 级省核铁律"],contentMd:"## 零氪开荒配卡入门：高生存战甲与主输出武器养成\n> 普通星图和前期高难并不需要昂贵的紫卡或 Prime 装备。选对零门槛高生存战甲 + 扎实输出武器，再把内融核心花在刀刃上，零氪也能一路平推到钢铁之路。\n## 一、三款零门槛生存开图甲\n- **`Wukong`（氏族 Tenno 实验室蓝图）**：全能开荒保姆甲。1 技能「天圣双身」自动帮打，2 技能 **「筋斗游云」** 高速飞行无视激光并瞬回满血（间谍、救援与跑图神技），3 技能「三头六臂」叠加高护甲，自带 3 次被动免死容错极高。\n- **`Rhino`（金星 Fossa 刺杀豺狼掉落）**：新手最稳坦克。2 技能「钢化皮肤」提供独立无敌护盾与完全免控，3 技能「战吼」稳定增伤，不吃稀缺 MOD 也能硬刚全部星球接合点。\n- **`Nezha`（氏族 Tenno 实验室蓝图）**：高机动免控生存甲。3 技能 **「混天火绫」** 提供 90% 减伤并免疫异常与击倒，2 技能 **「乾坤火圈」** 击杀大量产出血球蓝球，续航手感一流。\n## 二、四把平民推图主力武器\n1. **`海克`（MR 4，商店现金买蓝图）**：前期单发伤害最硬的霰弹枪。装齐基础伤害、多重射击与元素卡，进阶可装钢铁防线集团卡 **「散射正义」**（+200% 多重射击），轻松秒杀全部接合点魅影。\n2. **`驱魔之刃`（MR 4，《僵局协议》白送）**：全星图通杀回旋刃。核心手法为**长按近战蓄力投掷，飞到怪堆正中再按重击键空中引爆**，超大范围必定触发电击异常，配一套基础暴击/重击卡即可清穿星图。\n3. **`伊格尼斯·亡魂`（MR 9，氏族化学实验室蓝图）**：大范围穿透火焰喷射器，不用精准瞄准、推图顺带扫箱子效率极高，MR 9 必造。\n4. **`太始弓`（通关《新纪之战》白送）**：自带奥罗金催化剂，拉弓停在蓄力条高亮区间松手触发完美蓄力，超高暴击、无限弹药与无限穿透，可直接打进钢铁之路。\n## 三、MOD 升阶铁律与进阶路线\n- **10 级银/金卡先升到 8 级即可**：例如「膛线」「黄蜂螫刺」「生命力」等 10 级卡，从 8 级拉满到 10 级消耗的内融核心与现金占总成本的 **75%**。前期统一升到 8 级最省资源，战斗力差距微乎其微。\n- **火卫二遗迹刷齐 4 张核心腐化卡**：带上道场复制的 4 把龙钥打火卫二普通捕获/歼灭开宝库，重点拿到 **`盲怒`**、**`瞬时坚毅`**、**`弹指瞬技`**、**`心志偏狭`**（顺手收 `过度延展`），这是几乎所有战甲配卡的真正基石。\n- **进仲裁后立刻换齐镀层与生存神卡**：清空普通星图节点开启「仲裁」后，优先用生息精华兑换 **`镀层 分裂膛室`**、**`镀层 弹头扩散`**、**`镀层 步枪才能`** 以及 **`适应`**、**`翻滚防护`**，立刻具备进军钢铁之路的底气。\n## 配卡避坑提醒\n- **4–5 张升到 6–8 级的核心卡**（基伤 + 多重 + 双暴 + 复合元素）远强于塞满 8 张 0 级卡；容量不够时先卸掉低收益杂卡，集中给核心卡升级。"},{id:"guide-void-economy",audience:"newbie",tag:"虚空经济",audienceLabel:"萌新",readTime:"约 3 分钟",date:"打法攻略",title:"虚空经济指南：阿耶精华、遗物光辉车队与 WFM 交易",summary:"零氪实现槽位与白金自由的必修课：平原高阶赏金刷阿耶精华、4 人同遗物光辉轮换把金部件概率提到 34.4%、用 WFM 查价避坑与巴罗临界汇率比价。",thumbItem:"",thumbIcon:"baro-prism",translationSource:"editorial-guide",highlights:["阿耶精华赏金","光辉车队 34.4%","WFM & 奸商比价"],contentMd:`## 虚空经济指南：阿耶精华、遗物光辉车队与 WFM 交易
> Warframe 国际服最大的魅力之一在于**白金可通过玩家交易稳定赚取**。掌握阿耶精华、遗物车队、WFM 比价与巴罗汇率四件事，零氪也能轻松实现战甲/武器槽位与外观自由。
## 一、平原高阶赏金高效刷「阿耶精华」
- **\`阿耶精华\`** 可在火星玛鲁市集或商城找 **瓦奇娅** 兑换当期「Prime 重生」的出库 Prime 遗物，是获取绝版 Prime 战甲与高价武器部件的关键货币。
- 最高效的刷法是刷**希图斯、奥布山谷或魔胎之境的高阶赏金**（副选虚空快速捕获）。可在本站「平原赏金」页添加阿耶精华监控，轮换到高掉落赏金池时集中收割。
## 二、4 人同遗物「光辉」轮换（10% → 34.4%）
- 未精炼遗物单开稀有（金）部件概率仅 **2%**；消耗 100 虚空光体精炼为 **「光辉」** 后，单人概率升至 **10%**。
- 开高价金部件绝不要单排盲开！在招募频道组 **4 人同款光辉遗物车队**（如喊「古纪 X1 光辉 3=1」），结算时四人可任选彼此开出的奖励，单局至少出 1 个金部件的概率跃升至 **约 34.4%**。
- 日常攒虚空光体和刷 Prime 垃圾优先打**虚空裂缝的捕获或歼灭**，1–2 分钟一把节奏最快。
## 三、用 Warframe Market（WFM）赚白金、避溢价
- 国际服买卖 Prime 部件、P 卡、集团卡与赋能，一律先查 **Warframe Market（WFM 国际服中文站）** 实时「游戏中在线」最低卖单，避开游戏内交易频道常见的 2–3 倍溢价。
- **稳健赚白金路线**：把多余的火卫二腐化 MOD、满声望集团卡、成套 Prime 蓝图或多余金垃圾按在线均价挂单到 WFM，保持在线刷图等买家私聊即可持续进账白金。
## 四、巴罗奸商临界汇率比价与防误卖
- 虚空商人巴罗每两周到港一次。衡量某件可交易 P 卡或武器该**用杜卡德币自己换**还是**直接用白金在 WFM 收**，核心看**临界汇率（杜卡德币 ÷ 市价白金）**：
- 商品汇率低于你的垃圾兑换成本时，用杜卡德币自己买更划算；
- 高于临界汇率时，把 Prime 垃圾换成白金直接收成品更省钱，可直接用本站「虚空市集 → 奸商比价」一键测算。
- 清理仓库或卖武器前，务必查一眼本站「军械库 → 武器依赖图」，避免把合成其他武器所需的**前置材料武器**误卖重做。`}];class ht{getVersionBrief(){return J(we)}getPopularBuilds(){return J(ke)}getBeginnerGuide(){return J($e)}getBeginnerRoadmap(){return J(Se)}getQuickTips(t="all"){let e=t==="all"?Lt:Lt.filter((s)=>s.category===t);return J(e)}getEditorialGuides(){return J(_e)}getAll(){return{version:this.getVersionBrief(),builds:this.getPopularBuilds(),beginnerGuide:this.getBeginnerGuide(),roadmap:this.getBeginnerRoadmap(),tips:this.getQuickTips(),guides:this.getEditorialGuides()}}}function J(t){return typeof structuredClone==="function"?structuredClone(t):JSON.parse(JSON.stringify(t))}var Pt="https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/",xe="https://cdn.warframestat.us/img/",Ae="https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/img/";function Ce(t){return String(t||"./").replace(/\/?$/,"/")}function Rt(t){return/^(https?:\/\/|data:image\/)/i.test(String(t||""))}function Me(t){return/^https?:\/\/warframe\.market\/static\/assets\//i.test(String(t||""))}function Ie(t){try{let e=t?.location?.protocol,s=t?.location?.hostname;return(e==="http:"||e==="https:")&&(s==="127.0.0.1"||s==="localhost")}catch{return!1}}class ft{constructor({basePath:t="../../",manifest:e={},items:s=[],win:n=null}={}){this.basePath=Ce(t),this.manifest=e||{},this.win=n||globalThis.window||null,this.useLocalImgProxy=Ie(this.win),this.localItems=new Set(Array.isArray(this.manifest.localCachedItems)?this.manifest.localCachedItems:[]),this.itemImgByName=new Map;for(let a of Array.isArray(s)?s:[]){if(!a?.img)continue;if(a.name)this.itemImgByName.set(String(a.name).toLowerCase(),a.img);if(a.en)this.itemImgByName.set(String(a.en).toLowerCase(),a.img)}this._iconCache=new Map,this._itemCache=new Map,this._genCache=new Map;let o=this.manifest.cdn||{};this.wfcdBases=[o.wfcdImgBase||Pt,o.wfcdImgFallbackBase||xe,o.jsdelivrImgBase||Ae]}_localPath(t){let e=tt(t);if(!e)return"";if(Rt(e))return e;return`${this.basePath}${e.replace(/^\.?\//,"")}`}_wfcdUrl(t,e=0){if(!t)return"";let s=String(t).replace(/^\/+/,"");if(s.includes("..")||s.includes("\\"))return"";return`${this.wfcdBases[e]||Pt}${encodeURIComponent(s).replace(/%2F/g,"/")}`}_itemUrlCandidates(t){let e=String(t||"").replace(/^\/+/,"");if(!e||e.includes("..")||e.includes("\\"))return[];let s=[];if(this.localItems.has(e))s.push(this._localPath(`assets/items/${e}`));if(this.useLocalImgProxy)s.push(`/api/img/${encodeURIComponent(e)}`);for(let n=0;n<this.wfcdBases.length;n+=1)s.push(this._wfcdUrl(e,n));return s}resolveItemIcon(t={},e=0){if(t?.img){let s=`${e}|${t.img}`,n=this._itemCache.get(s);if(n)return n;let o=this._itemUrlCandidates(t.img),a=o[e]||o[0]||this.resolveIcon("solrelay-mark");return this._itemCache.set(s,a),a}if(t?.icon&&!Me(t.icon))return Rt(t.icon)?tt(t.icon):this._localPath(t.icon);return this.resolveIcon("solrelay-mark")}resolveItemFallbackChain(t={}){let e=t?.img?this._itemUrlCandidates(t.img):[];return e.push(this.resolveIcon("solrelay-mark")),e}resolveMarketIcon(t={}){let e=String(t.rootZh||t.zh||t.en||""),s=this._iconCache.get(e);if(s)return s;let n=[t.rootZh,t.zh?.replace(/\s+(总图|蓝图|机体|头部神经光元|系统|枪管|枪机|枪托|刀刃|握柄|弦|弓臂|链路|外壳|圆盘|护手).*$/,""),t.en?.replace(/\s+(Blueprint|Chassis|Neuroptics|Systems|Barrel|Receiver|Stock|Blade|Handle|String|Limb|Link|Carapace|Disc|Guard).*$/i,"")],o="";for(let a of n){let r=a&&this.itemImgByName.get(String(a).trim().toLowerCase());if(r){let d=this._itemUrlCandidates(r);if(d[0]){o=d[0];break}}}if(!o)o=this.resolveIcon(t.ducats?"ducat-coin":"baro-prism");if(e)this._iconCache.set(e,o);return o}resolveIcon(t){let s=(this.manifest.icons||{})[t],n=typeof s==="string"?s:s?.path||`assets/icons/${t}.svg`;return this._localPath(n)}resolveGenerated(t){let e=String(t||"").replace(/\.png$/i,".webp"),s=/\.(webp|png|jpg|jpeg|svg)$/i.test(e)?e:`${e}.webp`,n=s.startsWith("assets/")?s:`assets/generated/${s}`;return this._localPath(n)}getFeaturedItems(){return(Array.isArray(this.manifest.featuredItems)?this.manifest.featuredItems:[]).map((t)=>({...t,url:this.resolveItemIcon(t)}))}fallbackSvg(t="SolRelay"){let s=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">','<defs><radialGradient id="s"><stop stop-color="#fef3c7"/><stop offset="1" stop-color="#d97706"/></radialGradient></defs>','<rect width="160" height="160" rx="28" fill="#fdf6eb"/>','<circle cx="80" cy="64" r="32" fill="url(#s)"/>','<path d="M80 20v12M80 96v12M36 64h12M112 64h12" stroke="#b45309" stroke-width="5" stroke-linecap="round"/>',`<text x="80" y="136" text-anchor="middle" fill="#78350f" font-family="sans-serif" font-size="16" font-weight="600">${at(String(t||"SolRelay").slice(0,14))}</text>`,"</svg>"].join("");return`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(s)}`}attachFallback(t,e="SolRelay"){if(!t?.addEventListener)return t;let s=typeof e==="object"&&e?.img?this.resolveItemFallbackChain(e):[this.resolveIcon("solrelay-mark"),this.fallbackSvg(String(e||"SolRelay"))],n=1;return t.addEventListener("error",()=>{if(n<s.length)t.src=s[n++];else t.src=this.fallbackSvg(typeof e==="object"?e.name:e)}),t}attachRootFallback(t,e,s){if(!t?.addEventListener||this._rootFallback)return;this._rootFallback=!0;let n=new Map;t.addEventListener("error",(o)=>{let a=o.target;if(!a?.matches?.(e))return;let d=a.getAttribute("data-"+s.replace(/[A-Z]/g,(v)=>"-"+v.toLowerCase()))||a.dataset[s]||"SolRelay",g=[this.resolveIcon("solrelay-mark"),this.fallbackSvg(d)],i=n.get(a)||1;if(i<g.length)a.src=g[i],n.set(a,i+1);else a.src=this.fallbackSvg(d)},!0)}}var Ft=[{keyword:"阿耶精华",label:"阿耶精华 (Aya)",plainId:"all"},{keyword:"闪烁体",label:"闪烁体",plainId:"deimos"},{keyword:"家族债券",label:"家族债券",plainId:"vallis"},{keyword:"医学债券",label:"医学债券",plainId:"vallis"},{keyword:"希图斯幽魂",label:"希图斯幽魂",plainId:"cetus"},{keyword:"合一众塑讯块",label:"合一众塑讯块",plainId:"all"},{keyword:"钢铁之路",label:"钢铁之路赏金",plainId:"all"},{keyword:"隔离库",label:"魔胎隔离库",plainId:"deimos"},{keyword:"Xaku",label:"Xaku 部件",plainId:"deimos"},{keyword:"Revenant",label:"Revenant 部件",plainId:"cetus"},{keyword:"Garuda",label:"Garuda 部件",plainId:"vallis"},{keyword:"Gara",label:"Gara 部件",plainId:"cetus"}];class gt{constructor({storage:t,win:e=null,clock:s=()=>Date.now()}={}){this.storage=t,this.win=e||globalThis.window||null,this.clock=s}ingestSnapshot(t){if(!t||!Array.isArray(t.plains))return!1;return this.storage?.set?.("bounties.snapshot",t)??!1}getSnapshot(){return this.storage?.get?.("bounties.snapshot",null)||null}getWatches(){let t=this.storage?.get?.("bounties.watches",null);if(!Array.isArray(t))return[];return t.filter((e)=>e&&e.id!=="w-aya"&&typeof e.keyword==="string"&&e.keyword.trim())}_saveWatches(t){return this.storage?.set?.("bounties.watches",t.slice(0,40))??!1}addWatch({keyword:t,plainId:e="all"}={}){let s=String(t||"").trim().slice(0,60);if(!s)return{ok:!1,reason:"请输入监控关键词（奖励或任务名）"};let n=this.getWatches(),o=n.find((r)=>r.keyword.toLowerCase()===s.toLowerCase()&&r.plainId===e);if(o){if(!o.enabled)o.enabled=!0,this._saveWatches(n);return{ok:!0,watch:o,duplicate:!0}}let a={id:`w-${this.clock()}-${Math.random().toString(36).slice(2,6)}`,keyword:s,plainId:["all","cetus","vallis","deimos"].includes(e)?e:"all",enabled:!0,createdAt:this.clock()};return n.unshift(a),this._saveWatches(n),{ok:!0,watch:a}}removeWatch(t){let e=this.getWatches().filter((s)=>s.id!==t);return this._saveWatches(e),!0}toggleWatch(t){let e=this.getWatches(),s=e.find((n)=>n.id===t);if(!s)return!1;return s.enabled=!s.enabled,this._saveWatches(e),!0}getPrefs(){let t=this.storage?.get?.("bounties.prefs",{})||{};return{desktopNotify:Boolean(t.desktopNotify),soundAlert:t.soundAlert!==!1}}setPrefs(t={}){let e={...this.getPrefs(),...t};return this.storage?.set?.("bounties.prefs",e),e}async requestNotificationPermission(){let t=this.win?.Notification;if(!t)return"unsupported";if(t.permission==="granted")return this.setPrefs({desktopNotify:!0}),"granted";let e=await t.requestPermission();return this.setPrefs({desktopNotify:e==="granted"}),e}getNotificationPermission(){return this.win?.Notification?.permission||"unsupported"}_jobMatchesWatch(t,e){if(!e?.enabled)return!1;if(e.plainId!=="all"&&t.plainId!==e.plainId)return!1;let s=e.keyword.toLowerCase();return[t.titleZh,t.titleEn,t.tierTag,t.plainNameZh,...(t.rewards||[]).flatMap((o)=>[o.zh,o.en])].some((o)=>String(o||"").toLowerCase().includes(s))}evaluate(t=this.getSnapshot()){let e=Array.isArray(t?.plains)?t.plains:[],s=this.getWatches(),n=new Map,o=[];for(let a of e)for(let r of a.jobs||[]){let d=s.filter((g)=>this._jobMatchesWatch(r,g));if(!d.length)continue;n.set(r.id,d.map((g)=>g.keyword));for(let g of d)o.push({key:`${g.id}::${a.expiry||"static"}::${r.id}`,watchId:g.id,keyword:g.keyword,plainId:a.id,plainNameZh:a.nameZh,expiry:a.expiry||"",job:r})}return{watches:s,matchedJobIds:n,alerts:o,totalAlerts:o.length}}triggerNotifications(t=this.getSnapshot()){let e=this.evaluate(t),s=this.getPrefs(),n=new Set(this.storage?.get?.("bounties.notified",[])||[]),o=e.alerts.filter((a)=>!n.has(a.key));if(!o.length)return{...e,newlyTriggered:[]};if(o.forEach((a)=>n.add(a.key)),this.storage?.set?.("bounties.notified",[...n].slice(-120)),s.soundAlert)this._playChime();if(s.desktopNotify&&this.win?.Notification?.permission==="granted"){let a=o[0],r=o.length>1?` 等 ${o.length} 条命中`:"";try{new this.win.Notification("暖阳中继站 · 平原赏金监控命中",{body:`【${a.plainNameZh}】${a.job.titleZh} 命中「${a.keyword}」${r}`})}catch{}}return{...e,newlyTriggered:o}}_playChime(){try{let t=this.win?.AudioContext||this.win?.webkitAudioContext;if(!t)return;let e=new t,s=e.currentTime;[523.25,659.25,783.99].forEach((n,o)=>{let a=e.createOscillator(),r=e.createGain();a.type="sine",a.frequency.value=n,r.gain.setValueAtTime(0.001,s+o*0.08),r.gain.exponentialRampToValueAtTime(0.06,s+o*0.08+0.02),r.gain.exponentialRampToValueAtTime(0.0001,s+o*0.08+0.35),a.connect(r),r.connect(e.destination),a.start(s+o*0.08),a.stop(s+o*0.08+0.38)})}catch{}}}var Bt=new Set(["newbie","veteran"]);class mt{constructor({storage:t}={}){this.storage=t;let e=this.storage?.get?.("playerProfile.mode","newbie");this.mode=Bt.has(e)?e:"newbie"}getMode(){return this.mode}setMode(t){if(!Bt.has(t))return!1;return this.mode=t,this.storage?.set?.("playerProfile.mode",this.mode),!0}isVeteran(){return this.mode==="veteran"}isNewbie(){return this.mode==="newbie"}toggle(){let t=this.isVeteran()?"newbie":"veteran";return this.setMode(t),this.mode}}class bt{constructor({mastery:t}={}){this.mastery=t,this._catalogRef=null,this._usedBy=new Map,this._topoOrder=[],this._layoutCache=new Map,this._relCache=new Map}_ensureIndex(){let t=this.mastery?.items||[];if(this._catalogRef===t)return;this._catalogRef=t,this._usedBy=new Map,this._layoutCache.clear(),this._relCache.clear();let e=new Set;for(let a of t)for(let[r,d]of a.deps||[]){if(e.add(r),e.add(a.id),!this._usedBy.has(r))this._usedBy.set(r,[]);this._usedBy.get(r).push([a.id,Number(d)||1])}let s=new Map,n=new Set,o=(a)=>{if(s.has(a))return s.get(a);if(n.has(a))return 0;n.add(a);let r=0,d=this.mastery?.byId?.get(a);for(let[g]of d?.deps||[])r=Math.max(r,o(g)+1);return n.delete(a),s.set(a,r),r};this._topoOrder=Array.from(e).sort((a,r)=>o(r)-o(a))}isUsedAsMaterial(t){return this._ensureIndex(),this._usedBy.has(t)}computeCraftNeed(){this._ensureIndex();let t={};for(let e of this._topoOrder){let s=0;for(let[o,a]of this._usedBy.get(e)||[])s+=a*(t[o]||0);let n=this.mastery?.getState(e)===0?1:0;t[e]=Math.max(n,s)}return t}getMaterialList(){this._ensureIndex();let t=this.computeCraftNeed(),e=[];for(let[n,o]of Object.entries(t)){if(!o||!this._usedBy.has(n))continue;let a=(this._usedBy.get(n)||[]).map(([r,d])=>({id:r,count:d*(t[r]||0),item:this.mastery?.byId?.get(r)||null})).filter((r)=>r.count>0);if(a.length)e.push({id:n,qty:o,state:this.mastery?.getState(n)??0,item:this.mastery?.byId?.get(n)||null,users:a})}let s=(n)=>n.item?.name||n.id;return e.sort((n,o)=>o.qty-n.qty||s(n).localeCompare(s(o),"zh-CN")),e}formatMaterialChecklist(t=this.getMaterialList()){let e=["Warframe 材料武器制作清单（总需制作数量）"];for(let s of t){let n=s.item?.name||s.id,o=s.users.map((a)=>`${a.item?.name||a.id}${a.count>1?` ×${a.count}`:""}`).join("、");e.push(`${n} ×${s.qty}（用于 ${o}）`)}return e.join(`
`)}getRelatedIds(t){this._ensureIndex();let e=this._relCache.get(t);if(e)return e;let s=new Set([t]),n=new Set,o=[t];while(o.length){let d=o.pop(),g=this.mastery?.byId?.get(d);for(let[i]of g?.deps||[])if(!n.has(i))n.add(i),o.push(i)}let a=new Set,r=[t];while(r.length){let d=r.pop();for(let[g]of this._usedBy.get(d)||[])if(!a.has(g))a.add(g),r.push(g)}for(let d of n)s.add(d);for(let d of a)s.add(d);return this._relCache.set(t,s),s}layoutGraph(t="mat"){this._ensureIndex();let e=t==="prod"?"prod":"mat",s=this._layoutCache.get(e);if(s)return s;let n=[];for(let C of this.mastery?.items||[])for(let[D,T]of C.deps||[]){let A=Number(T)||1;n.push(e==="mat"?{a:D,b:C.id,n:A,prod:C.id}:{a:C.id,b:D,n:A,prod:C.id})}let o=new Set,a=new Map;for(let C of n){if(o.add(C.a),o.add(C.b),!a.has(C.a))a.set(C.a,new Set);if(!a.has(C.b))a.set(C.b,new Set);a.get(C.a).add(C.b),a.get(C.b).add(C.a)}let r=new Map,d=new Map;for(let C of o)r.set(C,[]),d.set(C,[]);for(let C of n)r.get(C.b).push(C.a),d.get(C.a).push(C.b);let g=new Map,i=[];for(let C of o){if(g.has(C))continue;let D=i.length,T=[],A=[C];g.set(C,D);while(A.length){let m=A.pop();T.push(m);for(let u of a.get(m))if(!g.has(u))g.set(u,D),A.push(u)}i.push(T)}let v=(C)=>this.mastery?.byId?.get(C)?.name||C,w={},l=[];for(let C of i){let D=new Map,T=new Set,A=(p)=>{if(D.has(p))return D.get(p);if(T.has(p))return 0;T.add(p);let f=0;for(let M of r.get(p))f=Math.max(f,A(M)+1);return T.delete(p),D.set(p,f),f},m=0;for(let p of C)m=Math.max(m,A(p));let u=Array.from({length:m+1},()=>[]);for(let p of C)u[D.get(p)].push(p);let h=new Map,S=(p)=>p.forEach((f,M)=>h.set(f,M*64));for(let p of u)p.sort((f,M)=>v(f).localeCompare(v(M),"zh-CN"));u.forEach(S);let c=(p,f)=>{let M=new Map;for(let I of p){let b=f(I);M.set(I,b.length?b.reduce((y,L)=>y+h.get(L),0)/b.length:h.get(I))}p.sort((I,b)=>M.get(I)-M.get(b)||v(I).localeCompare(v(b),"zh-CN")),S(p)};for(let p=0;p<2;p+=1){for(let f=1;f<=m;f+=1)c(u[f],(M)=>r.get(M));for(let f=m-1;f>=0;f-=1)c(u[f],(M)=>d.get(M))}let _=0,k=0;for(let p=0;p<=m;p+=1)for(let f of u[p])w[f]={x:p*268,y:h.get(f)},_=Math.max(_,p*268+208),k=Math.max(k,h.get(f)+52);l.push({ids:C,w:_,h:k,key:v(C[0])})}l.sort((C,D)=>D.h-C.h||D.w-C.w||C.key.localeCompare(D.key,"zh-CN"));let x=32,R=32,F=0,N=32;for(let C of l){if(x>32&&x+C.w>1592)x=32,R+=F+46,F=0;for(let D of C.ids)w[D].x+=x,w[D].y+=R;x+=C.w+56,F=Math.max(F,C.h),N=Math.max(N,x-56)}let E={nodes:Array.from(o),edges:n,pos:w,width:N+32,height:R+F+32,nodeWidth:208,nodeHeight:52};return this._layoutCache.set(e,E),E}}var Te=300000;function yt(t,e){let s=Date.parse(t?.fetchedAt||"");return Number.isFinite(s)&&e-s<Te}function Ee(t){return/[\u4e00-\u9fff]/.test(String(t||""))}function Nt(t){let e=(t?.inventory||[]).filter((n)=>n?.slug);if(!e.length)return 0;return e.filter((n)=>Ee(n.zh)).length/e.length}function vt(t,e,{checkBaroLocale:s=!1}={}){if(!t)return e||null;if(!e)return t;if(s){let a=Nt(t);if(Nt(e)>a+0.2)return e}let n=Date.parse(t?.fetchedAt||"")||0;return(Date.parse(e?.fetchedAt||"")||0)>n?e:t}async function Dt(t={}){let e=String(t.basePath??"../../").replace(/\/?$/,"/"),s=t.win||globalThis.window||globalThis,n=t.fetcher||s.fetch?.bind(s)||globalThis.fetch?.bind(globalThis),o=t.clock||(()=>Date.now()),a=null;try{a=s.localStorage||null}catch{a=null}let r=new rt(a,{namespace:"solrelay"}),d=new it({win:s,fetcher:n,basePath:e}),g=await d.initialize(),i=s?.__SOLRELAY_EMBED__&&typeof s.__SOLRELAY_EMBED__==="object"?s.__SOLRELAY_EMBED__:null,v=i?.manifest?{manifest:i.manifest}:await d.loadAssetConfigs(),w=new ot({clock:o,dataRepo:d}),l=new ct({storage:r,items:g.items,groups:g.groups}),x=new dt({storage:r}),R=new ut({storage:r,quests:g.quests,questArcs:g.questArcs}),F=new pt({storage:r,clock:o,brief:i?.weeklyBrief||null}),N=new ht,E=new gt({storage:r,win:s,clock:o}),C=new mt({storage:r}),D=new bt({mastery:l}),T=new ft({basePath:e,manifest:v.manifest,items:g.items,win:s}),A=vt(x.getJunkSnapshot(),i?.junk);if(A)x.ingestJunk(A),d.sources.junk="cached";let m=vt(x.getBaroSnapshot(),i?.baro,{checkBaroLocale:!0});if(m)x.ingestBaro(m),d.sources.baro="cached";let u=vt(E.getSnapshot(),i?.bounties);if(u)E.ingestSnapshot(u),d.sources.bounties="cached";let h=r.get("worldState.last",null),S=Array.isArray(i?.news?.items)?i.news.items:[],c=Array.isArray(h?.news)&&h.news.length>0&&h.news.some((L)=>Boolean(L?.contentMd)),_=h?{...h,news:c?h.news:S.length?S:h.news||[]}:S.length?{news:S}:null,k=await w.getSnapshot(_);async function p({force:L=!1}={}){let B=await d.refreshAll({force:L});if(l.setCatalog(B.data.items,B.data.groups),R.setCatalog(B.data.quests,B.data.questArcs),B.junk)x.ingestJunk(B.junk);if(B.baro)x.ingestBaro(B.baro);if(B.bounties)E.ingestSnapshot(B.bounties),E.triggerNotifications(B.bounties);if(B.weeklyBrief)F.setBrief(B.weeklyBrief);let j=Array.isArray(B.officialNews?.items)?B.officialNews.items:S,W=B.worldState?{...B.worldState,news:Array.isArray(B.worldState.news)&&B.worldState.news.length?B.worldState.news:j}:j.length?{news:j}:null;if(W)r.set("worldState.last",W);let P=await w.getSnapshot(W),q={data:B.data,junk:B.junk||x.getJunkSnapshot(),baro:B.baro||x.getBaroSnapshot(),bounties:B.bounties||E.getSnapshot(),worldState:P,sources:{...d.sources}};if(typeof s.dispatchEvent==="function"&&typeof CustomEvent==="function")s.dispatchEvent(new CustomEvent("solrelay:data-updated",{detail:q}));return q}let f={data:g,junk:A,baro:m,bounties:u,worldState:k,sources:{...d.sources}},M=s?.location?.protocol==="file:",I=o(),b=Boolean(i?.weeklyBrief?.tasks?.length);if(!M&&(!A||!m||!u||!b||!k?.news?.length||!yt(A,I)||!yt(m,I)||!yt(u,I)))Promise.resolve().then(()=>p({force:!1}).catch(()=>{}));return{utils:_t,storage:r,repo:d,worldState:w,mastery:l,market:x,quests:R,weekly:F,news:N,bounties:E,profile:C,weaponGraph:D,assets:T,initialSnapshot:f,refreshAll:p}}var wt=[["all","全部平原"],["cetus","夜灵平野 · 希图斯"],["vallis","奥布山谷 · 福尔图娜"],["deimos","魔胎之境 · 殁世幽都"]];function Le(){if(typeof document>"u"||document.getElementById("solrelay-bounty-css"))return;let t=document.createElement("style");t.id="solrelay-bounty-css",t.textContent=`
.sb-wrap{display:flex;flex-direction:column;gap:18px}
.sb-card{background:var(--bg-card,#FFFDF9);border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:18px 20px;box-shadow:var(--shadow-paper,0 2px 10px rgba(41,37,36,.05))}
.sb-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.sb-title{margin:0;font-family:var(--font-serif,Georgia,serif);font-size:19px;font-weight:700;color:var(--ink,#292524)}
.sb-sub{margin:2px 0 0;font-size:12.5px;color:var(--ink-muted,#6B5E52)}
.sb-watch-form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.sb-input,.sb-select{height:36px;padding:0 12px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:#fff;color:var(--ink,#292524);font-size:13px}
.sb-input{flex:1;min-width:200px}
.sb-btn{height:36px;padding:0 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-strong,#D2C0A8);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);cursor:pointer;font-size:13px;font-weight:600;transition:background .15s,border-color .15s}
.sb-btn:hover{background:var(--bg-hover,#EFE4D4)}
.sb-btn-primary{background:var(--terracotta,#C2410C);border-color:var(--terracotta,#C2410C);color:#FFFDF9}
.sb-btn-primary:hover{background:#9A3412;border-color:#9A3412}
.sb-btn-sm{height:28px;padding:0 10px;font-size:12px}
.sb-btn-active{background:var(--amber-soft,#FEF3C7);border-color:var(--amber,#D97706);color:var(--amber-text,#B45309)}
.sb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center}
.sb-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;font-size:12px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);cursor:pointer}
.sb-chip:hover{border-color:var(--amber,#D97706)}
.sb-chip.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:600}
.sb-chip.is-off{opacity:.5;text-decoration:line-through}
.sb-chip-x{border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px}
.sb-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.sb-tab{display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:var(--radius-sm,4px);border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-card,#FFFDF9);color:var(--ink-soft,#443C36);font-size:13px;font-weight:600;cursor:pointer}
.sb-tab.is-active{background:var(--ink,#292524);border-color:var(--ink,#292524);color:#FFFDF9}
.sb-plain-grid{display:flex;flex-direction:column;gap:16px}
.sb-plain-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--border-sand,#E8DCCB);margin-bottom:14px}
.sb-plain-id{display:flex;align-items:center;gap:10px}
.sb-plain-id img{width:28px;height:28px}
.sb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
.sb-job{border:1px solid var(--border-sand,#E8DCCB);border-radius:var(--radius-md,8px);padding:13px 14px;background:var(--bg-card,#FFFDF9);display:flex;flex-direction:column;gap:8px}
.sb-job.is-matched{border-color:var(--terracotta,#C2410C);background:#FFF9F2}
.sb-job-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.sb-job-title{font-size:14.5px;font-weight:700;color:var(--ink,#292524)}
.sb-job-en{font-size:11.5px;color:var(--ink-muted,#6B5E52)}
.sb-badges{display:flex;flex-wrap:wrap;gap:5px}
.sb-badge{font-size:11px;padding:2px 7px;border-radius:2px;background:var(--bg-tint,#F3EBE0);color:var(--ink-soft,#443C36);font-weight:600}
.sb-badge.sp{background:#FEE2E2;color:#991B1B}
.sb-badge.narmer{background:var(--amber-soft,#FEF3C7);color:var(--amber-text,#B45309)}
.sb-badge.vault{background:#E0F2FE;color:#075985}
.sb-badge.hit{background:var(--terracotta,#C2410C);color:#FFFDF9}
.sb-rewards{display:flex;flex-wrap:wrap;gap:5px}
.sb-rw{font-size:11.5px;padding:3px 8px;border-radius:4px;border:1px solid var(--border-sand,#E8DCCB);background:var(--bg-paper,#FAF6F0);color:var(--ink-soft,#443C36);cursor:pointer}
.sb-rw:hover{border-color:var(--amber,#D97706);background:var(--amber-soft,#FEF3C7)}
.sb-rw.is-hit{background:var(--terracotta-soft,#FFEDD5);border-color:var(--terracotta,#C2410C);color:var(--terracotta,#C2410C);font-weight:700}
`,document.head.appendChild(t)}function qt({bounties:t,assets:e,utils:s,onNotify:n}={}){let o=s.escapeHtml,a={plainFilter:"all",search:"",onlyMatched:!1,addPlain:"all"};function r(i){let v=Date.parse(i||"")-Date.now();return Number.isFinite(v)&&v>0?s.formatCountdown(Math.floor(v/1000)):"轮换中"}function d(i,{onRefresh:v}={}){if(!i)return;Le();let w=t.getSnapshot(),l=t.evaluate(w),x=t.getPrefs(),R=t.getNotificationPermission(),F=Array.isArray(w?.plains)?w.plains:[],N=a.search.trim().toLowerCase(),E=l.watches.length?`<div class="sb-chips">
<span class="sb-sub" style="margin:0">我的监控：</span>
${l.watches.map((m)=>{let u=l.alerts.filter((S)=>S.watchId===m.id).length,h=wt.find(([S])=>S===m.plainId)?.[1]?.split("·")[0]?.trim()||"全部";return`<span class="sb-chip ${u?"is-hit":""} ${m.enabled?"":"is-off"}">
<span data-sb-toggle-watch="${o(m.id)}" title="点击暂停或恢复监控">${o(m.keyword)} · ${o(h)}${u?` (${u})`:""}</span>
<button type="button" class="sb-chip-x" data-sb-del-watch="${o(m.id)}" aria-label="删除监控">×</button>
</span>`}).join("")}
</div>`:"",C=Ft.map((m)=>`<button type="button" class="sb-chip" data-sb-preset-kw="${o(m.keyword)}" data-sb-preset-plain="${o(m.plainId)}">+ ${o(m.label)}</button>`).join(""),T=F.filter((m)=>a.plainFilter==="all"||m.id===a.plainFilter).map((m)=>{let u=(m.jobs||[]).filter((h)=>{if(a.onlyMatched&&!l.matchedJobIds.has(h.id))return!1;if(!N)return!0;return[h.titleZh,h.titleEn,h.tierTag,...(h.rewards||[]).flatMap((S)=>[S.zh,S.en])].some((S)=>String(S||"").toLowerCase().includes(N))});return{...m,jobs:u}}).map((m)=>`
<section class="sb-card">
<div class="sb-plain-head">
<div class="sb-plain-id">
<img src="${o(e.resolveIcon(m.icon||"cetus-sun"))}" alt="${o(m.nameZh)}" />
<div>
<h3 class="sb-title" style="font-size:16.5px">${o(m.nameZh)}</h3>
<div class="sb-sub">${o(m.factionZh)} · 当前 ${m.jobs.length} 项赏金</div>
</div>
</div>
<div class="sb-badges">
<span class="sb-badge">本轮剩余 <strong class="mono" data-sb-expiry="${o(m.expiry||"")}">${o(r(m.expiry))}</strong></span>
</div>
</div>
<div class="sb-jobs">
${m.jobs.length?m.jobs.map((u)=>{let h=l.matchedJobIds.get(u.id)||[],S=h.length>0,c=u.isSteelPath?"sp":u.isNarmer?"narmer":u.isVault?"vault":"";return`<article class="sb-job ${S?"is-matched":""}">
<div class="sb-job-top"> <div> <div class="sb-job-title">${o(u.titleZh)}</div>
<div class="sb-job-en">${o(u.titleEn)} · Lv.${s.formatNumber(u.minLevel)}-${s.formatNumber(u.maxLevel)} · 声望 ${s.formatNumber(u.standing)}</div>
</div>
<button type="button" class="sb-btn sb-btn-sm" data-sb-watch-job="${o(u.titleZh)}" data-sb-watch-plain="${o(m.id)}" title="加入监控提醒">监控</button>
</div> <div class="sb-badges"> <span class="sb-badge ${c}">${o(u.tierTag)}</span>
<span class="sb-badge">${s.formatNumber(u.stages)} 阶段</span>
${h.map((_)=>`<span class="sb-badge hit">命中 · ${o(_)}</span>`).join("")}
</div> <div class="sb-rewards" title="点击任意奖励一键添加监控"> ${(u.rewards||[]).map((_)=>`<button type="button" class="sb-rw ${h.some((p)=>_.zh.toLowerCase().includes(p.toLowerCase())||_.en.toLowerCase().includes(p.toLowerCase()))?"is-hit":""}" data-sb-watch-job="${o(_.zh.replace(/^\d[\d,]*×\s*/,""))}" data-sb-watch-plain="${o(m.id)}">${o(_.zh)}</button>`).join("")} </div>
</article>`}).join(""):'<div class="sb-sub">当前筛选条件下暂无赏金任务。</div>'}
</div>
</section>
`).join("");i.innerHTML=`
<div class="sb-wrap">
<section class="sb-card">
<div class="sb-head">
<div>
<h2 class="sb-title">全平原赏金任务监控</h2>
<p class="sb-sub">同步夜灵平野、奥布山谷、魔胎之境全部赏金与掉落池；点击任意奖励或输入关键词即可添加监控。</p>
</div>
<div class="sb-tabs">
${l.totalAlerts?`<button type="button" class="sb-btn sb-btn-sm ${a.onlyMatched?"sb-btn-active":""}" data-sb-only-matched="1">${a.onlyMatched?"显示全部":`仅看命中 (${l.totalAlerts})`}</button>`:""}
<button type="button" class="sb-btn sb-btn-sm" data-sb-toggle-sound="1">${x.soundAlert?"提示音：开":"提示音：关"}</button>
<button type="button" class="sb-btn sb-btn-sm" data-sb-req-notif="1">${R==="granted"&&x.desktopNotify?"桌面通知：已开":"开启桌面通知"}</button>
${v?'<button type="button" class="sb-btn sb-btn-sm sb-btn-primary" data-sb-refresh="1">刷新赏金</button>':""}
</div>
</div>
<form class="sb-watch-form" id="sbWatchForm">
<input type="text" class="sb-input" id="sbWatchInput" placeholder="输入想监控的奖励或任务名（如 阿耶精华 / 闪烁体 / 家族债券 / Xaku）…" />
<select class="sb-select" id="sbWatchPlain">
${wt.map(([m,u])=>`<option value="${m}" ${a.addPlain===m?"selected":""}>${o(u)}</option>`).join("")}
</select>
<button type="submit" class="sb-btn sb-btn-primary">添加监控</button>
</form>
${E}
<div class="sb-chips"><span class="sb-sub" style="margin:0">常用监控：</span>${C}</div>
</section>
<section class="sb-card" style="padding:12px 18px">
<div class="sb-head" style="margin-bottom:0">
<div class="sb-tabs">
${wt.map(([m,u])=>`<button type="button" class="sb-tab ${a.plainFilter===m?"is-active":""}" data-sb-plain="${m}">${o(u)}</button>`).join("")}
</div>
<input type="search" class="sb-input" id="sbFilterSearch" style="max-width:260px" placeholder="检索任务或掉落奖励…" value="${o(a.search)}" />
</div>
</section>
<div class="sb-plain-grid">${T||'<div class="sb-card">暂未获取到平原赏金数据，请点击刷新赏金。</div>'}</div>
</div>`,i.querySelector("#sbWatchForm")?.addEventListener("submit",(m)=>{m.preventDefault();let u=i.querySelector("#sbWatchInput"),h=i.querySelector("#sbWatchPlain");a.addPlain=h?.value||"all";let S=t.addWatch({keyword:u?.value||"",plainId:a.addPlain});if(S.ok){let c=t.triggerNotifications();n?.(`已添加监控「${S.watch.keyword}」${c.alerts.some((_)=>_.watchId===S.watch.id)?"（当前已命中）":""}`),d(i,{onRefresh:v})}});let A=s.debounce((m)=>{a.search=m,d(i,{onRefresh:v});let u=i.querySelector("#sbFilterSearch");if(u)u.focus(),u.setSelectionRange(m.length,m.length)},180);i.querySelector("#sbFilterSearch")?.addEventListener("input",(m)=>A(m.target.value)),i.onclick=async(m)=>{let u=m.target.closest("[data-sb-plain]");if(u)return a.plainFilter=u.dataset.sbPlain,d(i,{onRefresh:v});if(m.target.closest("[data-sb-only-matched]"))return a.onlyMatched=!a.onlyMatched,d(i,{onRefresh:v});let h=m.target.closest("[data-sb-del-watch]");if(h){if(t.removeWatch(h.dataset.sbDelWatch),!t.evaluate().totalAlerts)a.onlyMatched=!1;return d(i,{onRefresh:v})}let S=m.target.closest("[data-sb-toggle-watch]");if(S)return t.toggleWatch(S.dataset.sbToggleWatch),d(i,{onRefresh:v});let c=m.target.closest("[data-sb-preset-kw]");if(c){let k=t.addWatch({keyword:c.dataset.sbPresetKw,plainId:c.dataset.sbPresetPlain||"all"});if(k.ok)t.triggerNotifications(),n?.(`已监控「${k.watch.keyword}」`),d(i,{onRefresh:v});return}let _=m.target.closest("[data-sb-watch-job]");if(_){let k=t.addWatch({keyword:_.dataset.sbWatchJob,plainId:_.dataset.sbWatchPlain||"all"});if(k.ok)t.triggerNotifications(),n?.(`已添加监控「${k.watch.keyword}」`),d(i,{onRefresh:v});return}if(m.target.closest("[data-sb-toggle-sound]"))return t.setPrefs({soundAlert:!x.soundAlert}),d(i,{onRefresh:v});if(m.target.closest("[data-sb-req-notif]")){let k=await t.requestNotificationPermission();return n?.(k==="granted"?"桌面通知已开启":"浏览器未授予桌面通知权限，将使用站内高亮"),d(i,{onRefresh:v})}if(m.target.closest("[data-sb-refresh]")&&v)await v(),t.triggerNotifications(),d(i,{onRefresh:v})}}function g(i){i?.querySelectorAll("[data-sb-expiry]").forEach((v)=>{v.textContent=r(v.dataset.sbExpiry)})}return{render:d,tick:g}}var Pe=[{id:"frontpage",label:"今日头版"},{id:"bounties",label:"平原赏金"},{id:"arsenal",label:"军械库图鉴"},{id:"market",label:"虚空市集"},{id:"quests",label:"任务与开图"},{id:"weekly",label:"周常与配卡"}],Wt=[{key:"cetus",short:"希图斯"},{key:"vallis",short:"奥布山谷"},{key:"cambion",short:"魔胎之境"},{key:"duviri",short:"双衍螺旋"}],Re={"Larunda Relay (Mercury)":"水星·拉伦达中继站","Strata Relay (Earth)":"地球·斯特拉塔中继站","Kronia Relay (Saturn)":"土星·克罗尼亚中继站","Orcus Relay (Pluto)":"冥王星·奥克斯中继站","Vesper Relay (Venus)":"金星·维斯珀中继站"};function Fe(t){return Re[t]||t||"中继站"}function jt(t,e){if(!t)return{status:"巴罗待同步",countdown:"--:--:--"};let s=Date.now(),n=t.expiry?Date.parse(t.expiry):NaN,o=t.activation?Date.parse(t.activation):NaN,a=Fe(t.location);if(t.active&&Number.isFinite(n)&&n>s)return{status:`巴罗在港 · ${a}`,countdown:e((n-s)/1000)};if(Number.isFinite(o)&&o>s)return{status:`巴罗返航 · ${a}`,countdown:e((o-s)/1000)};return{status:`巴罗商队 · ${a}`,countdown:`${(t.inventory||[]).length} 件`}}function Ot({tickerEl:t,mastheadEl:e,worldState:s,mastery:n,market:o,profile:a,assets:r,utils:d,onNavigate:g,onRefresh:i,onOpenArticle:v,onProfileChange:w}){let{escapeHtml:l,safeUrl:x,formatCountdown:R,formatNumber:F}=d,N="frontpage",E=!1,C=[];function D(){let k=n.getStats(),p=k.total?Math.round(k.mastered/k.total*100):0;return`
<span class="mr-badge">${l(k.mrLabel)}</span>
<span class="mr-meta">
<span class="mr-counts">
<span>精通 ${F(k.mastered)}/${F(k.total)}</span>
<span>${p}%</span>
</span>
<span class="mr-bar"><span class="mr-bar-fill" style="width:${p}%"></span></span>
</span>
`}function T(){let k=s.computeCycles(),p=o.getBaroSnapshot(),f=o.getJunkSnapshot(),M=jt(p,R),I=f?.tiers?.find?.((W)=>W.key==="gold"),b=o.suggestedRate(f),y=Wt.map(({key:W,short:P})=>{let q=k[W];return`
<span class="ticker-chip" data-ticker-cycle="${W}">
<strong>${l(P)}</strong>
<span data-cycle-label>${l(q?.label||"—")}</span>
<span class="ticker-mono" data-cycle-time>${l(R(q?.remainingSeconds))}</span>
</span>
`}).join('<span class="ticker-sep" aria-hidden="true">·</span>'),L=I?.refPrice!=null?`金垃圾参考 ${l(F(I.refPrice,2))}p${b?` (${l(F(b,2))} 币/p)`:""}`:"金垃圾行情待同步",B=C[0],j=B?.id?`<button type="button" class="ticker-chip ticker-link ticker-link-btn" data-open-news="${l(B.id)}"><strong>官方公告</strong> <span>${l(B.title)} · 站内阅读</span></button>`:"";return`
<div class="ticker-group">
${y}
<span class="ticker-sep" aria-hidden="true">·</span>
<span class="ticker-chip" data-ticker-baro>
<strong data-baro-label>${l(M.status)}</strong>
<span class="ticker-mono" data-baro-time>${l(M.countdown)}</span>
</span>
<span class="ticker-sep" aria-hidden="true">·</span>
<span class="ticker-chip"><strong>${L}</strong></span>
${j?`<span class="ticker-sep" aria-hidden="true">·</span>${j}`:""}
<span class="ticker-sep" aria-hidden="true">·</span>
</div>
`}function A(){let k=T();t.innerHTML=`
<div class="ticker-inner">
<span class="ticker-flag"><span class="ticker-dot"></span>始源快讯</span>
<div class="ticker-viewport" title="鼠标悬停可暂停滚动">
<div class="ticker-track">
${k}
${k}
</div>
</div>
</div>
`}function m(){let k=r.resolveIcon("solrelay-mark"),p=a?.getMode?.()||"newbie",f=Pe.map((M)=>`
<button type="button" class="channel-tab${M.id===N?" is-active":""}"
data-channel="${M.id}" aria-current="${M.id===N?"page":"false"}">
${l(M.label)}
</button>
`).join("");e.innerHTML=`
<div class="masthead-main">
<button type="button" class="brand-lockup" data-channel="frontpage" aria-label="返回今日头版">
<img class="brand-mark" src="${l(k)}" alt="暖阳中继站徽标" width="42" height="42">
<span>
<h1 class="brand-title">暖阳中继站 <span>· SolRelay</span></h1>
<p class="brand-sub">始源星系每日情报与天诺军械库</p>
</span>
</button>
<nav class="channel-nav" aria-label="频道导航">${f}</nav>
<div class="masthead-right">
<div class="profile-switch" role="group" aria-label="仓鼠模式切换">
<button type="button" class="profile-switch__btn${p==="newbie"?" is-active":""}" data-profile-mode="newbie" aria-pressed="${p==="newbie"?"true":"false"}" title="显示萌新开图主线与配装引导">新仓鼠</button>
<button type="button" class="profile-switch__btn${p==="veteran"?" is-active":""}" data-profile-mode="veteran" aria-pressed="${p==="veteran"?"true":"false"}" title="隐藏萌新开图引导，聚焦终局工具">老仓鼠</button>
</div>
<button type="button" class="btn btn-sm masthead-sync" data-action="refresh" ${E?"disabled":""} title="手动刷新行情、赏金与世界状态">
${E?"同步中…":"同步实况"}
</button>
<button type="button" class="mr-capsule" data-channel="arsenal" title="点击进入军械库图鉴" id="mr-capsule">
${D()}
</button>
</div>
</div>
`}t.addEventListener("click",(k)=>{let p=k.target.closest("[data-open-news]");if(p?.dataset.openNews)v?.(p.dataset.openNews)}),e.addEventListener("click",(k)=>{let p=k.target.closest("[data-profile-mode]");if(p&&a){let I=p.dataset.profileMode;if(I!==a.getMode()&&a.setMode(I))e.querySelectorAll("[data-profile-mode]").forEach((b)=>{let y=b.dataset.profileMode===I;b.classList.toggle("is-active",y),b.setAttribute("aria-pressed",y?"true":"false")}),w?.(I);return}if(k.target.closest('[data-action="refresh"]')){i?.();return}let M=k.target.closest("[data-channel]");if(M)g?.(M.dataset.channel)});function u(k){if(Array.isArray(k?.worldState?.news))C=k.worldState.news;A(),m()}function h(k){N=k,e.querySelectorAll(".channel-tab").forEach((p)=>{let f=p.dataset.channel===k;p.classList.toggle("is-active",f),p.setAttribute("aria-current",f?"page":"false")})}function S(){let k=e.querySelector("#mr-capsule");if(k)k.innerHTML=D()}function c(k){E=Boolean(k);let p=e.querySelector('[data-action="refresh"]');if(p)p.disabled=E,p.textContent=E?"同步中…":"同步实况"}function _(k,p){for(let{key:M}of Wt){let I=k[M];if(!I)continue;t.querySelectorAll(`[data-ticker-cycle="${M}"]`).forEach((b)=>{let y=b.querySelector("[data-cycle-label]"),L=b.querySelector("[data-cycle-time]");if(y)y.textContent=I.label;if(L)L.textContent=R(I.remainingSeconds)})}let f=jt(p,R);t.querySelectorAll("[data-ticker-baro]").forEach((M)=>{let I=M.querySelector("[data-baro-label]"),b=M.querySelector("[data-baro-time]");if(I)I.textContent=f.status;if(b)b.textContent=f.countdown})}return{render:u,setActiveChannel:h,updateMrCapsule:S,setRefreshing:c,tick:_}}var Ht={all:"全部",shop:"商店",activity:"副本",limited:"限时"};function zt(t,{activeCat:e="all",escapeHtml:s}){let n=Array.isArray(t.categories)?t.categories:[],o=[{id:"all",label:Ht.all},...n.map((i)=>({id:i.id,label:Ht[i.id]||i.label}))],a=e==="all"?t.tasks:t.tasks.filter((i)=>i.category===e),r=o.map((i)=>{let v=i.id==="all"?t.tasks.length:t.tasks.filter((w)=>w.category===i.id).length;return`<button type="button" class="filter-pill wk-mini-tab${e===i.id?" is-active":""}" data-front-wk-cat="${s(i.id)}">${s(i.label)} ${v}</button>`}).join(""),d=a.map((i)=>{let v=Array.isArray(i.rewards)?i.rewards:[],w=v.slice(0,4),l=v.length-w.length,x=w.map((R)=>`<span class="wk-reward-chip">${s(R)}</span>`).join("")+(l>0?`<span class="wk-reward-chip wk-reward-chip--more">+${l}</span>`:"");return`
<label class="weekly-check wk-mini-card${i.done?" is-done":""}">
<input type="checkbox" data-weekly-id="${s(i.id)}" ${i.done?"checked":""}>
<div class="wk-mini-card__body">
<div class="wk-mini-card__head">
<strong>${s(i.title)}</strong>
${i.where?`<span class="wk-where-tag">${s(i.where)}</span>`:""}
</div>
<div class="wk-kv wk-kv--mini">
<span class="wk-label wk-label--do">做</span>
<span class="wk-kv__text">${s(i.todo)}</span>
</div>
<div class="wk-kv wk-kv--mini">
<span class="wk-label wk-label--get">得</span>
<div class="wk-rewards">${x}</div>
</div>
</div>
</label>`}).join(""),g=a.length;return`
<div class="side-panel__head">
<div class="wk-mini-title">
<h3>本周必做速勾</h3>
<span class="tag-pill tag-pill--olive">${t.completed}/${t.total}</span>
</div>
<button type="button" class="btn btn-sm" data-goto="weekly">完整详情 →</button>
</div>
<div class="wk-filter-row wk-filter-row--mini">${r}</div>
<div class="weekly-mini-scroll-wrap">
<div class="weekly-mini-list">${d||'<div class="empty-note">当前分类暂无条目。</div>'}</div>
</div>
<div class="weekly-mini-foot">
<span>滚轮上下翻阅 · 当前显示 ${g}/${t.total} 项</span>
<button type="button" class="weekly-mini-top-btn" data-weekly-scroll-top>回到顶部 ↑</button>
</div>`}function Kt(t,{escapeHtml:e,isDetailOpen:s=!1}){let n=Array.isArray(t.rewards)?t.rewards:[],o=Array.isArray(t.details)?t.details:[],a=n.map((d,g)=>`<span class="wk-reward-chip${g===0?" wk-reward-chip--accent":""}">${e(d)}</span>`).join(""),r=o.length?`
<details class="wk-details" data-wk-detail="${e(t.id)}"${s?" open":""}>
<summary>展开本周词条与详细奖励明细（${o.length} 组）</summary>
<div class="wk-details__body">
${o.map((d)=>`
<div class="wk-detail-group"> <h5>${e(d.label)}</h5>
<ul>${(d.items||[]).map((g)=>`<li>${e(g)}</li>`).join("")}</ul>
</div>`).join("")}
</div>
</details>`:"";return`
<article class="paper-card wk-card${t.done?" is-done":""}">
<label class="wk-card__head">
<input type="checkbox" data-wk-toggle="${e(t.id)}" ${t.done?"checked":""}>
<span class="wk-card__title">${e(t.title)}</span>
${t.where?`<span class="wk-where-tag">${e(t.where)}</span>`:""}
</label>
<div class="wk-kv">
<span class="wk-label wk-label--do">要做</span>
<div class="wk-kv__body">
<div class="wk-kv__text">${e(t.todo)}</div>
${t.note?`<div class="wk-note">${e(t.note)}</div>`:""}
</div>
</div>
<div class="wk-kv">
<span class="wk-label wk-label--get">获得</span>
<div class="wk-rewards">${a}</div>
</div>
${r}
</article>`}var Gt=[["cetus","cetus-sun","100m 白昼 / 50m 黑夜"],["vallis","vallis-thermia","6m40s 温暖 / 20m 寒冷"],["cambion","deimos-wyrm","100m Fass / 50m Vome"],["duviri","duviri-spiral","每 2 小时心境轮换"]],Ut="https://github.com/LongCoderX/warframe-mastery-tracker/tree/main/news",Be="https://raw.githubusercontent.com/LongCoderX/warframe-mastery-tracker/main/news/official-zh.json",Ne={"official-zh":"官方中文","solrelay-zh":"站内中译","auto-zh":"自动中译"};function Vt({rootEl:t,worldState:e,mastery:s,weekly:n,news:o,profile:a,assets:r,utils:d,onNavigate:g,onOpenItem:i,onOpenArticle:v,onOpenGuide:w}){let{escapeHtml:l,safeUrl:x,formatCountdown:R,formatNumber:F}=d,N=!1,E="all",C="all",D=!1,T=[],A=!1,m=(p)=>{let f=String(p||"").toLowerCase();return s.items.find((M)=>String(M.name||"").toLowerCase()===f||String(M.en||"").toLowerCase()===f)};function u(p){p?.querySelectorAll("img[data-fb-img]").forEach((f)=>{r.attachFallback(f,{name:f.dataset.fbName,img:f.dataset.fbImg})})}function h(){return zt(n.getSnapshot(),{activeCat:C,escapeHtml:l})}function S(){let p=o.getEditorialGuides()||[],f=a?.isVeteran?.()?"veteran":"newbie",I=(D?[...p.filter((b)=>b.audience===f),...p.filter((b)=>b.audience!==f)]:p.filter((b)=>b.audience===f)).map((b,y)=>{let L=b.thumbItem?m(b.thumbItem):null,B=L?r.resolveItemIcon(L):r.resolveIcon(b.thumbIcon||"solrelay-mark"),j=L?` data-fb-name="${l(L.name)}" data-fb-img="${l(L.img||"")}"`:"",W=y%2===0?"tag-pill--terracotta":"tag-pill--amber",P=(b.highlights||[]).length?`<div class="guide-card__highlights">${b.highlights.map((q)=>`<span class="guide-chip">${l(q)}</span>`).join("")}</div>`:"";return`
<article class="paper-card pick-card guide-card" data-open-guide="${l(b.id)}" tabindex="0" role="button" aria-label="阅读攻略：${l(b.title)}">
<div class="pick-card__head">
<img class="pick-card__thumb" src="${l(B)}" alt="${l(b.title)}"${j}>
<div class="guide-card__title-wrap">
<div class="guide-card__tags">
<span class="tag-pill ${W}">${l(b.tag||"打法攻略")}</span>
${b.audienceLabel?`<span class="tag-pill tag-pill--olive">${l(b.audienceLabel)}</span>`:""}
</div>
<h4>${l(b.title)}</h4>
</div>
</div>
<p>${l(b.summary||"")}</p>
${P}
<div class="pick-card__foot">
<span class="guide-card__meta">${l(b.readTime||"约 3 分钟")}</span>
<button type="button" class="btn btn-sm btn-amber" data-open-guide="${l(b.id)}">阅读攻略 →</button>
</div>
</article>`}).join("");return`
<div class="section-rule">
<div>
<span class="section-kicker">EDITORS' PICKS</span>
<h3>编辑精选专栏</h3>
<p class="section-sub">深度打法、毕业配卡公式与高效农场攻略 · 点击卡片站内阅读全文</p>
</div>
<button type="button" class="btn btn-sm" data-toggle-all-guides>${D?"仅看当前阶段 (3) ▴":`全部打法攻略 (${p.length}) ▾`}</button>
</div>
<div class="picks-grid">${I}</div>`}function c(){if(!N||!T.length)return"";let p=["all",...Array.from(new Set(T.map((b)=>b.tag).filter(Boolean)))],f=E==="all"?T:T.filter((b)=>b.tag===E),M=p.map((b)=>`<button type="button" class="filter-pill${E===b?" is-active":""}" data-news-tag="${l(b)}">${b==="all"?`全部 (${T.length})`:l(b)}</button>`).join(""),I=f.map((b)=>{let y=x(b.url),L=Ne[b.translationSource]||"中译";return`
<article class="news-archive-row">
<div class="news-archive-row__meta">
<span class="tag-pill tag-pill--amber">${l(b.tag||"官方公告")}</span>
<span class="tag-pill">${l(L)}</span>
<span class="news-archive-row__date">${l(b.date||"")}</span>
</div>
<div class="news-archive-row__body">
<div class="news-archive-row__head">
<button type="button" class="news-archive-row__title" data-open-news="${l(b.id)}">${l(b.title)}</button>
<div class="news-archive-row__actions">
<button type="button" class="btn btn-sm btn-amber" data-open-news="${l(b.id)}">站内阅读</button>
${y?`<a class="btn btn-sm" href="${l(y)}" target="_blank" rel="noopener noreferrer">原文 ↗</a>`:""}
</div>
</div>
${b.summary?`<p class="news-archive-row__sum">${l(b.summary)}</p>`:""}
${b.enTitle&&b.enTitle!==b.title?`<div class="news-archive-row__en">${l(b.enTitle)}</div>`:""}
</div>
</article>`}).join("");return`
<section class="paper-card news-archive-panel">
<div class="news-archive-head">
<div>
<span class="section-kicker">OPEN GITHUB ARCHIVE</span>
<h3>Warframe 官方公告中文归档（${f.length}/${T.length}）</h3>
</div>
<div class="pill-group">
<a class="btn btn-sm" href="${Ut}" target="_blank" rel="noopener noreferrer">GitHub 目录 ↗</a>
<a class="btn btn-sm btn-amber" href="${Be}" target="_blank" rel="noopener noreferrer">开放 JSON ↗</a>
<button type="button" class="btn btn-sm" data-toggle-news-archive>收起</button>
</div>
</div>
<div class="pill-group" style="margin-bottom:12px;">${M}</div>
<div class="news-archive-list">${I}</div>
</section>`}function _(p){let f=o.getVersionBrief(),M=Array.isArray(p?.news)&&p.news.length?p.news:f.highlights||[];T=M;let I=M[0]||{title:"前往 Warframe 官方新闻中心查看最新公告",url:"https://www.warframe.com/news",date:f.updatedAt,tag:"官方公告"},b=M.slice(1,4),y=e.computeCycles(),L=r.getFeaturedItems().map((P)=>({fi:P,matched:m(P.name)})).filter((P)=>P.matched).slice(0,4),B=b.map((P)=>{let q=P.translationSource==="solrelay-zh"||P.translationSource==="auto-zh"?" · 站内中译":"";return`
<button type="button" class="hero-hl" data-open-news="${l(P.id)}">
<div class="hero-hl__meta">
<span>${l(P.tag||"官方公告")}${q}</span>
<span>${l(P.date||"")}</span>
</div>
<strong>${l(P.title)}</strong>
<span class="hero-hl__more">${l(P.summary||"点击站内阅读全文")}</span>
</button>`}).join(""),j=Gt.map(([P,q,H])=>{let z=y[P],K=Math.round((z?.progress||0)*100);return`
<div class="cycle-row" data-live-cycle="${P}">
<div class="cycle-row__top">
<img class="cycle-row__icon" src="${l(r.resolveIcon(q))}" alt="${l(z?.name||P)}">
<span class="cycle-row__name">${l(z?.name||P)} <span class="tag-pill tag-pill--amber" data-cycle-label>${l(z?.label||"—")}</span></span>
<span class="cycle-row__time" data-cycle-time>${l(R(z?.remainingSeconds))}</span>
</div>
<div class="cycle-progress"><span data-cycle-bar style="width:${K}%"></span></div>
<div style="font-size:11px;color:var(--ink-muted);margin-top:4px;">${l(H)}</div>
</div>`}).join(""),W=L.map(({fi:P,matched:q})=>`
<button type="button" class="spotlight-card" data-open-item="${l(q.id)}">
<img src="${l(r.resolveItemIcon(q))}" alt="${l(q.name)}" data-fb-name="${l(q.name)}" data-fb-img="${l(q.img||"")}">
<span><strong>${l(q.name)}</strong><span>${l(P.curationRole||P.type)}</span></span>
</button>`).join("");if(t.innerHTML=`
<div class="frontpage-grid">
<div class="frontpage-lead">
<article class="hero-story">
<div class="hero-story__media">
<img class="hero-story__img" src="${l(r.resolveGenerated("hero-cetus-dawn"))}" alt="晨曦希图斯奥罗金高塔">
<div class="hero-story__scrim"></div>
<div class="hero-story__content">
<span class="hero-kicker">${l(I.tag||"官方公告")}${I.date?` · ${l(I.date)}`:""}</span>
<h2 class="hero-title"><button type="button" class="hero-title-link" data-open-news="${l(I.id||"")}">${l(I.title)}</button></h2>
<p class="hero-summary">
<span>${l(I.summary||"同步自 Warframe 官方公告频道，点击即可在本站直接阅读中文全文。")}</span>
<button type="button" class="hero-action-btn" data-open-news="${l(I.id||"")}">阅读全文</button>
<button type="button" class="hero-action-btn" data-toggle-news-archive>${N?"收起公告归档 ▴":`全部官方公告 (${M.length}) ▾`}</button>
<a class="hero-all-link" href="${Ut}" target="_blank" rel="noopener noreferrer">GitHub 开源中译 ↗</a>
</p>
<div class="hero-highlights">${B}</div>
</div>
</div>
</article>
<div id="frontpage-news-archive">${c()}</div>
<section id="frontpage-guides-section">${S()}</section>
<section>
<div class="section-rule">
<div><span class="section-kicker">FEATURED ARMORY</span><h3>典藏战甲图鉴速览</h3></div>
<button type="button" class="btn btn-sm" data-goto="arsenal">浏览全部 ${F(s.items.length)} 件装备 →</button>
</div>
<div class="spotlight-grid">${W}</div>
</section>
</div>
<aside class="frontpage-side" aria-label="始源实况边栏">
<section class="paper-card side-panel">
<div class="side-panel__head"><h3>四界实时时钟</h3><span class="tag-pill tag-pill--amber">每秒同步</span></div>
<div class="cycle-list">${j}</div>
</section>
<section class="paper-card side-panel" id="frontpage-weekly-box">${h()}</section>
</aside>
</div>`,u(t),A)return;A=!0,t.addEventListener("click",(P)=>{if(!t.querySelector(".frontpage-grid"))return;let q=P.target.closest("[data-goto]");if(q){g?.(q.dataset.goto,{subtab:q.dataset.subtab});return}let H=P.target.closest("[data-open-item]");if(H?.dataset.openItem){i?.(H.dataset.openItem);return}let z=P.target.closest("[data-open-news]");if(z?.dataset.openNews){v?.(z.dataset.openNews);return}let K=P.target.closest("[data-open-guide]");if(K?.dataset.openGuide){w?.(K.dataset.openGuide);return}if(P.target.closest("[data-toggle-all-guides]")){D=!D;let O=t.querySelector("#frontpage-guides-section");if(O)O.innerHTML=S(),u(O);return}if(P.target.closest("[data-toggle-news-archive]")){N=!N;let O=t.querySelector("#frontpage-news-archive");if(O)O.innerHTML=c();let G=t.querySelector("[data-toggle-news-archive]");if(G)G.textContent=N?"收起公告归档 ▴":`全部官方公告 (${T.length}) ▾`;return}let Y=P.target.closest("[data-news-tag]");if(Y){E=Y.dataset.newsTag||"all";let O=t.querySelector("#frontpage-news-archive");if(O)O.innerHTML=c();return}let Z=P.target.closest("[data-front-wk-cat]");if(Z){C=Z.dataset.frontWkCat||"all";let O=t.querySelector("#frontpage-weekly-box");if(O){O.innerHTML=h();let G=O.querySelector(".weekly-mini-list");if(G)G.scrollTop=0}return}if(P.target.closest("[data-weekly-scroll-top]")){let O=t.querySelector("#frontpage-weekly-box .weekly-mini-list");if(O){let G=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;O.scrollTo({top:0,behavior:G?"auto":"smooth"})}}}),t.addEventListener("keydown",(P)=>{if(P.key!=="Enter"&&P.key!==" ")return;let q=P.target.closest(".guide-card[data-open-guide]");if(!q||P.target.closest("button"))return;P.preventDefault(),w?.(q.dataset.openGuide)}),t.addEventListener("change",(P)=>{if(!t.querySelector(".frontpage-grid"))return;let q=P.target.closest("input[data-weekly-id]");if(!q)return;let H=t.querySelector("#frontpage-weekly-box"),z=H?.querySelector(".weekly-mini-list")?.scrollTop||0;if(n.toggle(q.dataset.weeklyId),H){H.innerHTML=h();let K=H.querySelector(".weekly-mini-list");if(K)K.scrollTop=z}})}function k(p){for(let[f]of Gt){let M=t.querySelector(`[data-live-cycle="${f}"]`),I=p[f];if(!M||!I)continue;let b=M.querySelector("[data-cycle-label]"),y=M.querySelector("[data-cycle-time]"),L=M.querySelector("[data-cycle-bar]");if(b)b.textContent=I.label;if(y)y.textContent=R(I.remainingSeconds);if(L)L.style.width=`${Math.round((I.progress||0)*100)}%`}}return{render:_,tick:k}}var De=["未做","已造","已精通"],qe=["tag-pill tag-pill--terracotta","tag-pill tag-pill--amber","tag-pill tag-pill--olive"],kt=(t,e,s)=>Math.max(e,Math.min(s,t)),Jt=(t,e)=>{let s=String(t??"");return s.length>e?`${s.slice(0,e-1)}…`:s};function We(t){if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(t);return new Promise((e,s)=>{try{let n=document.createElement("textarea");n.value=t,n.style.cssText="position:fixed;opacity:0;pointer-events:none;",document.body.appendChild(n),n.select(),document.execCommand("copy"),n.remove(),e()}catch(n){s(n)}})}function Yt({mastery:t,weaponGraph:e,utils:s,onOpenItem:n}){let{escapeHtml:o,debounce:a}=s,r={mode:"mat",dimMastered:!0,panelOpen:!1,search:"",tx:16,ty:16,k:0.78,inited:!1,layout:null},d=null,g=null,i=new Map,v=[],w=()=>d?.querySelector("#dep-graph-canvas")||null;function l(){let u=d?.querySelector("#dep-graph-root");if(u)u.setAttribute("transform",`translate(${r.tx.toFixed(1)},${r.ty.toFixed(1)}) scale(${r.k.toFixed(3)})`);let h=d?.querySelector("#dep-zoom-pct");if(h)h.textContent=`${Math.round(r.k*100)}%`;let S=w();if(S)S.style.backgroundPosition=`${r.tx.toFixed(1)}px ${r.ty.toFixed(1)}px`,S.style.backgroundSize=`${(26*r.k).toFixed(1)}px ${(26*r.k).toFixed(1)}px`}function x(u,h,S){let c=kt(r.k*S,0.2,2.5),_=c/r.k;r.tx=u-(u-r.tx)*_,r.ty=h-(h-r.ty)*_,r.k=c,l()}function R(){let u=w(),h=r.layout;if(!u||!h)return;let S=u.clientWidth||800,c=u.clientHeight||520;r.k=kt(Math.min((S-36)/h.width,(c-36)/h.height),0.2,1.2),r.tx=(S-h.width*r.k)/2,r.ty=(c-h.height*r.k)/2,l()}function F(){let u=w(),h=r.layout;if(!u||!h)return;let S=u.clientWidth||800,c=u.clientHeight||520,_=Math.min((S-36)/h.width,(c-36)/h.height);r.k=kt(Math.max(_*1.55,0.68),0.25,1.1);let k=h.width*r.k;r.tx=k<S?(S-k)/2:16,r.ty=16,l()}function N(u){let h=w();if(!h)return;let S=(h.clientWidth||800)/2,c=(h.clientHeight||520)/2;if(u==="in")x(S,c,1.25);else if(u==="out")x(S,c,0.8);else if(u==="fit")R();else if(u==="reset")x(S,c,1/r.k)}function E(u){let h=r.search.trim().toLowerCase().split(/\s+/).filter(Boolean),S=null,c=0;for(let[f,M]of i){let I=t.byId.get(f),b=I?`${I.name} ${I.en||""}`.toLowerCase():"",y=h.length>0&&h.every((L)=>b.includes(L));if(M.classList.toggle("is-hl",y),y){if(c+=1,!S)S=f}}let _=d?.querySelector("#dep-search-count");if(_)_.textContent=h.length?c?`命中 ${c} 节点`:"无匹配节点":"";if(!S||!u)return;let k=w(),p=r.layout?.pos?.[S];if(!k||!p)return;if(r.k<0.72)r.k=0.88;r.tx=k.clientWidth/2-(p.x+r.layout.nodeWidth/2)*r.k,r.ty=k.clientHeight/2-(p.y+r.layout.nodeHeight/2)*r.k,l()}function C(u){g=u;let h=w();if(!h)return;if(!u){h.classList.remove("has-hover"),h.querySelectorAll(".is-rel, .is-hov").forEach((c)=>c.classList.remove("is-rel","is-hov"));return}let S=e.getRelatedIds(u);h.classList.add("has-hover");for(let[c,_]of i)_.classList.toggle("is-rel",S.has(c)),_.classList.toggle("is-hov",c===u);for(let c of v)c.el.classList.toggle("is-rel",S.has(c.a)&&S.has(c.b))}function D(){let u=w();if(!u)return;let h=null;u.addEventListener("pointerdown",(c)=>{if(c.pointerType==="mouse"&&c.button!==0)return;C(null),h={x:c.clientX,y:c.clientY,tx:r.tx,ty:r.ty,moved:!1,node:c.target.closest?.(".dep-node")||null,pid:c.pointerId};try{u.setPointerCapture(c.pointerId)}catch{}u.classList.add("is-grabbing")}),u.addEventListener("pointermove",(c)=>{if(!h){let f=(c.target.closest?.(".dep-node")||null)?.getAttribute("data-open-item")||null;if(f!==g)C(f);return}let _=c.clientX-h.x,k=c.clientY-h.y;if(!h.moved&&Math.abs(_)+Math.abs(k)>5)h.moved=!0;if(h.moved)r.tx=h.tx+_,r.ty=h.ty+k,l()}),u.addEventListener("pointerleave",()=>C(null));let S=(c)=>{if(!h)return;let _=h;h=null,u.classList.remove("is-grabbing");try{u.releasePointerCapture(_.pid)}catch{}if(!_.moved&&_.node&&c.type==="pointerup"){let k=_.node.getAttribute("data-open-item");if(k)n?.(k)}};u.addEventListener("pointerup",S),u.addEventListener("pointercancel",S),u.addEventListener("wheel",(c)=>{c.preventDefault();let _=u.getBoundingClientRect();x(c.clientX-_.left,c.clientY-_.top,Math.exp(-c.deltaY*(c.ctrlKey?0.01:0.0015)))},{passive:!1})}function T(u,h){if(!u.length)return"";let S=u.map((c)=>{let _=c.item?.name||c.id,k=c.item?.en&&c.item.en!==_?`<small>${o(c.item.en)}</small>`:"",p=c.users.map((f)=>`<button type="button" class="dep-mat-user" data-dep-open="${o(f.id)}">${o(f.item?.name||f.id)}${f.count>1?` ×${f.count}`:""}</button>`).join("、");return`
<div class="dep-mat-row">
<span class="dep-dot s${c.state}"></span>
<button type="button" class="dep-mat-name" data-dep-open="${o(c.id)}">${o(_)}${k}</button>
<span class="${qe[c.state]||"tag-pill"}">${De[c.state]||"未做"}</span>
<span class="dep-mat-qty" title="总需制作 ${c.qty} 把">×${c.qty}</span>
<span class="dep-mat-used">用于 ${p}</span>
</div>`}).join("");return`
<div class="paper-card dep-mat-panel" id="dep-mat-panel"${r.panelOpen?"":" hidden"}>
<div class="dep-mat-panel__head">
<h3>材料武器制作清单 <span class="tag-pill tag-pill--amber">${u.length} 种 · 共 ${h} 把</span></h3>
<p>按尚未制作的目标武器沿依赖链累加：每把材料武器可先水满再作材料，不重复计入。节点角标「共需 N」为总需数量，连线 ×N 为单件配方用量。</p>
</div>
<div class="dep-mat-list">${S}</div>
</div>`}let A=a((u)=>{r.search=u,E(!0)},140);function m(u){if(d=u,!d)return;let h=r.layout=e.layoutGraph(r.mode);g=null;let S=e.computeCraftNeed(),c=e.getMaterialList(),_=c.reduce((y,L)=>y+L.qty,0),{nodeWidth:k,nodeHeight:p}=h,f=h.edges.map((y)=>{let L=h.pos[y.a],B=h.pos[y.b],j=L.x+k,W=L.y+p/2,P=B.x,q=B.y+p/2,H=(j+P)/2,z=`M${j.toFixed(1)},${W.toFixed(1)} C${H.toFixed(1)},${W.toFixed(1)} ${H.toFixed(1)},${q.toFixed(1)} ${P.toFixed(1)},${q.toFixed(1)}`,K=t.getState(y.prod)===2?" is-dim":"",Y=`data-a="${o(y.a)}" data-b="${o(y.b)}"`,Z="";if(y.n>1){let O=(j+P)/2,G=(W+q)/2;Z=`<g class="dep-edge-label${K}" ${Y} transform="translate(${O.toFixed(1)},${G.toFixed(1)})"><rect x="-15" y="-9.5" width="30" height="19" rx="9.5"/><text y="4" text-anchor="middle">×${y.n}</text></g>`}return`<path class="dep-edge${y.n>1?" is-multi":""}${K}" ${Y} d="${z}"/>${Z}`}).join(""),M=h.nodes.map((y)=>{let L=t.byId.get(y),B=t.getState(y),j=h.pos[y],W=S[y]||0,P=B===2?" is-dim":"",q=e.isUsedAsMaterial(y)&&W>0?`<g class="dep-need-pill" transform="translate(${k-54},6)"><rect width="48" height="17" rx="8.5"/><text x="24" y="12" text-anchor="middle">共需 ${W}</text></g>`:"";return`
<g class="dep-node s${B}${P}" data-open-item="${o(y)}" transform="translate(${j.x},${j.y})">
<rect class="dep-node__box" width="${k}" height="${p}" rx="10"/>
<rect class="dep-node__accent" x="4" y="8" width="4" height="${p-16}" rx="2"/>
<text class="dep-node__name" x="18" y="23">${o(Jt(L?.name||y,11))}</text>
<text class="dep-node__en" x="18" y="40">${o(Jt(L?.en||"",26))}</text>
${q}
</g>`}).join("");d.innerHTML=`
<div class="dep-graph-wrap">
<div class="dep-toolbar">
<div class="dep-seg" role="group" aria-label="依赖流向">
<button type="button" class="dep-seg__btn${r.mode==="mat"?" is-active":""}" data-dep-mode="mat" title="左侧为材料，右侧为成品">材料 → 成品</button>
<button type="button" class="dep-seg__btn${r.mode==="prod"?" is-active":""}" data-dep-mode="prod" title="左侧为成品，右侧为材料">成品 → 材料</button>
</div>
<label class="dep-chk"><input type="checkbox" id="dep-chk-dim"${r.dimMastered?" checked":""}> 淡化已精通</label>
<div class="dep-search-box">
<input type="search" class="search-input dep-search-input" id="dep-search-input" value="${o(r.search)}" placeholder="搜索武器定位节点…">
<span class="dep-search-count" id="dep-search-count"></span>
</div>
<div class="dep-toolbar__actions">
${c.length?`
<button type="button" class="btn btn-sm ${r.panelOpen?"btn-amber":""}" data-dep-toggle-panel>${r.panelOpen?"收起清单":`制作清单 (${_} 把)`}</button>
<button type="button" class="btn btn-sm" data-dep-copy>复制清单</button>
`:'<span class="tag-pill tag-pill--olive">所需材料武器已全部完成</span>'}
</div>
</div>
${T(c,_)}
<div class="dep-canvas-shell">
<div class="dep-graph-canvas${r.dimMastered?" is-dim-done":""}" id="dep-graph-canvas">
<svg width="100%" height="100%" aria-label="武器制作依赖图">
<g id="dep-graph-root">
<g class="dep-edges">${f}</g>
<g class="dep-nodes">${M}</g>
</g>
</svg>
</div>
<div class="dep-hud-legend" aria-hidden="true">
<span><i class="dep-dot s0"></i>未做</span>
<span><i class="dep-dot s1"></i>已造</span>
<span><i class="dep-dot s2"></i>已精通</span>
<span class="dep-hud-sep"></span>
<span class="dep-hud-note">悬停高亮整条依赖链 · 拖动平移 · 滚轮缩放 · 点击查看详情</span>
</div>
<div class="dep-zoom-bar" role="group" aria-label="画布缩放控制">
<button type="button" data-dep-zoom="out" aria-label="缩小" title="缩小">−</button>
<span id="dep-zoom-pct">${Math.round(r.k*100)}%</span>
<button type="button" data-dep-zoom="in" aria-label="放大" title="放大">＋</button>
<button type="button" data-dep-zoom="fit" title="适应画布">适应</button>
<button type="button" data-dep-zoom="reset" title="重置缩放">重置</button>
</div>
</div>
</div>`;let I=w();if(i=new Map,I?.querySelectorAll(".dep-node").forEach((y)=>i.set(y.getAttribute("data-open-item"),y)),v=[],I?.querySelectorAll(".dep-edge, .dep-edge-label").forEach((y)=>{v.push({el:y,a:y.getAttribute("data-a"),b:y.getAttribute("data-b")})}),D(),l(),!r.inited)r.inited=!0,requestAnimationFrame(()=>F());if(r.search.trim())E(!1);let b=d.querySelector("#dep-search-input");b?.addEventListener("input",(y)=>A(y.target.value)),b?.addEventListener("keydown",(y)=>{if(y.key==="Enter")r.search=y.target.value,E(!0)}),d.querySelector("#dep-chk-dim")?.addEventListener("change",(y)=>{r.dimMastered=Boolean(y.target.checked),w()?.classList.toggle("is-dim-done",r.dimMastered)}),d.querySelector(".dep-graph-wrap")?.addEventListener("click",(y)=>{let L=y.target.closest("[data-dep-mode]");if(L){let P=L.dataset.depMode;if(P!==r.mode)r.mode=P,r.inited=!1,m(d);return}if(y.target.closest("[data-dep-toggle-panel]")){r.panelOpen=!r.panelOpen;let P=d.querySelector("#dep-mat-panel");if(P)P.hidden=!r.panelOpen;let q=d.querySelector("[data-dep-toggle-panel]");if(q)q.classList.toggle("btn-amber",r.panelOpen),q.textContent=r.panelOpen?"收起清单":`制作清单 (${_} 把)`;return}let B=y.target.closest("[data-dep-copy]");if(B){let P=e.formatMaterialChecklist(c);We(P).then(()=>{B.textContent="已复制 ✓",setTimeout(()=>{B.textContent="复制清单"},1800)}).catch(()=>{B.textContent="复制失败",setTimeout(()=>{B.textContent="复制清单"},1800)});return}let j=y.target.closest("[data-dep-zoom]");if(j){N(j.dataset.depZoom);return}let W=y.target.closest("[data-dep-open]");if(W?.dataset.depOpen)n?.(W.dataset.depOpen)})}return{render:m}}var je=[["all","全部状态"],["notMastered","未精通"],["built","已造"],["mastered","已精通"],["needsDependency","缺依赖"]],Oe=[["ingame","游戏内顺序 (A→Z)"],["name","按中文拼音"],["mr","按段位 MR"],["points","按精通经验"],["state","按完成态"],["dependencies","按制作依赖数"]],He=["未做","已造","已精通"],X=60;function Zt({rootEl:t,mastery:e,weaponGraph:s,assets:n,utils:o,onMasteryChange:a,onOpenItem:r}){let{escapeHtml:d,formatNumber:g,debounce:i}=o,v={subtab:"list",group:"all",status:"all",search:"",sort:"ingame",order:"asc",limit:X},w=Yt({mastery:e,weaponGraph:s,utils:o,onOpenItem:r}),l=!1,x=(T)=>{if(T==="list"||T==="tree")v.subtab=T};function R(){let T=e.getGroupStats(),A=e.getStats();return[{k:"all",n:"全部装备",m:A.mastered,t:A.total}].concat(e.groups.map((u)=>({k:u.k,n:u.n,m:T[u.k]?.mastered||0,t:T[u.k]?.total||0}))).map((u)=>`<button type="button" class="group-tab${v.group===u.k?" is-active":""}" data-group="${d(u.k)}">${d(u.n)} <small>${u.m}/${u.t}</small></button>`).join("")}function F(T){let A=e.getState(T.id),m=e.getMissingDependencies(T.id).length,u=e.getUsedFor(T.id).filter((h)=>h.state<2).reduce((h,S)=>h+(S.count||1),0);return`
<article class="item-card state-${A}">
<button type="button" class="item-card__body" data-open-item="${d(T.id)}">
<img class="item-card__img" src="${d(n.resolveItemIcon(T))}" alt="${d(T.name)}" loading="lazy" data-item-id="${d(T.id)}">
<span class="item-card__info">
<span class="item-card__name">${d(T.name)}</span>
<span class="item-card__en">${d(T.en||"")}</span>
<span class="item-card__tags">
<span class="tag-pill">${d(T.type||T.group)}</span>
<span class="tag-pill">MR ${g(T.mr||0)}</span>
<span class="tag-pill">${g(T.points||0)} 经验</span>
${m?`<span class="tag-pill tag-pill--terracotta">缺 ${m} 依赖</span>`:""}
${u?`<span class="tag-pill tag-pill--amber" title="用于制作尚未精通的装备，切勿误卖">作材料 ×${u}</span>`:""}
</span>
</span>
</button>
<button type="button" class="state-btn state-btn--${A}" data-cycle-id="${d(T.id)}" title="点击切换精通状态">${He[A]}</button>
</article>`}function N(){let T=t.querySelector("#arsenal-header-stats");if(!T)return;let A=e.getStats();T.innerHTML=`<span class="tag-pill tag-pill--olive">已精通 ${g(A.mastered)}</span>`+`<span class="tag-pill tag-pill--amber">已造 ${g(A.built)}</span><span class="tag-pill">${d(A.mrLabel)} · 距下段还需 ${g(A.nextMrRemaining)}</span>`}function E(){if(N(),v.subtab==="tree"){let _=t.querySelector("#arsenal-tree-host");if(_)w.render(_);return}let T=t.querySelector("#arsenal-results");if(!T)return;let A=t.querySelector("#arsenal-groups");if(A)A.innerHTML=R();let m=e.query(v),u=m.slice(0,v.limit),h=t.querySelector("#arsenal-summary");if(h)h.textContent=`当前筛选命中 ${g(m.length)} 件 · 点击右侧徽章循环切换（未做 → 已造 → 已精通），点击条目查看详情抽屉`;if(!m.length){T.innerHTML='<div class="empty-note">当前筛选条件下没有匹配的装备，试试清空搜索词或切换状态筛选。</div>';return}let S=m.length-u.length,c=S>0?`<div class="pager-bar"><button type="button" class="btn btn-amber" data-arsenal-more>加载更多（剩余 ${g(S)} 件）</button>`+`<button type="button" class="btn" data-arsenal-all>显示全部 ${g(m.length)} 件</button></div>`:"";T.innerHTML=`<div class="arsenal-grid">${u.map(F).join("")}</div>${c}`,T.querySelectorAll("img[data-item-id]").forEach((_)=>{let k=e.byId.get(_.dataset.itemId);if(k)n.attachFallback(_,k)})}let C=i((T)=>{v.search=T,v.limit=X,E()},160);function D(){let T=e.getStats(),A=v.subtab==="tree";if(t.innerHTML=`
<section data-view="arsenal">
<div class="section-rule">
<div>
<span class="section-kicker">ARSENAL &amp; MASTERY CODEX</span>
<h2>天诺军械库图鉴 · ${g(T.total)} 件装备档案</h2>
</div>
<div class="arsenal-head-right">
<div class="arsenal-subtabs" role="tablist" aria-label="军械库视图切换">
<button type="button" role="tab" aria-selected="${!A}" class="arsenal-subtabs__btn${!A?" is-active":""}" data-arsenal-subtab="list">装备清单</button>
<button type="button" role="tab" aria-selected="${A}" class="arsenal-subtabs__btn${A?" is-active":""}" data-arsenal-subtab="tree">武器依赖图</button>
</div>
<div class="pill-group" id="arsenal-header-stats"></div>
</div>
</div>
${A?'<div id="arsenal-tree-host"></div>':`
<div id="arsenal-groups" class="group-tabs"></div> <div class="filter-strip">
<input type="search" class="search-input" id="arsenal-search" value="${d(v.search)}" placeholder="搜索中英文装备名、武器类型（如 战甲、步枪、Prime）…">
<div class="pill-group" id="arsenal-status-pills">
${je.map(([m,u])=>`<button type="button" class="filter-pill${v.status===m?" is-active":""}" data-status="${m}">${d(u)}</button>`).join("")}
</div> <select class="select-input" id="arsenal-sort" aria-label="排序字段">
${Oe.map(([m,u])=>`<option value="${m}" ${v.sort===m?"selected":""}>${d(u)}</option>`).join("")}
</select> <button type="button" class="btn btn-sm" id="arsenal-order" data-toggle-order>${v.order==="asc"?"升序 ↑":"降序 ↓"}</button> </div>
<p id="arsenal-summary" style="margin:0 0 12px;font-size:12.5px;color:var(--ink-muted);"></p> <div id="arsenal-results"></div>
`}
</section>`,E(),l)return;l=!0,t.addEventListener("input",(m)=>{if(m.target.id==="arsenal-search")C(m.target.value)}),t.addEventListener("change",(m)=>{if(m.target.id==="arsenal-sort")v.sort=m.target.value,E()}),t.addEventListener("click",(m)=>{if(!t.querySelector('[data-view="arsenal"]'))return;let u=m.target.closest("[data-arsenal-subtab]");if(u){let k=u.dataset.arsenalSubtab;if(k!==v.subtab)x(k),D();return}if(v.subtab==="tree")return;let h=m.target.closest("[data-group]");if(h){v.group=h.dataset.group,v.limit=X,E();return}let S=m.target.closest("[data-status]");if(S){v.status=S.dataset.status,v.limit=X,t.querySelectorAll("#arsenal-status-pills [data-status]").forEach((k)=>k.classList.toggle("is-active",k.dataset.status===v.status)),E();return}if(m.target.closest("[data-toggle-order]")){v.order=v.order==="asc"?"desc":"asc";let k=t.querySelector("#arsenal-order");if(k)k.textContent=v.order==="asc"?"升序 ↑":"降序 ↓";E();return}let c=m.target.closest("[data-cycle-id]");if(c){e.cycleState(c.dataset.cycleId),a?.(),E();return}let _=m.target.closest("[data-open-item]");if(_?.dataset.openItem){r?.(_.dataset.openItem);return}if(m.target.closest("[data-arsenal-more]")){v.limit+=X,E();return}if(m.target.closest("[data-arsenal-all]"))v.limit=e.items.length,E()})}return{render:D,setSubtab:x}}var ze=[["dpp","杜卡德/白金比"],["median","中位价"],["wa","加权均价"],["volume","成交量"],["ducats","杜卡德"],["name","名称"]],Ke=[["tradable","仅可交易"],["coin","币买更省"],["plat","白金更省"],["even","两者相当"],["all","全部"],["unknown","不可交易"]],Ge={"Larunda Relay (Mercury)":"水星 · 拉伦达中继站","Strata Relay (Earth)":"地球 · 斯特拉塔中继站","Kronia Relay (Saturn)":"土星 · 克罗尼亚中继站","Orcus Relay (Pluto)":"冥王星 · 奥克斯中继站","Vesper Relay (Venus)":"金星 · 维斯珀中继站"},Qt=(t)=>Ge[t]||t||"虚空中继站",Ue={coin:"tag-pill--olive",plat:"tag-pill--terracotta",even:"tag-pill--amber",unknown:""};function Xt({rootEl:t,market:e,assets:s,utils:n,onRefresh:o}){let{escapeHtml:a,formatNumber:r,debounce:d,safeUrl:g}=n,i={subtab:"junk",tier:"all",search:"",sort:"dpp",order:"desc",limit:60,baroRate:"",baroFilter:"tradable",baroSearch:""},v=!1,w=new Map,l=new Map,x=(A)=>{if(A==="junk"||A==="baro")i.subtab=A};function R(A){s.attachRootFallback?.(t,"img[data-mkt-fb]","mktFb")}function F(){let A=t.querySelector("#junk-table-slot"),m=t.querySelector("#junk-tiers-slot"),u=e.getJunkSnapshot();if(!A||!u)return;if(m){let f=`${i.tier}|${u.tiers?.length}`,M=l.get(f);if(!M)M=(u.tiers||[]).map((I)=>`
<button type="button" class="tier-card${i.tier===I.key?" is-active":""}" data-tier="${a(I.key)}">
<div class="tier-card__head"><strong>${a(I.name)}</strong><span class="tag-pill tag-pill--amber">${r(I.ducats)} 币</span></div>
<div class="tier-card__price">${r(I.refPrice,2)} p</div>
<div class="tier-card__meta">低位 ${r(I.lowPrice,2)}p · ${r(I.total)} 件 · 量 ${r(I.volume)}</div>
</button>`).join(""),l.set(f,M);m.innerHTML=M}let h=e.filterJunk(u,{tier:i.tier,search:i.search,sort:i.sort,order:i.order}),S=h.items.slice(0,i.limit),c=`${i.tier}|${i.search}|${i.sort}|${i.order}|${i.limit}|${u.items.length}`,_=w.get(c);if(_){A.innerHTML=_,R(A);return}let k=S.map((f)=>`
<tr>
<td><div class="cell-item">
<img src="${a(s.resolveMarketIcon(f))}" alt="${a(f.zh||f.en)}" loading="lazy" data-mkt-fb="${a(f.zh||f.en||"Prime")}">
<span><strong>${a(f.zh||f.en)}</strong><div style="font-size:11.5px;color:var(--ink-muted);">${a(f.en||"")}</div></span>
</div></td>
<td><span class="tag-pill">${r(f.ducats)} 币</span></td>
<td class="cell-mono">${r(f.median,1)} p</td>
<td class="cell-mono">${r(f.wa,2)} p</td>
<td class="cell-mono" style="color:var(--terracotta);">${r(f.dpp,2)}</td>
<td class="cell-mono">${r(f.volume)}</td>
</tr>`).join(""),p=h.items.length-S.length;A.innerHTML=`
<div class="table-wrap"><table class="editorial-table">
<thead><tr><th>部件名称</th><th>杜卡德</th><th>中位价</th><th>加权均价</th><th>币/白金比</th><th>成交量</th></tr></thead>
<tbody>${k||'<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">无匹配 Prime 部件</td></tr>'}</tbody>
</table></div>
${p>0?`<div class="pager-bar"><button type="button" class="btn btn-amber" data-junk-more>加载更多（剩余 ${r(p)} 条）</button><button type="button" class="btn" data-junk-all>显示全部 ${r(h.items.length)} 条</button></div>`:""}`,w.set(c,A.innerHTML),R(A)}function N(){let A=t.querySelector("#baro-table-slot"),m=t.querySelector("#baro-pills-slot"),u=e.getBaroSnapshot();if(!A||!u)return;let h=Number(i.baroRate),S=e.compareBaro(u,{rate:Number.isFinite(h)&&h>0?h:null,auto:!0}),c=i.baroSearch.trim().toLowerCase(),_=S.rows.filter((p)=>(i.baroFilter==="all"||(i.baroFilter==="tradable"?p.tradable:p.conclusion===i.baroFilter))&&(!c||[p.zh,p.en,p.item].some((f)=>String(f||"").toLowerCase().includes(c))));if(m)m.innerHTML=Ke.map(([p,f])=>{let M=p==="all"?S.rows.length:p==="tradable"?S.summary.tradable:S.summary[p]||0;return`<button type="button" class="filter-pill${i.baroFilter===p?" is-active":""}" data-baro-filter="${p}">${a(f)} (${M})</button>`}).join("");let k=_.map((p)=>{let f=g(p.wfmUrl);return`
<tr>
<td><div class="cell-item">
<img src="${a(s.resolveMarketIcon(p))}" alt="${a(p.zh||p.en)}" loading="lazy" data-mkt-fb="${a(p.zh||p.en||"Baro")}">
<span><strong>${a(p.zh||p.en||p.item)}</strong>${p.tradable?' <span class="tag-pill tag-pill--olive">可交易</span>':""}<div style="font-size:11.5px;color:var(--ink-muted);">${a(p.en||"")}${p.marketNote?` · ${a(p.marketNote)}`:""}</div></span>
</div></td>
<td class="cell-mono">${r(p.ducats)} 币<div style="font-size:11px;color:var(--ink-muted);">${r(p.credits)} 现金</div></td>
<td class="cell-mono">${p.coinCost!=null?`${r(p.coinCost,1)} p`:"—"}</td>
<td class="cell-mono">${p.platCost!=null?`${r(p.platCost,1)} p`:"—"}</td>
<td class="cell-mono">${p.criticalRate!=null?r(p.criticalRate,2):"—"}</td>
<td><span class="tag-pill ${Ue[p.conclusion]||""}">${a(p.conclusionLabel)}</span>${f?` <a class="btn btn-sm" style="margin-left:6px" href="${a(f)}" target="_blank" rel="noopener noreferrer">WFM ↗</a>`:""}</td>
</tr>`}).join("");A.innerHTML=`
<div class="table-wrap"><table class="editorial-table">
<thead><tr><th>奸商商品</th><th>杜卡德 / 现金</th><th>币买折算</th><th>WFM 最低卖价</th><th>临界汇率</th><th>比价结论</th></tr></thead>
<tbody>${k||`<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">${(u.inventory||[]).length?"无匹配奸商商品":`虚空商人当前离港返航中，下期将抵达「${a(Qt(u.location))}」，届时将自动同步全部可交易商品。`}</td></tr>`}</tbody>
</table></div>`,R(A)}function E(){let A=t.querySelector("#market-body");if(!A)return;if(i.subtab==="junk"){if(!e.getJunkSnapshot()){A.innerHTML='<div class="empty-note">暂未加载 Prime 垃圾行情快照。</div>';return}A.innerHTML=`
<div class="tier-grid" id="junk-tiers-slot"></div>
<div class="filter-strip">
<input type="search" class="search-input" id="junk-search" value="${a(i.search)}" placeholder="搜索 Prime 部件中英文名（点击上方档位卡可筛选档位）…">
<select class="select-input" id="junk-sort" aria-label="排序方式">${ze.map(([m,u])=>`<option value="${m}" ${i.sort===m?"selected":""}>${a(u)}</option>`).join("")}</select>
<button type="button" class="btn btn-sm" id="junk-order-btn" data-junk-order>${i.order==="desc"?"降序 ↓":"升序 ↑"}</button>
<button type="button" class="btn btn-sm btn-amber" data-tier="all">全部档位</button>
</div>
<div id="junk-table-slot"></div>`,F()}else{let m=e.getBaroSnapshot(),u=e.suggestedRate();if(!i.baroRate&&u)i.baroRate=String(u);if(!m){A.innerHTML='<div class="empty-note">暂未加载巴罗奸商库存快照。</div>';return}A.innerHTML=`
<div class="rate-bar">
<img src="${a(s.resolveIcon("baro-prism"))}" alt="巴罗" width="26" height="26">
<strong>虚空商人巴罗 · ${a(Qt(m.location))}</strong>
<label style="display:inline-flex;align-items:center;gap:6px;margin-left:auto;">
<span>换算汇率（币 / 1白金）</span>
<input type="number" step="0.1" min="0.1" class="rate-input" id="baro-rate-input" value="${a(i.baroRate)}">
</label>
<button type="button" class="btn btn-sm btn-amber" data-apply-gold-rate ${u?"":"disabled"}>一键套用金垃圾汇率${u?` (${r(u,2)})`:""}</button>
</div>
<div class="filter-strip">
<input type="search" class="search-input" id="baro-search" value="${a(i.baroSearch)}" placeholder="搜索奸商库存物品名…">
<div class="pill-group" id="baro-pills-slot"></div>
</div>
<div id="baro-table-slot"></div>`,N()}}let C=d((A)=>{i.search=A,i.limit=60,F()},160),D=d((A)=>{i.baroSearch=A,N()},160);function T(){let A=e.getJunkSnapshot(),m=e.getBaroSnapshot(),u=e.suggestedRate(A);if(t.innerHTML=`
<section data-view="market">
<div class="bazaar-banner">
<img class="bazaar-banner__img" src="${a(s.resolveGenerated("hero-solaris-bazaar"))}" alt="虚空市集横幅">
<div class="bazaar-banner__scrim"></div>
<div class="bazaar-banner__inner">
<div>
<span class="hero-kicker">VOID BAZAAR &amp; EXCHANGE</span>
<h2>虚空市集 · Prime 垃圾五档行情与巴罗比价</h2>
<p>收录 ${r(A?.items?.length||0)} 件 Prime 垃圾与 ${r(m?.inventory?.length||0)} 件奸商库存${u?` · 当前金垃圾参考汇率 ${r(u,2)} 杜卡德/白金`:""}</p>
</div>
<div class="pill-group">
<button type="button" class="btn ${i.subtab==="junk"?"btn-primary":""}" data-mkt-tab="junk">Prime 垃圾行情</button>
<button type="button" class="btn ${i.subtab==="baro"?"btn-primary":""}" data-mkt-tab="baro">巴罗奸商比价</button>
<button type="button" class="btn btn-amber" data-mkt-refresh>刷新数据</button>
</div>
</div>
</div>
<div id="market-body"></div>
</section>`,E(),v)return;v=!0,t.addEventListener("input",(h)=>{if(!t.querySelector('[data-view="market"]'))return;if(h.target.id==="junk-search")C(h.target.value);else if(h.target.id==="baro-search")D(h.target.value);else if(h.target.id==="baro-rate-input")i.baroRate=h.target.value,N()}),t.addEventListener("change",(h)=>{if(h.target.id==="junk-sort")i.sort=h.target.value,F()}),t.addEventListener("click",(h)=>{if(!t.querySelector('[data-view="market"]'))return;let S=h.target.closest("[data-mkt-tab]");if(S){i.subtab=S.dataset.mktTab,T();return}if(h.target.closest("[data-mkt-refresh]")){o?.();return}let c=h.target.closest("[data-tier]");if(c){i.tier=c.dataset.tier==="all"?"all":i.tier===c.dataset.tier?"all":c.dataset.tier,i.limit=60,F();return}if(h.target.closest("[data-junk-order]")){i.order=i.order==="desc"?"asc":"desc";let k=t.querySelector("#junk-order-btn");if(k)k.textContent=i.order==="desc"?"降序 ↓":"升序 ↑";F();return}if(h.target.closest("[data-junk-more]")){i.limit+=60,F();return}if(h.target.closest("[data-junk-all]")){i.limit=1000,F();return}if(h.target.closest("[data-apply-gold-rate]")){let k=e.suggestedRate();if(k){i.baroRate=String(k);let p=t.querySelector("#baro-rate-input");if(p)p.value=i.baroRate;N()}return}let _=h.target.closest("[data-baro-filter]");if(_)i.baroFilter=_.dataset.baroFilter,N()})}return{render:T,setSubtab:x}}var Ve=[["all","全部"],["ready","可进行"],["done","已完成"],["blocked","未解锁"]],Je=["all","MOD 基石","阿耶精华","遗物","交易"];function te({rootEl:t,mastery:e,quests:s,weekly:n,news:o,profile:a,assets:r,utils:d,onOpenItem:g}){let{escapeHtml:i,safeUrl:v,debounce:w}=d,l={arc:"all",status:"all",search:""},x={tipCat:"all",wkCat:"all",onlyPending:!1},R=new Set,F=!1,N=!1,E=()=>{t.querySelectorAll("details[data-wk-detail]").forEach((c)=>{let _=c.dataset.wkDetail;if(!_)return;if(c.open)R.add(_);else R.delete(_)})},C=(c)=>{let _=String(c||"").toLowerCase();return(e?.items||[]).find((k)=>String(k.en||"").toLowerCase()===_||String(k.name||"").toLowerCase()===_)||null};function D(){let c=o.getBeginnerGuide();if(!c)return"";let _=(c.mustUnlockEarly||[]).map((f)=>`
<div class="starter-item-row">
<div class="starter-item-head"><strong>${i(f.title)}</strong><span class="tag-pill tag-pill--amber">${i(f.when)}</span></div>
<div class="starter-item-desc">${i(f.detail)}</div>
</div>`).join(""),k=(c.starterFrames||[]).map((f)=>{let M=C(f.en);return`<button type="button" class="starter-item-row" ${M?`data-open-item="${i(M.id)}"`:""}>
<div class="starter-item-head"><strong>${i(f.name)} <small style="font-weight:400;color:var(--ink-muted)">MR ${f.mr}</small></strong><span class="tag-pill tag-pill--olive">${i(f.role)}</span></div>
<div class="starter-item-desc"><strong>获取：</strong>${i(f.source)}<br>${i(f.reason)}</div>
</button>`}).join(""),p=(c.starterWeapons||[]).map((f)=>{let M=C(f.en);return`<button type="button" class="starter-item-row" ${M?`data-open-item="${i(M.id)}"`:""}>
<div class="starter-item-head"><strong>${i(f.name)} <small style="font-weight:400;color:var(--ink-muted)">${i(f.en)} · MR ${f.mr}</small></strong><span class="tag-pill tag-pill--terracotta">${i(f.slot)}</span></div>
<div class="starter-item-desc"><strong>获取：</strong>${i(f.source)}<br>${i(f.reason)}</div>
</button>`}).join("");return`
<section class="paper-card starter-guide-card">
<div class="section-rule" style="margin-bottom:8px;padding-bottom:8px">
<div>
<span class="section-kicker">NEW TENNO STAR CHART GUIDE</span>
<h3 style="margin:2px 0 0">萌新开图总纲：主线优先 + 必开前置 + 高生存战甲与主输出武器</h3>
</div>
<span class="tag-pill tag-pill--olive">点击装备可看获取与依赖</span>
</div>
<p style="margin:0;font-size:13px;color:var(--ink-soft)">${i(c.principle)}</p>
<div class="starter-guide-grid">
<div class="starter-col"><h4>必须提前开的前置节点与系统</h4>${_}</div>
<div class="starter-col"><h4>高生存开图战甲推荐</h4>${k}</div>
<div class="starter-col"><h4>主输出开图武器推荐</h4>${p}</div>
</div>
</section>`}function T(c){let _=c.status==="done",k=_?'<span class="tag-pill tag-pill--olive">已完成</span>':c.status==="ready"?'<span class="tag-pill tag-pill--amber">可进行</span>':'<span class="tag-pill">未解锁</span>',p=(c.prereqs||[]).map((b)=>{let y=s.isDone(b);return`<span class="tag-pill ${y?"tag-pill--olive":"tag-pill--terracotta"}">${y?"✓":"○"} ${i(s.byId.get(b)?.name||b)}</span>`}).join(""),f=(c.rewards||[]).slice(0,3).map((b)=>`<span class="tag-pill">${i(b)}</span>`).join(""),M=v(c.wikiZh||c.wiki),I=_?"取消完成":c.missingPrerequisites.length?"连同前置完成":"标记完成";return`
<article class="paper-card quest-card is-${c.status}">
<div class="quest-card__top">
<div><h4>${i(c.name)}</h4><div style="font-size:11.5px;color:var(--ink-muted);">${i(c.en||"")}${c.mr?` · 需 MR ${c.mr}`:""}</div></div>
${k}
</div>
<p style="margin:0;font-size:13px;color:var(--ink-soft);flex:1;">${i(c.desc||"")}</p>
${p?`<div class="quest-prereqs"><span style="font-size:11.5px;color:var(--ink-muted);">前置：</span>${p}</div>`:""}
${f?`<div class="quest-rewards">${f}</div>`:""}
<div class="pick-card__foot">
${M?`<a href="${i(M)}" target="_blank" rel="noopener noreferrer">攻略 Wiki ↗</a>`:"<span>资料库任务</span>"}
<button type="button" class="btn btn-sm ${_?"":"btn-amber"}" data-quest-toggle="${i(c.id)}" data-quest-done="${_?"1":"0"}">${I}</button>
</div>
</article>`}function A(){let c=t.querySelector("#quest-list");if(!c)return;let _=s.getStats(),k=t.querySelector("#quest-stats-slot");if(k)k.innerHTML=`<span class="tag-pill tag-pill--olive">已完成 ${_.done}/${_.total}</span>`+`<span class="tag-pill tag-pill--amber">可进行 ${_.ready}</span><span class="tag-pill">未解锁 ${_.blocked}</span>`;let p=s.nextMainQuest(),M=Boolean(a?.isVeteran?.())||!p,I=t.querySelector("#quest-next-slot");if(I)if(M)I.innerHTML=`
<div class="quest-veteran-strip">
<span>当前为老仓鼠模式（或主线已推进至最新），已自动隐藏开图引导。</span>
<button type="button" class="btn btn-sm" data-toggle-starter-ref>${F?"隐藏开图参考":"显示开图参考"}</button>
</div>`;else{let L=v(p?.wikiZh||p?.wiki);I.innerHTML=`
<div class="next-quest-box">
<div>
<span class="tag-pill tag-pill--terracotta">下一推荐主线</span>
<h3 style="margin:6px 0 4px;font-family:var(--font-serif);font-size:19px;">${i(p.name)} <small style="font-weight:400;color:var(--ink-muted);">${i(p.en||"")}</small></h3>
<p style="margin:0;font-size:13px;color:var(--ink-soft);">${i(p.desc||"")}</p>
</div>
<div class="pill-group">
<button type="button" class="btn btn-primary" data-quest-toggle="${i(p.id)}" data-quest-done="0">完成此主线</button>
<button type="button" class="btn" data-complete-all-main>主线已全部做完</button>
${L?`<a class="btn" href="${i(L)}" target="_blank" rel="noopener noreferrer">中文 Wiki ↗</a>`:""}
</div>
</div>`}let b=t.querySelector("#quest-starter-slot");if(b)b.innerHTML=!M||F?D():"";let y=s.list(l);c.innerHTML=y.length?`<div class="quest-grid">${y.map(T).join("")}</div>`:'<div class="empty-note">当前筛选条件下没有匹配的任务。</div>'}let m=w((c)=>{l.search=c,A()},160);function u(){let c=[{k:"all",n:"全部章节"},...s.questArcs];t.innerHTML=`
<section data-view="quests">
<div class="section-rule">
<div><span class="section-kicker">QUEST CODEX &amp; STAR CHART ROADMAP</span><h2>任务线与开图进度 · ${s.quests.length} 项系列任务</h2></div>
<div class="pill-group" id="quest-stats-slot"></div>
</div>
<div id="quest-next-slot"></div>
<div id="quest-starter-slot"></div>
<div class="filter-strip">
<input type="search" class="search-input" id="quest-search" value="${i(l.search)}" placeholder="搜索任务名或剧情关键词…">
<div class="pill-group">${Ve.map(([_,k])=>`<button type="button" class="filter-pill${l.status===_?" is-active":""}" data-quest-status="${_}">${i(k)}</button>`).join("")}</div>
</div>
<div class="pill-group" style="margin-bottom:14px;">${c.map((_)=>`<button type="button" class="filter-pill${l.arc===_.k?" is-active":""}" data-quest-arc="${i(_.k)}">${i(_.n)}</button>`).join("")}</div>
<div id="quest-list"></div>
</section>`,A(),S()}function h(){let c=n.getSnapshot(),_=c.total?Math.round(c.completed/c.total*100):0,k=Array.isArray(c.categories)?c.categories:[],p=[`<button type="button" class="filter-pill${x.wkCat==="all"?" is-active":""}" data-wk-cat="all">全部 (${c.total})</button>`,...k.map((y)=>{let L=c.tasks.filter((B)=>B.category===y.id).length;return`<button type="button" class="filter-pill${x.wkCat===y.id?" is-active":""}" data-wk-cat="${i(y.id)}">${i(y.label)} (${L})</button>`})].join(""),f=c.tasks.filter((y)=>(x.wkCat==="all"||y.category===x.wkCat)&&(!x.onlyPending||!y.done)),M=f.length?f.map((y)=>Kt(y,{escapeHtml:i,isDetailOpen:R.has(y.id)})).join(""):'<div class="empty-note">当前筛选条件下所有周常项目均已完成。</div>',I=o.getPopularBuilds().map((y)=>{let L=`${y.frame.replace(/\s+/g,"")}.png`;return`
<article class="paper-card build-card">
<div class="pick-card__head">
<img class="pick-card__thumb" src="${i(r.resolveItemIcon({img:L}))}" alt="${i(y.frame)}" data-wk-fb="${i(y.frame)}" data-wk-img="${i(L)}">
<div><span class="tag-pill tag-pill--amber">${i(y.role)}</span><h4 style="margin:3px 0 0;font-family:var(--font-serif);font-size:16px;">${i(y.frame)}</h4></div>
</div>
<p style="margin:0;font-size:12.5px;color:var(--ink-soft);">${i(y.playstyle)}</p>
<div class="quest-rewards">${(y.mods||[]).map((B)=>`<span class="tag-pill">${i(B)}</span>`).join("")}</div>
<div class="quest-rewards">${(y.arcanes||[]).map((B)=>`<span class="tag-pill tag-pill--olive">${i(B)}</span>`).join("")}</div>
</article>`}).join(""),b=o.getQuickTips(x.tipCat).map((y)=>`<article class="paper-card tip-card"><span class="tag-pill tag-pill--terracotta">${i(y.category)}</span><h4>${i(y.title)}</h4><p>${i(y.detail)}</p></article>`).join("");t.innerHTML=`
<section data-view="weekly">
<div class="section-rule">
<div>
<span class="section-kicker">WEEKLY RITUALS &amp; POPULAR BUILDS</span>
<h2>${i(c.edition||"本周必做速查")} · 做什么与获得什么</h2>
</div>
<span class="tag-pill tag-pill--amber">周期 ${i(c.weekKey)} · 每周一 UTC 0:00 重置</span>
</div>
<section class="paper-card wk-board">
<div class="wk-board__head">
<div class="wk-board__title">
<h3>本周必做清单（${c.completed}/${c.total} · ${_}%）</h3>
<span class="wk-board__sub">逐项列出地点、消耗与可获得奖励；多阶段副本支持展开词条明细</span>
</div>
<div class="wk-board__actions">
<button type="button" class="filter-pill${x.onlyPending?" is-active":""}" data-wk-pending>${x.onlyPending?"✓ 仅看未完成":"仅看未完成"}</button>
<button type="button" class="btn btn-sm" data-wk-archive>归档本周</button>
</div>
</div>
<div class="cycle-progress wk-board__progress"><span style="width:${_}%"></span></div>
<div class="wk-filter-row">${p}</div>
<div class="wk-grid">${M}</div>
</section>
<section class="wk-builds-section">
<div class="section-rule" style="margin-bottom:12px;">
<div><span class="section-kicker">POPULAR BUILDS</span><h3>热门战甲流派配卡</h3></div>
<span style="font-size:12px;color:var(--ink-muted);">覆盖生存、辅助、清图与单体爆发</span>
</div>
<div class="builds-grid builds-grid--wide">${I}</div>
</section>
<div class="section-rule">
<h3>紫卡、遗物与交易速查贴士</h3>
<div class="pill-group">${Je.map((y)=>`<button type="button" class="filter-pill${x.tipCat===y?" is-active":""}" data-tip-cat="${i(y)}">${y==="all"?"全部贴士":i(y)}</button>`).join("")}</div>
</div>
<div class="tips-grid">${b}</div>
</section>`,t.querySelectorAll("img[data-wk-img]").forEach((y)=>r.attachFallback(y,{name:y.dataset.wkFb,img:y.dataset.wkImg})),S()}function S(){if(N)return;N=!0,t.addEventListener("input",(c)=>{if(c.target.id==="quest-search")m(c.target.value)}),t.addEventListener("change",(c)=>{let _=c.target.closest("input[data-wk-toggle]");if(_)E(),n.toggle(_.dataset.wkToggle),h()}),t.addEventListener("click",(c)=>{let _=c.target.closest("[data-open-item]");if(_?.dataset.openItem){g?.(_.dataset.openItem);return}let k=c.target.closest("[data-quest-arc]");if(k){l.arc=k.dataset.questArc,u();return}let p=c.target.closest("[data-quest-status]");if(p){l.status=p.dataset.questStatus,u();return}if(c.target.closest("[data-toggle-starter-ref]")){F=!F,A();return}if(c.target.closest("[data-complete-all-main]")){s.completeAllMainQuests(),F=!1,A();return}let f=c.target.closest("[data-quest-toggle]");if(f){if(f.dataset.questDone==="1")s.uncomplete(f.dataset.questToggle);else s.complete(f.dataset.questToggle,{withPrerequisites:!0});A();return}let M=c.target.closest("[data-wk-cat]");if(M){E(),x.wkCat=M.dataset.wkCat||"all",h();return}if(c.target.closest("[data-wk-pending]")){E(),x.onlyPending=!x.onlyPending,h();return}if(c.target.closest("[data-wk-archive]")){E(),n.archiveCurrent(),h();return}let I=c.target.closest("[data-tip-cat]");if(I)E(),x.tipCat=I.dataset.tipCat,h()})}return{renderQuests:u,renderWeekly:h}}var $t=[{val:0,label:"未做"},{val:1,label:"已造"},{val:2,label:"已精通"}],ee=["tag-pill","tag-pill tag-pill--amber","tag-pill tag-pill--olive"];function se({rootEl:t,mastery:e,assets:s,utils:n,onMasteryChange:o}){let{escapeHtml:a,safeUrl:r,formatNumber:d}=n,g=null;function i(){g=null,t.classList.remove("is-open"),t.setAttribute("aria-hidden","true")}function v(){let l=g?e.byId.get(g):null;if(!l)return;let x=e.getState(l.id),F=e.getDependencyTree(l.id)?.children||[],N=e.getUsedFor(l.id),E=r(l.wiki),C=r(l.wikiZh),D=$t.map((S)=>`
<button type="button" class="btn btn-sm ${x===S.val?"btn-primary":""}" data-drawer-state="${S.val}">
${a(S.label)}
</button>
`).join(""),T=F.length?`<div class="dep-list">${F.map((S)=>`
<button type="button" class="dep-row" data-drawer-jump="${a(S.item?.id||"")}">
<span><strong>${a(S.item?.name||"未知装备")}</strong> × ${d(S.count||1)}</span>
<span class="${ee[S.state]||"tag-pill"}">${$t[S.state]?.label||"未做"}</span> </button>
`).join("")}</div>`:'<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">无前置武器依赖，可直接制作。</p>',A=N.length?`<div class="dep-list">${N.map((S)=>`
<button type="button" class="dep-row" data-drawer-jump="${a(S.item.id)}">
<span><strong>${a(S.item.name)}</strong>（需 × ${d(S.count)}）</span>
<span class="${ee[S.state]||"tag-pill"}">${$t[S.state]?.label||"未做"}</span> </button>
`).join("")}</div>`:'<p style="margin:0;font-size:12.5px;color:var(--ink-muted);">未作为其他装备的制作材料。</p>',m=[l.market?`商城 ${d(l.market)} 白金`:"",l.bp?`蓝图 ${d(l.bp)} 现金`:"",l.build?`铸造 ${d(l.build)} 现金`:"",l.tradable?"可交易":""].filter(Boolean).map((S)=>`<span class="tag-pill">${a(S)}</span>`).join(""),u=(l.src||[]).map((S)=>`<span class="tag-pill tag-pill--amber">${a(S)}</span>`).join("");t.innerHTML=`
<div class="drawer-backdrop" data-drawer-close></div>
<aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="装备详情档案">
<div class="drawer-head">
<img class="drawer-art" id="drawer-art-img" src="${a(s.resolveItemIcon(l))}" alt="${a(l.name)}">
<div style="flex:1;min-width:0;">
<span class="section-kicker">${a(l.type||l.group)}</span>
<h3 style="margin:0;font-family:var(--font-serif);font-size:20px;line-height:1.25;">${a(l.name)}</h3>
<div style="font-size:12px;color:var(--ink-muted);margin:2px 0 8px;">${a(l.en||"")}</div>
<div class="pill-group">
<span class="tag-pill">MR ${d(l.mr||0)}</span>
<span class="tag-pill tag-pill--amber">${d(l.points||0)} 经验</span>
</div>
</div>
<button type="button" class="btn btn-sm" data-drawer-close aria-label="关闭详情抽屉">✕</button>
</div>
<div class="drawer-body">
<div class="drawer-section">
<h4>精通状态管理</h4>
<div class="pill-group">${D}</div>
</div>
${l.desc?`
<div class="drawer-section"> <h4>军械库档案</h4> <p style="margin:0;font-size:13px;color:var(--ink-soft);">${a(l.desc)}</p> </div>
`:""}
<div class="drawer-section">
<h4>获取方式与铸造费用</h4>
${u?`<div class="quest-rewards" style="margin-bottom:8px;">${u}</div>`:""}
<p style="margin:0 0 8px;font-size:12.5px;color:var(--ink-soft);">${a(l.acq||"请参考游戏内资料库或下方 Wiki 链接查看掉落表。")}</p>
${m?`<div class="quest-rewards">${m}</div>`:""}
</div>
<div class="drawer-section">
<h4>制作依赖（需先铸造）</h4>
${T}
</div>
<div class="drawer-section">
<h4>用于制作（切勿误卖）</h4>
${A}
</div>
<div class="drawer-section">
<h4>外部百科链接</h4>
<div class="pill-group">
${C?`<a class="btn btn-sm btn-amber" href="${a(C)}" target="_blank" rel="noopener noreferrer">灰机中文 Wiki ↗</a>`:""}
${E?`<a class="btn btn-sm" href="${a(E)}" target="_blank" rel="noopener noreferrer">Official English Wiki ↗</a>`:""}
${!C&&!E?'<span style="font-size:12px;color:var(--ink-muted);">暂无外链</span>':""}
</div>
</div>
</div>
</aside>
`;let h=t.querySelector("#drawer-art-img");if(h)s.attachFallback(h,l)}function w(l){if(!e.byId.has(l))return;g=l,v(),t.classList.add("is-open"),t.setAttribute("aria-hidden","false")}return t.addEventListener("click",(l)=>{if(l.target.closest("[data-drawer-close]")){i();return}let x=l.target.closest("[data-drawer-state]");if(x&&g){e.setState(g,Number(x.dataset.drawerState)),o?.(),v();return}let R=l.target.closest("[data-drawer-jump]");if(R?.dataset.drawerJump)w(R.dataset.drawerJump)}),window.addEventListener("keydown",(l)=>{if(l.key==="Escape"&&g)i()}),{open:w,close:i}}var Ye={"official-zh":"官方中文原文","solrelay-zh":"站内中文译文","auto-zh":"自动中文译文","editorial-guide":"编辑精选攻略"};function V(t,e,s){let n=e(t);return n=n.replace(/`([^`]+)`/g,"<code>$1</code>"),n=n.replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>"),n=n.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,(o,a,r)=>{let d=s(r);return d?`<a href="${e(d)}" target="_blank" rel="noopener noreferrer">${a} ↗</a>`:a}),n}function Ze(t,{escapeHtml:e,safeUrl:s,skipFirstH2:n=!1}={}){let o=String(t||"").replace(/\r\n/g,`
`).split(`
`),a=[],r=!1,d=!1,g=!1,i=()=>{if(r)a.push("</ul>"),r=!1;if(d)a.push("</ol>"),d=!1};for(let v of o){let w=v.trim();if(!w){i();continue}if(/^---+$/.test(w)){i(),a.push("<hr>");continue}if(w.startsWith("#### ")){i(),a.push(`<h5>${V(w.slice(5),e,s)}</h5>`);continue}if(w.startsWith("### ")){i(),a.push(`<h4>${V(w.slice(4),e,s)}</h4>`);continue}if(w.startsWith("## ")){if(i(),n&&!g){g=!0;continue}a.push(`<h3>${V(w.slice(3),e,s)}</h3>`);continue}if(w.startsWith("> ")){i(),a.push(`<blockquote>${V(w.slice(2),e,s)}</blockquote>`);continue}if(/^[-*]\s+/.test(w)){if(d)a.push("</ol>"),d=!1;if(!r)a.push("<ul>"),r=!0;a.push(`<li>${V(w.replace(/^[-*]\s+/,""),e,s)}</li>`);continue}if(/^\d+\.\s+/.test(w)){if(r)a.push("</ul>"),r=!1;if(!d)a.push("<ol>"),d=!0;a.push(`<li>${V(w.replace(/^\d+\.\s+/,""),e,s)}</li>`);continue}i(),a.push(`<p>${V(w,e,s)}</p>`)}return i(),a.join(`
`)}function ae({rootEl:t,utils:e}){let{escapeHtml:s,safeUrl:n}=e,o=[],a=-1;function r(){a=-1,t.classList.remove("is-open"),t.setAttribute("aria-hidden","true")}function d(){let i=o[a];if(!i){r();return}let v=n(i.url),w=n(i.githubArticleUrl),l=Ye[i.translationSource]||"中文译文",x=i.contentMd?Ze(i.contentMd,{escapeHtml:s,safeUrl:n,skipFirstH2:!0}):`<p>${s(i.summary||"暂无正文内容，请点击下方按钮查看官方原文。")}</p>`,R=a>0,F=a<o.length-1,N=Boolean(w||v),E=[i.date,i.readTime].filter(Boolean).join(" · ");t.innerHTML=`
<div class="reader-backdrop" data-reader-close></div>
<article class="reader-sheet" role="dialog" aria-modal="true" aria-label="${s(i.title)}"> <header class="reader-head">
<div class="reader-head__main"> <div class="reader-badges"> <span class="tag-pill tag-pill--amber">${s(i.tag||"官方公告")}</span>
<span class="tag-pill tag-pill--olive">${s(l)}</span>
${i.audienceLabel?`<span class="tag-pill">${s(i.audienceLabel)}</span>`:""}
${E?`<span class="reader-date">${s(E)}</span>`:""}
</div> <h2 class="reader-title">${s(i.title)}</h2>
${i.enTitle&&i.enTitle!==i.title?`<p class="reader-en">${s(i.enTitle)}</p>`:""}
</div> <button type="button" class="btn btn-sm" data-reader-close aria-label="关闭文章阅读器">✕</button> </header> <div class="reader-body"> ${x}
</div> <footer class="reader-foot"> <div class="pill-group">
<button type="button" class="btn btn-sm" data-reader-step="-1" ${R?"":"disabled"}>← 上一篇</button>
<button type="button" class="btn btn-sm" data-reader-step="1" ${F?"":"disabled"}>下一篇 →</button> </div>
${N?`
<div class="pill-group">
${w?`<a class="btn btn-sm" href="${s(w)}" target="_blank" rel="noopener noreferrer">GitHub 原档 (.md) ↗</a>`:""}
${v?`<a class="btn btn-sm btn-amber" href="${s(v)}" target="_blank" rel="noopener noreferrer">官方原文 ↗</a>`:""}
</div>
`:`<span class="reader-date">第 ${a+1} / ${o.length} 篇</span>`}
</footer> </article>
`,t.classList.add("is-open"),t.setAttribute("aria-hidden","false");let C=t.querySelector(".reader-body");if(C)C.scrollTop=0}function g(i,v=[]){if(Array.isArray(v)&&v.length)o=v;let w=o.findIndex((l)=>l?.id===i);if(w<0)return!1;return a=w,d(),!0}return t.addEventListener("click",(i)=>{if(i.target.closest("[data-reader-close]")){r();return}let v=i.target.closest("[data-reader-step]");if(v&&!v.disabled){let w=a+Number(v.dataset.readerStep||0);if(w>=0&&w<o.length)a=w,d()}}),document.addEventListener("keydown",(i)=>{if(i.key==="Escape"&&a>=0)r()}),{open:g,close:r}}var ne=new Set(["frontpage","bounties","arsenal","market","quests","weekly"]);function St(){let t=String(window.location.hash||"").replace(/^#/,"").split("?")[0];return ne.has(t)?t:"frontpage"}async function Qe(){let t=document.getElementById("breaking-ticker"),e=document.getElementById("masthead"),s=document.getElementById("view-root"),n=document.getElementById("detail-drawer"),o=document.getElementById("article-reader"),a;try{a=await Dt({basePath:"./"})}catch(b){let y=b?.message||"初始化失败",L=document.createElement("div");L.className="empty-note",L.textContent=`无法加载暖阳中继站核心数据：${String(y)}`,s.replaceChildren(L);return}let r=St(),d=a.initialSnapshot,g=new Map,i=se({rootEl:n,mastery:a.mastery,assets:a.assets,utils:a.utils,onMasteryChange:()=>{if(x.updateMrCapsule(),r==="arsenal")E().render()}}),v=ae({rootEl:o,utils:a.utils}),w=(b)=>{let y=d?.worldState?.news||[];v.open(b,y)},l=(b)=>v.open(b,a.news.getEditorialGuides()),x=Ot({tickerEl:t,mastheadEl:e,worldState:a.worldState,mastery:a.mastery,market:a.market,profile:a.profile,assets:a.assets,utils:a.utils,onNavigate:(b,y)=>S(b,y),onRefresh:()=>c(),onOpenArticle:w,onProfileChange:()=>h()}),R=null;function F(){return R||(R=Vt({rootEl:s,worldState:a.worldState,mastery:a.mastery,weekly:a.weekly,news:a.news,profile:a.profile,assets:a.assets,utils:a.utils,onNavigate:(b,y)=>S(b,y),onOpenItem:(b)=>i.open(b),onOpenArticle:w,onOpenGuide:l}))}let N=null;function E(){return N||(N=Zt({rootEl:s,mastery:a.mastery,weaponGraph:a.weaponGraph,assets:a.assets,utils:a.utils,onMasteryChange:()=>x.updateMrCapsule(),onOpenItem:(b)=>i.open(b)}))}let C=null;function D(){return C||(C=Xt({rootEl:s,market:a.market,assets:a.assets,utils:a.utils,onRefresh:()=>c()}))}let T=null;function A(){return T||(T=te({rootEl:s,mastery:a.mastery,quests:a.quests,weekly:a.weekly,news:a.news,profile:a.profile,assets:a.assets,utils:a.utils,onOpenItem:(b)=>i.open(b)}))}let m=null;function u(){return m||(m=qt({bounties:a.bounties,assets:a.assets,utils:a.utils}))}function h(b=!0,y=!0){if(b)x.setActiveChannel(r);let L=y&&g.get(r);if(L){g.delete(r),s.replaceChildren(L);return}if(r==="frontpage")F().render(d?.worldState);else if(r==="bounties")u().render(s,{onRefresh:()=>c()});else if(r==="arsenal")E().render();else if(r==="market")D().render();else if(r==="quests")A().renderQuests();else if(r==="weekly")A().renderWeekly()}function S(b,y={}){if(!ne.has(b))return;i.close();let L=r;if(b!==L){let B=s.firstElementChild;if(B)g.set(L,B)}if(r=b,b==="market"&&y.subtab)D().setSubtab(y.subtab),g.delete("market");if(b==="arsenal"&&y.subtab)E().setSubtab(y.subtab),g.delete("arsenal");if(b===r&&y.subtab)g.delete(b);if(window.location.hash!==`#${b}`)history.replaceState(null,"",`#${b}`);if(h(),y.scrollTop!==!1)window.scrollTo({top:0,behavior:"smooth"})}async function c(){x.setRefreshing(!0);try{d=await a.refreshAll({force:!0}),x.render(d),h()}finally{x.setRefreshing(!1)}}window.addEventListener("solrelay:data-updated",(b)=>{if(b?.detail)d=b.detail,x.render(d),h()}),window.addEventListener("hashchange",()=>{let b=St();if(b!==r){i.close();let y=s.firstElementChild;if(y)g.set(r,y);r=b,h()}}),x.render(d),h();let _=()=>{a.mastery.query({}),a.mastery.getGroupStats(),a.market.filterJunk(a.market.getJunkSnapshot(),{}),a.quests.list({}),a.quests.getStats()};if(typeof requestIdleCallback==="function")requestIdleCallback(_,{timeout:800});else globalThis.setTimeout(_,600);setInterval(()=>{let b=a.worldState.computeCycles(),y=a.market.getBaroSnapshot();if(x.tick(b,y),r==="frontpage")F().tick(b);if(r==="bounties")u().tick(s)},1000);let k=["arsenal","market","quests","weekly","bounties"],p=0,f=()=>{if(p>=k.length)return;let b=k[p++];if(!g.has(b)){let y=s.firstElementChild;if(y)y.remove();r=b,h(!1,!1);let L=s.firstElementChild;if(L)g.set(b,L),L.remove();if(r=St(),y)s.append(y)}if(typeof requestIdleCallback==="function")requestIdleCallback(f,{timeout:1500});else globalThis.setTimeout(f,0)},M=()=>{if(typeof requestIdleCallback==="function")requestIdleCallback(f,{timeout:1500});else globalThis.setTimeout(f,1500)},I=()=>{globalThis.setTimeout(M,1500)};if(document.readyState==="complete")I();else window.addEventListener("load",I,{once:!0})}Qe();})();
