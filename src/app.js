const tr=s=>window.I18N?I18N.tr(s):s;
'use strict';
const $=id=>document.getElementById(id);
const TFS={M5:300,M15:900,H1:3600,H4:14400,D1:86400};
const WIN=1500, OZ=100;
let MAN, cache={}, S, B=null, busy=false, playT=null, mode='none', drag=null, pend=null;
// ---------- time ----------
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Berlin',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const offM={};
function off(t){const k=Math.floor(t/3600);if(offM[k]!==undefined)return offM[k];
 const p={};fmt.formatToParts(new Date(k*3600000)).forEach(x=>p[x.type]=x.value);
 return offM[k]=Date.UTC(+p.year,p.month-1,+p.day,+p.hour,+p.minute)/1000-k*3600;}
const ds=t=>new Date((t+off(t))*1000).toISOString().slice(0,16).replace('T',' ');
// ---------- data ----------
function dec(txt){const L=txt.split('\n');let n=L.length-1;if(L[n]==='')n--;
 const h=L[0].split(',');let t=+h[0],pc=+h[1];
 const T=new Float64Array(n),O=new Float64Array(n),H=new Float64Array(n),Lo=new Float64Array(n),C=new Float64Array(n);
 for(let i=0;i<n;i++){const r=L[i+1].split(',');t+=+r[0];const o=pc+ +r[1];T[i]=t*60;O[i]=o/100;H[i]=(o+ +r[2])/100;Lo[i]=(o-r[3])/100;const c=o+ +r[4];C[i]=c/100;pc=c;}
 return {t:T,o:O,h:H,l:Lo,c:C,n};}
const LRU=[];
// network hiccups on mobile: retry with backoff before giving up
async function fetchRetry(u,n=4){for(let i=0;;i++){try{const r=await fetch(u);if(r.ok)return await r.text();if(r.status===404||i>=n-1)throw Error(u.replace('data/','')+' '+r.status)}catch(e){if(i>=n-1)throw e}await new Promise(q=>setTimeout(q,400*(i+1)))}}
async function rawLoad(path){if(!cache[path]){const big=path.startsWith('m1/'),Lq=big?LRU:(LRU.s||(LRU.s=[]));Lq.push(path);while(Lq.length>(big?10:160)){delete cache[Lq.shift()]}cache[path]=fetchRetry('data/'+path).then(dec).catch(e=>{if(LIVE.n&&/ 404$/.test(e.message))return {t:new Float64Array(0),o:new Float64Array(0),h:new Float64Array(0),l:new Float64Array(0),c:new Float64Array(0),n:0};throw e});cache[path].catch(()=>{delete cache[path]})}return cache[path];}
// ---------- live mode: recent XAUUSD minutes appended after the static data ----------
// Source: Binance public market data PAXG/USDT 1m klines (CORS, free, no key), shifted by the current basis to spot XAU
// (api.gold-api.com). Prices are a proxy for spot gold (basis-adjusted), delay ~ a few seconds; refresh every 20 s.
const LIVE={n:0,t:[],o:[],h:[],l:[],c:[],ver:0,basis:0,on:false,timer:null};const liveC={};
function nyBucket(t,sec){const L=t+nyOff(t)+7*3600,b=Math.floor(L/sec)*sec;return b-7*3600-nyOff(t)}
function liveBucket(path){const m=path.match(/^(m1|M5m|M15m|H1m)\/(\d{4}-\d{2})\.csv$/);let sec,ny=false,mon=null;
 if(m){sec={m1:60,M5m:300,M15m:900,H1m:3600}[m[1]];mon=m[2]}else if(path==='H4.csv'){sec=14400;ny=true}else if(path==='D1.csv'){sec=86400;ny=true}else return null;
 return {sec,ny,mon}}
async function load(path){const base=await rawLoad(path);const bk=LIVE.n?liveBucket(path):null;if(!bk)return base;
 const key=path+'#'+LIVE.ver;if(liveC[path]&&liveC[path].key===key)return liveC[path].v;
 const T=Array.from(base.t),O=Array.from(base.o),H=Array.from(base.h),L=Array.from(base.l),C=Array.from(base.c);const lastT=T.length?T[T.length-1]:-1;
 for(let i=0;i<LIVE.n;i++){const t=LIVE.t[i];if(bk.mon&&ym(t)!==bk.mon)continue;
  const b=bk.sec===86400?tday(t).end-86400:bk.ny?nyBucket(t,bk.sec):Math.floor(t/bk.sec)*bk.sec;if(b<lastT)continue;const q=T.length-1;
  if(q>=0&&T[q]===b){H[q]=Math.max(H[q],LIVE.h[i]);L[q]=Math.min(L[q],LIVE.l[i]);C[q]=LIVE.c[i]}else if(b>lastT||q<0){T.push(b);O.push(LIVE.o[i]);H.push(LIVE.h[i]);L.push(LIVE.l[i]);C.push(LIVE.c[i])}}
 const v={t:Float64Array.from(T),o:Float64Array.from(O),h:Float64Array.from(H),l:Float64Array.from(L),c:Float64Array.from(C),n:T.length};liveC[path]={key,v};return v;}
async function liveFetch(){const st0=Date.parse(MAN.last0||MAN.last)/1000+60;let from=LIVE.n?LIVE.t[LIVE.n-1]:st0;
 try{const g=await (await fetch('https://api.gold-api.com/price/XAU')).json();if(g&&g.price)LIVE.spot=+g.price}catch(e){}
 const rows=[];for(let k=0;k<60;k++){const u='https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT&interval=1m&limit=1000&startTime='+(from*1000);
  const r=await (await fetch(u)).json();if(!Array.isArray(r)||!r.length)break;rows.push(...r);from=r[r.length-1][0]/1000+60;if(r.length<1000)break}
 if(!rows.length&&!LIVE.n)throw Error('no live data');
 if(rows.length&&LIVE.spot)LIVE.basis=LIVE.spot-(+rows[rows.length-1][4]);
 for(const r of rows){const t=r[0]/1000;while(LIVE.n&&LIVE.t[LIVE.n-1]>=t){for(const a of 'tohlc')LIVE[a].pop();LIVE.n--}
  if(t<st0)continue;LIVE.t.push(t);for(const [a,j] of [['o',1],['h',2],['l',3],['c',4]])LIVE[a].push(Math.round((+r[j]+LIVE.basis)*100)/100);LIVE.n++}
 LIVE.ver++;cache.__wk=null;
 if(!MAN.last0)MAN.last0=MAN.last;const lt=LIVE.t[LIVE.n-1];MAN.last=new Date(lt*1000).toISOString();
 const addM=list=>{for(let i=0;i<LIVE.n;i+=60){const mk=ym(LIVE.t[i]);if(!list.includes(mk))list.push(mk)}const mk=ym(lt);if(!list.includes(mk))list.push(mk)};
 addM(MAN.m1);for(const tf of ['M5','M15','H1'])if(MAN.tf[tf]&&MAN.tf[tf].months)addM(MAN.tf[tf].months);return lt;}
function cat(arr){arr=arr.filter(Boolean);const n=arr.reduce((a,b)=>a+b.n,0),R={n};
 for(const k of 'tohlc'){R[k]=new Float64Array(n);let p=0;for(const a of arr){R[k].set(a[k],p);p+=a.n}}return R;}
const ym=t=>{const d=new Date(t*1000);return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')};
const prevYm=s=>{let[y,m]=s.split('-').map(Number);m--;if(!m){m=12;y--}return y+'-'+String(m).padStart(2,'0')};
const nextYm=s=>{let[y,m]=s.split('-').map(Number);m++;if(m>12){m=1;y++}return y+'-'+String(m).padStart(2,'0')};
async function m1(a,b){ // M1 bars covering [a,b]
 if(!isFinite(a)||!isFinite(b))return {n:0,t:[],o:[],h:[],l:[],c:[]};
 const ms=[];let k=ym(a);const e=ym(b);let g=0;while(k<=e&&g++<240){if(MAN.m1.includes(k))ms.push(k);k=nextYm(k)}
 return cat(await Promise.all(ms.map(m=>load('m1/'+m+'.csv'))));}
// lazy history: extra bars per TF, grown when the user scrolls to the left edge
const EXT={},BPM={M5:6000,M15:2000,H1:500},EXTCAP={D1:1e9,H4:1e9,H1:40000,M15:30000,M5:20000},EXTCH={D1:1e9,H4:4000,H1:4000,M15:6000,M5:6000};let extBusy=false,PST=null;
async function tfBars(tf,t){
 if(MAN.tf[tf].months){ // monthly files: only the months around the cursor
  const back=(tf==="H1"?3:1)+Math.ceil((EXT[tf]||0)/BPM[tf]);let k=ym(t);const ks=[];for(let i=0;i<back;i++)k=prevYm(k);
  for(let i=0;i<back+2;i++){if(MAN.tf[tf].months.includes(k))ks.push(k);k=nextYm(k)}
  const key='w:'+tf+ks.join();if(cache.__wk!==key){cache.__wk=key;cache.__w=Promise.all(ks.map(v=>load(tf+'m/'+v+'.csv'))).then(cat)}return cache.__w;}
 return load(tf+'.csv');}
const bs=(A,v,n)=>{let lo=0,hi=n-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(A[m]<=v){r=m;lo=m+1}else hi=m-1}return r};// last idx <=v
async function lastM1Before(T){let M=await m1(T-4*86400,T);let i=bs(M.t,T-1,M.n);if(i<0){M=await m1(T-40*86400,T);i=bs(M.t,T-1,M.n)}return i<0?null:M.t[i];}
// ---------- state ----------
const LS=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
function save(){dirty++;if(window.__course)return;localStorage.setItem('gr_session',JSON.stringify(S));}
function journal(){return LS('gr_journal')||[]}
function setJournal(j){localStorage.setItem('gr_journal',JSON.stringify(j));}
// ---------- chart ----------
const chart=LightweightCharts.createChart($('chart'),{layout:{background:{color:'#000'},textColor:'#bbb'},
 grid:{vertLines:{visible:true,color:'rgba(255,255,255,0.06)',style:1},horzLines:{visible:true,color:'rgba(255,255,255,0.06)',style:1}},rightPriceScale:{borderColor:'#333',minimumWidth:66},
 timeScale:{borderColor:'#333',timeVisible:true,rightOffset:8},crosshair:{mode:0},autoSize:false,width:$('chart').clientWidth||600,height:$('chart').clientHeight||400});
const ser=chart.addCandlestickSeries({upColor:'#9afc41',downColor:'#9c9c9c',borderUpColor:'#9c9c9c',borderDownColor:'#9c9c9c',wickUpColor:'#9c9c9c',wickDownColor:'#9c9c9c',priceFormat:{type:'price',precision:2,minMove:0.01}});
// explicit sizing (instead of autoSize): works in every browser and is re-checked on layout changes (course sheet, panels, resize)
const SZ=new Map();function fitEl(c,el){if(!c||!el)return;const w=Math.floor(el.clientWidth),h=Math.floor(el.clientHeight);if(!w||!h)return;const o=SZ.get(c);if(o&&o[0]===w&&o[1]===h)return;SZ.set(c,[w,h]);c.resize(w,h)}
function fitCharts(){fitEl(chart,$('chart'));if(typeof MC!=='undefined'&&MC)fitEl(MC,$('macdC'))}
if(window.ResizeObserver){const ro=new ResizeObserver(()=>fitCharts());ro.observe($('chart'));setTimeout(()=>{if($('macdC'))ro.observe($('macdC'))},0)}
window.addEventListener('resize',fitCharts);
chart.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(!r)return;candleStyle();if(r.from<40&&B&&!extBusy)setTimeout(moreHistory,0)});
let plines=[],B0=null;
// ---------- MACD pane (revealed candles only) ----------
// ---------- EMA overlay: warm-up from all loaded history before the window (revealed only) ----------
const EMAC=['#ffcc00','#4aa3ff','#e91e63'];let emaSer=null,emaPrev=null;
function updEma(force){const m=S.ema;if(!m||!B)return;
 if(!m.on){if(emaSer){emaSer.forEach(x=>x.setData([]));}emaPrev=null;return}
 if(!emaSer)emaSer=EMAC.map(c=>chart.addLineSeries({color:c,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false}));
 const A=B.A,st=B.k-B.nDone,key=m.p.join()+':'+B.U[0]+':'+S.tf;
 m.p.forEach((per,j)=>{const k2=2/(per+1);let e=null,cnt=0;const out=[];
  // warm-up over loaded bars before the window
  for(let i=0;i<st;i++){const c=A.c[i];e=e==null?c:c*k2+e*(1-k2);cnt++}
  for(let i=0;i<B.n;i++){const c=B.C[i];e=e==null?c:c*k2+e*(1-k2);cnt++;out.push(cnt>=per?{time:B0[i].time,value:e}:{time:B0[i].time})}
  if(!force&&emaPrev&&emaPrev.key===key&&(B.n===emaPrev.n||B.n===emaPrev.n+1)){const l=out[out.length-1];if(l.value!=null)emaSer[j].update(l)}else emaSer[j].setData(out);
  emaSer[j].applyOptions({visible:true});});
 emaPrev={key,n:B.n};}
function emaUI(){const m=S.ema;$('bEma').classList.toggle('on',m.on);$('emaLeg').classList.toggle('hidden',!m.on);['e1','e2','e3'].forEach((id,i)=>$(id).value=m.p[i]);}
let MC=null,mH,mM,mS,mPrev=null;
function macdInit(){if(MC)return;MC=LightweightCharts.createChart($('macdC'),{layout:{background:{color:'#000'},textColor:'#888'},grid:{vertLines:{visible:true,color:'rgba(255,255,255,0.06)',style:1},horzLines:{visible:true,color:'rgba(255,255,255,0.06)',style:1}},
  rightPriceScale:{borderColor:'#333',minimumWidth:66},timeScale:{visible:false,rightOffset:8},crosshair:{mode:0},autoSize:false,width:$('macdC').clientWidth||600,height:$('macdC').clientHeight||150,handleScroll:false,handleScale:false});
 mH=MC.addHistogramSeries({priceLineVisible:false,lastValueVisible:false});mM=MC.addLineSeries({color:'#4aa3ff',lineWidth:1,priceLineVisible:false});mS=MC.addLineSeries({color:'#ff9800',lineWidth:1,priceLineVisible:false});
 chart.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(r&&MC&&S.macd&&S.macd.on)MC.timeScale().setVisibleLogicalRange(r)});}
function macdCalc(C,f,sl,sg){const n=C.length,M=new Array(n),Sg=new Array(n),kf=2/(f+1),ks=2/(sl+1),kg=2/(sg+1);let ef=C[0],es=C[0],eg=0;
 for(let i=0;i<n;i++){ef=i?C[i]*kf+ef*(1-kf):C[i];es=i?C[i]*ks+es*(1-ks):C[i];M[i]=ef-es;eg=i?M[i]*kg+eg*(1-kg):M[i];Sg[i]=eg}return {M,Sg};}
function updMacd(force){const m=S.macd;if(!m||!m.on||!B)return;macdInit();
 const C=B.C,n=B.n,{M,Sg}=macdCalc(C,m.f,m.s,m.g),warm=m.s;const pt=(i,v)=>({time:B0[i].time,value:v});
 const H=i=>({time:B0[i].time,value:M[i]-Sg[i],color:M[i]-Sg[i]>=0?'#9afc41':'#9c9c9c'});
 const key=B.U[0]+':'+m.f+m.s+m.g;
 if(!force&&mPrev&&mPrev.key===key&&(n===mPrev.n||n===mPrev.n+1)){ // incremental: only the last bar changed/appended
  if(n>warm){mH.update(H(n-1));mM.update(pt(n-1,M[n-1]));mS.update(pt(n-1,Sg[n-1]))}}
 else{const hs=[],ms=[],ss=[];for(let i=0;i<n;i++){if(i<warm){hs.push({time:B0[i].time});ms.push({time:B0[i].time});ss.push({time:B0[i].time});continue}hs.push(H(i));ms.push(pt(i,M[i]));ss.push(pt(i,Sg[i]))}
  mH.setData(hs);mM.setData(ms);mS.setData(ss);}
 mPrev={key,n};const r=chart.timeScale().getVisibleLogicalRange();if(r)MC.timeScale().setVisibleLogicalRange(r);}
function macdUI(){const m=S.macd;$('bMacd').classList.toggle('on',m.on);$('macd').classList.toggle('hidden',!m.on);document.body.classList.toggle('macd-on',m.on);$('mF').value=m.f;$('mS').value=m.s;$('mG').value=m.g;}
let RG=0,RK='';
function moreHistory(){if(extBusy||!B||busy)return;const tf=S.tf,st=B.k-B.nDone;const monthly=MAN.tf[tf].months;
 const atStart=st<=0&&(!monthly||ym(B.A.t[0])<=MAN.tf[tf].months[0]);if(atStart)return;
 const cur=EXT[tf]||0;if(cur>=EXTCAP[tf])return;EXT[tf]=Math.min(EXTCAP[tf],cur+EXTCH[tf]);extBusy=true;status('⏳ تحميل تاريخ أقدم…');
 render().catch(e=>console.warn(e)).finally(()=>{extBusy=false})}
let thinMode=null;function candleStyle(){const sp=chart.timeScale().options().barSpacing,thin=sp<3;if(thin===thinMode)return;thinMode=thin;
 ser.applyOptions(thin?{wickUpColor:'#9afc41',borderUpColor:'#9afc41'}:{wickUpColor:'#9c9c9c',borderUpColor:'#9c9c9c'})}
function toLatest(){const T=chart.timeScale();T.scrollToPosition(T.options().rightOffset,false)}
async function render(){
 fitCharts();const g=++RG,tf=S.tf,cur=S.cur,A=await tfBars(tf,cur);if(g!==RG)return;
 let k=bs(A.t,cur,A.n);if(k<0)k=0;
 const win=tf==='D1'?1e9:WIN+(EXT[tf]||0);let st=Math.max(0,k-win);
 // keep the window start fixed while it stays within 300 bars of the target, so play can append incrementally
 if(PST&&PST.tf===tf&&PST.A===A&&PST.st<=st+300&&PST.st>=st-300&&PST.st<=k)st=Math.max(0,PST.st);
 const U=[],data=[],O=[],H=[],L=[],C=[];
 for(let i=st;i<k;i++){U.push(A.t[i]);O.push(A.o[i]);H.push(A.h[i]);L.push(A.l[i]);C.push(A.c[i]);}
 const M=await m1(A.t[k],cur);if(g!==RG)return;let fo=null,fh=-1e9,fl=1e9,fc=null;
 for(let i=0;i<M.n;i++){const t=M.t[i];if(t<A.t[k]||t>cur)continue;if(fo===null)fo=M.o[i];fh=Math.max(fh,M.h[i]);fl=Math.min(fl,M.l[i]);fc=M.c[i];}
 const nDone=U.length;
 if(fo!==null){U.push(A.t[k]);O.push(fo);H.push(fh);L.push(fl);C.push(fc);}
 for(let i=0;i<U.length;i++)data.push({time:U[i]+off(U[i]),open:O[i],high:H[i],low:L[i],close:C[i]});
 const T=chart.timeScale(),lr0=T.getVisibleLogicalRange(),rk=tf+'|'+cur,P=PST;
 let inc=P&&P.tf===tf&&P.A===A&&P.st===st&&cur>=P.cur&&B0&&B0.length&&data.length>=B0.length&&data.length-B0.length<50;
 if(inc){const from=Math.max(0,B0.length-1);if(data[from].time!==B0[from].time&&!(data[from].time>B0[from].time))inc=false;else{for(let i=from;i<data.length;i++)ser.update(data[i])}}
 if(!inc)ser.setData(data);
 // same cursor but the window grew/shrank on the left (lazy history): keep the view on the same candles
 if(!inc&&rk===RK&&lr0&&P&&P.tf===tf&&P.U0!==U[0]){const sh=bs(U,P.U0,U.length);if(sh>0)T.setVisibleLogicalRange({from:lr0.from+sh,to:lr0.to+sh})}
 PST={tf,A,st,cur,U0:U[0]};B0=data;
 if(rk!==RK){RK=rk;const lr=T.getVisibleLogicalRange();if(!lr||lr.to<data.length-1)toLatest();}
 B={U,O,H,L,C,n:U.length,nDone,tfs:TFS[tf],A,k};
 S.price=C[C.length-1];
 B.smc=S.smc.on?computeSMC(B):null;dirty++;updMacd();updEma();updGold();
 $('clock').textContent=ds(cur)+' برلين';{const sd=$('startDate');if(sd&&document.activeElement!==sd)sd.value=ds(cur).slice(0,10);}$('price').textContent=S.price.toFixed(2);
 updLines();updPos();
}
// ---------- stepping ----------
async function targetNext(){const A=B.A,k=B.k;
 const endCur=k+1<A.n?await lastM1Before(A.t[k+1]):null;
 if(endCur!==null&&endCur>S.cur)return endCur;
 if(k+2<A.n)return await lastM1Before(A.t[k+2]);
 if(k+1<A.n){const M=await m1(A.t[k+1],A.t[k+1]+40*86400);return M.n?M.t[M.n-1]:null}
 return null;}
async function advance(to){
 if(to===null||to<=S.cur){stopPlay();status('نهاية البيانات');return false}
 await scanHits(S.cur,to);
 S.cur=to;await render();save();return true;}
async function doStep(fn){if(busy)return;busy=true;try{await advance(await fn())}catch(e){console.error(e);status('خطأ: '+e.message)}busy=false;}
const stepNext=()=>doStep(targetNext);
const stepDay=()=>doStep(async()=>{const M=await m1(S.cur,S.cur+86400*4);const i=bs(M.t,S.cur+86400,M.n);return i>=0?M.t[i]:null});
let revT=null;
function stopPlay(){if(revT){clearInterval(revT);revT=null}const rb=$('bRev');if(rb){rb.textContent='◀️';rb.classList.remove('playing')}if(playT){clearInterval(playT);playT=null}$('bPlay').textContent='▶️';$('bPlay').classList.remove('playing');}
function status(s){$('status').textContent=s;setTimeout(()=>{if($('status').textContent===s)$('status').textContent=''},4000)}
// ---------- trading ----------
const num=id=>{const v=parseFloat($(id).value);return isFinite(v)?v:null};
function checkHit(M,i,p){const d=p.side==='buy'?1:-1;
 const slHit=p.sl!=null&&(d>0?M.l[i]<=p.sl:M.h[i]>=p.sl), tpHit=p.tp!=null&&(d>0?M.h[i]>=p.tp:M.l[i]<=p.tp);
 // gap rule: if the minute opens beyond the level, fill at that open (no better than reality); both hit in one minute -> SL first
 const o=M.o[i],gapS=p.sl!=null&&(d>0?o<p.sl:o>p.sl),gapT=p.tp!=null&&(d>0?o>p.tp:o<p.tp);
 if(slHit){closePos(gapS?o:p.sl,'SL',M.t[i],p);return true}if(tpHit){closePos(gapT?o:p.tp,'TP',M.t[i],p);return true}return false;}
// scan SL/TP/trailing of all open trades through (a,b], month by month (keeps memory low for long jumps)
async function scanHits(a,b){if(!S.ps.some(p=>p.sl!=null||p.tp!=null||p.trail))return;let t=a;while(t<b&&S.ps.length){const d=new Date(t*1000),me=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)/1000,e=Math.min(b,me-60);
  const M=await m1(t+60,e);for(let i=0;i<M.n&&S.ps.length;i++){const x=M.t[i];if(x<=a||x>b)continue;for(const p of S.ps.slice()){if(x<=p.open)continue;trailUpd(M,i,p);checkHit(M,i,p)}}t=me-60;if(e>=b)break}}
const PIP=0.1;
function openPos(side,quick,tool){stopPlay();const lots=quick?(S.qlot||0.01):num('lots');if(!lots||lots<=0)return alert('أدخل حجم اللوت');
 const e=S.price,sl=quick?null:num('sl'),tp=quick?null:num('tp'),d=side==='buy'?1:-1;
 if(sl!=null&&(sl-e)*d>=0)return alert('وقف الخسارة في الجهة الخطأ');if(tp!=null&&(tp-e)*d<=0)return alert('الهدف في الجهة الخطأ');
 const p={id:Date.now()+Math.floor(Math.random()*1000),side,entry:e,sl,sl0:sl,tp,lots,open:S.cur,tf:S.tf,why:quick?'':$('why').value,feel:$('feel').value,conf:FEEL,bal0:S.balance,quick:!!(quick||tool),tool:tool?true:undefined,ctx:Object.assign(snapCtx(),{confidence:FEEL})};
 S.ps.push(p);save();updLines();updPos();return p;}
function closePos(px,reason,t,p,frac){stopPlay();p=p||S.ps[0];if(!p)return;const tc=t||S.cur;const part=frac&&frac<1&&p.lots>=0.02;const cl=part?Math.max(0.01,Math.round(p.lots*frac*100)/100):p.lots;
 if(S.draw&&!part)S.draw.forEach(d=>{if(d.type==='pos'&&d.st==='live'&&d.posId===p.id){d.st='done';d.res=reason;d.t2live=d.t2;d.t2=Math.max(d.t+60,tc);d.exit=+px.toFixed(2)}});
 const d=p.side==='buy'?1:-1,gross=+((px-p.entry)*d*OZ*cl).toFixed(2),cst=tradeCost(p,tc,cl),pnl=+(gross-cst.total).toFixed(2),sl0=p.sl0!=null?p.sl0:p.sl,risk=sl0!=null&&Math.abs(p.entry-sl0)>0?Math.abs(p.entry-sl0)*OZ*cl:null,riskD=risk||((p.bal0||S.balance)*(S.riskPct||1)/100*cl/p.lots);
 const tr={id:Date.now()+Math.floor(Math.random()*1000),openT:p.open,closeT:tc,bal0:p.bal0,open:ds(p.open),close:ds(tc),dur:Math.round((tc-p.open)/60),tf:p.tf,side:p.side,pid:p.id,lots:cl,partial:part||undefined,sl0,be:p.be||undefined,trail:p.trail?true:undefined,entry:p.entry,sl:p.sl,tp:p.tp,exit:+px.toFixed(2),reason,gross,cost:cst.total,costs:cst,pnl,R:+(pnl/riskD).toFixed(2),Rg:+(gross/riskD).toFixed(2),Rest:risk?undefined:true,why:p.why,feeling:p.feel||'',conf:p.conf||null,quick:!!p.quick,tool:p.tool||undefined,ctx:p.ctx};
 const j=journal();j.push(tr);setJournal(j);S.balance=+(S.balance+pnl).toFixed(2);if(part){p.lots=+(p.lots-cl).toFixed(2);p.partials=(p.partials||0)+1}else S.ps=S.ps.filter(x=>x!==p);save();
 status((reason==='TP'?'✅ ':reason==='SL'?'❌ ':'')+'أغلقت الصفقة: '+pnl+'$');if(!S.ps.length){$('why').value='';setFeel(null)}
 updLines();updPos();renderJournal();}
function closeAll(){S.ps.filter(p=>!p.quick).forEach(p=>closePos(S.price,'يدوي',null,p))}
const fpl=p=>(S.price-p.entry)*(p.side==='buy'?1:-1)*OZ*p.lots-openCost(p), fpips=p=>(S.price-p.entry)*(p.side==='buy'?1:-1)/PIP;
const durTxt=m=>m>=1440?(m/1440).toFixed(1)+' يوم':m>=60?(m/60).toFixed(1)+' ساعة':m+' دقيقة';
const mgmtBtns=p=>'<span class="pmg"><button class="pbe" data-id="'+p.id+'" title="نقل الوقف للدخول" '+(p.sl==null||p.be?'disabled':'')+'>BE</button><button class="phalf" data-id="'+p.id+'" title="إغلاق جزئي 50%" '+(p.lots<0.02?'disabled':'')+'>½</button><button class="ptrail'+(p.trail?' on':'')+'" data-id="'+p.id+'" title="وقف متحرك" '+(p.sl==null?'disabled':'')+'>⇢</button></span>';
function updPos(){const open=S.ps.reduce((a,p)=>a+fpl(p),0),eq=S.balance+open;$('bal').textContent=S.balance.toFixed(2);
 $('acct').innerHTML='الرصيد <b>'+S.balance.toFixed(2)+'$</b> · الأسهم <b class="'+(open>=0?'w':'l')+'">'+eq.toFixed(2)+'$</b> · عائم <b class="'+(open>=0?'w':'l')+'">'+(open>=0?'+':'')+open.toFixed(2)+'$</b>';
 if(!S.ps.length){$('pos').textContent='لا توجد صفقة مفتوحة';}
 else{$('pos').innerHTML='<div class="plist">'+S.ps.map(p=>{const pl=fpl(p);return '<div class="pitem'+(p.quick?' pq':'')+'"><span class="'+(p.side==='buy'?'w':'l')+'">'+(p.side==='buy'?'شراء':'بيع')+'</span> '+p.lots+' @ '+p.entry.toFixed(2)+(p.sl!=null?' | SL '+p.sl:'')+(p.tp!=null?' | TP '+p.tp:'')+' <b class="'+(pl>=0?'w':'l')+'">'+(pl>=0?'+':'')+pl.toFixed(2)+'$ ('+fpips(p).toFixed(0)+'p)</b>'+(p.quick?'<span class="small qhint">⚡ الإغلاق بجانب شراء/بيع</span>':mgmtBtns(p)+'<button class="pclose" data-id="'+p.id+'">✕ إغلاق</button>')+'</div>'}).join('')+'</div>'+(S.ps.filter(x=>!x.quick).length>1?'<button id="bCloseAll">إغلاق الكل</button>':'');
  document.querySelectorAll('.pclose').forEach(b=>b.onclick=()=>{const p=S.ps.find(x=>String(x.id)===b.dataset.id);if(p)closePos(S.price,'يدوي',null,p)});
  const ca=$('bCloseAll');if(ca)ca.onclick=closeAll;mgmtBind();}
 qUI();{const bc=$('bClose'),n=S.ps.length;bc.disabled=!n;bc.textContent=n>1?'إغلاق الكل ('+n+')':'إغلاق الصفقة';}updRisk();}
function updRisk(){const p=S.pos,e=p?p.entry:S.price,sl=p?p.sl:num('sl'),lots=p?p.lots:num('lots'),tp=p?p.tp:num('tp');
 if(sl==null||!lots){$('risk').textContent='المخاطرة: —';return}
 const r=Math.abs(e-sl)*OZ*lots;let s='المخاطرة: '+r.toFixed(2)+'$ ('+(r/S.balance*100).toFixed(2)+'%)';
 if(tp!=null)s+=' | العائد/المخاطرة 1:'+(Math.abs(tp-e)/Math.abs(e-sl)).toFixed(2);$('risk').textContent=s;}
function updLines(){plines.forEach(l=>ser.removePriceLine(l));plines=[];
 const add=(price,color,title,style,w)=>{if(price!=null)plines.push(ser.createPriceLine({price,color,lineWidth:w||2,lineStyle:style,axisLabelVisible:true,title}))};
 for(const p of S.ps){const pl=fpl(p);add(p.entry,pl>=0?'#089981':'#f23645',tr((p.side==='buy'?'شراء ':'بيع ')+p.lots+'  '+(pl>=0?'+':'')+pl.toFixed(2)+'$  '+fpips(p).toFixed(0)+'p'),0);add(p.sl,'#ff4d4d','SL',2,1);add(p.tp,'#9afc41','TP',2,1);}
 if(!S.ps.length){add(num('sl'),'#ff4d4d','SL?',2);add(num('tp'),'#9afc41','TP?',2);}}
// ---------- SMC ----------
function computeSMC(b){const n=b.nDone,H=b.H,L=b.L,C=b.C,R={lines:[],obs:[],fvg:[],sw:null,zone:null};if(n<20)return R;
 function struct(len,tag){let leg=-1,top=null,bot=null,trend=0,tT=null,tB=null;const lines=[],obs=[];
  for(let i=len;i<n;i++){const j=i-len;let mh=-1e9,ml=1e9;for(let q=j+1;q<=i;q++){if(H[q]>mh)mh=H[q];if(L[q]<ml)ml=L[q]}
   const nl=H[j]>mh?0:L[j]<ml?1:leg;
   if(nl!==leg&&nl>=0){if(nl===0){top={p:H[j],i:j,x:false};tT={p:H[j],i:j}}else{bot={p:L[j],i:j,x:false};tB={p:L[j],i:j}}leg=nl}
   if(tT&&H[i]>tT.p)tT={p:H[i],i};if(tB&&L[i]<tB.p)tB={p:L[i],i};
   for(let q=obs.length-1;q>=0;q--){const o=obs[q];if(o.bull?C[i]<o.bot:C[i]>o.top)obs.splice(q,1)}
   if(top&&!top.x&&C[i]>top.p){lines.push({i1:top.i,i2:i,p:top.p,t:trend===-1?'CHoCH':'BOS',bull:true,int:tag});trend=1;top.x=true;
    let m=top.i;for(let q=top.i;q<i;q++)if(L[q]<L[m])m=q;obs.push({i:m,top:H[m],bot:L[m],bull:true,int:tag});}
   if(bot&&!bot.x&&C[i]<bot.p){lines.push({i1:bot.i,i2:i,p:bot.p,t:trend===1?'CHoCH':'BOS',bull:false,int:tag});trend=-1;bot.x=true;
    let m=bot.i;for(let q=bot.i;q<i;q++)if(H[q]>H[m])m=q;obs.push({i:m,top:H[m],bot:L[m],bull:false,int:tag});}}
  return {lines:lines.slice(tag?-12:-8),obs:obs.slice(-5),trend,tT,tB};}
 const I=struct(5,true),Sw=struct(50,false);R.raw={I,Sw};
 R.lines=[...(S.smc.istr?I.lines:[]),...(S.smc.sstr?Sw.lines:[])];
 R.obs=[...(S.smc.iob?I.obs:[]),...(S.smc.sob?Sw.obs:[])];
 if(S.smc.fvg){const g=[];for(let i=2;i<n;i++){
   for(let q=g.length-1;q>=0;q--){const f=g[q];if(f.bull?L[i]<=f.bot:H[i]>=f.top)g.splice(q,1)}
   if(L[i]>H[i-2]&&C[i-1]>H[i-2])g.push({i:i-1,top:L[i],bot:H[i-2],bull:true});
   if(H[i]<L[i-2]&&C[i-1]<L[i-2])g.push({i:i-1,top:L[i-2],bot:H[i],bull:false});}R.fvg=g.slice(-8);}R.fvgAll=(function(){const g=[];for(let i=2;i<n;i++){for(let q=g.length-1;q>=0;q--){const f=g[q];if(f.bull?L[i]<=f.bot:H[i]>=f.top)g.splice(q,1)}if(L[i]>H[i-2]&&C[i-1]>H[i-2])g.push({i:i-1,top:L[i],bot:H[i-2],bull:true});if(H[i]<L[i-2]&&C[i-1]<L[i-2])g.push({i:i-1,top:L[i-2],bot:H[i],bull:false});}return g.slice(-8)})();
 if(Sw.tT&&Sw.tB){if(S.smc.sw)R.sw={top:Sw.tT,bot:Sw.tB,trend:Sw.trend};
  if(S.smc.zone)R.zone={top:Sw.tT.p,bot:Sw.tB.p,i:Math.min(Sw.tT.i,Sw.tB.i)};}
 return R;}
// ---------- overlay (drawings + SMC) ----------
const cv=$('ov'),cx=cv.getContext('2d'),ts=chart.timeScale();
// time<->logical: exact timestamps, interpolated inside a bar (by bar length), weekend/holiday gaps collapsed,
// anchors left of the 500-bar window resolved through the full loaded TF array, beyond it extrapolated by mean spacing.
function bspan(){const A=B.A,st=B.k-B.nDone;return {A,st,avg:A.n>1?(A.t[A.n-1]-A.t[0])/(A.n-1):B.tfs}}
function t2l(t){const U=B.U,n=B.n,f=B.tfs;if(!n)return 0;if(t>=U[n-1])return n-1+(t-U[n-1])/f;
 const {A,st,avg}=bspan();if(t<A.t[0])return (t-A.t[0])/avg-st;const j=bs(A.t,t,A.n);return j-st+Math.min(1,(t-A.t[j])/f);}
function l2t(l){const U=B.U,n=B.n,f=B.tfs;if(!n)return 0;if(l>=n-1)return U[n-1]+(l-n+1)*f;
 const {A,st,avg}=bspan(),g=l+st;if(g<0)return A.t[0]+g*avg;const j=Math.floor(g);return A.t[j]+(g-j)*f;}
// lightweight-charts maps only whole logical indices; interpolate fractional ones linearly (works off-screen/out of data too)
function LX(l){const i=Math.floor(l),x0=ts.logicalToCoordinate(i);if(x0==null)return null;return l===i?x0:x0+(l-i)*(ts.logicalToCoordinate(i+1)-x0)}
function LC(x){const x0=ts.logicalToCoordinate(0),x1=ts.logicalToCoordinate(1);if(x0==null||x1==null||x1===x0)return ts.coordinateToLogical(x);return (x-x0)/(x1-x0)}
const X=t=>LX(t2l(t)),Y=p=>ser.priceToCoordinate(p),XI=i=>ts.logicalToCoordinate(i);
function pt(e){const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;const l=LC(x),p=ser.coordinateToPrice(y);return {x,y,t:l==null?null:Math.round(l2t(l)),p}}
const lineP=(a,b,t)=>a.p+(b.p-a.p)*((t-a.t)/((b.t-a.t)||1));
function segs(d){if(d.type==='pos')return [];if(d.type==='pen'){const o=[];for(let i=1;i<d.pts.length;i++)o.push([d.pts[i-1],d.pts[i]]);return o}if(d.type==='hline')return [[{t:-1e12,p:d.a.p},{t:1e12,p:d.a.p}]];if(d.type==='rect'){const a=d.a,b=d.b,c={t:a.t,p:b.p},e={t:b.t,p:a.p};return [[a,c],[c,b],[b,e],[e,a]]}const s=[[d.a,d.b]];
 if(d.type==='chan')s.push([{t:d.a.t,p:d.a.p+d.off},{t:d.b.t,p:d.b.p+d.off}]);return s;}
function handles(d){if(d.type==='pos')return [['e',d.t,d.e],['sl',d.t,d.sl],['tp',d.t,d.tp],['w',d.t2,d.e]];if(d.type==='pen')return [];if(d.type==='hline')return [['a',l2t(B.n-1),d.a.p]];if(d.type==='rect')return [['a',d.a.t,d.a.p],['b',d.b.t,d.b.p],['c',d.a.t,d.b.p],['d',d.b.t,d.a.p]];const h=[['a',d.a.t,d.a.p],['b',d.b.t,d.b.p]];
 if(d.type==='chan'){const m=(d.a.t+d.b.t)/2;h.push(['c',m,lineP(d.a,d.b,m)+d.off])}return h;}
let dirty=1,lastKey='';const HIST=[];
function snap(){HIST.push(JSON.stringify(S.draw));if(HIST.length>50)HIST.shift()}
function updUndo(){const b=$('bUndo');if(b)b.disabled=!(pend||HIST.length)}
function undo(){if(pend){if(pend.type==='chan'&&pend.stage===2){pend.stage=1;pend.b=pend.a}else pend=null}else if(HIST.length){S.draw=JSON.parse(HIST.pop());drag=null;save();select(sel<S.draw.length?sel:-1)}dirty++;updUndo()}
function draw(){if(document.hidden)return setTimeout(()=>requestAnimationFrame(draw),500);const dpr=window.devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;
 const key=B?[w,h,dirty,XI(0),XI(B.n-1),Y(S.price),Y(S.price*1.01),mode,sel,S.draw.length,JSON.stringify(pend),drag?JSON.stringify(S.draw):''].join('|'):'x'+dirty;
 if(key===lastKey)return requestAnimationFrame(draw);lastKey=key;updUndo();placeScale();
 if(cv.width!==w*dpr||cv.height!==h*dpr){cv.width=w*dpr;cv.height=h*dpr}
 cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,w,h);if(!B)return requestAnimationFrame(draw);
 const pw=w-60;cx.save();cx.beginPath();cx.rect(0,0,pw,h);cx.clip();
 const xr=XI(B.n-1)+20,sm=B.smc;
 drawGold();
 const box=(x1,y1,x2,y2,f)=>{if(x1==null||y1==null||y2==null)return;cx.fillStyle=f;cx.fillRect(x1,Math.min(y1,y2),x2-x1,Math.abs(y2-y1))};
 const txt=(s,x,y,c)=>{cx.fillStyle=c;cx.font='11px sans-serif';cx.fillText(s,x,y)};
 if(S.smc.on&&sm){
  if(sm.zone){const z=sm.zone,x1=XI(z.i),r=z.top-z.bot;
   box(x1,Y(z.top),xr,Y(z.top-0.05*r),'rgba(242,54,69,.18)');txt('Premium',x1+2,Y(z.top)+11,'#f23645');
   box(x1,Y(z.bot+0.525*r),xr,Y(z.bot+0.475*r),'rgba(160,160,160,.18)');txt('Equilibrium',x1+2,Y(z.bot+0.5*r)+4,'#aaa');
   box(x1,Y(z.bot+0.05*r),xr,Y(z.bot),'rgba(8,153,129,.2)');txt('Discount',x1+2,Y(z.bot)-3,'#089981');}
  for(const f of sm.fvg)box(XI(f.i),Y(f.top),xr,Y(f.bot),f.bull?'rgba(0,255,104,.15)':'rgba(255,0,8,.15)');
  for(const o of sm.obs){box(XI(o.i),Y(o.top),xr,Y(o.bot),o.int?(o.bull?'rgba(49,121,245,.22)':'rgba(247,124,128,.22)'):(o.bull?'rgba(24,72,204,.3)':'rgba(178,40,51,.3)'));
   if(!o.int)txt(o.bull?'Bull OB':'Bear OB',XI(o.i)+2,Y(o.bull?o.bot:o.top)+(o.bull?-3:11),'#ccc');}
  for(const l of sm.lines){const x1=XI(l.i1),x2=XI(l.i2),y=Y(l.p);if(x1==null||y==null)continue;const c=l.bull?'#089981':'#f23645';
   cx.strokeStyle=c;cx.lineWidth=1;cx.setLineDash(l.int?[4,3]:[]);cx.beginPath();cx.moveTo(x1,y);cx.lineTo(x2,y);cx.stroke();cx.setLineDash([]);
   txt(l.t,(x1+x2)/2-12,y+(l.bull?-3:11),c);}
  if(sm.sw){const s=sm.sw;cx.lineWidth=1;
   for(const [o,lab,c] of [[s.top,s.trend===-1?'Strong High':'Weak High','#f23645'],[s.bot,s.trend===1?'Strong Low':'Weak Low','#089981']]){
    const x1=XI(o.i),y=Y(o.p);if(x1==null||y==null)continue;cx.strokeStyle=c;cx.beginPath();cx.moveTo(x1,y);cx.lineTo(xr,y);cx.stroke();txt(lab,xr-70,y+(c==='#089981'?12:-3),c);}}
 }
 for(const d of S.draw.concat(pend?[pend]:[])){if(d.type==='pos'){drawPos(d,pw);continue}const col=d===pend&&d.type!=='pen'?'#fc0':(d.color||'#4aa3ff');cx.strokeStyle=rgba(col,d.op==null?1:d.op);cx.lineCap=cx.lineJoin='round';cx.lineWidth=(d.type==='rect'?(d.lw||1):(d.lw||2))+(d===S.draw[sel]?1:0);cx.setLineDash(d.ls===1?[8,5]:d.ls===2?[2,4]:[]);
  if(d.type==='rect'&&d.b&&d.fill!==false){const r=rectBox(d);if(r){cx.fillStyle=rgba(d.fc||col,d.fo==null?.12:d.fo);cx.fillRect(r.x1,r.y1,r.x2-r.x1,r.y2-r.y1)}}
  for(const g of pix(d,pw)){if(g.some(v=>v==null))continue;cx.beginPath();cx.moveTo(g[0],g[1]);cx.lineTo(g[2],g[3]);cx.stroke();}
  cx.setLineDash([]);if(d.type==='chan'&&d.b&&d.fill!==false){const P=[X(d.a.t),Y(d.a.p),X(d.b.t),Y(d.b.p),Y(d.b.p+d.off),Y(d.a.p+d.off)];if(!P.some(v=>v==null)){cx.fillStyle=rgba(d.fc||col,d.fo==null?.1:d.fo);cx.beginPath();cx.moveTo(P[0],P[1]);cx.lineTo(P[2],P[3]);cx.lineTo(P[2],P[4]);cx.lineTo(P[0],P[5]);cx.fill();}}
  if(d!==pend&&(mode==='edit'||d===S.draw[sel]))for(const [,t,p] of handles(d)){const hx=d.type==='hline'?pw-20:X(t),hy=Y(p);if(hx==null||hy==null)continue;cx.fillStyle='#000';cx.strokeStyle=col;cx.lineWidth=2;cx.beginPath();cx.arc(hx,hy,8,0,7);cx.fill();cx.stroke();}
  if(d!==pend&&d===S.draw[sel]&&d.type==='rect'){const xd=rectDel(d,pw);if(xd){cx.fillStyle='rgba(0,0,0,.65)';cx.strokeStyle=col;cx.lineWidth=1;cx.beginPath();cx.arc(xd.x,xd.y,8,0,7);cx.fill();cx.stroke();cx.strokeStyle='#fff';cx.lineWidth=1.5;cx.beginPath();cx.moveTo(xd.x-3.5,xd.y-3.5);cx.lineTo(xd.x+3.5,xd.y+3.5);cx.moveTo(xd.x+3.5,xd.y-3.5);cx.lineTo(xd.x-3.5,xd.y+3.5);cx.stroke();}}}
 cx.restore();requestAnimationFrame(draw);}
function dSeg(px,py,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,L=dx*dx+dy*dy||1;let u=((px-x1)*dx+(py-y1)*dy)/L;u=Math.max(0,Math.min(1,u));return Math.hypot(px-x1-u*dx,py-y1-u*dy)}
// pixel segments of a drawing (with extend-right)
function pix(d,pw){if(d.type==='hline'){const y=Y(d.a.p);return [[0,y,pw,y]]}
 const out=[];for(const [a,b] of segs(d)){let x1=X(a.t),y1=Y(a.p),x2=X(b.t),y2=Y(b.p);
  if(d.ext&&x1!=null&&x2!=null&&y1!=null&&y2!=null&&Math.abs(x2-x1)>0.5){const k=(pw+50-x2)/(x2-x1);if(k>0){x2+=k*(x2-x1);y2+=k*(y2-y1)}}out.push([x1,y1,x2,y2])}return out;}
function hitDraw(q){const pw=cv.clientWidth-60;for(let i=S.draw.length-1;i>=0;i--){const d=S.draw[i];if(d.type==='pos'){if(posHit(d,q))return i;continue}if(d.type==='rect'){const r=rectBox(d);if(r&&q.x>=r.x1-4&&q.x<=r.x2+4&&q.y>=r.y1-4&&q.y<=r.y2+4)return i;continue}for(const g of pix(d,pw)){if(g.some(v=>v==null))continue;if(dSeg(q.x,q.y,g[0],g[1],g[2],g[3])<18)return i}}return -1}
function hitHandle(d,q){const pw=cv.clientWidth-60;for(const [k,t,p] of handles(d)){const hx=d.type==='hline'?pw-20:X(t),hy=Y(p);if(hx!=null&&hy!=null&&Math.hypot(hx-q.x,hy-q.y)<24)return k}return null}
// magnet: snap to nearest OHLC of the candle under the finger (within 30px)
function mag(q){if(!S.magnet||!B||q.t==null)return q;const l=ts.coordinateToLogical(q.x);if(l==null)return q;const i=Math.round(l);if(i<0||i>=B.n)return q;
 let best=null,bd=30;for(const v of [B.O[i],B.H[i],B.L[i],B.C[i]]){const y=Y(v);if(y==null)continue;const dd=Math.abs(y-q.y);if(dd<bd){bd=dd;best=v}}
 return best==null?q:{x:XI(i),y:Y(best),t:B.U[i],p:best};}
const P2=q=>({t:q.t,p:q.p});
function rectBox(d){const x1=X(d.a&&d.a.t),y1=Y(d.a&&d.a.p),x2=X(d.b&&d.b.t),y2=Y(d.b&&d.b.p);if([x1,y1,x2,y2].some(v=>v==null))return null;return {x1:Math.min(x1,x2),y1:Math.min(y1,y2),x2:Math.max(x1,x2),y2:Math.max(y1,y2)}}
function rectDel(d,pw){const r=rectBox(d);if(!r)return null;const W=pw==null?cv.clientWidth-60:pw,H=cv.clientHeight;let x=r.x2+16,y=r.y1-16;if(x>W-10)x=r.x2-16;if(y<10)y=r.y1+16;return {x,y}}
function rgba(h,a){if(!h||h[0]!=='#')return h;const n=parseInt(h.length===4?h.slice(1).split('').map(c=>c+c).join(''):h.slice(1),16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'}
// ---------- TV-like style editor ----------
const PAL=['#ffffff','#d1d4dc','#9c9c9c','#5d606b','#363a45','#000000','#f23645','#ff9800','#ffeb3b','#9afc41','#089981','#00bcd4','#2962ff','#4aa3ff','#673ab7','#9c27b0','#e91e63','#ff5252','#ffb74d','#fff176','#81c784','#4dd0e1','#90caf9','#ce93d8'];
const STY_KEYS=['color','op','lw','ls','fill','fc','fo'];
function remember(d){S.sty=S.sty||{};const o={};STY_KEYS.forEach(k=>{if(d[k]!=null)o[k]=d[k]});S.sty[d.type]=o;}
function applyLast(d){const o=S.sty&&S.sty[d.type];if(o)STY_KEYS.forEach(k=>{if(d[k]==null&&o[k]!=null)d[k]=o[k]});return d}
let popTarget='color';
function stylePopUI(){const d=S.draw[sel];if(!d)return;const isC=d.type==='chan'||d.type==='rect';$('pFillRow').style.display=isC?'':'none';if($('pFill'))$('pFill').textContent=d.type==='rect'?'▨ خلفية المربع':'▨ خلفية القناة';
 const cur=popTarget==='fc'?(d.fc||d.color||'#4aa3ff'):(d.color||'#4aa3ff');
 document.querySelectorAll('#stylePop .pc').forEach(b=>b.classList.toggle('on',b.dataset.pc===cur));
 $('pOp').value=Math.round(100*(popTarget==='fc'?(d.fo==null?.1:d.fo):(d.op==null?1:d.op)));$('pOpV').textContent=$('pOp').value+'%';
 document.querySelectorAll('#stylePop [data-lw]').forEach(b=>b.classList.toggle('on',+b.dataset.lw===(d.lw||2)));
 document.querySelectorAll('#stylePop [data-ls]').forEach(b=>b.classList.toggle('on',+b.dataset.ls===(d.ls||0)));
 $('pFill').classList.toggle('on',d.fill!==false);$('pTgtLine').classList.toggle('on',popTarget==='color');$('pTgtFill').classList.toggle('on',popTarget==='fc');
 $('sColor').style.background=d.color||'#4aa3ff';}
function styEdit(fn){if(sel<0)return;snap();const d=S.draw[sel];fn(d);remember(d);save();dirty++;stylePopUI();}
// ---------- long/short position tool ----------
function atrNow(){const n=B.nDone||B.n,i0=Math.max(0,n-14);let s=0;for(let i=i0;i<n;i++)s+=B.H[i]-B.L[i];return s/Math.max(1,n-i0)}
function newPos(side,q){const a=atrNow(),e=+q.p.toFixed(2),d=side==='buy'?1:-1;
 return {type:'pos',side,t:q.t,t2:q.t+B.tfs*25,e,sl:+(e-d*1.5*a).toFixed(2),tp:+(e+d*3*a).toFixed(2),st:'draft'};}
function posLots(d){const r=Math.abs(d.e-d.sl)*OZ;if(!r)return 0.01;return Math.max(0.01,Math.floor(S.balance*(S.riskPct||1)/100/r*100)/100)}
function posRes(d){if(d.st==='done')return d.res;const U=B.U,n=B.nDone;const dir=d.side==='buy'?1:-1;let i=bs(U,d.t,B.n);if(i<0)i=0;
 for(i=i+1;i<n&&U[i]<=d.t2;i++){if(dir>0?B.L[i]<=d.sl:B.H[i]>=d.sl)return 'SL';if(dir>0?B.H[i]>=d.tp:B.L[i]<=d.tp)return 'TP'}return null}
function posBox(d,pw){const x1=X(d.t),x2=X(d.st==='live'?Math.max(d.t2,S.cur+B.tfs*3):d.t2);return {x1,x2,ye:Y(d.e),ys:Y(d.sl),yt:Y(d.tp)}}
function posHit(d,q){const b=posBox(d);if([b.x1,b.x2,b.ye,b.ys,b.yt].some(v=>v==null))return false;const y0=Math.min(b.ys,b.yt),y1=Math.max(b.ys,b.yt);return q.x>=Math.min(b.x1,b.x2)-6&&q.x<=Math.max(b.x1,b.x2)+6&&q.y>=y0-6&&q.y<=y1+6}
function drawPos(d,pw){const b=posBox(d);if([b.x1,b.x2,b.ye,b.ys,b.yt].some(v=>v==null))return;const res=posRes(d),w=b.x2-b.x1;
 cx.fillStyle=res==='TP'?'rgba(8,153,129,.5)':'rgba(8,153,129,.22)';cx.fillRect(b.x1,Math.min(b.ye,b.yt),w,Math.abs(b.yt-b.ye));
 cx.fillStyle=res==='SL'?'rgba(242,54,69,.5)':'rgba(242,54,69,.22)';cx.fillRect(b.x1,Math.min(b.ye,b.ys),w,Math.abs(b.ys-b.ye));
 cx.strokeStyle='#ddd';cx.lineWidth=1;cx.setLineDash(d.st==='draft'?[4,3]:[]);cx.beginPath();cx.moveTo(b.x1,b.ye);cx.lineTo(b.x2,b.ye);cx.stroke();cx.setLineDash([]);
 const rr=Math.abs(d.tp-d.e)/(Math.abs(d.e-d.sl)||1),lots=d.lots||posLots(d),risk=Math.abs(d.e-d.sl)*OZ*lots,rew=Math.abs(d.tp-d.e)*OZ*lots,up=d.yt<d.ye;
 const lab=(t0,x,y,bg)=>{const t=tr(t0);cx.font='bold 11px system-ui,sans-serif';const tw=cx.measureText(t).width+10;cx.fillStyle=bg;cx.fillRect(x,y-8,tw,16);cx.fillStyle='#fff';cx.fillText(t,x+5,y+4)};
 const xl=Math.min(b.x1,b.x2)+2;
 lab('الهدف '+d.tp.toFixed(2)+'  +'+Math.abs(d.tp-d.e).toFixed(2)+'  ($'+rew.toFixed(0)+')  RR 1:'+rr.toFixed(2),xl,b.yt+(b.yt<b.ye?-10:10),'#087a66');
 lab('الوقف '+d.sl.toFixed(2)+'  -'+Math.abs(d.e-d.sl).toFixed(2)+'  | '+lots.toFixed(2)+' لوت | مخاطرة $'+risk.toFixed(0),xl,b.ys+(b.ys>b.ye?10:-10),'#a3202e');
 lab((d.side==='buy'?'شراء ':'بيع ')+d.e.toFixed(2)+(d.st==='live'?' • منفذة':d.st==='done'?(' • '+(d.res||'')+(d.exit!=null?' @ '+d.exit.toFixed(2):'')):'')+(res==='TP'?' ✅':res==='SL'?' ❌':''),xl,b.ye,d.side==='buy'?'#1d5e1d':'#7a1d1d');}
function execPos(){if(sel<0)return;const d=S.draw[sel];if(!d||d.type!=='pos'||d.st!=='draft')return;
 if(Q){Q.bias=d.side==='buy'?'up':'down';$('qE').value=d.e.toFixed(2);$('qSL').value=d.sl.toFixed(2);$('qTP').value=d.tp.toFixed(2);snap();d.st='quiz';save();quizUI();select(sel);status('تم ضبط الاختبار من المربع — اضغط اكشف');return}
  const dp=S.price-d.e;snap();d.e=+(d.e+dp).toFixed(2);d.sl=+(d.sl+dp).toFixed(2);d.tp=+(d.tp+dp).toFixed(2);
 $('sl').value=d.sl;$('tp').value=d.tp;$('lots').value=posLots(d).toFixed(2);const np=openPos(d.side,false,true);
 if(np){d.st='live';d.posId=np.id;d.lots=np.lots;d.e=np.entry;d.t=S.cur;d.t2=Math.max(d.t2,S.cur+B.tfs*5);save();select(sel);status('✔ تم تنفيذ الصفقة')}}
// Ramer-Douglas-Peucker in screen pixels (eps 1.5px), capped at 300 points
function simplify(pts){const P=pts.map(o=>[X(o.t),Y(o.p)]);let eps=1.5,keep;
 const rdp=(a,b)=>{let md=0,mi=-1;for(let i=a+1;i<b;i++){const d=dSeg(P[i][0],P[i][1],P[a][0],P[a][1],P[b][0],P[b][1]);if(d>md){md=d;mi=i}}if(md>eps){rdp(a,mi);keep[mi]=1;rdp(mi,b)}};
 do{keep=new Uint8Array(P.length);keep[0]=keep[P.length-1]=1;rdp(0,P.length-1);eps*=1.6}while(keep.reduce((a,v)=>a+v,0)>300);
 return pts.filter((o,i)=>keep[i]).map(o=>({t:o.t,p:+o.p.toFixed(3)}));}
let sel=-1;
function select(i){sel=i;dirty++;const tb=$('selBar');if(sel<0||!S.draw[sel]||S.draw[sel].type==='pos')$('stylePop').classList.add('hidden');else{popTarget='color';stylePopUI()}if(tb){tb.classList.toggle('hidden',sel<0);if(sel>=0){const d=S.draw[sel];$('sExt').classList.toggle('on',!!d.ext);$('sExt').style.display=(d.type==='hline'||d.type==='pen'||d.type==='pos'||d.type==='rect')?'none':'';$('sExec').style.display=d.type==='pos'&&d.st==='draft'?'':'none';$('sColor').style.display=d.type==='pos'?'none':''}}
 cv.classList.toggle('active',mode!=='none'||sel>=0);}
function finish(d){applyLast(d);snap();S.draw.push(d);pend=null;save();const m=mode;mode='none';document.querySelectorAll('#draw [data-m]').forEach(b=>b.classList.remove('on'));select(S.draw.length-1);}
function selEdit(fn){if(sel<0)return;snap();fn(S.draw[sel]);save();select(sel);}
chart.subscribeClick(par=>{if(mode!=='none'||!B||!par.point)return;const i=hitDraw({x:par.point.x,y:par.point.y});if(i>=0)select(i);});
let down=null;
cv.addEventListener('pointerdown',e=>{if(!B)return;let q=pt(e);if(q.t==null||q.p==null)return;e.preventDefault();down={x:q.x,y:q.y};
 try{cv.setPointerCapture(e.pointerId)}catch(_){}
 const qm=mag(q);
 if(mode==='hline'){finish({type:'hline',a:P2(qm)});}
 else if(mode==='tline'){if(!pend)pend={type:'tline',a:P2(qm),b:P2(qm)};else{pend.b=P2(qm);finish(pend)}}
 else if(mode==='chan'){if(!pend)pend={type:'chan',a:P2(qm),b:P2(qm),off:0,stage:1};else if(pend.stage===1){pend.b=P2(qm);pend.stage=2}
  else{pend.off=q.p-lineP(pend.a,pend.b,q.t);delete pend.stage;finish(pend)}}
 else if(mode==='rect'){if(!pend)pend=applyLast({type:'rect',a:P2(qm),b:P2(qm),color:'#4aa3ff',lw:1,fill:true,fo:.12});else{pend.b=P2(qm);finish(pend)}}
 else if(mode==='long'||mode==='short'){finish(newPos(mode==='long'?'buy':'sell',q));if(!Q&&!window.__course)execPos();}
 else if(mode==='pen'){pend=applyLast({type:'pen',pts:[P2(q)]});if(!pend.color)pend.color='#ffcc00';}
 else if(mode==='del'){const i=hitDraw(q);if(i>=0){snap();S.draw.splice(i,1);save()}}
 else{ // edit mode or a selected drawing
  if(sel>=0&&S.draw[sel]&&S.draw[sel].type==='rect'){const xd=rectDel(S.draw[sel]);if(xd&&Math.hypot(q.x-xd.x,q.y-xd.y)<16){snap();S.draw.splice(sel,1);save();select(-1);return}}
  const cand=mode==='edit'?S.draw.map((d,i)=>i).reverse():(sel>=0?[sel]:[]);
  for(const i of cand){const d=S.draw[i],k=hitHandle(d,q);if(k){snap();drag={d,k};if(mode!=='edit')select(i);return}}
  const i=hitDraw(q);
  if(i>=0&&(mode==='edit'||i===sel)){const d=S.draw[i];snap();drag={d,k:'body',l0:LC(q.x),p0:q.p,a0:d.a&&P2(d.a),b0:d.b&&P2(d.b),pts0:d.pts&&d.pts.map(P2),pos0:d.type==='pos'?Object.assign({},d):null};if(mode!=='edit')select(i);return}
  if(mode==='edit'){for(const p of S.ps)for(const k of ['sl','tp']){if(p[k]!=null&&Math.abs(Y(p[k])-q.y)<16){drag={k,p};return}}for(const p of S.ps){if(Math.abs(Y(p.entry)-q.y)<14){drag={k:'new',p};return}}if(!S.ps.length)for(const k of ['sl','tp']){const v=num(k);if(v!=null&&Math.abs(Y(v)-q.y)<16){drag={k};return}}}
  else if(i>=0)select(i);else select(-1);}});
cv.addEventListener('pointermove',e=>{if(!B)return;const q=pt(e);if(q.p==null||q.t==null)return;
 if(pend&&pend.type==='pen'){const L=pend.pts[pend.pts.length-1];if(Math.hypot(X(L.t)-q.x,Y(L.p)-q.y)>=3&&pend.pts.length<2000){pend.pts.push(P2(q));dirty++}return}
 if(pend&&pend.stage!==2&&mode!=='none'){pend.b=P2(mag(q));dirty++}else if(pend&&pend.stage===2){pend.off=q.p-lineP(pend.a,pend.b,q.t);dirty++}
 if(!drag)return;const p=+q.p.toFixed(2);dirty++;
 if(drag.d){const d=drag.d;
  if(drag.k==='body'){const l=LC(q.x);if(l==null)return;const dl=l-drag.l0,dp=q.p-drag.p0,mv=o=>({t:d.type==='hline'?o.t:l2t(t2l(o.t)+dl),p:o.p+dp});if(drag.pos0){if(d.st!=='draft')return;const o=drag.pos0;d.t=l2t(t2l(o.t)+dl);d.t2=l2t(t2l(o.t2)+dl);d.e=+(o.e+dp).toFixed(2);d.sl=+(o.sl+dp).toFixed(2);d.tp=+(o.tp+dp).toFixed(2)}else if(drag.pts0)d.pts=drag.pts0.map(mv);else{d.a=mv(drag.a0);if(drag.b0)d.b=mv(drag.b0);}}
  else if(d.type==='pos'){if(drag.k==='w')d.t2=Math.max(q.t,d.t+B.tfs*2);else if(drag.k!=='e'||d.st==='draft'){d[drag.k]=+q.p.toFixed(2);if(d.st==='live'&&drag.k!=='e'){const lp=S.ps.find(x=>x.id===d.posId);if(lp){lp[drag.k]=d[drag.k];updLines();updPos()}}}}
  else if(d.type==='rect'){const m=mag(q);if(drag.k==='a')d.a={t:m.t,p:m.p};else if(drag.k==='b')d.b={t:m.t,p:m.p};else if(drag.k==='c'){d.a={t:m.t,p:d.a.p};d.b={t:d.b.t,p:m.p}}else if(drag.k==='d'){d.b={t:m.t,p:d.b.p};d.a={t:d.a.t,p:m.p}}}
  else if(drag.k==='c')d.off=q.p-lineP(d.a,d.b,q.t);else{const m=mag(q);d[drag.k]={t:d.type==='hline'?d.a.t:m.t,p:m.p};}}
 else if(drag.p){const P=drag.p,dir=P.side==='buy'?1:-1;let k=drag.k;if(k==='new'){if(Math.abs(Y(p)-Y(P.entry))<8)return;k=(p-P.entry)*dir<0?'sl':'tp';drag.k=k}
  if(k==='sl'&&(p-P.entry)*dir>=0)return;if(k==='tp'&&(p-P.entry)*dir<=0)return;P[k]=p;updLines();updPos();}
 else{$(drag.k).value=p;updLines();updPos();}});
cv.addEventListener('pointerup',e=>{const q=pt(e);if(drag&&drag.p)save();
 if(pend&&pend.type==='pen'){if(pend.pts.length>1){pend.pts=simplify(pend.pts);snap();S.draw.push(pend);remember(pend);save()}pend=null;dirty++;down=null;return}
 // press-drag-release drawing of a trendline / first channel edge
 if(pend&&down&&q.t!=null&&Math.hypot(q.x-down.x,q.y-down.y)>15){if(pend.type==='tline'||pend.type==='rect'){pend.b=P2(mag(q));finish(pend)}else if(pend.stage===1){pend.b=P2(mag(q));pend.stage=2}}
 down=null;if(drag){drag=null;save()}});
function setMode(m){mode=mode===m?'none':m;pend=null;sel=-1;$('selBar').classList.add('hidden');document.querySelectorAll('#draw [data-m]').forEach(b=>b.classList.toggle('on',b.dataset.m===mode));dirty++;
 cv.classList.toggle('active',mode!=='none');}
// ---------- journal / stats ----------
function renderJournal(){const j=journal(),n=j.length,w=j.filter(t=>t.pnl>0).length,Rs=j.filter(t=>t.R!=null).map(t=>t.R),tot=j.reduce((a,t)=>a+t.pnl,0);
 $('stats').innerHTML=`الصفقات: <b>${n}</b> | نسبة الربح: <b>${n?(w/n*100).toFixed(1):0}%</b> | متوسط R: <b>${Rs.length?(Rs.reduce((a,b)=>a+b,0)/Rs.length).toFixed(2):'—'}</b> | الإجمالي: <b class="${tot>=0?'w':'l'}">${tot.toFixed(2)}$</b>`;
 {const cs=confStats(j),f=(o)=>o.n?`${o.n} | ${o.winRate}% | R ${o.avgR??'—'}`:'—';$('stats').innerHTML+=`<div class="small" id="confStats">💪 واثق: <b>${f(cs.confident)}</b> &nbsp; 🤔 متردد: <b>${f(cs.hesitant)}</b></div>`;}
 const c=$('eq'),g=c.getContext('2d');c.width=c.clientWidth*(devicePixelRatio||1);c.height=120*(devicePixelRatio||1);g.scale(devicePixelRatio||1,devicePixelRatio||1);
 const W=c.clientWidth,Hh=120,eq=[S.startBal];j.forEach(t=>eq.push(eq[eq.length-1]+t.pnl));const mn=Math.min(...eq),mx=Math.max(...eq),rg=(mx-mn)||1;
 g.strokeStyle='#9afc41';g.lineWidth=2;g.beginPath();eq.forEach((v,i)=>{const x=10+i*(W-20)/Math.max(1,eq.length-1),y=Hh-10-(v-mn)/rg*(Hh-20);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
 g.fillStyle='#888';g.font='11px sans-serif';g.fillText(mx.toFixed(0),2,12);g.fillText(mn.toFixed(0),2,Hh-2);
 const esc=s=>String(s??'').replace(/[<>&"]/g,c=>'&#'+c.charCodeAt(0)+';');
 $('journal').innerHTML='<table><tr><th>الإغلاق</th><th>الاتجاه</th><th>دخول</th><th>SL</th><th>TP</th><th>خروج</th><th>المدة</th><th>$</th><th>R</th><th>السبب/الشعور</th></tr>'+
 j.slice().reverse().map(t=>`<tr><td>${esc(t.close)}</td><td>${t.side==='buy'?'شراء':'بيع'}</td><td>${t.entry}</td><td>${t.sl??'—'}</td><td>${t.tp??'—'}</td><td>${t.exit} ${esc(t.reason)}</td><td>${t.dur!=null?durTxt(t.dur):'—'}</td><td class="${t.pnl>=0?'w':'l'}">${t.pnl}${t.cost?`<br><small>−${t.cost}</small>`:''}</td><td>${t.R??'—'}</td><td>${esc(t.why)} / ${t.conf==='confident'?'💪 ':t.conf==='hesitant'?'🤔 ':''}${esc(t.feeling)}</td></tr>`).join('')+'</table>';edgeStats(j);}
let FEEL=null;const FEELTXT={confident:'واثق',hesitant:'متردد'};
function setFeel(f){FEEL=f;$('feel').value=f?FEELTXT[f]:'';document.querySelectorAll('.feelb').forEach(b=>b.classList.toggle('on',b.dataset.f===f));}
document.querySelectorAll('.feelb').forEach(b=>b.onclick=()=>setFeel(FEEL===b.dataset.f?null:b.dataset.f));
function confStats(j){const g=k=>{const a=j.filter(t=>t.conf===k),w=a.filter(t=>t.pnl>0).length,R=a.filter(t=>t.R!=null).map(t=>t.R);return {n:a.length,winRate:a.length?+(w/a.length*100).toFixed(1):null,avgR:R.length?+(R.reduce((x,y)=>x+y,0)/R.length).toFixed(2):null}};return {confident:g('confident'),hesitant:g('hesitant')}}
const COLS=['id','open','close','tf','side','lots','entry','sl','tp','exit','reason','pnl','R','why','feeling','conf','dur','quick'];
function dl(name,txt,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type}));a.download=name;a.click();}
function toCsv(j){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';return '\ufeff'+COLS.join(',')+'\n'+j.map(t=>COLS.map(k=>q(t[k])).join(',')).join('\n');}
function parseCsv(s){s=s.replace(/^\ufeff/,'');const rows=[];let r=[],f='',q=false;for(let i=0;i<s.length;i++){const ch=s[i];
 if(q){if(ch==='"'){if(s[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}else if(ch==='"')q=true;else if(ch===','){r.push(f);f=''}else if(ch==='\n'){r.push(f);rows.push(r);r=[];f=''}else if(ch!=='\r')f+=ch}
 if(f||r.length){r.push(f);rows.push(r)}const h=rows.shift();
 return rows.map(r=>{const o={};h.forEach((k,i)=>{let v=r[i];if(['id','lots','entry','sl','tp','exit','pnl','R'].includes(k))v=v===''?null:+v;o[k]=v});return o});}
// ---------- session ----------
async function startAt(t){stopPlay();const c=await lastM1Before(t);if(c==null)return alert('لا توجد بيانات');S.cur=c;S.ps=[];await render();
 // snap to end of current bar of chosen tf
 const tc=await targetNext();if(tc)S.cur=tc;await render();save();}
function randStart(){const last=Date.parse(MAN.last)/1000,first=Date.parse(MAN.first)/1000+30*86400;let t;do{t=first+Math.random()*(last-first-7*86400)}while([0,6].includes(new Date(t*1000).getUTCDay()));return Math.floor(t/86400)*86400+6*3600+Math.floor(Math.random()*11)*3600;}
async function init(){
 MAN=await (await fetch('data/manifest.json')).json();
 $('range').textContent=ds(Date.parse(MAN.first)/1000)+' → '+ds(Date.parse(MAN.last)/1000);
 S=LS('gr_session')||{};S.tf=S.tf||'H1';S.draw=S.draw||[];S.ps=S.ps||(S.pos?[Object.assign({id:1},S.pos)]:[]);delete S.pos;Object.defineProperty(S,'pos',{get(){return S.ps[0]||null},set(v){S.ps=v?[v]:[]},enumerable:false,configurable:true});if(S.magnet===undefined)S.magnet=true;S.startBal=S.startBal??1000;S.balance=S.balance??S.startBal;
 if(S.v!==3){S.v=3;S.tf='H1';S.smc=Object.assign({},S.smc||{},{on:false})}
 if(!isFinite(S.cur))delete S.cur;if(!TFS[S.tf]||S.tf==='M5')S.tf='H1';
 S.smc=Object.assign({on:false,istr:true,sstr:true,iob:true,sob:true,fvg:true,sw:true,zone:true},S.smc||{});
 $('tf').value=S.tf;tfBtns();S.ema=Object.assign({on:false,p:[20,50,200]},S.ema||{});emaUI();S.gold=Object.assign({on:false},S.gold||{});if(S.qlot)$('qLot').value=String(S.qlot);S.macd=Object.assign({on:false,f:12,s:26,g:9},S.macd||{});macdUI();$('riskPct').value=S.riskPct||1;if(!S.scale)S.scale={auto:true,mode:0};applyScale();$('bMag').classList.toggle('on',S.magnet);$('startBal').value=S.startBal;
 for(const k in S.smc){const el=$('s_'+k);if(el){el.checked=S.smc[k];el.onchange=()=>{S.smc[k]=el.checked;save();if(B)B.smc=S.smc.on?computeSMC(B):null;dirty++}}}
 if(S.cur){await render();status('تمت متابعة الجلسة السابقة')}else await startAt(randStart());
 $('startDate').value=new Date(S.cur*1000).toISOString().slice(0,10);
 if(S.speed&&[...$('speed').options].some(o=>o.value==S.speed))$('speed').value=S.speed;renderJournal();costUI();requestAnimationFrame(draw);toLatest();}
// ---------- step back one day ----------
// undo everything after time `to` (positions opened later dropped, trades closed later reverted/reopened)
function rollbackTo(to){ const cut=ds(to);
 // open position opened after the new cursor -> drop it
 S.ps=S.ps.filter(p=>p.open<=to);
 // trades closed after the new cursor -> remove; reopen the latest one if it was opened before the cursor
 const j=journal(),keep=[],gone=[];for(const t of j){const ct=t.closeT!=null?t.closeT:null;((ct!=null?ct>to:t.close>cut)?gone:keep).push(t)}
 if(gone.length){gone.forEach(t=>{S.balance=+(S.balance-t.pnl).toFixed(2)});
  for(const last of gone){if(last.openT==null||last.openT>to)continue;const ex=S.ps.find(x=>x.id===(last.pid||last.id));if(ex){ex.lots=+(ex.lots+last.lots).toFixed(2);continue}S.ps.push({id:last.pid||last.id,sl0:last.sl0,side:last.side,quick:last.quick,tool:last.tool,entry:last.entry,sl:last.sl,tp:last.tp,lots:last.lots,open:last.openT,tf:last.tf,why:last.why,feel:last.feeling,conf:last.conf,bal0:last.bal0!=null?last.bal0:S.balance,ctx:last.ctx});}
  setJournal(keep);renderJournal();}
 // position-tool boxes follow their trades: reopened -> live again (zone up to cursor), trade gone -> back to a plan (draft)
 (S.draw||[]).forEach(d=>{if(d.type!=='pos'||d.posId==null)return;const has=S.ps.some(p=>p.id===d.posId);
  if(d.st==='done'&&has){d.st='live';d.res=null;d.exit=null;if(d.t2live)d.t2=d.t2live}else if((d.st==='live'||d.st==='done')&&!has&&!journal().some(t=>(t.pid||t.id)===d.posId)){d.st='draft';d.posId=null;d.res=null;d.exit=null}});dirty++;
}
async function stepBack(auto){if(Q)return;if(!auto){stopPlay();for(let i=0;busy&&i<200;i++)await new Promise(r=>setTimeout(r,50))}if(busy)return;busy=true;try{
 const first=Date.parse(MAN.first)/1000;let T;
 if(auto==='bar'){const A=B.A,k=B.k;const st=A.t[k]<S.cur?A.t[k]:(k>0?A.t[k-1]:null);if(st==null){status('بداية البيانات');stopPlay();return}T=st;}else T=S.cur-86400;
 if(T<=first+86400){status('بداية البيانات');stopPlay();return}
 const to=await lastM1Before(T);if(to==null||to<=first){status('بداية البيانات');stopPlay();return}
 const cut=ds(to);rollbackTo(to);
 S.cur=to;await render();save();updLines();updPos();if(auto!=='bar')status('⏪ رجوع يوم: '+cut);
}catch(e){console.error(e);status('خطأ: '+e.message)}finally{busy=false}}
$('bBack').onclick=()=>stepBack();
async function stepPrevBar(){if(Q)return;stopPlay();for(let i=0;busy&&i<200;i++)await new Promise(r=>setTimeout(r,50));const c=S.cur;await stepBack('bar');if(S.cur!==c)status('|◀ شمعة لورا: '+ds(S.cur))}
$('bPrev').onclick=stepPrevBar;
$('bNext').onclick=stepNext;
// ---------- keyboard shortcuts (desktop) ----------
document.addEventListener('keydown',e=>{const tg=e.target,tn=tg&&tg.tagName;if(tn==='INPUT'||tn==='TEXTAREA'||tn==='SELECT')return;
 const k=e.key;if(window.__course&&!window.__courseStep&&(k===' '||k==='ArrowRight'||k==='ArrowLeft'))return;
 if(k===' '&&e.shiftKey){e.preventDefault();$('bRev').click()}
 else if(k===' '){e.preventDefault();$('bPlay').click()}
 else if(k==='ArrowRight'){e.preventDefault();if(e.shiftKey)$('bDay').click();else $('bNext').click()}
 else if(k==='ArrowLeft'){e.preventDefault();if(e.shiftKey)$('bBack').click();else $('bPrev').click()}
 else if((e.ctrlKey||e.metaKey)&&(k==='z'||k==='Z')){e.preventDefault();undo()}
 else if(k==='Escape'){if(mode!=='none')setMode(mode);else select(-1)}
 else if((k==='Delete'||k==='Backspace')&&sel>=0){e.preventDefault();$('sDel').click()}
 else if(!e.ctrlKey&&!e.metaKey&&!e.altKey){const m={h:'hline',t:'tline',c:'chan',r:'rect',e:'edit',d:'del',p:'pen',l:'long',s:'short'}[k.toLowerCase()];if(m)setMode(m);else if(k.toLowerCase()==='m')$('bMag').click()}});$('bDay').onclick=stepDay;
$('bPlay').onclick=()=>{if(playT)return stopPlay();stopPlay();$('bPlay').textContent='⏸';$('bPlay').classList.add('playing');playT=setInterval(stepNext,+$('speed').value)};
$('speed').onchange=()=>{S.speed=$('speed').value;save();if(playT){stopPlay();$('bPlay').click()}else if(revT){stopPlay();$('bRev').click()}};
// reverse play: steps back one candle of the current timeframe per tick
const revTick=()=>stepBack('bar');
$('bRev').onclick=()=>{if(revT)return stopPlay();if(Q)return;stopPlay();$('bRev').textContent='⏸';$('bRev').classList.add('playing');revT=setInterval(revTick,+$('speed').value)};
const tfBtns=()=>document.querySelectorAll('.tfb').forEach(b=>b.classList.toggle('on',b.dataset.tf===S.tf));
document.querySelectorAll('.tfb').forEach(b=>b.onclick=()=>{if(b.dataset.tf===S.tf)return;$('tf').value=b.dataset.tf;$('tf').onchange()});
$('tf').onchange=async()=>{S.tf=$('tf').value;tfBtns();await render();toLatest();save()};
document.querySelectorAll('#draw [data-m]').forEach(b=>b.onclick=()=>setMode(b.dataset.m));
$('bUndo').onclick=undo;
$('bEma').onclick=()=>{S.ema.on=!S.ema.on;emaUI();save();updEma(true)};
['e1','e2','e3'].forEach((id,i)=>$(id).onchange=()=>{const v=Math.round(num(id));if(v>0&&v<=500){S.ema.p[i]=v;save();updEma(true)}else emaUI()});
$('bMacd').onclick=()=>{S.macd.on=!S.macd.on;macdUI();save();mPrev=null;if(S.macd.on)setTimeout(()=>updMacd(true),0)};
['mF','mS','mG'].forEach(id=>$(id).onchange=()=>{const v=Math.round(num(id));if(v>0&&v<=200){S.macd[{mF:'f',mS:'s',mG:'g'}[id]]=v;save();updMacd(true)}else macdUI()});
// ---------- price-scale toggles (A / L / %) ----------
const PS=chart.priceScale('right');
function applyScale(){const sc=S.scale||(S.scale={auto:true,mode:0});PS.applyOptions({autoScale:sc.auto,mode:sc.mode});scaleUI();dirty++}
function scaleUI(){const sc=S.scale||{auto:true,mode:0};$('scA').classList.toggle('on',!!sc.auto);$('scL').classList.toggle('on',sc.mode===1);$('scP').classList.toggle('on',sc.mode===2)}
function syncAuto(){if(!S.scale)return;const a=!!PS.options().autoScale;if(a!==S.scale.auto){S.scale.auto=a;scaleUI();save()}}
['pointerup','touchend','wheel','dblclick'].forEach(ev=>$('chart').addEventListener(ev,()=>setTimeout(syncAuto,50),{passive:true}));
$('scA').onclick=()=>{S.scale.auto=true;applyScale();save()};
$('scL').onclick=()=>{S.scale.mode=S.scale.mode===1?0:1;applyScale();save()};
$('scP').onclick=()=>{S.scale.mode=S.scale.mode===2?0:2;applyScale();save()};
function placeScale(){const b=$('scaleBtns');const w=PS.width(),h=ts.height();if(w>0){b.style.width=w+'px';b.style.height=Math.max(h,24)+'px'}}
$('bMag').onclick=()=>{S.magnet=!S.magnet;$('bMag').classList.toggle('on',S.magnet);save()};
$('sExt').onclick=()=>selEdit(d=>{d.ext=!d.ext});
document.querySelectorAll('#selBar [data-c]').forEach(b=>b.onclick=()=>styEdit(d=>{d.color=b.dataset.c}));
$('stylePop').querySelector('.pal').innerHTML=PAL.map(c=>'<button class="pc" data-pc="'+c+'" style="background:'+c+'"></button>').join('');
$('sColor').onclick=()=>{$('stylePop').classList.toggle('hidden');stylePopUI()};
document.querySelectorAll('#stylePop .pc').forEach(b=>b.onclick=()=>styEdit(d=>{if(popTarget==='fc'){d.fc=b.dataset.pc;d.fill=true}else d.color=b.dataset.pc}));
let opSnap=false;$('pOp').addEventListener('pointerdown',()=>{if(sel>=0&&!opSnap){snap();opSnap=true}});
$('pOp').oninput=()=>{const d=S.draw[sel];if(!d)return;if(!opSnap){snap();opSnap=true}const v=+$('pOp').value/100;if(popTarget==='fc')d.fo=v;else d.op=v;remember(d);save();dirty++;$('pOpV').textContent=$('pOp').value+'%'};
$('pOp').onchange=()=>{opSnap=false};
document.querySelectorAll('#stylePop [data-lw]').forEach(b=>b.onclick=()=>styEdit(d=>{d.lw=+b.dataset.lw}));
document.querySelectorAll('#stylePop [data-ls]').forEach(b=>b.onclick=()=>styEdit(d=>{d.ls=+b.dataset.ls}));
$('pFill').onclick=()=>styEdit(d=>{d.fill=d.fill===false});
$('pTgtLine').onclick=()=>{popTarget='color';stylePopUI()};$('pTgtFill').onclick=()=>{popTarget='fc';stylePopUI()};
$('sDel').onclick=()=>{if(sel<0)return;snap();S.draw.splice(sel,1);save();select(-1)};
$('sExec').onclick=execPos;
$('riskPct').onchange=()=>{const v=num('riskPct');if(v>0&&v<=100){S.riskPct=v;save();dirty++}};
$('sOk').onclick=()=>select(-1);
$('bClr').onclick=()=>{if(confirm('مسح كل الرسومات؟')){if(S.draw.length)snap();S.draw=[];save();select(-1)}};
$('bSmc').onclick=()=>$('smcPanel').classList.toggle('hidden');
$('bBuy').onclick=()=>openPos('buy');$('bSell').onclick=()=>openPos('sell');
$('bClose').onclick=()=>S.ps.slice().forEach(p=>closePos(S.price,'يدوي',null,p));
$('qBuy').onclick=()=>openPos('buy',true);$('qSell').onclick=()=>openPos('sell',true);
$('qLot').onchange=()=>{const v=parseFloat($('qLot').value);if(v>0){S.qlot=v;save()}};
['sl','tp','lots'].forEach(k=>$(k).oninput=()=>{updLines();updRisk()});
$('bAuto').onclick=()=>{if(!B)return;const n=B.n,i0=Math.max(0,n-15);let hi=-1e9,lo=1e9;for(let i=i0;i<n;i++){hi=Math.max(hi,B.H[i]);lo=Math.min(lo,B.L[i])}
 const e=S.price,dist=Math.max(Math.min(e-lo,hi-e),1);$('sl').value=(e-dist).toFixed(2);$('tp').value=(e+2*dist).toFixed(2);status('للشراء؛ اعكسها للبيع');updLines();updRisk();};
$('startBal').onchange=()=>{const v=num('startBal');if(v>0){S.balance=+(S.balance+v-S.startBal).toFixed(2);S.startBal=v;save();updPos();renderJournal()}};
$('bStart').onclick=()=>{const v=$('startDate').value;if(v)startAt(Date.parse(v+'T07:00:00Z')/1000)};
$('bRand').onclick=()=>startAt(randStart());
$('bCsv').onclick=()=>dl('gold-journal.csv',toCsv(journal()),'text/csv');
$('bJson').onclick=()=>dl('gold-journal.json',JSON.stringify(journal(),null,1),'application/json');
$('bWipe').onclick=()=>{if(confirm('حذف كل السجل؟')){setJournal([]);renderJournal()}};
$('imp').onchange=async e=>{const f=e.target.files[0];if(!f)return;const s=await f.text();try{const arr=f.name.endsWith('.csv')?parseCsv(s):JSON.parse(s);
 const j=journal(),ids=new Set(j.map(t=>t.id));arr.forEach(t=>{if(!ids.has(t.id))j.push(t)});setJournal(j);renderJournal();status('تم الاستيراد: '+arr.length)}catch(err){alert('ملف غير صالح')}};
window.GR={chart,ser,get MC(){return MC},m1:(a,b)=>m1(a,b),execPos:()=>execPos(),select:i=>select(i),LC:x=>LC(x),render:()=>render(),t2l:t=>t2l(t),l2t:l=>l2t(l),X:t=>X(t),Y:p=>Y(p),coach:()=>coachData(),vis:()=>{const d=ser.data(),l=d[d.length-1],lr=ts.getVisibleLogicalRange(),vr=ts.getVisibleRange();return {n:d.length,lastT:l?l.time-off(B.U[B.n-1]):null,lastC:l?l.close:null,cur:S.cur,curBar:B.U[B.n-1],bucket:B.A.t[B.k],nextB:B.A.t[B.k+1]||null,price:S.price,hdr:$('price').textContent,lr:lr&&[lr.from,lr.to],vrTo:vr&&vr.to,lastTime:l&&l.time}},ema:()=>emaSer?emaSer.map(x=>{const d=x.data().filter(p=>p.value!=null);return {n:d.length,last:d[d.length-1]}}):null,get sty(){return S.sty},macd:()=>MC?{n:mH.data().length,last:mH.data().slice(-1)[0],range:MC.timeScale().getVisibleLogicalRange(),main:chart.timeScale().getVisibleLogicalRange()}:null,get revT(){return revT},get Q(){return Q},startChal,execPos,chal:()=>CH,PS:()=>PS.options(),ptpx(o,r){return {x:r.left+X(o.t),y:r.top+Y(o.p)}},stepBack,cpx(i){const r=cv.getBoundingClientRect();return {x:r.left+XI(i),y:r.top+Y(B.H[i]),h:B.H[i]}},hit:q=>[hitDraw(q),sel>=0&&hitHandle(S.draw[sel],q),JSON.stringify(drag)],get sel(){return sel},select,mid(i){const d=S.draw[i],r=cv.getBoundingClientRect();return {x:r.left+(X(d.a.t)+X(d.b.t))/2,y:r.top+(Y(d.a.p)+Y(d.b.p))/2,bx:r.left+X(d.b.t),by:r.top+Y(d.b.p)}},snapCtx,quiz:()=>LS('gr_quiz')||[],get S(){return S},get B(){return B},stepNext,openPos,closePos,journal};
init().catch(e=>{console.error(e);status('خطأ في التحميل')});
// ---------- context snapshot ----------
function snapCtx(){if(B&&!B.smc)B.smc=computeSMC(B);if(!B||!B.smc||!B.smc.raw)return {tf:S.tf};const sm=B.smc,{I,Sw}=sm.raw,px=S.price,r2=v=>+v.toFixed(2);
 const tr=t=>t===1?'up':t===-1?'down':'none',last=a=>a.length?(l=>({type:l.t,dir:l.bull?'bull':'bear',level:r2(l.p),time:ds(B.U[l.i2])}))(a[a.length-1]):null;
 const near=a=>{let b=null;for(const o of a){const d=px>o.top?px-o.top:px<o.bot?o.bot-px:0;if(!b||d<b.dist)b={dir:o.bull?'bull':'bear',top:r2(o.top),bot:r2(o.bot),dist:r2(d),inside:d===0}}return b};
 let zone=null;if(Sw.tT&&Sw.tB){const pct=(px-Sw.tB.p)/((Sw.tT.p-Sw.tB.p)||1)*100;zone={swingHigh:r2(Sw.tT.p),swingLow:r2(Sw.tB.p),pct:+pct.toFixed(1),area:pct>=52.5?'premium':pct<=47.5?'discount':'equilibrium'}}
 return {tf:S.tf,time:ds(S.cur),price:px,drawings:JSON.parse(JSON.stringify(S.draw)).map(d=>({type:d.type,a:d.a&&{time:ds(d.a.t),p:r2(d.a.p)},b:d.b&&{time:ds(d.b.t),p:r2(d.b.p)},off:d.off!=null?r2(d.off):undefined})),
  smc:{swingTrend:tr(Sw.trend),internalTrend:tr(I.trend),lastSwing:last(Sw.lines),lastInternal:last(I.lines),zone,nearestOB:near(I.obs.concat(Sw.obs)),nearestFVG:near(sm.fvgAll||[]),
   strongHigh:Sw.trend===-1,strongLow:Sw.trend===1}};}
// ---------- quiz ----------
let Q=null;
function quizUI(){$('quizP').classList.toggle('hidden',!Q);$('bBack').disabled=!!Q;$('bPrev').disabled=!!Q;$('bRev').disabled=!!Q;if(Q)stopPlay();if(!Q)return;$('qBias').textContent=Q.bias?('الاتجاه: '+(Q.bias==='up'?'صاعد ⬆':'هابط ⬇')):'اختر الاتجاه';}
$('bQuiz').onclick=async()=>{stopPlay();if(S.ps.length)return alert('أغلق الصفقة أولاً');await startAt(randStart());Q={bias:null};$('qE').value=S.price.toFixed(2);$('qSL').value='';$('qTP').value='';$('qRes').textContent='';quizUI();$('quizP').scrollIntoView();};
$('qUp').onclick=()=>{if(Q){Q.bias='up';quizUI()}};$('qDn').onclick=()=>{if(Q){Q.bias='down';quizUI()}};
$('qX').onclick=()=>{Q=null;quizUI()};
let CH=null;
async function chalList(){if(!CH)CH=await (await fetch('data/challenges.json')).json();const sc=S.chal||{};
 $('chalList').innerHTML=CH.map((c,i)=>{const r=sc[c.id];return `<button class="chal" data-i="${i}"><b>#${i+1}</b> <span>${c.title}</span><small>${c.year} • ${c.diff}</small>${r?`<em class="${r.biasOK?'w':'l'}">${r.biasOK?'✅':'❌'} ${r.score}</em>`:''}</button>`}).join('');
 const done=Object.keys(sc).length,ok=Object.values(sc).filter(r=>r.biasOK).length;$('chalSum').textContent=`أنجزت ${done}/${CH.length} — صحيح ${ok}`;
 document.querySelectorAll('#chalList .chal').forEach(b=>b.onclick=()=>startChal(CH[+b.dataset.i]));}
async function startChal(c){stopPlay();if(S.ps.length)return alert('أغلق الصفقة أولاً');S.tf=c.tf;$('tf').value=c.tf;tfBtns();await startAt(c.t);
 Q={bias:null,ch:c.id};$('qE').value=S.price.toFixed(2);$('qSL').value='';$('qTP').value='';$('qRes').innerHTML='<b>🎯 '+c.title+'</b> — '+c.diff+'<br>ارسم مربع شراء/بيع (📈/📉) ثم ✔ نفّذ، أو اختر الاتجاه، ثم 👁 اكشف.';
 $('chalP').classList.add('hidden');quizUI();scrollTo(0,0);}
$('bChal').onclick=async()=>{$('chalP').classList.toggle('hidden');if(!$('chalP').classList.contains('hidden')){await chalList();$('chalP').scrollIntoView()}};
$('qGo').onclick=async()=>{if(!Q||busy)return;if(!Q.bias)return alert('اختر الاتجاه أولاً');
 const e=num('qE')??S.price,sl=num('qSL'),tp=num('qTP'),N=+$('qN').value,d=Q.bias==='up'?1:-1;
 if(sl!=null&&(sl-e)*d>=0)return alert('SL في الجهة الخطأ');if(tp!=null&&(tp-e)*d<=0)return alert('TP في الجهة الخطأ');
 const ctx=snapCtx(),t0=S.cur,p0=S.price;busy=true;let to=S.cur;
 try{for(let i=0;i<N;i++){const nt=await targetNext();if(nt==null)break;S.cur=nt;await render();}}finally{busy=false}
 to=S.cur;const M=await m1(t0+60,to);let state=Math.abs(e-p0)<0.05?'filled':'pending',out='open',exitPx=null,mfe=0,mae=0;
 for(let i=0;i<M.n;i++){if(M.t[i]<=t0||M.t[i]>to)continue;
  if(state==='pending'){if(M.l[i]<=e&&M.h[i]>=e)state='filled';else continue;}
  mfe=Math.max(mfe,(d>0?M.h[i]-e:e-M.l[i]));mae=Math.max(mae,(d>0?e-M.l[i]:M.h[i]-e));
  if(sl!=null&&(d>0?M.l[i]<=sl:M.h[i]>=sl)){out='SL';exitPx=sl;break}if(tp!=null&&(d>0?M.h[i]>=tp:M.l[i]<=tp)){out='TP';exitPx=tp;break}}
 if(state==='pending')out='not_triggered';if(out==='open'&&state==='filled')exitPx=S.price;
 const risk=sl!=null?Math.abs(e-sl):null,R=exitPx!=null&&risk?+(((exitPx-e)*d)/risk).toFixed(2):null;
 const biasOK=(S.price-p0)*d>0,score=(biasOK?1:0)+(out==='TP'?2:out==='SL'?-1:0);
 const rec={id:Date.now(),date:ds(t0),tf:S.tf,candles:N,bias:Q.bias,entry:e,sl,tp,priceStart:p0,priceEnd:S.price,move:+(S.price-p0).toFixed(2),biasCorrect:biasOK,outcome:out,R,mfe:+mfe.toFixed(2),mae:+mae.toFixed(2),score,ctx};
 const qs=LS('gr_quiz')||[];qs.push(rec);localStorage.setItem('gr_quiz',JSON.stringify(qs));
 const ok=qs.filter(q=>q.biasCorrect).length;
 $('qRes').innerHTML=`${biasOK?'✅ الاتجاه صحيح':'❌ الاتجاه خطأ'} | الحركة ${rec.move}$ | الصفقة: ${({TP:'وصلت الهدف',SL:'ضرب الوقف',open:'ما زالت مفتوحة',not_triggered:'لم تتفعل'})[out]} ${R!=null?'('+R+'R)':''} | النقاط ${score}<br>إجمالي الاختبارات ${qs.length} — دقة الاتجاه ${(ok/qs.length*100).toFixed(0)}%`;
 if(Q.ch&&!Q.done){const c=(CH||[]).find(x=>x.id===Q.ch);Q.done=1;S.chal=S.chal||{};S.chal[Q.ch]={score,biasOK,outcome:out,R,date:ds(t0),at:new Date().toISOString()};
  if(c)$('qRes').innerHTML+='<div class="expl">📘 '+(window.I18N&&I18N.de()&&c.expl_de?c.expl_de:c.expl)+'</div>';}
 Q.bias=null;save();};
// ---------- coach export ----------
function coachData(){const j=journal(),qs=LS('gr_quiz')||[],w=j.filter(t=>t.pnl>0).length,Rs=j.filter(t=>t.R!=null).map(t=>t.R);
 return {app:(window.I18N&&I18N.de())?'Der Raum':'الغرفة',appId:'gold-replay',v:1,exported:new Date().toISOString(),session:{cursor:ds(S.cur),tf:S.tf,startBalance:S.startBal,balance:S.balance,openPositions:S.ps,equity:+(S.balance+S.ps.reduce((a,p)=>a+fpl(p),0)).toFixed(2)},
  stats:{trades:j.length,winRate:j.length?+(w/j.length*100).toFixed(1):0,avgR:Rs.length?+(Rs.reduce((a,b)=>a+b,0)/Rs.length).toFixed(2):null,totalPnl:+j.reduce((a,t)=>a+t.pnl,0).toFixed(2),
   quizzes:qs.length,quizBiasAccuracy:qs.length?+(qs.filter(q=>q.biasCorrect).length/qs.length*100).toFixed(1):null},confidenceStats:confStats(j),trades:j.map(t=>Object.assign({},t,{reason:tr(t.reason),feeling:tr(t.feeling)})),quiz:qs,challenges:S.chal||{},lang:(window.I18N&&I18N.lang)||'ar'};}
$('bCoach').onclick=()=>dl('gold-coach-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(coachData()),'application/json');
$('bCoachCopy').onclick=async()=>{const s=JSON.stringify(coachData());try{await navigator.clipboard.writeText(s);status('تم النسخ — الصقه في المحادثة')}catch(e){prompt('انسخ النص:',s)}};
$('bCoachShare').onclick=async()=>{const s=JSON.stringify(coachData());const f=new File([s],'gold-coach.json',{type:'application/json'});
 try{if(navigator.canShare&&navigator.canShare({files:[f]}))await navigator.share({files:[f],title:'Gold coach'});else if(navigator.share)await navigator.share({text:s});else $('bCoach').click()}catch(e){}};




// ========== Gold Lines + Cloud + VWAP + Signals (letter-for-letter port of the user's Pine v5 script) ==========
// Semantics replicated from TradingView (historical bars, request.security lookahead_off, gaps_off):
//  - an HTF series value appears on the LAST chart bar of each HTF period (when the HTF bar confirms); before that
//    the previous confirmed HTF value is returned. Lower-TF request (4h on D chart) returns the last intrabar's value.
//  - ta.ema: alpha=2/(len+1), na for the first len-1 bars, seeded with ta.sma(len). ta.atr = ta.rma(ta.tr(true),14), SMA-seeded.
//  - ta.vwap(hlc3) on vwapTF anchored to each new trading day (session 17:00 New York, like OANDA:XAUUSD), volume = Dukascopy tick volume (H4v.csv).
// The forming (unconfirmed) chart bar also gets the last confirmed HTF values, so nothing from the future is used.
const GOLD={len:50,minAtr:0.4,htf:{M5:'M15',M15:'H1',H1:'H4',H4:'D1',D1:'D1'},vtf:{M5:'H1',M15:'H4',H1:'D1',H4:'W',D1:'W'},
 col:{y:'#ff9800',g:'#4caf50',v:'#2962ff',buy:'#00e676',sell:'#ff5252',cg:'rgba(76,175,80,0.15)',cr:'rgba(255,82,82,0.15)'}};
let goldSer=null,goldRes=null,goldG=0;const goldC=new WeakMap();
const nyF=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function nyOff(t){const p={};nyF.formatToParts(new Date(t*1000)).forEach(x=>p[x.type]=x.value);return Date.UTC(+p.year,p.month-1,+p.day,+p.hour,+p.minute)/1000-Math.floor(t/60)*60}
// trading day of a bar starting at t (session opens 17:00 NY): returns {key, end} (end = 17:00 NY of the trading date, UTC secs)
function tday(t){const L=t+nyOff(t)+7*3600,d=Math.floor(L/86400),e0=d*86400+17*3600;return {d,end:e0-nyOff(e0-5*3600)}}
function pEma(c,n){const k=2/(GOLD.len+1),E=new Array(n).fill(null);if(n<GOLD.len)return E;let s=0;for(let i=0;i<GOLD.len;i++)s+=c[i];let e=s/GOLD.len;E[GOLD.len-1]=e;for(let i=GOLD.len;i<n;i++){e=k*c[i]+(1-k)*e;E[i]=e}return E}
function memo(o,key,f){let m=goldC.get(o);if(!m){m={};goldC.set(o,m)}return m[key]||(m[key]=f())}
let H4V=null;async function loadH4V(){if(H4V)return H4V;try{const L=(await fetchRetry('data/H4v.csv')).split('\n').filter(Boolean);let t=+L[0];const M=new Map();for(let i=1;i<L.length;i++){const r=L[i].split(',');t+=+r[0];M.set(t*60,+r[1])}H4V=M}catch(e){H4V=new Map()}return H4V}
// HTF bar sets: {t,e,c,h,l,n}
function htfH4(F){return memo(F,'b',()=>({t:F.t,c:F.c,h:F.h,l:F.l,n:F.n,e:Float64Array.from(F.t,x=>x+14400)}))}
function htfD(F){return memo(F,'b',()=>({t:F.t,c:F.c,h:F.h,l:F.l,n:F.n,e:Float64Array.from(F.t,x=>tday(x).end)}))}
function htfW(F){return memo(F,'w',()=>{const T=[],E=[],C=[],H=[],L=[];let wk=null;
 for(let i=0;i<F.n;i++){const d=tday(F.t[i]),w=Math.floor((d.d-4)/7);// Monday-based week of the trading date
  if(w!==wk){wk=w;T.push(F.t[i]);E.push(d.end);C.push(F.c[i]);H.push(F.h[i]);L.push(F.l[i])}else{const q=T.length-1;E[q]=d.end;C[q]=F.c[i];H[q]=Math.max(H[q],F.h[i]);L[q]=Math.min(L[q],F.l[i])}}
 return {t:T,e:E,c:C,h:H,l:L,n:T.length}})}
function htfAgg(t,h,l,c,n,sec){const T=[],E=[],C=[],H=[],L=[];for(let i=0;i<n;i++){const b=Math.floor(t[i]/sec)*sec;const q=T.length-1;
 if(q>=0&&T[q]===b){C[q]=c[i];H[q]=Math.max(H[q],h[i]);L[q]=Math.min(L[q],l[i])}else{T.push(b);E.push(b+sec);C.push(c[i]);H.push(h[i]);L.push(l[i])}}return {t:T,e:E,c:C,h:H,l:L,n:T.length}}
// ta.vwap(hlc3) evaluated on the HTF bars: intraday vwapTF -> cumulative per trading day; D/W -> every bar is a new session (= hlc3)
function vwapSeries(X,intraday,V){const out=new Array(X.n);let ses=null,pv=0,vv=0;
 for(let j=0;j<X.n;j++){const src=(X.h[j]+X.l[j]+X.c[j])/3;if(!intraday){out[j]=src;continue}
  const sd=tday(X.t[j]).d;if(sd!==ses){ses=sd;pv=0;vv=0}let v=V?V.get(X.t[j]):null;if(v==null)v=1;// missing volume (pre-2020 / live) -> weight 1
  pv+=src*v;vv+=v;out[j]=vv?pv/vv:null}return out}
// value returned by request.security on chart bar i (historical semantics)
function secHigher(X,S,ti,endi,conf){const j=bs(X.t,ti,X.n);if(j<0)return null;const idx=(conf&&endi>=X.e[j])?j:j-1;return idx>=0?S[idx]:null}
function secLower(X,S,endi,conf,cur){let j=bs(X.t,(conf?endi:cur)-1,X.n);if(j<0)return null;if(!conf&&X.e[j]>cur+60)j--;return j>=0?S[j]:null}
// ===== MATCHED-TO-TRADINGVIEW variant (calibrated on TV OANDA:XAUUSD 15m, Aug-Nov 2026, 9 TV arrows) =====
// Historical request.security (lookahead_off): HTF value = last CONFIRMED HTF bar; it switches on the chart bar where the
// HTF bar closes (its last chart bar). The forming chart bar also uses only confirmed HTF values.
// 4h bars are aligned to the OANDA session (17:00 New York, then every 4h: 17,21,01,05,09,13 NY), 1h bars to the clock.
// ta.vwap(hlc3) on 4h: anchored to the trading day (17:00 NY), weighted by tick volume (data/M15v.csv; missing -> median).
// Everything (EMA seed, ATR, lastSide) is computed over the FULL history from GOLD_FROM, so arrows never depend on the replay start.
let M15V=null;async function loadM15V(){if(M15V)return M15V;const M=new Map();try{const L=(await fetchRetry('data/M15v.csv')).split('\n').filter(Boolean);let q=0;
 for(let i=0;i<L.length;i++){const r=L[i].split(',');q=i?q+(+r[0]):+r[0];M.set(q*900,+r[1])}}catch(e){}M15V=M;return M}
function volAt(t,sec){if(!M15V)return 1000;let s=0;const a=Math.floor(t/900)*900;for(let x=a;x<t+Math.max(sec,900);x+=900){const v=M15V.get(x);s+=v==null?1000:v}return s}
const GOLD_FROM={M5:'2019-01',M15:'2015-01',H1:'2015-01'};
async function goldFull(tf){const key=tf+'#'+LIVE.ver;if(goldFull.k===key)return goldFull.v;
 let F;if(MAN.tf[tf].months){const ms=MAN.tf[tf].months.filter(m=>m>=GOLD_FROM[tf]);F=cat(await Promise.all(ms.map(m=>load(tf+'m/'+m+'.csv'))))}else F=await load(tf+'.csv');
 goldFull.k=key;goldFull.v=F;return F}
function gKey(T,tf){const s=TFS[T];if(T===tf)return null;if(T==='D1')return t=>tday(t).d;if(T==='W')return t=>Math.floor((tday(t).d-4)/7);
 if(T==='H4')return t=>Math.floor((t-7200)/14400);return t=>Math.floor(t/s)}
// returns function val(i, h_i, l_i, c_i) for chart bar i of F (h/l/c may be the forming values)
function gProg(F,tf,T,kind,anchorIntraday,prog){const n=F.n,kf=gKey(T,tf),K=2/(GOLD.len+1),sec=TFS[tf];
 const bk=new Int32Array(n);let nb=-1,pk=null;for(let i=0;i<n;i++){const q=kf?kf(F.t[i]):i;if(q!==pk){nb++;pk=q}bk[i]=nb}nb++;
 const first=new Int32Array(nb),last=new Int32Array(nb);for(let i=n-1;i>=0;i--)first[bk[i]]=i;for(let i=0;i<n;i++)last[bk[i]]=i;
 const Vc=new Array(nb).fill(null);// value of HTF bar j once confirmed
 if(kind==='ema'){let e=null,s=0;for(let j=0;j<nb;j++){const cl=F.c[last[j]];if(j<GOLD.len){s+=cl;if(j===GOLD.len-1)e=s/GOLD.len}else e=K*cl+(1-K)*e;Vc[j]=e}}
 else{const pS=new Float64Array(nb),pW=new Float64Array(nb);let s=0,w=0,ses=null;for(let j=0;j<nb;j++){const d=anchorIntraday?tday(F.t[first[j]]).d:j;if(d!==ses){ses=d;s=0;w=0}
  let H=-1e18,L=1e18,v=0;for(let q=first[j];q<=last[j];q++){if(F.h[q]>H)H=F.h[q];if(F.l[q]<L)L=F.l[q];v+=anchorIntraday?volAt(F.t[q],sec):1}
  pS[j]=s;pW[j]=w;s+=(H+L+F.c[last[j]])/3*v;w+=v;Vc[j]=w?s/w:null}
  if(prog)return (i,hh,ll,cc)=>{const j=bk[i];let H=hh,L=ll,v=anchorIntraday?volAt(F.t[i],sec):1;for(let q=first[j];q<i;q++){if(F.h[q]>H)H=F.h[q];if(F.l[q]<L)L=F.l[q];v+=anchorIntraday?volAt(F.t[q],sec):1}return (pS[j]+(H+L+cc)/3*v)/(pW[j]+v)}}
 // closed on bar i if the next bar belongs to another HTF bucket (the very last data bar = still forming)
 return (i,hh,ll,cc,cur,forming)=>{const j=bk[i];const closed=!forming&&i<n-1&&bk[i+1]!==j;return closed?Vc[j]:(j>0?Vc[j-1]:null)}}
async function goldCompute(){
 const tf=S.tf,part=B.n>B.nDone,F=await goldFull(tf);
 const R=memo(F,'gold',async()=>{await loadM15V();const n=F.n,yT=GOLD.htf[tf],vT=GOLD.vtf[tf];
  const fy=gProg(F,tf,yT,'ema'),fv=gProg(F,tf,vT,'vw',vT==='H1'||vT==='H4',tf==='M15');let fg;
  if(tf==='D1'){const X=await load('H4.csv'),E=pEma(X.c,X.n),e4=Float64Array.from(X.t,x=>x+14400);// lower TF: last 4h value inside the day so far
   fg=(i,hh,ll,cc,cur)=>{const end=cur!=null?cur+60:tday(F.t[i]).end;let j=bs(e4,end,X.n);return j>=0?E[j]:null}}
  else fg=gProg(F,tf,'H4','ema');
  const Y=new Array(n),G=new Array(n),V=new Array(n),ATR=new Array(n).fill(null);let ar=0;
  for(let i=0;i<n;i++){Y[i]=fy(i,F.h[i],F.l[i],F.c[i]);G[i]=fg(i,F.h[i],F.l[i],F.c[i]);V[i]=fv(i,F.h[i],F.l[i],F.c[i]);
   const tr=i?Math.max(F.h[i]-F.l[i],Math.abs(F.h[i]-F.c[i-1]),Math.abs(F.l[i]-F.c[i-1])):F.h[i]-F.l[i];
   if(i<14){ar+=tr;if(i===13){ar/=14;ATR[i]=ar}}else{ar=(ar*13+tr)/14;ATR[i]=ar}}
  // NEW Pine (Gold Lines + Cloud + VWAP + Signals v2): 4-bar full-body confirmation, cloud filter, exit diamonds
  const is15=tf==='M15',is4=tf==='H4',sig=new Int8Array(n),ex=new Int8Array(n),AB=new Uint8Array(n),BE=new Uint8Array(n);let last=0,shown=false;
  const ok=v=>v!=null&&isFinite(v),co=(i,A)=>i>0&&ok(A[i])&&ok(A[i-1])&&F.c[i]>A[i]&&F.c[i-1]<=A[i-1],cu=(i,A)=>i>0&&ok(A[i])&&ok(A[i-1])&&F.c[i]<A[i]&&F.c[i-1]>=A[i-1];
  for(let i=0;i<n;i++){const y=Y[i],g=G[i],v=V[i],lo=Math.min(F.o[i],F.c[i]),hi=Math.max(F.o[i],F.c[i]),all=ok(y)&&ok(g)&&ok(v);
   const ab=all&&lo>y&&lo>g&&lo>v,be=all&&hi<y&&hi<g&&hi<v;AB[i]=ab;BE[i]=be;
   const gC=all&&(is4?y<g:y>g),rC=all&&(is4?y>g:y<g),tOk=all&&ATR[i]!=null&&Math.abs(y-g)>ATR[i]*GOLD.minAtr;
   if(last===-1&&ab)last=0;if(last===1&&be)last=0;
   const buy=i>=4&&ab&&AB[i-1]&&AB[i-2]&&AB[i-3]&&!AB[i-4]&&last!==1&&tOk&&gC,sell=i>=4&&be&&BE[i-1]&&BE[i-2]&&BE[i-3]&&!BE[i-4]&&last!==-1&&tOk&&rC;
   if(buy||sell){last=buy?1:-1;shown=false;sig[i]=buy?1:-1}
   const oy=co(i,Y),og=co(i,G),ov=co(i,V),uy=cu(i,Y),ug=cu(i,G),uv=cu(i,V);
   const two=(oy&&og)||(oy&&ov)||(og&&ov)||(uy&&ug)||(uy&&uv)||(ug&&uv),three=(oy&&og&&ov)||(uy&&ug&&uv);
   if(last!==0&&!shown&&((is4&&two)||(is15&&three))){shown=true;last=0;ex[i]=1}}
  return {Y,G,V,sig,ex,fy,fg,fv}});
 const Q=await R,out={Y:[],G:[],V:[],sig:[],ex:[],is4:tf==='H4'};
 for(let q=0;q<B.n;q++){const i=bs(F.t,B.U[q],F.n);
  if(i<0||F.t[i]!==B.U[q]){out.Y.push(null);out.G.push(null);out.V.push(null);out.sig.push(0);out.ex.push(0);continue}
  if(part&&q===B.n-1){out.Y.push(Q.fy(i,B.H[q],B.L[q],B.C[q],S.cur,true));out.G.push(Q.fg(i,B.H[q],B.L[q],B.C[q],S.cur,true));out.V.push(Q.fv(i,B.H[q],B.L[q],B.C[q],S.cur,true));out.sig.push(0);out.ex.push(0)}
  else{out.Y.push(Q.Y[i]);out.G.push(Q.G[i]);out.V.push(Q.V[i]);out.sig.push(Q.sig[i]);out.ex.push(Q.ex[i])}}
 window.GR.goldAll=()=>({t:F.t,sig:Q.sig,ex:Q.ex,h:F.h,l:F.l,c:F.c});
 return out;}
// series created once at startup (adding series later made lightweight-charts throw in its renderer)
goldSer=[[GOLD.col.y,2],[GOLD.col.g,2],[GOLD.col.v,1]].map(([color,lineWidth])=>chart.addLineSeries({color,lineWidth,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false}));
async function updGold(){
 const on=S.gold&&S.gold.on;const bt=$('bGold');if(bt)bt.classList.toggle('on',!!on);
 if(!B||!on){if(goldSer)goldSer.forEach(x=>x.setData([]));goldRes=null;dirty++;return}
 const g=++goldG,b=B;let R;try{R=await goldCompute()}catch(e){console.warn('gold',e);return}
 if(g!==goldG||b!==B||!(S.gold&&S.gold.on))return;
 [R.Y,R.G,R.V].forEach((a,j)=>{const d=[];for(let i=0;i<a.length;i++)if(a[i]!=null&&isFinite(a[i]))d.push({time:B0[i].time,value:a[i]});goldSer[j].setData(d)});
 goldRes=R;dirty++;}
// cloud + signal triangles on the overlay canvas (called from draw())
function drawGold(){const R=goldRes;if(!R||!S.gold||!S.gold.on||!B||R.Y.length!==B.n)return;
 for(let i=0;i<B.n-1;i++){const y0=R.Y[i],g0=R.G[i],y1=R.Y[i+1],g1=R.G[i+1];if(y0==null||g0==null||y1==null||g1==null)continue;
  const x0=XI(i),x1=XI(i+1);if(x0==null||x1==null)continue;const up=y0>g0;
  cx.fillStyle=(R.is4?!up:up)?GOLD.col.cg:GOLD.col.cr;cx.beginPath();cx.moveTo(x0,Y(y0));cx.lineTo(x1,Y(y1));cx.lineTo(x1,Y(g1));cx.lineTo(x0,Y(g0));cx.closePath();cx.fill();}
 const sp=chart.timeScale().options().barSpacing,sz=Math.max(6,Math.min(9,sp*0.8));
 for(let i=0;i<B.n;i++){const s=R.sig[i];if(!s)continue;const x=XI(i);if(x==null)continue;
  if(s>0){const y=Y(B.L[i])+6;cx.fillStyle=GOLD.col.buy;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x-sz,y+sz*1.6);cx.lineTo(x+sz,y+sz*1.6);cx.closePath();cx.fill()}
  else{const y=Y(B.H[i])-6;cx.fillStyle=GOLD.col.sell;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x-sz,y-sz*1.6);cx.lineTo(x+sz,y-sz*1.6);cx.closePath();cx.fill()}}
 // exit diamond above bar; Pine colours it lime only if lastSide==1 after the exit (never true -> always red)
 for(let i=0;i<B.n;i++){if(!R.ex[i])continue;const x=XI(i);if(x==null)continue;const y=Y(B.H[i])-6-(R.sig[i]<0?sz*1.8:0)-sz;
  cx.fillStyle=GOLD.col.sell;cx.beginPath();cx.moveTo(x,y-sz);cx.lineTo(x+sz*0.8,y);cx.lineTo(x,y+sz);cx.lineTo(x-sz*0.8,y);cx.closePath();cx.fill()}}
$('bGold').onclick=()=>{S.gold=S.gold||{on:false};S.gold.on=!S.gold.on;save();updGold()};
window.GR.gold=()=>goldRes;
async function liveTick(first){if(!LIVE.on||busy)return;try{const lt=await liveFetch();if(!LIVE.on)return;
  if(lt>S.cur){busy=true;try{await advance(lt)}finally{busy=false}}else await render();
  status('🔴 مباشر · آخر دقيقة '+ds(lt)+' برلين (PAXG/USDT معدّل إلى السعر الفوري)')}catch(e){console.warn(e);status('تعذر جلب البيانات المباشرة: '+e.message)}}
$('bLive').onclick=async()=>{LIVE.on=!LIVE.on;$('bLive').classList.toggle('on',LIVE.on);
 if(LIVE.on){stopPlay();status('⏳ تحميل البيانات المباشرة…');await liveTick(true);LIVE.timer=setInterval(liveTick,20000)}else{clearInterval(LIVE.timer);LIVE.timer=null;status('تم إيقاف الوضع المباشر')}};
window.GR.live=LIVE;
