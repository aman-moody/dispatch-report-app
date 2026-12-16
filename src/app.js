import {api,storageOK} from "./db.js";
import SAMPLE from "./sample-reports.json";
import LOGO from "./brand/mofat-logo.png?inline";
import MARK from "./brand/mofat-mark.png?inline";
/* ---------- Settings & reference data ---------- */
/* ---------- Uploads: spreadsheet exports analysed in the browser ---------- */
let UPSRC={};
let LIC={total:0,expired:0,soon:0,source:"No licence register uploaded yet",list:null};
const UPCOLS={rid:/rid|passeng|pax|abiria|tap|ticket/i,km:/km|kilomet|distance|mileage/i,cng:/cng|kg|gas|fuel/i};
const UPGROUP=/route|bus|plate|vehicle|reg|station|terminal/i;
const UPLABEL={rid:"Ridership",km:"Kilometres",cng:"CNG (kg)"};
function seg(k,mode){return `<div class="seg" role="group" aria-label="Entry method"><button type="button" data-mode="type" class="${mode==="type"?"on":""}">Type in</button><button type="button" data-mode="file" class="${mode==="file"?"on":""}">Upload file</button></div>`}
function up(k,label,val,src){
  if(src)return upHtml(k,label,val,src);
  const cols={rid:"station, and passengers. Add a Date column to choose one day from a file with several dates, and a time column for riders per hour. A time column (or Peak and Off-peak columns) also ranks stations by peak and off-peak hours",km:"bus number, and kilometres",cng:"bus number, and CNG in kg"}[k];
  return `<div class="up" data-k="${k}"><div class="uphead"><span>${label}</span>${seg(k,"type")}</div>
    <input id="f-${k}" type="number" min="0" value="${val}" ${k==="cng"?'placeholder="optional"':""} aria-label="${label}">
    <div class="upfile" hidden><div class="upbtns"><input type="file" id="u-${k}" accept=".csv,.xlsx,.xls" aria-label="${label} file"></div>
    <p class="note">Columns needed: ${cols}.</p></div><div class="upres" id="res-${k}"></div></div>`;
}
function upHtml(k,label,val,src){
  return `<div class="up" data-k="${k}"><div class="uphead"><span>${label}</span>${seg(k,"file")}</div>
    <input id="f-${k}" type="number" min="0" value="${val}" readonly aria-label="${label}">
    <div class="upfile"><div class="upbtns"><input type="file" id="u-${k}" accept=".csv,.xlsx,.xls" aria-label="Replace ${label} file"></div>
    <p class="note">Choose another file to replace it, or switch to Type in.</p></div>
    <div class="upres" id="res-${k}"><div>Current file: <b>${esc(src.file)}</b> · ${fmt(val,k==="cng"?1:0)} from ${src.rows} rows${src.date?" on "+dmy(src.date):""}</div>${k==="rid"?ridBreak(src,st.rv,false):""}</div></div>`}
function num(v){if(typeof v==="number")return v;const n=parseFloat(String(v??"").replace(/,/g,""));return isFinite(n)?n:null}
function findHeader(rows){for(let i=0;i<Math.min(rows.length,10);i++){if(rows[i]&&rows[i].filter(c=>typeof c==="string"&&c.trim()).length>=2)return i}return 0}
const TIMECOL=/time|hour|saa|muda/i;
function peakRanges(){return String(S.peak||"").split(/[,;]/).map(p=>p.match(/(\d{1,2})(?::(\d{2}))?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?/)).filter(Boolean).map(m=>[+m[1]+(+m[2]||0)/60,+m[3]+(+m[4]||0)/60])}
function hourOf(v){if(v instanceof Date)return v.getHours()+v.getMinutes()/60;if(typeof v==="number")return (v%1)*24;const m=String(v??"").match(/(\d{1,2}):(\d{2})/);if(m)return +m[1]+ +m[2]/60;const n=parseFloat(v);return isFinite(n)&&n>=0&&n<24?n:null}
const isPeak=hr=>peakRanges().some(([a,b])=>hr>=a&&hr<b);
function analyse(k,rows,pick){
  const h=findHeader(rows),head=(rows[h]||[]).map(c=>String(c??""));
  const offc=k==="rid"?head.findIndex(c=>/off.?peak/i.test(c)):-1,pkc=k==="rid"?head.findIndex(c=>/peak/i.test(c)&&!/off.?peak/i.test(c)):-1;
  const tc=k==="rid"?head.findIndex(c=>TIMECOL.test(c)&&!/peak/i.test(c)):-1;
  let vc=head.findIndex((c,i)=>UPCOLS[k].test(c)&&i!==tc&&i!==offc&&i!==pkc);
  let body=rows.slice(h+1).filter(r=>r&&r.some(c=>c!==null&&c!==""));
  const dc=k==="rid"?head.findIndex((c,i)=>/date|tarehe/i.test(c)&&i!==tc):-1;
  if(dc>=0&&vc===dc)vc=-1;
  if(vc<0&&!(pkc>=0&&offc>=0)){for(let c=head.length-1;c>=0;c--){if(c!==tc&&c!==dc&&body.filter(r=>num(r[c])!=null).length>body.length/2){vc=c;break}}}
  const split2=pkc>=0&&offc>=0;
  if(vc<0&&!split2)return {error:"No column of numbers found. Name the column, for example \""+UPLABEL[k]+"\"."};
  const gcs=head.findIndex((c,i)=>i!==vc&&/station|stop|kituo/i.test(c));
  const gc=k==="rid"&&gcs>=0?gcs:head.findIndex((c,i)=>i!==vc&&i!==tc&&UPGROUP.test(c));
  const hasSplit=split2||tc>=0;
  // Dates in the file: daily totals for every date, then keep only the chosen date's rows.
  const byDate={};let date=null;
  if(dc>=0){const vOf=r=>split2?(vc>=0&&num(r[vc])!=null?num(r[vc]):(num(r[pkc])||0)+(num(r[offc])||0)):num(r[vc]);
    body.forEach(r=>{const d=dayKey(r[dc]),v=vOf(r);if(!d||v==null)return;if(gc>=0&&/total/i.test(String(r[gc])))return;byDate[d]=(byDate[d]||0)+v});
    const ks=Object.keys(byDate).sort();date=pick&&pick!=="all"&&byDate[pick]!=null?pick:pick==="all"?null:ks.length===1?ks[0]:null;
    if(date)body=body.filter(r=>dayKey(r[dc])===date)}
  let total=0,used=0;const by={},pk={},off={},hrs={};
  body.forEach(r=>{if(gc>=0&&/total/i.test(String(r[gc])))return;
    let v,p=null;
    if(split2){const a=num(r[pkc])||0,b=num(r[offc])||0;p=a;v=vc>=0&&num(r[vc])!=null?num(r[vc]):a+b}
    else{v=num(r[vc]);if(v==null)return;if(tc>=0){const hr=hourOf(r[tc]);p=hr!=null&&isPeak(hr)?v:0;if(hr!=null){const hh=Math.floor(hr+1e-6)%24;hrs[hh]=(hrs[hh]||0)+v}}}
    total+=v;used++;const g=gc>=0?String(r[gc]??"—").trim():"All";
    by[g]=(by[g]||0)+v;if(p!=null){pk[g]=(pk[g]||0)+p;off[g]=(off[g]||0)+(v-p)}});
  const r2=n=>Math.round(n*100)/100;
  const groups=Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([g,v])=>[g,r2(v)]);
  const detail=gc>=0?groups.map(([g,v])=>hasSplit?[g,v,r2(pk[g]||0),r2(off[g]||0)]:[g,v]):null;
  return {total:r2(total),rows:used,col:split2&&vc<0?head[pkc]+" + "+head[offc]:head[vc]||"column "+(vc+1),groupCol:gc>=0?head[gc]:null,groups:gc>=0?groups:[],count:gc>=0?groups.length:0,detail,peakSplit:hasSplit&&gc>=0,
    hours:Object.keys(hrs).length?Object.entries(hrs).map(([h,v])=>[+h,r2(v)]).sort((a,b)=>a[0]-b[0]):null,
    dates:Object.keys(byDate).length?Object.entries(byDate).sort().map(([d,v])=>[d,r2(v)]):null,date};
}
// A date cell (Excel date, dd/mm/yyyy or yyyy-mm-dd) as yyyy-mm-dd; the 12-hour shift absorbs time-zone offsets.
function dayKey(v){const d=parseDate(v);return d&&!isNaN(d)?new Date(d.getTime()+432e5).toISOString().slice(0,10):null}
const hrLabel=h=>String(h).padStart(2,"0")+":00–"+String((h+1)%24).padStart(2,"0")+":00";
// Riders per hour and per date from a ridership file, with a switch between the two views.
function ridBreak(src,view,picker){
  if(!src||(!src.hours&&!(src.dates&&src.dates.length>1)))return "";
  const hasH=!!src.hours,hasD=!!(src.dates&&src.dates.length>1);view=hasH&&hasD?view:hasH?"hour":"day";
  const on=v=>view===v?"on":"";
  const sw=hasH&&hasD?`<div class="seg rv" role="group" aria-label="Ridership view"><button type="button" data-rv="hour" class="${on("hour")}">Per hour</button><button type="button" data-rv="day" class="${on("day")}">Daily totals</button></div>`:"";
  const dsel=picker&&src.dates&&src.dates.length>1?`<label class="rdate">Date<select id="ridDate" aria-label="Ridership date"><option value="all" ${src.date?"":"selected"}>All ${src.dates.length} dates combined</option>${src.dates.map(([d])=>`<option value="${d}" ${src.date===d?"selected":""}>${dayName(d).slice(0,3)} ${dmy(d)}</option>`).join("")}</select></label>`:"";
  let body="";
  if(view==="hour"){const T=sum(src.hours.map(x=>x[1])),max=Math.max(...src.hours.map(x=>x[1]));
    const pkH=src.hours.reduce((a,b)=>b[1]>a[1]?b:a);
    body=`<p class="note" style="margin:0">Riders per hour${src.date?" on "+dmy(src.date):src.dates&&src.dates.length>1?", all dates in the file added together":""}. Busiest hour ${hrLabel(pkH[0])} with ${fmt(pkH[1])} riders.</p>
      <div class="tw"><table class="list hrs"><thead><tr><th>Hour</th><th></th><th class="n">Riders</th><th class="n">Share</th></tr></thead><tbody>${src.hours.map(([h,v])=>`<tr${h===pkH[0]?' class="top"':""}><td>${hrLabel(h)}${isPeak(h+.5)?' <span class="pk">peak</span>':""}</td><td>${rankBar(v,max)}</td><td class="n">${fmt(v)}</td><td class="n">${pct(v/T*100,1)}</td></tr>`).join("")}<tr class="tot"><td><b>Whole day</b></td><td></td><td class="n"><b>${fmt(T)}</b></td><td class="n">100%</td></tr></tbody></table></div>`}
  else{const T=sum(src.dates.map(x=>x[1])),max=Math.max(...src.dates.map(x=>x[1]));
    body=`<p class="note" style="margin:0">Riders on each date in the file.${src.date?" The report uses "+dmy(src.date)+".":""}</p>
      <div class="tw"><table class="list hrs"><thead><tr><th>Date</th><th></th><th class="n">Riders</th></tr></thead><tbody>${src.dates.map(([d,v])=>`<tr${d===src.date?' class="top"':""}><td>${dayName(d).slice(0,3)} ${dmy(d)}</td><td>${rankBar(v,max)}</td><td class="n">${fmt(v)}</td></tr>`).join("")}<tr class="tot"><td><b>All dates</b></td><td></td><td class="n"><b>${fmt(T)}</b></td></tr></tbody></table></div>`}
  return `<div class="ridbreak"><div class="kh">${dsel}${sw}</div>${body}</div>`;
}
function parseDate(v){if(v instanceof Date)return v;if(typeof v==="number")return new Date(Date.UTC(1899,11,30)+v*864e5);const s=String(v??"").trim();let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if(m)return new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));return null}
function analyseLic(rows,asOf){
  const h=findHeader(rows),head=(rows[h]||[]).map(c=>String(c??""));
  const nc=head.findIndex(c=>/name|driver/i.test(c)),ec=head.findIndex(c=>/expir|valid|date/i.test(c)),lc=head.findIndex(c=>/licen[cs]e\s*(no|num|#)|number/i.test(c));
  if(ec<0)return {error:"No expiry date column found. Name it \"Expiry date\"."};
  const today=D(asOf);let total=0,expired=0,soon=0,bad=0;const list=[];
  rows.slice(h+1).forEach(r=>{if(!r||!r.some(c=>c!==null&&c!==""))return;const d=parseDate(r[ec]);total++;if(!d){bad++;return}
    const days=Math.round((d-today)/864e5);if(days<0)expired++;else if(days<=30)soon++;
    if(days<=30)list.push({name:nc>=0?String(r[nc]):"Driver",no:lc>=0?String(r[lc]??""):"",exp:dmy(d.toISOString().slice(0,10)),days})});
  list.sort((a,b)=>a.days-b.days);
  return {total,expired,soon,bad,list};
}
function licSummary(){const c=(LIC.total-LIC.expired)/LIC.total*100;return `<div><b>${pct(c,1)}</b> compliant · ${LIC.total} drivers · ${LIC.expired} expired · ${LIC.soon} expiring within a month</div><div class="note">Source: ${esc(LIC.source)}</div>`}
let RAW={};
function applyUpload(k,rows,name,pick){
  const box=$("#res-"+k),asOf=$("#f-date").value||"2026-10-15";
  if(k==="lic"){const a=analyseLic(rows,asOf);if(a.error){box.innerHTML=`<p class="uperr">${esc(name)}: ${a.error}</p>`;return}
    LIC={total:a.total,expired:a.expired,soon:a.soon,list:a.list,source:name+", checked against "+dmy(asOf)};api.saveLicence(LIC).catch(e=>toast("Could not save the licence register: "+e.message));
    box.innerHTML=licSummary()+(a.list.length?`<div class="chips">${a.list.slice(0,6).map(d=>`<span>${esc(d.name)} · ${d.days<0?"expired":d.days+" days"}</span>`).join("")}</div>`:"")+(a.bad?`<p class="uperr">${a.bad} rows had no readable expiry date.</p>`:"");toast("Licence register analysed: "+a.total+" drivers");return}
  if(k==="rid")RAW.rid={rows,name};
  const a=analyse(k,rows,pick!==undefined?pick:k==="rid"?asOf:undefined);if(a.error){box.innerHTML=`<p class="uperr">${esc(name)}: ${a.error}</p>`;return}
  const inp=$("#f-"+k);inp.value=a.total;inp.readOnly=true;
  UPSRC[k]={file:name,rows:a.rows,col:a.col,groupCol:a.groupCol,count:a.count,top:a.groups.slice(0,8),detail:a.detail,peakSplit:a.peakSplit,hours:a.hours,dates:a.dates,date:a.date};
  const dn=k==="rid"&&a.dates&&a.dates.length>1?(a.date?`<div class="note">This file has ${a.dates.length} dates. Showing ${dmy(a.date)} only. Pick another date or all dates below.</div>`:`<div class="${a.dates.some(d=>d[0]===asOf)?"note":"uperr"}">This file has ${a.dates.length} dates and the total adds them all together. Pick one date below to use only that day.</div>`):"";
  box.innerHTML=`<div><b>${fmt(a.total,k==="cng"?1:0)}</b> from ${a.rows} rows of ${esc(name)} (column "${esc(a.col)}")</div>`+
    dn+(a.peakSplit?`<div class="note">Peak hours ${fmt(sum(a.detail.map(d=>d[2])))} · off-peak ${fmt(sum(a.detail.map(d=>d[3])))}</div>`:"")+(a.groupCol?`<div class="note">By ${esc(a.groupCol.toLowerCase())}: ${a.count} found${k!=="rid"?", average "+fmt(a.total/a.count,1)+" per "+esc(a.groupCol.toLowerCase()):""}</div><div class="chips">${a.groups.slice(0,6).map(([g,v])=>`<span>${esc(g)} ${fmt(v)}</span>`).join("")}${a.count>6?`<span>+${a.count-6} more</span>`:""}</div>`:"")+(k==="rid"?ridBreak(UPSRC.rid,st.rv,true):"");
  calc();if(pick===undefined)toast(UPLABEL[k]+" file analysed");
}
function hourTable(r){const h=r.src&&r.src.rid&&r.src.rid.hours;if(!h)return "";const T=sum(h.map(x=>x[1]));
  return `<p class="note">Riders per hour on ${dmy(r.date)}</p><div class="tw"><table><thead><tr><th>Hour</th><th class="n">Riders</th><th class="n">Share</th></tr></thead><tbody>${h.map(([hh,v])=>`<tr><td>${hrLabel(hh)}</td><td class="n">${fmt(v)}</td><td class="n">${pct(v/T*100,1)}</td></tr>`).join("")}<tr class="tot"><td>Whole day</td><td class="n">${fmt(T)}</td><td class="n">100%</td></tr></tbody></table></div>`}
function srcNote(r,k){const s=r.src&&r.src[k];if(!s)return "";return `<p class="srcnote">${UPLABEL[k]} calculated from ${esc(s.file)} (${s.rows} rows${s.groupCol?`, ${s.count} ${esc(s.groupCol.toLowerCase())}s`:""}). ${s.top.length?"Highest: "+s.top.slice(0,3).map(([g,v])=>esc(g)+" "+fmt(v)).join(", ")+".":""}</p>`}

const S={company:"MOFAT Company Limited",dept:"Operations",fleet:85,pool:192,head:"",headTitle:"Head of Dispatch Team",lfBasis:"dispatched",peak:"06:00-10:00, 16:00-20:00"};
let ROUTES=[{code:"202",name:"Mbagala – Gerezani"},{code:"201",name:"Mbagala – Kivukoni"},{code:"204",name:"Mbagala – Ilala Boma"}];
const CATS={
 "Tools & Equipment":["Missing safety boots and live GPS tracking software.","Procure safety gear and implement a real-time GPS tracking system."],
 "System Outages":["Power and network failures disrupted scanning and ticket printing.","Partner with IT and telecom providers to stabilize power and network uptime."],
 "Traffic & Congestion":["Private lane accidents spilled over, causing BRT congestion.","Enforce defensive driving and coordinate traffic management along BRT lanes."],
 "Fare Evasion & Safety":["Passengers jumping platforms to evade fares.","Deploy an enforcement taskforce to educate, restrict jumping, and issue fines."],
 "Pedestrian Safety":["Unsafe crossings and vagrancy along BRT infrastructure.","Build protective fencing and clear walkways to guide pedestrians safely."],
 "Safety & Fleet Incidents (HSE)":["Minor vehicle scrapes, tyre punctures, and collisions.","Enforce practical platform parking training, conduct routine tyre inspections, and strengthen defensive driving protocols."],
 "Driver Shortage":["Not enough drivers to cover the planned dispatch because of sickness, leave or absence.","Call in reserve and relief drivers, review leave scheduling, and speed up recruitment and training of new drivers."],
 "Alcohol Test":["",""]
};
const DEFAULT_PLAN=["Dispatch buses on time according to schedules reaching 100% punctuality.","Ensure all drivers wear prescribed uniforms.","Continue practical training, especially on platform parking to avoid tyre scratch.","Daily record of zero accidents."];
const OFFENCES=["Uniform non-compliance","Late reporting for duty","Over-speeding","Mobile phone use while driving","Alcohol / unfit for duty","Misuse of passenger door buttons","Skipping stations","Traffic rule violation","Rudeness to passengers","Other"];
const ACTIONS=["Verbal warning","Written warning","Suspension","Referred to HR","Under investigation","Other"];
const SPECIAL={shunting:[13,2],cng:[6,2],foo:[2,0],women:3,men:18,sick:0,emergency:1,leave:2,absent:0};

/* ---------- Data loaded from the database ---------- */
function ch(cat,loc){const c=CATS[cat]||["",""];return {category:cat,location:loc,challenge:c[0],action:c[1]}}
let RECORDS=[];
const NOTES={};const WEEK_STATUS={};const MONTH_STATUS={};
function prevWeek(k){const n=+k.slice(-1);let key;if(n>1)key=k.slice(0,9)+(n-1);else{const d=D(k.slice(0,7)+"-01");d.setUTCDate(0);key=d.toISOString().slice(0,7)+"-W4"}const t=weekAgg(key);return t.days.length?{rid:t.rid,km:t.km,lf:t.lf}:null}

/* ---------- Helpers ---------- */
const $=s=>document.querySelector(s);
const sum=a=>a.reduce((x,y)=>x+(+y||0),0);
const fmt=(n,d=0)=>n==null||!isFinite(n)?"—":Number(n).toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
const sgn=n=>n>0?"+"+n:String(n);
const pct=(n,d=2)=>n==null||!isFinite(n)?"—":fmt(n,d)+"%";
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const D=s=>new Date(s+"T00:00:00Z");
const DAYS=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const dmy=s=>{const d=D(s);return String(d.getUTCDate()).padStart(2,"0")+"/"+String(d.getUTCMonth()+1).padStart(2,"0")+"/"+d.getUTCFullYear()};
const dayName=s=>DAYS[D(s).getUTCDay()];
const ord=n=>n+(n%100>=11&&n%100<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th"));
const longDate=s=>{const d=D(s);return MONTHS[d.getUTCMonth()]+" "+ord(d.getUTCDate()).padStart(4,"0")+", "+d.getUTCFullYear()};
const ROMAN=["I","II","III","IV","V"];
const weekNo=s=>{const d=D(s).getUTCDate();return d<=7?1:d<=14?2:d<=21?3:4};
const weekKey=s=>s.slice(0,7)+"-W"+weekNo(s);
const monthLabel=m=>MONTHS[+m.slice(5,7)-1]+" "+m.slice(0,4);
const lastDay=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).getUTCDate();
const weekRange=k=>{const m=k.slice(0,7),n=+k.slice(-1),a=(n-1)*7+1,b=n===4?lastDay(m):n*7;return [m+"-"+String(a).padStart(2,"0"),m+"-"+String(b).padStart(2,"0")]};
const sorted=()=>RECORDS.slice().sort((a,b)=>a.date<b.date?-1:1);
function note(key,auto,tag="div"){const v=NOTES[key]??auto;return isHead()?`<${tag} class="ed" contenteditable="true" data-note="${key}" spellcheck="true">${v}</${tag}>`:`<${tag}>${v}</${tag}>`}
window.__t=t=>toast(t);
function toast(t){const el=$("#toast");el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2600)}

/* ---------- Calculations for one day ---------- */
function derive(r){
  const d=r.d,x={};
  x.plan=sum(r.routes.map(t=>t.plan));x.m=sum(r.routes.map(t=>t.m));x.e=sum(r.routes.map(t=>t.e));
  x.shifts=x.m+x.e;
  x.attM=x.m+d.reserve[0]+d.relief[0];x.attE=x.e+d.reserve[1]+d.relief[1];x.att=x.attM+x.attE;
  // Every bus dispatched needs a pair of drivers: one for the morning shift and one for the evening shift.
  x.need=2*x.m;x.gapM=x.attM-x.m;x.gapE=x.attE-x.m;x.gap=x.att-x.need;
  const un=i=>d.dayoff[i]+d.sick[i]+d.emergency[i]+d.leave[i]+d.absent[i];
  x.unM=un(0);x.unE=un(1);x.un=x.unM+x.unE;
  x.opM=x.attM+x.unM;x.opE=x.attE+x.unE;x.op=x.opM+x.opE;
  const sp=r.special;x.spOn=sp.shunting[0]+sp.cng[0]+sp.foo[0];x.spOff=sp.shunting[1]+sp.cng[1]+sp.foo[1];
  x.onDuty=x.att+x.spOn;x.offDuty=x.un+x.spOff;x.totalDrivers=x.onDuty+x.offDuty;x.variation=S.pool-x.totalDrivers;
  x.maint=S.fleet-r.avail;x.fa=r.avail/S.fleet*100;
  x.dispatchPct=x.m/x.plan*100;
  x.onTime=Math.max(0,x.m-r.late-r.early);x.punct=x.m?x.onTime/x.m*100:null;
  x.paxKm=r.rid/r.km;x.lf=r.rid/(S.lfBasis==="used"?r.used:x.m);
  x.kmBus=r.km/x.m;x.kmDriver=r.km/x.shifts;
  x.cngRatio=r.cng?r.km/r.cng:null;
  // CNG bus basis (Aman, 2 Dec 2026): morning counts the planned buses, afternoon counts the buses actually dispatched.
  x.cngBuses=x.plan+x.e;x.cngPerBus=r.cng&&x.cngBuses?r.cng/x.cngBuses:null;x.kmPerCngBus=x.cngBuses?r.km/x.cngBuses:null;
  return x;
}

/* ---------- Weekly roll-up ---------- */
function weekAgg(key){
  const [a,b]=weekRange(key);
  const days=sorted().filter(r=>r.date>=a&&r.date<=b).map(r=>({r,x:derive(r)}));
  const t={days,key,a,b};
  t.planned=sum(days.map(o=>o.x.plan));t.m=sum(days.map(o=>o.x.m));t.e=sum(days.map(o=>o.x.e));
  t.avg=sum(days.map(o=>(o.x.m+o.x.e)/2));
  t.km=sum(days.map(o=>o.r.km));t.rid=sum(days.map(o=>o.r.rid));
  t.usedAvg=days.length?sum(days.map(o=>o.r.used))/days.length:0;
  t.availAvg=days.length?sum(days.map(o=>o.r.avail))/days.length:0;
  t.fa=days.length?sum(days.map(o=>o.x.fa))/days.length:null;
  t.late=sum(days.map(o=>o.r.late));t.early=sum(days.map(o=>o.r.early));t.onTime=t.m-t.late-t.early;
  t.punct=t.m?t.onTime/t.m*100:null;t.dispatchPct=t.planned?t.m/t.planned*100:null;
  t.paxKm=t.rid/t.km;t.lf=t.rid/(S.lfBasis==="used"?sum(days.map(o=>o.r.used)):t.m);
  t.cng=days.some(o=>o.r.cng)?sum(days.map(o=>o.r.cng)):null;
  t.offences=days.flatMap(o=>(o.r.offences||[]).map(i=>({...i,date:o.r.date})));
  t.incidents=days.flatMap(o=>o.r.incidents.map(i=>({...i,date:o.r.date})));
  t.minor=t.incidents.filter(i=>i.severity==="Minor").length;t.major=t.incidents.length-t.minor;
  const byCat={};days.forEach(o=>o.r.challenges.forEach(c=>{const k=c.category;if(!byCat[k])byCat[k]={...c,locs:[]};c.location.split(/[,;]/).map(s=>s.trim().replace(/\s+\d{1,2}:\d{2}.*$/,"")).filter(Boolean).forEach(l=>{if(!byCat[k].locs.includes(l))byCat[k].locs.push(l)})}));
  t.challenges=Object.values(byCat);
  const dr=f=>days.length?sum(days.map(f))/days.length:0;
  t.drv=[dr(o=>o.x.att),dr(o=>o.r.d.dayoff[0]+o.r.d.dayoff[1]),dr(o=>o.r.d.emergency[0]+o.r.d.emergency[1]+o.r.d.leave[0]+o.r.d.leave[1]),dr(o=>o.r.d.sick[0]+o.r.d.sick[1]),dr(o=>o.r.d.absent[0]+o.r.d.absent[1]),dr(o=>o.x.op)];
  const wd=days.filter(o=>{const g=D(o.r.date).getUTCDay();return g>0&&g<6});
  t.wdBuses=wd.length?Math.round(sum(wd.map(o=>o.x.m))/wd.length):0;
  t.sat=days.find(o=>D(o.r.date).getUTCDay()===6);t.sun=days.find(o=>D(o.r.date).getUTCDay()===0);
  return t;
}
function weekKeys(){const ks=[...new Set(sorted().map(r=>weekKey(r.date)))];return ks}
function weekLabel(k){const [a,b]=weekRange(k);return `Week ${ROMAN[+k.slice(-1)-1]} · ${dmy(a).slice(0,5)}–${dmy(b)}`}

/* ---------- Monthly roll-up ---------- */
function monthWeeks(m){
  return [1,2,3,4].map(n=>m+"-W"+n).map(k=>{const t=weekAgg(k);if(!t.days.length)return null;const [a,b]=weekRange(k);
    return {label:"Week "+ROMAN[+k.slice(-1)-1],range:dmy(a).slice(0,5)+"–"+dmy(b).slice(0,5),rid:t.rid,km:t.km,planned:t.planned,m:t.m,e:t.e,dispatched:Math.round(t.avg),fa:t.fa,punct:t.punct,
     drv:t.drv.map(Math.round),inc:[t.incidents.length,t.minor,t.major],cause:[...new Set(t.incidents.map(i=>i.category))].join(", ")||"No incidents recorded.",days:t.days.length,partial:t.days.length<(+b.slice(-2)-+a.slice(-2)+1)}}).filter(Boolean);
}

/* ---------- State & routing ---------- */
const st={date:null,week:null,month:null,ov:"day",edit:null,ovDate:null,drill:null,sort:"total",rv:"hour"};
const ROUTES_V=["overview","daily","weekly","monthly","entry","import"];
function route(keep){const y=window.scrollY;
  const h=location.hash.slice(1);let v=ROUTES_V.includes(h)?h:(RECORDS.length?"overview":"entry");
  document.querySelectorAll("nav.side a").forEach(a=>a.classList.toggle("on",a.dataset.r===v));
  if(!RECORDS.length&&["overview","daily","weekly","monthly"].includes(v)){$("#view").innerHTML=vEmpty();window.scrollTo(0,0);return}
  pickDefaults();if(v!=="entry")st.edit=null;
  $("#view").innerHTML=({overview:vOverview,daily:vDaily,weekly:vWeekly,monthly:vMonthly,entry:vEntry,import:vImport})[v]();
  if(v==="entry")initEntry();
  if(v==="overview")placeDrill();
  window.scrollTo(0,keep?y:0);
}
// The app opens on today's date (device local time). A day with no report shows an empty state, not the last entry.
function pickDefaults(){const r=sorted();if(!r.length)return;const last=r[r.length-1].date,today=todayStr();
  if(!st.date||(st.date!==today&&!RECORDS.some(o=>o.date===st.date)))st.date=today;
  if(!st.ovDate||(st.ovDate!==today&&!RECORDS.some(o=>o.date===st.ovDate)))st.ovDate=today;
  if(!st.week||!weekKeys().includes(st.week))st.week=weekKeys().includes(weekKey(today))?weekKey(today):weekKey(last);
  if(!st.month||!monthKeys().includes(st.month))st.month=monthKeys().includes(today.slice(0,7))?today.slice(0,7):last.slice(0,7)}
// Date list for a picker: today first when it has no report yet, then every saved report, newest first.
function dateOpts(sel){const today=todayStr(),ds=sorted().map(r=>r.date).reverse();if(!ds.includes(today))ds.unshift(today);
  return ds.map(d=>`<option value="${d}" ${d===sel?"selected":""}>${dmy(d)} · ${dayName(d).slice(0,3)}${d===today?" (today)":""}</option>`).join("")}
function noReportCard(date){return `<div class="card"><p><b>No report for ${dayName(date)}, ${dmy(date)} yet.</b> ${date===todayStr()?"Today's":"This day's"} figures appear here once the daily report is filled in or imported.</p>
  <div class="bar" style="margin-top:12px">${date===todayStr()?`<button class="btn pri" onclick="location.hash='entry'">Fill in today's report</button>`:""}<button class="btn" onclick="location.hash='import'">Import reports</button></div></div>`}
function monthKeys(){return [...new Set(sorted().map(r=>r.date.slice(0,7)))]}
function vEmpty(){return `<div class="bar"><h1>No reports on this device yet</h1></div><div class="card"><p>Fill in a daily report, or import the Word reports your dispatchers send you. Everything stays on this device and works without internet.</p>
  <div class="bar" style="margin-top:14px"><button class="btn pri" onclick="location.hash='entry'">New daily entry</button><button class="btn" onclick="location.hash='import'">Import reports</button><button class="btn" data-act="sample">Try it with sample reports</button></div></div>`}
window.addEventListener("hashchange",route);
// When the app is left open or resumed on a new day, views still on the old "today" move to the new today.
let openDay=todayStr();
function rollDay(){const t=todayStr();if(t===openDay)return;const old=openDay;openDay=t;
  if(st.ovDate===old)st.ovDate=t;if(st.date===old)st.date=t;
  if(st.week===weekKey(old))st.week=null;if(st.month===old.slice(0,7))st.month=null;
  if(!st.edit&&RECORDS.length)route(true)}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)rollDay()});
window.addEventListener("focus",rollDay);setInterval(rollDay,60000);
document.addEventListener("click",e=>{const a=e.target.closest("nav.side a[data-r=entry]");if(a&&st.edit){st.edit=null;if(location.hash==="#entry")route()}});
const noteTimers={};document.addEventListener("input",e=>{const el=e.target.closest(".ed");if(!el)return;const k=el.dataset.note;NOTES[k]=el.innerHTML;clearTimeout(noteTimers[k]);noteTimers[k]=setTimeout(()=>api.saveNote(k,NOTES[k]).catch(err=>toast("Could not save your text: "+err.message)),800)});
document.addEventListener("change",e=>{const t=e.target;
  if(t.id==="selDate"){st.date=t.value;route()}
  if(t.id==="selWeek"){st.week=t.value;route()}
  if(t.id==="selMonth"){st.month=t.value;route()}
  if(t.id==="ovDate"){st.ovDate=t.value;route(true)}
  if(["setFleet","setPool","setCompany","setHead","setHeadTitle","setPeak"].includes(t.id)){
    if($("#setPeak")){const pv=$("#setPeak").value.trim();if(pv)S.peak=pv}
    S.fleet=+$("#setFleet").value||S.fleet;S.pool=+$("#setPool").value||S.pool;S.company=$("#setCompany").value||S.company;S.head=$("#setHead").value;S.headTitle=$("#setHeadTitle").value;
    api.saveSettings({...S,routes:ROUTES}).then(()=>{toast("Settings saved");$("#coName").textContent=S.company;route()}).catch(err=>toast("Could not save settings: "+err.message))}
});
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b)return;const a=b.dataset.act,v=b.dataset.v;
  if(a==="open-day"){st.date=v;location.hash="daily";if(location.hash==="#daily")route()}
  if(a==="approve-day"){b.disabled=true;api.approveDay(v).then(()=>{RECORDS.find(r=>r.date===v).status="approved";toast("Daily report for "+dmy(v)+" approved");route()}).catch(err=>{b.disabled=false;toast("Could not approve: "+err.message)})}
  if(a==="approve-week"||a==="approve-month"){b.disabled=true;api.setPeriodStatus(v,"approved").then(()=>{(a==="approve-week"?WEEK_STATUS:MONTH_STATUS)[v]="approved";toast((a==="approve-week"?"Weekly review":"Monthly report")+" approved");route()}).catch(err=>{b.disabled=false;toast("Could not approve: "+err.message)})}
  if(a==="sample"){api.importReports(SAMPLE.map(r=>({...r.data,date:r.report_date,status:r.status,dispatcher:r.dispatcher_name}))).then(()=>reload("Loaded 8 sample reports from October 2026"))}
  if(a==="share")shareWord();
  if(a==="edit-day"){e.preventDefault();st.edit=v;if(location.hash==="#entry")route();else location.hash="entry"}
  if(a==="cancel-edit"){st.edit=null;location.hash="daily"}
  if(a==="backup")saveBackup();
  if(a==="clear"){if(b.dataset.armed){api.clearAll();location.hash="entry";location.reload()}else{b.dataset.armed="1";b.textContent="Tap again to delete every report on this device";setTimeout(()=>{b.dataset.armed="";b.textContent="Delete all data on this device"},5000)}}
  if(a==="del-day"){if(b.dataset.armed){api.deleteReport(v).then(()=>reload("Report for "+dmy(v)+" deleted"))}else{b.dataset.armed="1";b.textContent="Tap again to delete";setTimeout(()=>{b.dataset.armed="";b.textContent="Delete"},4000)}}
  if(a==="ov"){st.ov=v;route(true)}
  if(a==="drill"){st.drill=st.drill===v?null:v;st.sort="total";st.anim=!!st.drill;route(true);const t=document.querySelector(`.tile[data-v="${v}"]`);if(t)t.focus({preventScroll:true})}
  if(a==="dsort"){st.sort=v;route(true)}
  if(a==="open-week"){st.week=v;location.hash="weekly"}
  if(a==="open-month"){st.month=v;location.hash="monthly"}
  if(a==="export")exportWord();
});

/* ---------- Shared bits ---------- */
function letterhead(kind,meta){return `<div class="lh"><img class="lhlogo" src="${LOGO}" alt="MOFAT" width="150" height="47"><div class="co">${esc(S.company)}<small>${esc(S.dept)} Department · Dispatch Unit</small></div><div class="meta">${meta}</div></div>`}
function sign(dateStr,title){return `<div class="sign"><span class="note">Prepared by</span><b>${esc(S.head)}</b><span>${esc(title||S.headTitle)}</span><span>${dateStr}</span></div>`}
function bars(items,{h=200,fmtTick=v=>fmt(v/1000)+"k",label2}={}){
  const W=640,pl=46,pr=10,pt=18,pb=34,max=Math.max(...items.map(i=>i.v))*1.12||1;
  const step=Math.pow(10,Math.floor(Math.log10(max)));const tick=[1,2,2.5,5,10].map(m=>m*step).find(t=>max/t<=5);
  let g="";for(let v=0;v<=max;v+=tick){const y=pt+(h-pt-pb)*(1-v/max);g+=`<line class="grid" x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}"/><text x="${pl-6}" y="${y+4}" text-anchor="end">${fmtTick(v)}</text>`}
  const bw=(W-pl-pr)/items.length;
  items.forEach((it,i)=>{const bh=(h-pt-pb)*(it.v/max),x=pl+i*bw+bw*.18,y=h-pb-bh;
    g+=`<rect class="bar" x="${x}" y="${y}" width="${bw*.64}" height="${bh}" rx="2"/><text class="val" x="${x+bw*.32}" y="${y-5}" text-anchor="middle">${fmt(it.v)}</text><text x="${x+bw*.32}" y="${h-pb+15}" text-anchor="middle">${esc(it.l)}</text>${it.l2?`<text x="${x+bw*.32}" y="${h-pb+28}" text-anchor="middle">${esc(it.l2)}</text>`:""}`});
  return `<div class="tw"><svg class="chart" viewBox="0 0 ${W} ${h}" width="100%" role="img" style="min-width:480px">${g}</svg></div>`;
}
const statusPill=s=>`<span class="pill ${s}">${({approved:"Approved",submitted:"Awaiting approval",draft:"Draft",missing:"Not submitted"})[s]}</span>`;

/* ---------- Overview KPI panel ---------- */
function kpiPanel(recs){
  const last={date:st.ovDate},p=st.ov;
  let days,label;
  const cover=(a,b)=>{const need=+b.slice(-2)-+a.slice(-2)+1;return days.length<need?` (${days.length} of ${need} days reported)`:` (all ${need} days)`};
  if(p==="day"){days=recs.filter(r=>r.date===last.date);label="Daily · "+dayName(last.date)+", "+dmy(last.date)}
  else if(p==="week"){const k=weekKey(last.date),[a,b]=weekRange(k);days=weekAgg(k).days.map(o=>o.r);label="Weekly · Week "+ROMAN[+k.slice(-1)-1]+", "+dmy(a).slice(0,5)+" to "+dmy(b)+cover(a,b)}
  else{const m=last.date.slice(0,7),a=m+"-01",b=m+"-"+String(lastDay(m)).padStart(2,"0");days=recs.filter(r=>r.date.slice(0,7)===m);label="Monthly · "+monthLabel(m)+", "+dmy(a).slice(0,5)+" to "+dmy(b)+cover(a,b)}
  const head=`<div class="kctl"><select id="ovDate" aria-label="Date">${dateOpts(last.date)}</select>
    <div class="seg" role="group" aria-label="Period">${[["day","Daily"],["week","Weekly"],["month","Monthly"]].map(([v,l])=>`<button type="button" data-act="ov" data-v="${v}" class="${p===v?"on":""}">${l}</button>`).join("")}</div></div>`;
  if(!days.length)return `<div class="card kpis"><div class="kh"><h2>Performance · ${esc(label.replace(/ \(.*\)$/,""))}</h2>${head}</div>
    <p style="margin:6px 0 0"><b>No report for ${p==="day"?dayName(last.date)+", "+dmy(last.date):p==="week"?"this week":"this month"} yet.</b> ${p==="day"&&last.date===todayStr()?"Today's figures appear here once the daily report is filled in or imported.":"Pick another date, or switch to Weekly or Monthly."}</p>
    ${p==="day"&&last.date===todayStr()?`<div class="bar" style="margin-top:12px"><button class="btn pri" onclick="location.hash='entry'">Fill in today's report</button></div>`:""}</div>`;
  const X=days.map(derive),M=sum(X.map(x=>x.m)),late=sum(days.map(r=>r.late+r.early));
  const rid=sum(days.map(r=>r.rid)),km=sum(days.map(r=>r.km));
  const punct=M?(M-late)/M*100:null,fa=sum(X.map(x=>x.fa))/X.length,lf=rid/M,kmBus=km/M,lc=LIC.total?(LIC.total-LIC.expired)/LIC.total*100:null;
  const n=days.length,dd=n+" day"+(n===1?"":"s");
  const cngDays=days.filter(r=>r.cng),cng=sum(cngDays.map(r=>r.cng)),cngKm=sum(cngDays.map(r=>r.km));
  const tile=(key,lab,val,sub,cls="")=>`<button type="button" class="tile ${cls}${st.drill===key?" sel":""}" data-act="drill" data-v="${key}" aria-expanded="${st.drill===key}" aria-controls="drill"><i class="chev" aria-hidden="true"></i><small>${lab}</small><b>${val}</b><span>${sub}</span></button>`;
  return `<div class="card kpis"><div class="kh"><h2>Performance · ${esc(label)}</h2>
    ${head}</div>
    <div class="tiles">
      ${tile("rid","Total ridership",fmt(rid),(n===1?"riders, whole day":"riders, "+dd)+" · tap for station ranking","wide")}
      ${tile("km","Total kilometres",fmt(km),"km covered, "+dd)}
      ${tile("cng","CNG consumption",cngDays.length?fmt(cng)+" kg":"—",cngDays.length?fmt(cngKm/cng,2)+" km per kg":"no CNG figures entered")}
      ${tile("punct","Dispatch punctuality",pct(punct),fmt(M-late)+" of "+fmt(M)+" on time")}
      ${tile("fa","Fleet availability",pct(fa),"average of "+S.fleet+" planned buses")}
      ${tile("lf","Average load factor",fmt(lf),"passengers per bus dispatched")}
      ${tile("kmBus","Average km per bus",fmt(kmBus),"km per bus dispatched per day")}
      ${tile("lic","Licence compliance",pct(lc,1),LIC.expired+" expired · "+LIC.soon+" expiring within a month")}
    </div><p class="note" style="margin:0">Tap a figure to open its summary below it. Tap again to close.</p></div>
  ${st.drill?drillCard(st.drill,days,X,label,dd):""}
  <div class="grid2 even">${dispatchCard(days,X,n,dd)}${driverCard(days,X,n,dd)}</div>`;
}
/* ---------- Overview drill-down ---------- */
// The summary opens as a dropdown directly under the row of the tapped figure.
function placeDrill(){const d=document.getElementById("drill"),t=d&&document.querySelector(".tile.sel");if(!t)return;
  const tiles=[...document.querySelectorAll(".kpis .tile")],top=t.offsetTop;let last=t;tiles.forEach(x=>{if(x.offsetTop===top)last=x});
  last.after(d);if(st.anim){d.classList.add("open");st.anim=false}}
function mergeDetail(days,k){const by={};let withD=0,split=true;
  days.forEach(r=>{const s=r.src&&r.src[k];if(!s||!s.detail)return;withD++;if(!s.peakSplit)split=false;
    s.detail.forEach(([g,v,p,o])=>{const e=by[g]||(by[g]={g,v:0,p:0,o:0,n:0});e.v+=v;e.p+=p||0;e.o+=o||0;e.n++})});
  return {list:Object.values(by),withD,split:withD>0&&split}}
// Riders per hour across the chosen days, from ridership files that had a time column.
function hourSection(days){const by={};let n=0;days.forEach(r=>{const h=r.src&&r.src.rid&&r.src.rid.hours;if(!h)return;n++;h.forEach(([hh,v])=>by[hh]=(by[hh]||0)+v)});
  if(!n)return "";const hs=Object.keys(by).map(Number).sort((a,b)=>a-b),T=sum(hs.map(h=>by[h]));
  return `<h3 class="sub">Riders per hour${days.length>1?` · ${n} day${n===1?"":"s"} added together`:""}</h3>${bars(hs.map(h=>({v:Math.round(by[h]),l:String(h).padStart(2,"0")+":00"})),{h:210,fmtTick:v=>v>=1000?fmt(v/1000)+"k":fmt(v)})}
    <div class="tw scrolly"><table class="list"><thead><tr><th>Hour</th><th class="n">Riders</th><th class="n">Share</th></tr></thead><tbody>${hs.map(h=>`<tr><td>${hrLabel(h)}${isPeak(h+.5)?' <span class="pk">peak</span>':""}</td><td class="n">${fmt(by[h])}</td><td class="n">${pct(by[h]/T*100,1)}</td></tr>`).join("")}<tr><td><b>Total</b></td><td class="n"><b>${fmt(T)}</b></td><td class="n">100%</td></tr></tbody></table></div>
    ${n<days.length?`<p class="note">${days.length-n} of ${days.length} days had no time column in the ridership file, so they are left out of the hourly view.</p>`:""}`}
function rankBar(v,max){return `<span class="rbar"><i style="width:${max?Math.max(1,v/max*100):0}%"></i></span>`}
function missingNote(days,withD,what){const n=days.length-withD;return n?`<p class="note" style="margin-top:8px">${n} of ${days.length} day${days.length===1?"":"s"} had no ${what} file uploaded, so ${n===1?"it is":"they are"} left out of this ranking${withD?"":""}.</p>`:""}
function drillCard(k,days,X,label,dd){
  const n=days.length,title={rid:"Ridership by station",km:"Kilometres by bus",cng:"CNG consumption by bus",punct:"Dispatch punctuality",fa:"Fleet availability",lf:"Load factor",kmBus:"Kilometres per bus",lic:"Licence compliance"}[k];
  const head=`<div class="kh"><h2>${title}</h2><button class="btn sm" data-act="drill" data-v="${k}" aria-label="Close summary">Close ▴</button></div>`;
  const wrap=b=>`<div class="card drill" id="drill">${head}${b}</div>`;
  const dayRows=(cols,rowFn,tot)=>`<div class="tw"><table class="list"><thead><tr><th>Day</th>${cols.map(c=>`<th class="n">${c}</th>`).join("")}</tr></thead><tbody>${days.map((r,i)=>`<tr><td>${dayName(r.date).slice(0,3)} ${dmy(r.date).slice(0,5)}</td>${rowFn(r,X[i]).map(v=>`<td class="n">${v}</td>`).join("")}</tr>`).join("")}${tot&&n>1?`<tr><td><b>Total</b></td>${tot.map(v=>`<td class="n"><b>${v}</b></td>`).join("")}</tr>`:""}</tbody></table></div>`;
  if(k==="rid"){
    const {list,withD,split}=mergeDetail(days,"rid");
    if(!withD)return wrap(`<p>No station figures yet for ${esc(label)}. In the daily entry, choose <b>Upload file</b> under Ridership and use a file with a station column and passengers, plus a time column (or Peak and Off-peak columns) for the peak split.</p>`+hourSection(days)+dayRows(["Ridership"],r=>[fmt(r.rid)],[fmt(sum(days.map(r=>r.rid)))]));
    const key=split?{total:"v",peak:"p",off:"o"}[st.sort]||"v":"v";list.sort((a,b)=>b[key]-a[key]);
    const T=sum(list.map(e=>e.v)),TP=sum(list.map(e=>e.p)),TO=sum(list.map(e=>e.o)),max=Math.max(...list.map(e=>e[key]));
    const sortSeg=split?`<div class="seg" role="group" aria-label="Rank by">${[["total","Whole day"],["peak","Peak hours"],["off","Off-peak"]].map(([v,l])=>`<button type="button" data-act="dsort" data-v="${v}" class="${st.sort===v?"on":""}">${l}</button>`).join("")}</div>`:"";
    return wrap(`<div class="facts"><span>Stations <b>${list.length}</b></span><span>Passengers <b>${fmt(T)}</b></span>${split?`<span>Peak <b>${fmt(TP)}</b> (${pct(TP/T*100,1)})</span><span>Off-peak <b>${fmt(TO)}</b> (${pct(TO/T*100,1)})</span>`:""}</div>
      <div class="kh"><p class="note" style="margin:0">Ranked from highest to lowest${split?" by "+({total:"whole-day",peak:"peak-hour",off:"off-peak"})[st.sort]+" passengers. Peak hours: "+esc(S.peak):""}.</p>${sortSeg}</div>
      <div class="tw scrolly"><table class="list rank"><thead><tr><th class="n">#</th><th>Station</th><th></th>${split?'<th class="n">Peak</th><th class="n">Off-peak</th>':""}<th class="n">Whole day</th><th class="n">Share</th></tr></thead><tbody>
      ${list.map((e,i)=>`<tr${i===0?' class="top"':i===list.length-1&&list.length>2?' class="low"':""}><td class="n">${i+1}</td><td>${esc(e.g)}</td><td>${rankBar(e[key],max)}</td>${split?`<td class="n">${fmt(e.p)}</td><td class="n">${fmt(e.o)}</td>`:""}<td class="n">${fmt(e.v)}</td><td class="n">${pct(e.v/T*100,1)}</td></tr>`).join("")}</tbody></table></div>
      ${missingNote(days,withD,"ridership")}
      ${hourSection(days)}
      ${n>1?`<h3 class="sub">Day by day</h3>`+dayRows(split?["Peak","Off-peak","Whole day"]:["Ridership"],r=>{const d=r.src&&r.src.rid&&r.src.rid.peakSplit?r.src.rid.detail:null;return split?[d?fmt(sum(d.map(x=>x[2]))):"—",d?fmt(sum(d.map(x=>x[3]))):"—",fmt(r.rid)]:[fmt(r.rid)]},split?[fmt(TP),fmt(TO),fmt(sum(days.map(r=>r.rid)))]:[fmt(sum(days.map(r=>r.rid)))]):""}`)}
  if(k==="km"||k==="kmBus"||k==="cng"){
    const K=mergeDetail(days,"km"),C=mergeDetail(days,"cng"),isC=k==="cng",main=isC?C:K;
    const typed=isC?days.filter(r=>r.cng):days;
    const daily=isC?dayRows(["CNG (kg)","Kilometres","Km per kg","Morning planned","Afternoon dispatched","Buses counted","Kg per bus","Km per bus"],(r,x)=>[fmt(r.cng,1),fmt(r.km),r.cng?fmt(r.km/r.cng,2):"—",fmt(x.plan),fmt(x.e),fmt(x.cngBuses),fmt(x.cngPerBus,1),fmt(x.kmPerCngBus,1)],[fmt(sum(typed.map(r=>r.cng)),1),fmt(sum(days.map(r=>r.km))),"",fmt(sum(X.map(x=>x.plan))),fmt(sum(X.map(x=>x.e))),fmt(sum(X.map(x=>x.cngBuses))),"",""])
      :dayRows(["Kilometres","Buses dispatched","Km per bus"],(r,x)=>[fmt(r.km),fmt(x.m),fmt(x.kmBus,1)],[fmt(sum(days.map(r=>r.km))),fmt(sum(X.map(x=>x.m))),""]);
    if(!main.withD)return wrap(`<p>No per-bus figures yet for ${esc(label)}. In the daily entry, choose <b>Upload file</b> under ${isC?"CNG":"Kilometres"} and use a file with a bus column and ${isC?"CNG in kg":"kilometres"}.</p>`+daily);
    const kmBy={},cgBy={};K.list.forEach(e=>kmBy[e.g]=e);C.list.forEach(e=>cgBy[e.g]=e);
    const list=main.list.sort((a,b)=>b.v-a.v),max=list[0].v,T=sum(list.map(e=>e.v));
    const avg=T/list.length;
    const extra=isC?'<th class="n">Km</th><th class="n">Km per kg</th>':(C.withD?'<th class="n">CNG (kg)</th><th class="n">Km per kg</th>':"");
    const ex=e=>{if(isC){const m=kmBy[e.g];return `<td class="n">${m?fmt(m.v):"—"}</td><td class="n">${m&&e.v?fmt(m.v/e.v,2):"—"}</td>`}if(!C.withD)return "";const c=cgBy[e.g];return `<td class="n">${c?fmt(c.v,1):"—"}</td><td class="n">${c&&c.v?fmt(e.v/c.v,2):"—"}</td>`};
    const u=isC?" kg":" km";
    return wrap(`<div class="facts"><span>Buses <b>${list.length}</b></span><span>Total <b>${fmt(T,isC?1:0)}${u}</b></span><span>Average per bus <b>${fmt(avg,1)}${u}</b></span>${n>1?`<span>Days <b>${n}</b></span>`:""}</div>
      <p class="note" style="margin:0">${isC?"Buses ranked from highest to lowest CNG used":"Buses ranked from most to fewest kilometres"}${n>1?" over "+dd:""}. The lowest ${isC?"users":"performers"} are at the bottom.</p>
      <div class="tw scrolly"><table class="list rank"><thead><tr><th class="n">#</th><th>Bus</th><th></th><th class="n">${isC?"CNG (kg)":"Km"}</th>${n>1?'<th class="n">Days</th><th class="n">Per day</th>':""}${extra}</tr></thead><tbody>
      ${list.map((e,i)=>`<tr${i===0?' class="top"':i===list.length-1&&list.length>2?' class="low"':""}><td class="n">${i+1}</td><td>${esc(e.g)}</td><td>${rankBar(e.v,max)}</td><td class="n">${fmt(e.v,isC?1:0)}</td>${n>1?`<td class="n">${e.n}</td><td class="n">${fmt(e.v/e.n,1)}</td>`:""}${ex(e)}</tr>`).join("")}</tbody></table></div>
      ${missingNote(days,main.withD,isC?"CNG":"kilometres")}<h3 class="sub">Day by day</h3>${daily}`)}
  if(k==="punct"){const M=sum(X.map(x=>x.m)),L=sum(days.map(r=>r.late)),E=sum(days.map(r=>r.early));
    return wrap(`<div class="facts"><span>Morning dispatch <b>${fmt(M)}</b></span><span>On time <b>${fmt(M-L-E)}</b></span><span>Late <b>${fmt(L)}</b></span><span>Early <b>${fmt(E)}</b></span></div>`+
      dayRows(["Dispatched","On time","Late","Early","Punctuality"],(r,x)=>[fmt(x.m),fmt(x.onTime),fmt(r.late),fmt(r.early),pct(x.punct,1)],[fmt(M),fmt(M-L-E),fmt(L),fmt(E),pct(M?(M-L-E)/M*100:null,1)]))}
  if(k==="fa")return wrap(`<p class="note" style="margin:0">Planned fleet: ${S.fleet} buses.</p>`+dayRows(["Available","Under maintenance","Used","Availability"],(r,x)=>[fmt(r.avail),fmt(x.maint),fmt(r.used),pct(x.fa,1)],[fmt(sum(days.map(r=>r.avail))/n,1)+" avg",fmt(sum(X.map(x=>x.maint))/n,1)+" avg",fmt(sum(days.map(r=>r.used))/n,1)+" avg",pct(sum(X.map(x=>x.fa))/n,1)]));
  if(k==="lf"){const R=sum(days.map(r=>r.rid)),M=sum(X.map(x=>x.m));
    return wrap(`<p class="note" style="margin:0">Load factor is ridership divided by buses dispatched in the morning.</p>`+dayRows(["Ridership","Buses dispatched","Load factor"],(r,x)=>[fmt(r.rid),fmt(x.m),fmt(x.lf)],[fmt(R),fmt(M),fmt(R/M)]))}
  if(k==="lic"){const L=LIC.list||[];
    return wrap(`<div class="facts"><span>Drivers <b>${fmt(LIC.total)}</b></span><span>Expired <b>${fmt(LIC.expired)}</b></span><span>Expiring within a month <b>${fmt(LIC.soon)}</b></span></div><p class="note">Source: ${esc(LIC.source)}</p>`+
      (L.length?`<div class="tw scrolly"><table class="list"><thead><tr><th>Driver</th><th>Licence no.</th><th>Expiry date</th><th>Status</th></tr></thead><tbody>${L.map(d=>`<tr${d.days<0?' class="low"':""}><td>${esc(d.name)}</td><td>${esc(d.no)}</td><td>${d.exp}</td><td>${d.days<0?"Expired "+(-d.days)+" days ago":"Expires in "+d.days+" days"}</td></tr>`).join("")}</tbody></table></div>`:`<p>No expired or soon-to-expire licences. Upload the licence register in the daily entry to check.</p>`))}
  return "";
}
function dispatchCard(days,X,n,dd){
  const rt=ROUTES.map(r=>{const rows=days.map(d=>d.routes.find(x=>x.code===r.code)||{plan:0,m:0,e:0});return {code:r.code,name:r.name,plan:sum(rows.map(x=>x.plan)),m:sum(rows.map(x=>x.m)),e:sum(rows.map(x=>x.e))}});
  const P=sum(rt.map(r=>r.plan)),Mo=sum(rt.map(r=>r.m)),E=sum(rt.map(r=>r.e)),used=sum(days.map(d=>d.used));
  const rate=(a,b)=>b?pct(a/b*100,1):"—";
  const perDay=n>1?`<div class="tw"><table class="list"><thead><tr><th>Day</th><th class="n">Planned</th><th class="n">Morning</th><th class="n">Evening</th><th class="n">Used</th></tr></thead><tbody>${days.map((d,i)=>`<tr><td>${dayName(d.date).slice(0,3)} ${dmy(d.date).slice(0,5)}</td><td class="n">${X[i].plan}</td><td class="n">${X[i].m}</td><td class="n">${X[i].e}</td><td class="n">${d.used}</td></tr>`).join("")}</tbody></table></div>`:"";
  return `<div class="card"><h2>Dispatch summary</h2>
    <div class="facts" style="margin-bottom:10px"><span>Planned <b>${fmt(P)}</b></span><span>Morning <b>${fmt(Mo)}</b> (${rate(Mo,P)})</span><span>Evening <b>${fmt(E)}</b> (${rate(E,P)})</span><span>Buses used <b>${fmt(used)}</b></span></div>
    <div class="tw"><table class="list"><thead><tr><th>Route</th><th class="n">Planned</th><th class="n">Morning</th><th class="n">Evening</th><th class="n">Dispatch rate</th></tr></thead><tbody>
      ${rt.map(r=>`<tr><td>${r.code} ${esc(r.name)}</td><td class="n">${fmt(r.plan)}</td><td class="n">${fmt(r.m)}</td><td class="n">${fmt(r.e)}</td><td class="n">${rate(r.m,r.plan)}</td></tr>`).join("")}
      <tr><td><b>Total</b></td><td class="n"><b>${fmt(P)}</b></td><td class="n"><b>${fmt(Mo)}</b></td><td class="n"><b>${fmt(E)}</b></td><td class="n"><b>${rate(Mo,P)}</b></td></tr></tbody></table></div>
    ${perDay}<p class="note" style="margin-top:8px">Totals over ${dd}. Dispatch rate is morning dispatch against plan.</p></div>`;
}
function driverCard(days,X,n,dd){
  const av=f=>sum(days.map(f))/n,two=a=>a[0]+a[1];
  const cats=[["Operational",sum(X.map(x=>x.att))/n,"var(--good)"],["Day off",av(d=>two(d.d.dayoff)),"var(--brand)"],["Annual leave",av(d=>two(d.d.leave)),"var(--accent)"],["Emergency",av(d=>two(d.d.emergency)),"var(--guess)"],["Sick",av(d=>two(d.d.sick)),"var(--warn)"],["Absent",av(d=>two(d.d.absent)),"var(--bad)"]];
  const tot=sum(cats.map(c=>c[1])),spOn=sum(X.map(x=>x.spOn))/n,spOff=sum(X.map(x=>x.spOff))/n,res=av(d=>two(d.d.reserve)),rel=av(d=>two(d.d.relief));
  const f1=v=>fmt(v,n>1&&v%1?1:0);
  return `<div class="card"><h2>Driver availability</h2>
    <div class="stack" role="img" aria-label="Driver availability split" style="height:16px;margin-bottom:10px">${cats.map(c=>`<i style="width:${c[1]/tot*100}%;background:${c[2]}"></i>`).join("")}</div>
    <div class="tw"><table class="list"><thead><tr><th>Status</th><th class="n">${n>1?"Avg per day":"Drivers"}</th><th class="n">Share</th></tr></thead><tbody>
      ${cats.map(c=>`<tr><td><span class="dot" style="--c:${c[2]}"></span>${c[0]}</td><td class="n">${f1(c[1])}</td><td class="n">${pct(c[1]/tot*100,1)}</td></tr>`).join("")}
      <tr><td><b>Total operation drivers</b></td><td class="n"><b>${f1(tot)}</b></td><td class="n"></td></tr></tbody></table></div>
    <div class="facts" style="margin-top:10px"><span>Reserve <b>${f1(res)}</b></span><span>Relief <b>${f1(rel)}</b></span><span>Special tasks on duty <b>${f1(spOn)}</b>, off <b>${f1(spOff)}</b></span><span>Driver pool <b>${S.pool}</b></span><span>Required, 2 per bus dispatched <b>${f1(sum(X.map(x=>x.need))/n)}</b></span><span>${sum(X.map(x=>x.gap))<0?"Shortage":"Spare"} <b style="color:${sum(X.map(x=>x.gap))<0?"var(--bad)":"inherit"}">${sgn(+f1(sum(X.map(x=>x.gap))/n).replace(/,/g,""))}</b>${n>1?" per day":""}</span></div>
    <p class="note" style="margin-top:8px">${n>1?"Daily averages over "+dd+".":"Morning and evening shifts combined."} Operational counts drivers who attended, including reserve and relief.</p></div>`;
}

/* ---------- Overview ---------- */
function vOverview(){
  const recs=sorted(),upto=todayStr();
  const pending=recs.filter(r=>r.status==="submitted").length;
  const cm=upto.slice(0,7),missing=[];for(let d=1;d<+upto.slice(8);d++){const s=cm+"-"+String(d).padStart(2,"0");if(!recs.find(r=>r.date===s))missing.push(s)}
  // The lists below follow the date chosen above (today when the app opens): that day, its week and its month only.
  const sel=st.ovDate||upto,wkSel=weekKey(sel),mSel=sel.slice(0,7),[wa,wb]=weekRange(wkSel),wNeed=+wb.slice(-2)-+wa.slice(-2)+1;
  const inPer=st.ov==="week"?r=>r.date>=wa&&r.date<=wb:st.ov==="month"?r=>r.date.slice(0,7)===mSel:r=>r.date===sel;
  const perName=st.ov==="week"?weekLabel(wkSel):st.ov==="month"?monthLabel(mSel):dayName(sel)+", "+dmy(sel);
  const shown=recs.filter(inPer),older=recs.filter(r=>r.status==="submitted"&&!inPer(r)).reverse();
  const wDays=recs.filter(r=>r.date>=wa&&r.date<=wb).length,mDays=recs.filter(r=>r.date.slice(0,7)===mSel).length;
  const empty=t=>`<p class="note" style="margin:6px 0 0"><b>${t}</b></p>`;
  const rows=shown.slice().reverse().map(r=>{const y=derive(r);return `<tr><td>${dmy(r.date)}<div class="note">${dayName(r.date)}</div></td><td>${esc(r.dispatcher)}</td><td class="n">${fmt(y.m)}/${fmt(y.plan)}</td><td class="n">${fmt(r.rid)}</td><td>${statusPill(r.status)}</td><td style="text-align:right;white-space:nowrap">${r.status==="submitted"&&isHead()?`<button class="btn sm pri" data-act="approve-day" data-v="${r.date}">Approve</button> `:""}<button class="btn sm" data-act="open-day" data-v="${r.date}">Open</button></td></tr>`}).join("");
  const wk=wDays?`<div class="tw"><table class="list"><thead><tr><th>Week</th><th class="n">Days in</th><th>Status</th><th></th></tr></thead><tbody><tr><td>${weekLabel(wkSel)}</td><td class="n">${wDays}/${wNeed}</td><td>${statusPill(WEEK_STATUS[wkSel]||"draft")}</td><td style="text-align:right"><button class="btn sm" data-act="open-week" data-v="${wkSel}">Open</button></td></tr></tbody></table></div>`
    :empty(`No weekly review for ${weekLabel(wkSel)} yet.`)+`<p class="note">It builds itself once daily reports for this week are in.</p>`;
  const mo=mDays?`<div class="tw"><table class="list"><tbody><tr><td>${monthLabel(mSel)}<div class="note">${mDays} of ${lastDay(mSel)} days reported</div></td><td>${statusPill(MONTH_STATUS[mSel]||"draft")}</td><td style="text-align:right"><button class="btn sm" data-act="open-month" data-v="${mSel}">Open</button></td></tr></tbody></table></div>`
    :empty(`No monthly report for ${monthLabel(mSel)} yet.`)+`<p class="note">It builds itself once daily reports for this month are in.</p>`;
  return `<div class="bar"><h1>Overview</h1><button class="btn" onclick="location.hash='import'">Import reports</button><button class="btn pri" onclick="location.hash='entry'">New daily entry</button></div>
  ${kpiPanel(recs)}
  <div class="grid2">
    <div class="card"><h2>Daily reports from dispatchers${pending?` <span class="pill submitted" style="margin-left:6px">${pending} to approve</span>`:""}</h2><p class="note" style="margin:-4px 0 8px">${esc(perName)}</p>
      ${shown.length?`<div class="tw"><table class="list"><thead><tr><th>Date</th><th>Submitted by</th><th class="n">Dispatched</th><th class="n">Ridership</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        :empty(st.ov==="day"?`No daily report submitted for ${sel===upto?"today":dmy(sel)} yet.`:`No daily reports submitted for ${st.ov==="week"?"this week":"this month"} yet.`)}
      ${older.length?`<p class="note" style="margin-top:10px">${older.length} earlier report${older.length===1?"":"s"} still awaiting approval: ${older.slice(0,5).map(r=>`<a href="#daily" data-act="open-day" data-v="${r.date}">${dmy(r.date)}</a>`).join(", ")}${older.length>5?"…":""}</p>`:""}
      ${missing.length?`<p class="note" style="margin-top:10px"><span class="pill missing">Not submitted</span> ${missing.length} day${missing.length===1?"":"s"} in ${monthLabel(cm)}: ${missing.slice(0,6).map(s=>dmy(s).slice(0,5)).join(", ")}${missing.length>6?"…":""}</p>`:""}</div>
    <div style="display:flex;flex-direction:column;gap:18px;min-width:0">
      <div class="card"><h2>Weekly review</h2>${wk}</div>
      <div class="card"><h2>Monthly report</h2>${mo}</div>
      <div class="card"><h2>Reference settings</h2><div class="fgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <label for="setFleet">Planned fleet (buses)<input id="setFleet" type="number" value="${S.fleet}" ${isAdmin()?"":"disabled"}></label>
        <label for="setPool">Driver pool<input id="setPool" type="number" value="${S.pool}" ${isAdmin()?"":"disabled"}></label>
        <label for="setCompany" style="grid-column:1/-1">Company name<input id="setCompany" type="text" value="${esc(S.company)}" ${isAdmin()?"":"disabled"}></label>
        <label for="setHead">Report signed by<input id="setHead" type="text" value="${esc(S.head)}" ${isAdmin()?"":"disabled"}></label>
        <label for="setHeadTitle">Title<input id="setHeadTitle" type="text" value="${esc(S.headTitle)}" ${isAdmin()?"":"disabled"}></label>
        <label for="setPeak" style="grid-column:1/-1">Peak hours (for station ridership)<input id="setPeak" type="text" value="${esc(S.peak)}" ${isAdmin()?"":"disabled"}></label>
        <p class="note" style="margin-top:10px">Routes: ${ROUTES.map(r=>r.code+" "+r.name).join(", ")}.</p>
        </div>
    </div>
  </div>`;
}

/* ---------- Daily report ---------- */
function vDaily(){
  const r=RECORDS.find(o=>o.date===st.date);
  if(!r)return `<div class="bar"><h1>Daily report</h1><select id="selDate" aria-label="Report date">${dateOpts(st.date)}</select>${statusPill("missing")}</div>${noReportCard(st.date)}`;
  const x=derive(r),d=r.d,sp=r.special;
  const opts=dateOpts(r.date);
  const drow=(lab,a,b,cls="")=>`<tr class="${cls}"><td colspan="3">${lab}</td><td class="n">${fmt(a)}</td><td class="n">${fmt(b)}</td><td class="n">${fmt(a+b)}</td></tr>`;
  const autoConc=`The operational performance for ${longDate(r.date)} shows ${pct(x.dispatchPct,0)} bus dispatch efficiency (${x.m} out of ${x.plan} planned route dispatches across the Mbagala corridors) and an operational fleet reliability of ${pct(x.fa)} (${r.avail} out of ${S.fleet} buses active). The fleet covered ${fmt(r.km)} kilometres while transporting ${fmt(r.rid)} passengers, at ${fmt(x.lf)} passengers per bus and an average daily coverage of ${fmt(x.kmBus)} km per bus.`;
  return `<div class="bar"><h1>Daily report</h1><select id="selDate" aria-label="Report date">${opts}</select>${statusPill(r.status)}
    ${r.status==="submitted"&&isHead()?`<button class="btn pri" data-act="approve-day" data-v="${r.date}">Approve</button>`:""}<button class="btn" data-act="edit-day" data-v="${r.date}">Edit</button><button class="btn" data-act="export">Export to Word</button>${canShareFiles()?'<button class="btn pri" data-act="share">Share</button>':""}<button class="btn sm" data-act="del-day" data-v="${r.date}">Delete</button></div>
  <article class="sheet">
    ${letterhead("daily",`Submitted by ${esc(r.dispatcher)}<br>${dayName(r.date)}, ${dmy(r.date)}`)}
    <h2 class="title">Operational Performance Overview</h2>
    <section><h3><span class="num">1.</span>Summary</h3>
      <p>This report provides an operational performance overview for <b>${longDate(r.date)}</b> covering <b class="v">${r.used}</b> buses dispatched <b class="v">${fmt(r.km)}</b> kilometres, passenger ridership <b class="v">${fmt(r.rid)}</b>, fleet availability of <b class="v">${pct(x.fa)}</b> and <b class="v">${x.onDuty}</b> drivers attended.</p></section>
    <section><h3><span class="num">2.</span>Operational performance overview</h3>
      <h4>I. Passengers' ridership</h4>${srcNote(r,"rid")}
      <div class="tw"><table><thead><tr><th>Day</th><th class="n">Ridership</th></tr></thead><tbody><tr><td>${dmy(r.date)}</td><td class="n"><b>${fmt(r.rid)}</b></td></tr></tbody></table></div>${hourTable(r)}
      <h4>II. Bus dispatch</h4>
      <div class="tw"><table><thead><tr><th>Route name</th><th>Route code</th><th class="n">Planned dispatch</th><th class="n">Dispatched buses (MTF)</th></tr></thead><tbody>
        ${r.routes.map(t=>`<tr><td>${esc(t.name)}</td><td>${t.code}</td><td class="n">${t.plan}</td><td class="n">${t.m}</td></tr>`).join("")}
        <tr class="tot"><td>Total</td><td></td><td class="n">${x.plan}</td><td class="n">${x.m}</td></tr></tbody></table></div>
      <h4>III. Punctuality</h4>
      <div class="tw"><table><thead><tr><th>Morning buses</th><th class="n">On time</th><th class="n">Late</th><th class="n">Early</th><th class="n">Punctuality %</th></tr></thead><tbody><tr><td>${x.m}</td><td class="n">${x.onTime}</td><td class="n">${r.late}</td><td class="n">${r.early}</td><td class="n"><b>${pct(x.punct)}</b></td></tr></tbody></table></div>
      <h4>IV. Operational buses</h4>
      <div class="tw"><table><thead><tr><th>Date</th><th class="n">Operational buses</th><th class="n">Reliability</th><th class="n">Under maintenance</th><th class="n">Percentage reliability</th></tr></thead><tbody><tr><td>${dmy(r.date)}</td><td class="n">${S.fleet}</td><td class="n">${r.avail}</td><td class="n">${x.maint}</td><td class="n"><b>${pct(x.fa)}</b></td></tr></tbody></table></div>
      <h4>V. Kilometres</h4>${srcNote(r,"km")}${srcNote(r,"cng")}${r.cng?`<p class="srcnote">CNG per bus: ${fmt(x.cngPerBus,1)} kg and ${fmt(x.kmPerCngBus,1)} km, counting ${x.plan} buses planned for the morning plus ${x.e} buses dispatched in the afternoon (${x.cngBuses}).</p>`:""}
      <div class="tw"><table><thead><tr><th>Date</th><th class="n">Kilometres</th>${r.cng?'<th class="n">CNG (kg)</th><th class="n">Km per kg</th>':""}</tr></thead><tbody><tr><td>${dmy(r.date)}</td><td class="n"><b>${fmt(r.km)}</b></td>${r.cng?`<td class="n">${fmt(r.cng)}</td><td class="n">${fmt(x.cngRatio,2)}</td>`:""}</tr></tbody></table></div>
      <p>Passengers travelled per kilometre: <b class="v">${fmt(x.paxKm,1)}</b>, with a load factor of <b class="v">${fmt(x.lf)}</b> passengers per bus. The average was <b class="v">${fmt(x.kmDriver)}</b> km per driver and <b class="v">${fmt(x.kmBus)}</b> km per bus, and <b class="v">${r.used}</b> buses were used throughout the day.</p>
      <h4>VI. Safety performance (HSE)</h4>
      <div class="tw"><table><thead><tr><th>Incident category</th><th>Severity</th><th>Bus number</th><th>Driver</th><th>Location / details</th><th>Remarks</th></tr></thead><tbody>
        ${r.incidents.length?r.incidents.map(i=>`<tr><td>${esc(i.category)}</td><td>${esc(i.severity)}</td><td>${esc(i.bus)}</td><td>${esc(i.driver)}</td><td>${esc(i.location)}</td><td>${esc(i.detail)}</td></tr>`).join(""):`<tr><td colspan="6" class="note">No incidents recorded.</td></tr>`}</tbody></table></div>
      <h4>VII. Drivers' offences</h4>
      <div class="tw"><table><thead><tr><th>Offence category</th><th>Driver</th><th>Bus number</th><th>Location / time</th><th>Action taken</th></tr></thead><tbody>
        ${(r.offences||[]).length?r.offences.map(i=>`<tr><td>${esc(i.category)}</td><td>${esc(i.driver)}</td><td>${esc(i.bus)}</td><td>${esc(i.location)}</td><td>${esc(i.action)}</td></tr>`).join(""):`<tr><td colspan="5" class="note">No driver offences recorded.</td></tr>`}</tbody></table></div>
      <h4>VIII. Driver availability</h4>
      <div class="tw"><table><thead><tr><th>Route name</th><th>Route no</th><th class="n">Dispatch plan</th><th class="n">Morning dispatch</th><th class="n">Evening dispatch</th><th class="n">Total</th></tr></thead><tbody>
        ${r.routes.map(t=>`<tr><td>${esc(t.name)}</td><td>${t.code}</td><td class="n">${t.plan}</td><td class="n">${t.m}</td><td class="n">${t.e}</td><td class="n">${t.m+t.e}</td></tr>`).join("")}
        <tr class="tot"><td colspan="2">Total drivers on duty</td><td class="n">${x.plan}</td><td class="n">${x.m}</td><td class="n">${x.e}</td><td class="n">${x.shifts}</td></tr>
        ${drow("Reserve drivers",d.reserve[0],d.reserve[1])}${drow("Relief drivers",d.relief[0],d.relief[1])}
        <tr class="tot"><td colspan="3">Total drivers attended</td><td class="n">${x.attM}</td><td class="n">${x.attE}</td><td class="n">${x.att}</td></tr>
        <tr><td colspan="3">Drivers required (a pair per bus dispatched)</td><td class="n">${x.m}</td><td class="n">${x.m}</td><td class="n">${x.need}</td></tr>
        <tr class="${x.gap<0?"short":""}"><td colspan="3">${x.gap<0?"Driver shortage":"Spare drivers"} (attended minus required)</td><td class="n">${sgn(x.gapM)}</td><td class="n">${sgn(x.gapE)}</td><td class="n"><b>${sgn(x.gap)}</b></td></tr>
        ${drow("Drivers day off",d.dayoff[0],d.dayoff[1])}${drow("Sick",d.sick[0],d.sick[1])}${drow("Emergency",d.emergency[0],d.emergency[1])}${drow("Annual leave",d.leave[0],d.leave[1])}${drow("Absent",d.absent[0],d.absent[1])}
        <tr class="tot"><td colspan="3">Total unavailable drivers</td><td class="n">${x.unM}</td><td class="n">${x.unE}</td><td class="n">${x.un}</td></tr>
        <tr class="tot"><td colspan="3">Total operation drivers</td><td class="n">${x.opM}</td><td class="n">${x.opE}</td><td class="n">${x.op}</td></tr>
        <tr class="sub"><td colspan="3">Women / Men</td><td class="n">${r.women}</td><td class="n">${r.men}</td><td></td></tr></tbody></table></div>
      <h4>Special task drivers' attendance</h4>
      <div class="tw"><table><thead><tr><th>Category</th><th class="n">On duty</th><th class="n">Off duty</th><th class="n">Total</th></tr></thead><tbody>
        ${[["Shunting",sp.shunting],["CNG",sp.cng],["FOO supporter",sp.foo]].map(([l,v])=>`<tr><td>${l}</td><td class="n">${v[0]}</td><td class="n">${v[1]}</td><td class="n">${v[0]+v[1]}</td></tr>`).join("")}
        <tr class="tot"><td>Total</td><td class="n">${x.spOn}</td><td class="n">${x.spOff}</td><td class="n">${x.spOn+x.spOff}</td></tr>
        <tr class="sub"><td>Women ${sp.women} · Men ${sp.men}</td><td colspan="3">Sick ${sp.sick} · Emergency ${sp.emergency} · Annual leave ${sp.leave} · Absent ${sp.absent}</td></tr></tbody></table></div>
      <div class="facts"><span>Total drivers on duties: <b>${x.onDuty}</b></span><span>Total drivers off duties: <b>${x.offDuty}</b></span><span>Total drivers: <b>${x.totalDrivers}</b></span><span>Variation vs pool of ${S.pool}: <b style="color:${x.variation?"var(--bad)":"inherit"}">${x.variation}</b></span></div>
      <h4>IX. Operational challenges</h4>
      <div class="tw"><table><thead><tr><th>Category</th><th>Specific location(s)</th><th>Operational challenge</th><th>Recommended action</th></tr></thead><tbody>
        ${r.challenges.map(c=>`<tr><td><b>${esc(c.category)}</b></td><td>${esc(c.location)}</td><td>${esc(c.challenge)}</td><td>${esc(c.action)}</td></tr>`).join("")||`<tr><td colspan="4" class="note">No challenges recorded.</td></tr>`}</tbody></table></div>
    </section>
    <section><h3><span class="num">3.</span>Plan for the following day</h3><ol class="plain" style="padding-left:20px">${r.plan.map(p=>`<li>${esc(p)}</li>`).join("")}</ol></section>
    <section><h3><span class="num">4.</span>Conclusion</h3>${note("d-"+r.date+"-conclusion",autoConc,"p")}<span class="edhint">Drafted from the figures above. Click the text to edit it.</span></section>
    ${sign(longDate(r.date).toUpperCase(),"Head of Dispatch Officers")}
  </article>`;
}

/* ---------- Weekly review ---------- */
function vWeekly(){
  const k=weekKeys().includes(st.week)?st.week:weekKeys().slice(-1)[0],t=weekAgg(k),prev=prevWeek(k);
  const opts=weekKeys().map(w=>`<option value="${w}" ${w===k?"selected":""}>${weekLabel(w)}</option>`).join("");
  const wn=ROMAN[+k.slice(-1)-1],mon=MONTHS[+k.slice(5,7)-1];
  const delta=(cur,p,unit="")=>{if(p==null)return "No previous week to compare.";const dlt=cur-p;return `<span class="delta ${dlt>=0?"up":"down"}">${dlt>=0?"Up":"Down"} ${fmt(Math.abs(dlt))}${unit}</span> compared to last week.`};
  const st2=WEEK_STATUS[k]||"draft";
  const autoSum=`The primary objective of the week was to maintain high-frequency service delivery and ridership. Total ridership was <b>${fmt(t.rid)}</b> and total distance covered was <b>${fmt(t.km)}</b> km, through flexible dispatch averaging <b>${t.wdBuses}</b> buses on weekdays${t.sat?`, <b>${t.sat.x.m}</b> on Saturday`:""}${t.sun?` and <b>${t.sun.x.m}</b> on Sunday`:""}. ${prev?"Ridership "+(t.rid>=prev.rid?"increased":"decreased")+" by "+fmt(Math.abs(t.rid-prev.rid))+" compared to last week.":""} ${NOTES["w-"+k+"-summary-extra"]||""}`;
  const days=t.days;
  return `<div class="bar"><h1>Weekly dispatch review</h1><select id="selWeek" aria-label="Week">${opts}</select>${statusPill(st2)}
   ${st2!=="approved"&&isHead()?`<button class="btn pri" data-act="approve-week" data-v="${k}">Approve</button>`:""}<button class="btn" data-act="export">Export to Word</button></div>
  ${days.length<7?`<div class="flag"><b>Partial week.</b> Only ${days.length} daily report${days.length===1?"":"s"} so far for this week, so totals cover those days only.</div>`:""}
  <article class="sheet">
    ${letterhead("weekly",`Department: ${esc(S.dept)}<br>Dates: ${dmy(t.a)} to ${dmy(t.b)}`)}
    <h2 class="title">Weekly Dispatch Review · Week ${wn} ${mon}</h2>
    <section><h3>Operations summary</h3>${note("w-"+k+"-summary",autoSum,"p")}<span class="edhint">Drafted from the daily reports. Click to edit.</span></section>
    <section><h3><span class="num">1.</span>Dispatch report</h3>
      <p>Between ${dmy(t.a)} and ${dmy(t.b)} the team dispatched <b>${fmt(t.m)}</b> of <b>${fmt(t.planned)}</b> planned buses (<b>${pct(t.dispatchPct)}</b>), with a <b>${pct(t.punct)}</b> on-time rate for morning dispatch.</p>
      <div class="tw"><table><thead><tr><th>Day</th><th>Date</th><th class="n">Planned dispatch</th><th class="n">Morning dispatch</th><th class="n">Evening dispatch</th><th class="n">Average per day</th></tr></thead><tbody>
        ${days.map(o=>`<tr><td><a href="#daily" data-act="open-day" data-v="${o.r.date}">${dayName(o.r.date)}</a></td><td>${dmy(o.r.date)}</td><td class="n">${o.x.plan}</td><td class="n">${o.x.m}</td><td class="n">${o.x.e}</td><td class="n">${fmt((o.x.m+o.x.e)/2,1)}</td></tr>`).join("")}
        <tr class="tot"><td colspan="2">Total</td><td class="n">${t.planned}</td><td class="n">${t.m}</td><td class="n">${t.e}</td><td class="n">${fmt(t.avg,1)}</td></tr></tbody></table></div></section>
    <section><h3><span class="num">2.</span>Weekly punctuality</h3>
      <div class="stack" role="img" aria-label="Punctuality split"><i style="width:${t.onTime/t.m*100}%;background:var(--good)"></i><i style="width:${t.late/t.m*100}%;background:var(--bad)"></i><i style="width:${t.early/t.m*100}%;background:var(--accent)"></i></div>
      <div class="legend"><span style="--c:var(--good)">On time ${fmt(t.onTime)} (${pct(t.punct)})</span><span style="--c:var(--bad)">Late ${t.late} (${pct(t.late/t.m*100)})</span><span style="--c:var(--accent)">Early ${t.early} (${pct(t.early/t.m*100)})</span></div>
      <p class="note">Out of ${fmt(t.m)} morning buses dispatched over the ${days.length}-day period.</p></section>
    <section><h3><span class="num">3.</span>Loading capacity vs fuel consumption</h3>
      ${bars(days.map(o=>({v:o.r.rid,l:dayName(o.r.date).slice(0,3),l2:o.r.used+" buses"})))}
      <div class="tw"><table><thead><tr><th>Day</th><th>Date</th><th class="n">Kms</th><th class="n">Used buses</th><th class="n">CNG</th><th class="n">Ratio</th><th class="n">Ridership</th><th class="n">Load factor</th><th class="n">Riders/km</th></tr></thead><tbody>
        ${days.map(o=>`<tr><td>${dayName(o.r.date)}</td><td>${dmy(o.r.date)}</td><td class="n">${fmt(o.r.km)}</td><td class="n">${o.r.used}</td><td class="n">${fmt(o.r.cng)}</td><td class="n">${fmt(o.x.cngRatio,2)}</td><td class="n">${fmt(o.r.rid)}</td><td class="n">${fmt(o.x.lf)}</td><td class="n">${fmt(o.x.paxKm,1)}</td></tr>`).join("")}
        <tr class="tot"><td colspan="2">Total / average</td><td class="n">${fmt(t.km)}</td><td class="n">${fmt(t.usedAvg)}</td><td class="n">${fmt(t.cng)}</td><td class="n">${t.cng?fmt(t.km/t.cng,2):"—"}</td><td class="n">${fmt(t.rid)}</td><td class="n">${fmt(t.lf)}</td><td class="n">${fmt(t.paxKm,1)}</td></tr></tbody></table></div>
      <h4>Key performance indicators</h4>
      <div class="tw"><table><thead><tr><th>Metric</th><th class="n">Value</th><th>Status</th></tr></thead><tbody>
        <tr><td><b>Total ridership</b></td><td class="n">${fmt(t.rid)}</td><td>${delta(t.rid,prev&&prev.rid," passengers")}</td></tr>
        <tr><td><b>Total distance covered</b></td><td class="n">${fmt(t.km)}</td><td>${delta(t.km,prev&&prev.km," km")}</td></tr>
        <tr><td><b>Loading capacity</b></td><td class="n">${fmt(t.lf)}</td><td>${delta(t.lf,prev&&prev.lf," per bus")}</td></tr>
        <tr><td><b>Fleet availability</b></td><td class="n">${pct(t.fa)}</td><td>${t.fa>=88?"Excellent.":t.fa>=85?"Good.":"Below target."}</td></tr>
        <tr><td><b>Ridership efficiency</b></td><td class="n">${fmt(t.paxKm,1)}</td><td>${t.paxKm>=6?"On target.":"Optimization needed."}</td></tr>
        <tr><td><b>Dispatch punctuality</b></td><td class="n">${pct(t.punct)}</td><td>${t.punct>=99?"Target met.":"Below target."}</td></tr></tbody></table></div></section>
    <section><h3><span class="num">4.</span>Vehicle availability and reliability</h3>
      <div class="tw"><table><thead><tr><th>Date</th><th class="n">Planned</th><th class="n">Reliability (actual)</th><th class="n">Dispatch</th><th class="n">Bus used</th><th class="n">Percentage reliability %</th></tr></thead><tbody>
        ${days.map(o=>`<tr><td>${dmy(o.r.date)}</td><td class="n">${S.fleet}</td><td class="n">${o.r.avail}</td><td class="n">${o.x.m}</td><td class="n">${o.r.used}</td><td class="n">${fmt(o.x.fa,2)}</td></tr>`).join("")}
        <tr class="tot"><td>Average</td><td class="n"></td><td class="n">${fmt(t.availAvg)}</td><td class="n"></td><td class="n">${fmt(t.usedAvg)}</td><td class="n">${fmt(t.fa,2)}</td></tr></tbody></table></div>
      <div class="facts"><span>Total planned fleet: <b>${S.fleet}</b></span><span>Non-operational: <b>${fmt(S.fleet-t.availAvg)}</b> (avg)</span><span>Current availability: <b>${pct(t.fa)}</b></span></div></section>
    <section><h3><span class="num">5.</span>Incidents and accidents report</h3>
      <div class="facts"><span>Total incidents: <b>${t.incidents.length}</b></span><span>Minor: <b>${t.minor}</b></span><span>Major: <b>${t.major}</b></span></div>
      <div class="tw"><table><thead><tr><th>Date</th><th>Responsible driver</th><th>Place</th><th>Nature of incident</th><th>Bus number</th><th>Detail</th></tr></thead><tbody>
        ${t.incidents.map(i=>`<tr><td>${dmy(i.date)}</td><td>${esc(i.driver)}</td><td>${esc(i.location)}</td><td>${esc(i.category)}</td><td>${esc(i.bus)}</td><td>${esc(i.detail)}</td></tr>`).join("")||`<tr><td colspan="6" class="note">No incidents recorded.</td></tr>`}</tbody></table></div></section>
    <section><h3><span class="num">5b.</span>Drivers' offences</h3>
      <div class="facts"><span>Total offences: <b>${t.offences.length}</b></span>${[...new Set(t.offences.map(o=>o.category))].map(c=>`<span>${esc(c)}: <b>${t.offences.filter(o=>o.category===c).length}</b></span>`).join("")}</div>
      <div class="tw"><table><thead><tr><th>Date</th><th>Offence category</th><th>Driver</th><th>Bus number</th><th>Location / time</th><th>Action taken</th></tr></thead><tbody>
        ${t.offences.map(i=>`<tr><td>${dmy(i.date)}</td><td>${esc(i.category)}</td><td>${esc(i.driver)}</td><td>${esc(i.bus)}</td><td>${esc(i.location)}</td><td>${esc(i.action)}</td></tr>`).join("")||`<tr><td colspan="6" class="note">No driver offences recorded.</td></tr>`}</tbody></table></div></section>
    <section><h3><span class="num">6.</span>Weekly drivers' summary</h3>
      <div class="tw"><table><thead><tr><th>Date</th><th>Day</th><th class="n">Operational drivers</th><th class="n">Day off</th><th class="n">Emergency / leave</th><th class="n">Sick</th><th class="n">Absent</th><th class="n">Total</th></tr></thead><tbody>
        ${days.map(o=>{const d=o.r.d;return `<tr><td>${dmy(o.r.date)}</td><td>${dayName(o.r.date)}</td><td class="n">${o.x.att}</td><td class="n">${d.dayoff[0]+d.dayoff[1]}</td><td class="n">${d.emergency[0]+d.emergency[1]}/${d.leave[0]+d.leave[1]}</td><td class="n">${d.sick[0]+d.sick[1]}</td><td class="n">${d.absent[0]+d.absent[1]}</td><td class="n">${o.x.op}</td></tr>`}).join("")}</tbody></table></div></section>
    <section><h3><span class="num">7.</span>Driver license compliance</h3>
      <div class="tw"><table><thead><tr><th>Status category</th><th class="n">Count</th><th>Operational impact</th></tr></thead><tbody>
        <tr><td>Expired</td><td class="n">${LIC.expired}</td><td>${LIC.expired?"Drivers must not be dispatched until renewed.":"No driver has an expired license."}</td></tr>
        <tr><td>Less than 1 month</td><td class="n">${LIC.soon}</td><td>Drivers in transitional period.</td></tr>
        <tr class="tot"><td>Compliance</td><td class="n">${pct((LIC.total-LIC.expired)/LIC.total*100,1)}</td><td>${LIC.total-LIC.expired} of ${LIC.total} drivers hold a valid licence.</td></tr></tbody></table></div>
      ${LIC.list&&LIC.list.length?`<div class="tw"><table><thead><tr><th>Driver</th><th>Licence no.</th><th>Expiry</th><th class="n">Days left</th></tr></thead><tbody>${LIC.list.map(d=>`<tr><td>${esc(d.name)}</td><td>${esc(d.no)}</td><td>${esc(d.exp)}</td><td class="n">${d.days}</td></tr>`).join("")}</tbody></table></div>`:""}
      <p class="note">From the licence register uploaded on ${esc(LIC.source)}.</p></section>
    <section><h3><span class="num">8.</span>Achievements, challenges and recommendations</h3>
      <h4>Achievements</h4>
      <ul class="plain"><li>Buses dispatched on time: ${pct(t.punct)} punctuality.</li><li>Average fleet availability of ${pct(t.fa)}.</li></ul>
      ${note("w-"+k+"-achievements","<li>Add achievements here.</li>","ul")}
      <h4>Weekly operational challenges and solutions</h4>
      <div class="tw"><table><thead><tr><th>Category</th><th>Operation challenge</th><th>Affected locations</th><th>Recommended solution</th></tr></thead><tbody>
        ${t.challenges.map(c=>`<tr><td><b>${esc(c.category)}</b></td><td>${esc(c.challenge)}</td><td>${esc(c.locs.join(", "))}</td><td>${esc(c.action)}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Merged from the daily reports: one row per category, with every location reported that week.</p></section>
    <section><h3><span class="num">9.</span>Plan for the following week</h3>${note("w-"+k+"-plan","<li>Add next week's plan here.</li>","ul")}</section>
    <section><h3>Conclusion</h3>${note("w-"+k+"-conclusion",`The operations from ${dmy(t.a)} to ${dmy(t.b)} achieved ${pct(t.dispatchPct)} dispatch against plan and ${pct(t.punct)} dispatch punctuality, supporting a total weekly ridership of ${fmt(t.rid)} passengers across ${fmt(t.km)} kilometres.`,"p")}</section>
    ${sign(dmy(new Date(D(t.b).getTime()+864e5).toISOString().slice(0,10)))}
  </article>`;
}

/* ---------- Monthly report ---------- */
function vMonthly(){
  const m=st.month,W=monthWeeks(m),ml=monthLabel(m),sep=false;
  const T={rid:sum(W.map(w=>w.rid)),km:sum(W.map(w=>w.km)),planned:sum(W.map(w=>w.planned)),m:sum(W.map(w=>w.m)),e:sum(W.map(w=>w.e)),disp:sum(W.map(w=>w.dispatched))};
  T.lf=T.rid/T.disp;T.paxKm=T.rid/T.km;T.fa=sum(W.map(w=>w.fa))/W.length;T.punct=sum(W.map(w=>w.punct*w.m))/T.m;T.inc=[0,1,2].map(i=>sum(W.map(w=>w.inc[i])));
  const st2=MONTH_STATUS[m]||"draft";
  const col=(f,d=0)=>W.map(w=>`<td class="n">${f(w)}</td>`).join("");
  const nm=MONTHS[(+m.slice(5,7))%12];
  return `<div class="bar"><h1>Monthly report</h1><select id="selMonth" aria-label="Month">${monthKeys().map(k=>`<option value="${k}" ${k===m?"selected":""}>${monthLabel(k)}</option>`).join("")}</select>${statusPill(st2)}
    ${st2!=="approved"&&isHead()?`<button class="btn pri" data-act="approve-month" data-v="${m}">Approve</button>`:""}<button class="btn" data-act="export">Export to Word</button></div>
  ${sep?`<div class="flag"><b>Week figures typed in from your September report.</b> In the built app they would be calculated from daily reports, as October is. Totals here are recalculated, so a few differ from the Word file (for example total dispatched buses, ${fmt(T.disp)} here and 1,818 in the document).</div>`:(W.some(w=>w.partial)?`<div class="flag"><b>Built from ${W.reduce((a,w)=>a+w.days,0)} daily reports.</b> Weeks marked partial are missing some days.</div>`:"")}
  <article class="sheet">
    ${letterhead("monthly",`Monthly Report<br>${dmy(m+"-01")} to ${dmy(m+"-"+lastDay(m))}`)}
    <h2 class="title">Monthly Report · ${ml}</h2>
    <section><h3><span class="num">1.</span>Performance summary</h3>
      ${note("m-"+m+"-summary",`This consolidated report covers the operational status, service frequency, dispatch reliability, driver deployment, fleet availability and safety performance for <b>${esc(S.company)}</b> across <b>${ml}</b>. The team achieved a <b>${pct(T.punct)}</b> dispatch punctuality rate.`,"p")}
      <div class="tw"><table><thead><tr><th>KPI metric</th>${W.map(w=>`<th class="n">${w.label}<br><span style="font-weight:400;text-transform:none">${w.range}${w.partial?" · partial":""}</span></th>`).join("")}<th class="n">Monthly total / avg</th></tr></thead><tbody>
        <tr><td>Total passengers (ridership)</td>${col(w=>fmt(w.rid))}<td class="n"><b>${fmt(T.rid)}</b></td></tr>
        <tr><td>Total distance covered (km)</td>${col(w=>fmt(w.km))}<td class="n"><b>${fmt(T.km)}</b></td></tr>
        <tr><td>Total dispatched buses</td>${col(w=>fmt(w.dispatched))}<td class="n"><b>${fmt(T.disp)}</b></td></tr>
        <tr><td>Average load factor (pax/bus)</td>${col(w=>fmt(w.rid/w.dispatched))}<td class="n"><b>${fmt(T.lf)}</b></td></tr>
        <tr><td>Ridership efficiency (pax/km)</td>${col(w=>fmt(w.rid/w.km,1))}<td class="n"><b>${fmt(T.paxKm,1)}</b></td></tr>
        <tr><td>Fleet availability rate</td>${col(w=>pct(w.fa))}<td class="n"><b>${pct(T.fa)}</b></td></tr>
        <tr><td>Dispatch punctuality rate</td>${col(w=>pct(w.punct))}<td class="n"><b>${pct(T.punct)}</b></td></tr></tbody></table></div>
      ${bars(W.map(w=>({v:w.rid,l:w.label,l2:w.range})))}</section>
    <section><h3><span class="num">2.</span>Monthly operational status &amp; dispatch analysis</h3>
      <h4>Weekly dispatch performance breakdown</h4>
      <div class="tw"><table><thead><tr><th>Week period</th><th class="n">Planned dispatch</th><th class="n">Morning shift total</th><th class="n">Evening shift total</th><th class="n">Total dispatched</th><th class="n">Dispatch compliance rate</th></tr></thead><tbody>
        ${W.map(w=>`<tr><td>${w.label} (${w.range})</td><td class="n">${fmt(w.planned)}</td><td class="n">${fmt(w.m)}</td><td class="n">${fmt(w.e)}</td><td class="n">${fmt(w.dispatched)}</td><td class="n">${pct(w.dispatched/w.planned*100)}</td></tr>`).join("")}
        <tr class="tot"><td>Monthly totals</td><td class="n">${fmt(T.planned)}</td><td class="n">${fmt(T.m)}</td><td class="n">${fmt(T.e)}</td><td class="n">${fmt(T.disp)}</td><td class="n">${pct(T.disp/T.planned*100)}</td></tr></tbody></table></div>
      <p><b>Dispatch insight:</b></p>${note("m-"+m+"-dispatch","Add the dispatch insight for the month.","p")}</section>
    <section><h3><span class="num">3.</span>Drivers' management, availability &amp; compliance</h3>
      <div class="tw"><table><thead><tr><th>Period</th><th class="n">Avg. operational drivers</th><th class="n">Avg. scheduled days off</th><th class="n">Avg. leave / emergency</th><th class="n">Avg. sick leave</th><th class="n">Avg. absent</th><th class="n">Total driver pool</th></tr></thead><tbody>
        ${W.map(w=>`<tr><td>${w.label}</td>${w.drv.map(v=>`<td class="n">${fmt(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${note("m-"+m+"-drivers","Add notes on driver pool, training and license compliance.","p")}</section>
    <section><h3><span class="num">4.</span>Safety, incidents &amp; safety register</h3>
      <div class="tw"><table><thead><tr><th>Period</th><th class="n">Total incidents</th><th class="n">Minor</th><th class="n">Major</th><th>Main root cause</th></tr></thead><tbody>
        ${W.map(w=>`<tr><td>${w.label}</td><td class="n">${w.inc[0]}</td><td class="n">${w.inc[1]}</td><td class="n">${w.inc[2]}</td><td>${esc(w.cause)}</td></tr>`).join("")}
        <tr class="tot"><td>Month</td><td class="n">${T.inc[0]}</td><td class="n">${T.inc[1]}</td><td class="n">${T.inc[2]}</td><td></td></tr></tbody></table></div>
      ${note("m-"+m+"-safety",`A total of ${T.inc[0]} incidents were recorded in ${ml}.`,"p")}</section>
    <section><h3><span class="num">5.</span>Operational challenges &amp; corrective actions log</h3>
      <div class="tw"><table><thead><tr><th>Challenge category</th><th>Recurring / major challenges</th><th>Actionable solutions</th></tr></thead><tbody>
        ${Object.entries(CATS).filter(([c,v])=>v[0]&&c!=="Safety & Fleet Incidents (HSE)").map(([c,v])=>`<tr><td><b>${esc(c)}</b></td><td>${esc(v[0])}</td><td>${esc(v[1])}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">In the built app this table merges the weekly challenge tables for the month.</p></section>
    <section><h3><span class="num">6.</span>Action plan for ${nm} ${nm==="January"?+m.slice(0,4)+1:m.slice(0,4)}</h3>${note("m-"+m+"-plan","<li>Add next month's goals here.</li>","ul")}</section>
    <section><h3><span class="num">7.</span>Conclusion</h3>${note("m-"+m+"-conclusion",`During ${ml} the team transported ${fmt(T.rid)} passengers across ${fmt(T.km)} kilometres with ${pct(T.punct)} dispatch punctuality.`,"p")}</section>
    ${sign(dmy(new Date().toISOString().slice(0,10)),S.headTitle)}
  </article>`;
}

/* ---------- Dispatcher entry form ---------- */
function vEntry(){
  const ed=st.edit&&RECORDS.find(r=>r.date===st.edit);if(!ed)st.edit=null;
  const base=ed?JSON.parse(JSON.stringify(ed)):entryBase();
  const nd=ed?ed.date:todayStr(),src=ed&&ed.src||{};
  const n=(id,v,lab)=>`<label for="${id}">${lab}<input id="${id}" type="number" min="0" value="${v}"></label>`;
  const pair=(k,lab)=>`<tr><td>${lab}</td><td><input id="d-${k}-0" type="number" min="0" value="${base.d[k][0]}" aria-label="${lab} morning"></td><td><input id="d-${k}-1" type="number" min="0" value="${base.d[k][1]}" aria-label="${lab} evening"></td></tr>`;
  return `<div class="bar"><h1>${ed?"Edit daily report · "+dmy(ed.date):"New daily entry"}</h1>${ed?`<button type="button" class="btn" data-act="cancel-edit">Cancel</button>`:""}<span class="note">${ed?"Change any figure or upload a new file, then save. The saved report is replaced.":base.fromDate?"Planned dispatch and the plan are copied from "+dmy(base.fromDate)+". Check every figure.":""}</span></div>
  <form class="form" id="entryForm" novalidate>
    <div class="fsec">
      <div class="card"><h2>Day and dispatcher</h2><div class="fgrid">
        <label for="f-date">Report date<input id="f-date" type="date" value="${nd}" ${ed?"readonly":""}></label>
        <label for="f-disp">Your name<input id="f-disp" type="text" value="${esc(ed?ed.dispatcher:ME.full_name)}" placeholder="Name shown on the report" autocomplete="name"></label></div></div>
      <div class="card"><h2>Ridership, distance and fuel</h2>
        <p class="note" style="margin:-4px 0 12px">Type a total, or switch to <b>Upload file</b> and attach the day's export (Excel or CSV). The app adds it up and breaks it down for the report.</p>
        <div class="ups">${up("rid","Ridership",base.rid,src.rid)}${up("km","Kilometres",base.km,src.km)}${up("cng","CNG consumed (kg)",ed&&ed.cng?ed.cng:"",src.cng)}</div></div>
      <div class="card"><h2>Fleet</h2><div class="fgrid">${n("f-avail",base.avail,"Buses available (reliability)")}${n("f-used",base.used,"Buses used")}</div></div>
      <div class="card"><h2>Licence compliance</h2>
        <div class="up" data-k="lic"><div class="uphead"><span>Driver licence register</span>${seg("lic","file")}</div>
          <div class="fgrid uptype" hidden>${n("l-total",LIC.total,"Drivers")}${n("l-exp",LIC.expired,"Expired")}${n("l-soon",LIC.soon,"Expiring within 1 month")}</div>
          <div class="upfile"><div class="upbtns"><input type="file" id="u-lic" accept=".csv,.xlsx,.xls" aria-label="Licence register file"></div>
          <p class="note">Columns needed: driver name and licence expiry date. Licence number is optional.</p></div>
          <div class="upres" id="res-lic">${licSummary()}</div></div></div>
      <div class="card"><h2>Bus dispatch by route</h2><div class="tw"><table class="mt"><thead><tr><th>Route</th><th class="n">Planned</th><th class="n">Morning</th><th class="n">Evening</th></tr></thead><tbody>
        ${base.routes.map((r,i)=>`<tr><td>${r.code} ${esc(r.name)}</td><td><input id="r${i}-p" type="number" min="0" value="${r.plan}" aria-label="${r.code} planned"></td><td><input id="r${i}-m" type="number" min="0" value="${r.m}" aria-label="${r.code} morning"></td><td><input id="r${i}-e" type="number" min="0" value="${r.e}" aria-label="${r.code} evening"></td></tr>`).join("")}</tbody></table></div>
        <div class="fgrid" style="margin-top:12px">${n("f-late",ed?ed.late:0,"Late morning buses")}${n("f-early",ed?ed.early:0,"Early morning buses")}</div></div>
      <div class="card"><h2>Driver availability</h2><div class="tw"><table class="mt"><thead><tr><th></th><th class="n">Morning</th><th class="n">Evening</th></tr></thead><tbody>
        ${pair("reserve","Reserve drivers")}${pair("relief","Relief drivers")}${pair("dayoff","Day off")}${pair("sick","Sick")}${pair("emergency","Emergency")}${pair("leave","Annual leave")}${pair("absent","Absent")}</tbody></table></div>
        <div class="fgrid" style="margin-top:12px">${n("f-women",base.women,"Women drivers")}${n("f-men",base.men,"Men drivers")}</div>
        <h2 style="margin-top:16px">Special task drivers</h2>
        <div class="tw"><table class="mt"><thead><tr><th></th><th class="n">On duty</th><th class="n">Off duty</th></tr></thead><tbody>
        ${[["shunting","Shunting"],["cng","CNG"],["foo","FOO supporter"]].map(([k,l])=>`<tr><td>${l}</td><td><input id="s-${k}-0" type="number" min="0" value="${base.special[k][0]}" aria-label="${l} on duty"></td><td><input id="s-${k}-1" type="number" min="0" value="${base.special[k][1]}" aria-label="${l} off duty"></td></tr>`).join("")}</tbody></table></div>
        <div class="fgrid" style="margin-top:12px">${n("s-women",base.special.women,"Women")}${n("s-men",base.special.men,"Men")}${n("s-sick",base.special.sick,"Sick")}${n("s-emergency",base.special.emergency,"Emergency")}${n("s-leave",base.special.leave,"Annual leave")}${n("s-absent",base.special.absent,"Absent")}</div></div>
      <div class="card"><h2>Drivers' offences</h2><div class="tw"><table class="mt"><thead><tr><th>Offence category</th><th>Driver</th><th>Bus no.</th><th>Location / time</th><th>Action taken</th><th></th></tr></thead><tbody id="offRows"></tbody></table></div>
        <button type="button" class="btn sm" id="addOff" style="margin-top:10px">Add offence</button></div>
      <div class="card"><h2>Safety incidents (HSE)</h2><div class="tw"><table class="mt"><thead><tr><th>Category</th><th>Severity</th><th>Bus no.</th><th>Driver</th><th>Location</th><th>Remarks</th><th></th></tr></thead><tbody id="incRows"></tbody></table></div>
        <button type="button" class="btn sm" id="addInc" style="margin-top:10px">Add incident</button></div>
      <div class="card"><h2>Operational challenges</h2><div class="tw"><table class="mt"><thead><tr><th>Category</th><th>Location(s) and times</th><th></th></tr></thead><tbody id="chRows"></tbody></table></div>
        <button type="button" class="btn sm" id="addCh" style="margin-top:10px">Add challenge</button>
        <p class="note" style="margin-top:8px">The challenge text and recommended action fill in from the category; the Head of Dispatch can change them.</p></div>
      <div class="card"><h2>Plan for the following day</h2><textarea id="f-plan" rows="4" aria-label="Plan, one item per line">${esc(base.plan.join("\n"))}</textarea></div>
    </div>
    <aside class="card calc" aria-live="polite"><h2>Calculated for you</h2><div id="calc"></div>
      <button class="btn pri" type="submit" style="margin-top:14px">${ed?"Save changes":"Save daily report"}</button>
      <p class="uperr" id="saveMsg" role="alert" hidden></p>
      <p class="note" style="margin-top:8px">Saves on this device. Then export it to Word and send it to the Head of Dispatch.</p></aside>
  </form>`;
}
function initEntry(){
  const catOpts=v=>Object.keys(CATS).map(c=>`<option ${c===v?"selected":""}>${esc(c)}</option>`).join("");
  const addInc=(i={category:"",severity:"Minor",bus:"",driver:"",location:"",detail:""})=>{const tr=document.createElement("tr");
    tr.innerHTML=`<td><input type="text" value="${esc(i.category)}" aria-label="Category" placeholder="e.g. Puncture"></td><td><select aria-label="Severity"><option ${i.severity==="Minor"?"selected":""}>Minor</option><option ${i.severity==="Major"?"selected":""}>Major</option></select></td><td><input type="text" value="${esc(i.bus)}" aria-label="Bus number" placeholder="T000 ABC"></td><td><input type="text" value="${esc(i.driver)}" aria-label="Driver"></td><td><input type="text" value="${esc(i.location)}" aria-label="Location"></td><td><input type="text" value="${esc(i.detail)}" aria-label="Remarks"></td><td><button type="button" class="rowdel" aria-label="Remove">×</button></td>`;$("#incRows").appendChild(tr)};
  const addCh=(c={category:"System Outages",location:""})=>{const tr=document.createElement("tr");
    tr.innerHTML=`<td><select aria-label="Category">${catOpts(c.category)}</select></td><td><input type="text" value="${esc(c.location)}" aria-label="Locations" placeholder="e.g. Kamata 17:48"></td><td><button type="button" class="rowdel" aria-label="Remove">×</button></td>`;$("#chRows").appendChild(tr)};
  const addOff=(o={category:OFFENCES[0],driver:"",bus:"",location:"",action:ACTIONS[0]})=>{const tr=document.createElement("tr");
    tr.innerHTML=`<td><select class="offcat" aria-label="Offence category">${OFFENCES.map(c=>`<option ${c===o.category?"selected":""}>${esc(c)}</option>`).join("")}</select><input type="text" class="offdesc" aria-label="Describe the offence" placeholder="Describe the offence" ${o.category==="Other"?"":"hidden"} style="margin-top:6px;width:100%"></td><td><input type="text" value="${esc(o.driver)}" aria-label="Driver"></td><td><input type="text" value="${esc(o.bus)}" aria-label="Bus number" placeholder="T000 ABC"></td><td><input type="text" value="${esc(o.location)}" aria-label="Location and time" placeholder="e.g. Kivukoni 08:25"></td><td><select class="actcat" aria-label="Action taken">${ACTIONS.map(c=>`<option ${c===o.action?"selected":""}>${esc(c)}</option>`).join("")}</select><input type="text" class="actdesc" aria-label="Describe the action taken" placeholder="Describe the action taken" ${o.action==="Other"?"":"hidden"} style="margin-top:6px;width:100%"></td><td><button type="button" class="rowdel" aria-label="Remove">×</button></td>`;$("#offRows").appendChild(tr)};
  $("#addOff").onclick=()=>addOff();
  $("#offRows").addEventListener("change",e=>{if(e.target.classList.contains("offcat")||e.target.classList.contains("actcat")){const d=e.target.parentElement.querySelector(".offdesc,.actdesc");d.hidden=e.target.value!=="Other";if(!d.hidden)d.focus()}});
  $("#addInc").onclick=()=>addInc();$("#addCh").onclick=()=>addCh();
  UPSRC={};RAW={};
  const ed=st.edit&&RECORDS.find(r=>r.date===st.edit);
  if(ed){UPSRC=JSON.parse(JSON.stringify(ed.src||{}));
    (ed.offences||[]).forEach(o=>{const oc=/^Other: /.test(o.category),oa=/^Other: /.test(o.action);addOff({...o,category:oc?"Other":o.category,action:oa?"Other":o.action});const tr=$("#offRows").lastElementChild;
      if(oc)tr.querySelector(".offdesc").value=o.category.slice(7).replace("(no description)","");if(oa)tr.querySelector(".actdesc").value=o.action.slice(7).replace("(no description)","")});
    (ed.incidents||[]).forEach(i=>addInc(i));(ed.challenges||[]).forEach(c=>addCh(c));}
  $("#f-date").addEventListener("change",e=>{const rd=RAW.rid&&UPSRC.rid;if(rd&&rd.dates&&rd.dates.some(d=>d[0]===e.target.value))applyUpload("rid",RAW.rid.rows,RAW.rid.name,e.target.value);
    if(st.edit)return;const ex=RECORDS.find(r=>r.date===e.target.value);
    $("#dateWarn")&&$("#dateWarn").remove();if(ex)e.target.insertAdjacentHTML("afterend",`<p class="uperr" id="dateWarn">A report for this date is already saved. Saving will replace it. <a href="#entry" data-act="edit-day" data-v="${ex.date}">Edit that report instead</a></p>`)});
  $("#entryForm").addEventListener("click",e=>{
    const rb=e.target.closest("[data-rv]");
    if(rb){st.rv=rb.dataset.rv;const s=UPSRC.rid,box=rb.closest(".ridbreak");if(s&&box)box.outerHTML=ridBreak(s,st.rv,!!RAW.rid);return}
    const sb=e.target.closest(".seg button[data-mode]");
    if(sb){const box=sb.closest(".up"),k=box.dataset.k,mode=sb.dataset.mode;
      box.querySelectorAll(".seg button").forEach(b=>b.classList.toggle("on",b===sb));
      box.querySelector(".upfile").hidden=mode!=="file";
      if(k==="lic"){box.querySelector(".uptype").hidden=mode==="file"}
      else{const inp=$("#f-"+k);inp.readOnly=mode==="file";if(mode!=="file"){delete UPSRC[k];if(k==="rid")delete RAW.rid;$("#res-"+k).innerHTML=""}}
      calc();return}
  });
  $("#entryForm").addEventListener("change",e=>{const t=e.target;
    if(t.id==="ridDate"&&RAW.rid){applyUpload("rid",RAW.rid.rows,RAW.rid.name,t.value);return}
    if(t.type!=="file"||!t.files[0])return;const k=t.id.slice(2),file=t.files[0];
    if(!window.XLSX){toast("The spreadsheet reader did not load. Check your connection and try again.");return}
    const fr=new FileReader();fr.onload=()=>{try{const wb=XLSX.read(new Uint8Array(fr.result),{type:"array",cellDates:true});const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,blankrows:false});applyUpload(k,rows,file.name)}catch(err){$("#res-"+k).innerHTML=`<p class="uperr">Could not read ${esc(file.name)}. Save it as .xlsx or .csv and try again.</p>`}};fr.readAsArrayBuffer(file);t.value=""});
  $("#entryForm").addEventListener("click",e=>{if(e.target.classList.contains("rowdel")){e.target.closest("tr").remove();calc()}});
  const f=$("#entryForm");f.addEventListener("input",calc);
  const sm=$("#saveMsg"),toast=m=>{window.__t(m);if(sm){sm.textContent=m;sm.hidden=!/^(Choose|Add|Enter|Could)/.test(m)}};
  f.addEventListener("submit",e=>{e.preventDefault();if(sm)sm.hidden=true;
    const r=read();if(!r.date){toast("Choose a report date first.");return}
    if(r.offences.some(o=>o.missingDesc)){toast("Add a description wherever Other is chosen before submitting.");const d=[...document.querySelectorAll(".offdesc,.actdesc")].find(i=>!i.hidden&&!i.value.trim());d&&d.focus();return}
    if(!r.rid||!r.km||!r.routes.some(t=>t.m)){toast("Enter ridership, kilometres and the morning dispatch before submitting.");return}
    const ex=RECORDS.find(o=>o.date===r.date);
    const nm=$("#f-disp").value.trim();if(!nm){toast("Enter your name so it appears on the report.");$("#f-disp").focus();return}
    r.dispatcher=nm;if(!st.edit){ME.full_name=nm;api.setMyName(nm)}
    r.offences.forEach(o=>delete o.missingDesc);
    const btn=f.querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Saving…";
    api.submitReport(r,ME,ex&&ex.status==="approved"?"approved":"submitted").then(saved=>{
      const i=RECORDS.findIndex(o=>o.date===saved.date);if(i>=0)RECORDS[i]=saved;else RECORDS.push(saved);
      st.edit=null;st.date=saved.date;st.week=weekKey(saved.date);toast("Saved. Use Export to Word or Share to send it.");location.hash="daily"})
    .catch(err=>{btn.disabled=false;btn.textContent="Save daily report";toast("Could not save: "+err.message)})});
  calc();
}
function read(){
  const v=id=>+(document.getElementById(id)?.value||0);
  const pr=k=>[v("d-"+k+"-0"),v("d-"+k+"-1")];
  const r={date:$("#f-date").value,status:"submitted",dispatcher:ME.full_name||ME.email,rid:v("f-rid"),km:v("f-km"),avail:v("f-avail"),used:v("f-used"),cng:v("f-cng")||null,late:v("f-late"),early:v("f-early"),
    routes:ROUTES.map((rt,i)=>({code:rt.code,name:rt.name,plan:v("r"+i+"-p"),m:v("r"+i+"-m"),e:v("r"+i+"-e")})),
    d:{reserve:pr("reserve"),relief:pr("relief"),dayoff:pr("dayoff"),sick:pr("sick"),emergency:pr("emergency"),leave:pr("leave"),absent:pr("absent")},
    women:v("f-women"),men:v("f-men"),special:{shunting:[v("s-shunting-0"),v("s-shunting-1")],cng:[v("s-cng-0"),v("s-cng-1")],foo:[v("s-foo-0"),v("s-foo-1")],women:v("s-women"),men:v("s-men"),sick:v("s-sick"),emergency:v("s-emergency"),leave:v("s-leave"),absent:v("s-absent")},
    plan:$("#f-plan").value.split("\n").map(s=>s.trim()).filter(Boolean),src:JSON.parse(JSON.stringify(UPSRC))};
  r.offences=[...document.querySelectorAll("#offRows tr")].map(tr=>{const q=tr.querySelectorAll("td>input:not(.offdesc):not(.actdesc)"),cat=tr.querySelector(".offcat").value,desc=tr.querySelector(".offdesc").value.trim(),act=tr.querySelector(".actcat").value,adesc=tr.querySelector(".actdesc").value.trim();return {category:cat==="Other"?"Other: "+(desc||"(no description)"):cat,action:act==="Other"?"Other: "+(adesc||"(no description)"):act,missingDesc:(cat==="Other"&&!desc)||(act==="Other"&&!adesc),driver:q[0].value,bus:q[1].value,location:q[2].value}}).filter(o=>o.driver);
  r.incidents=[...document.querySelectorAll("#incRows tr")].map(tr=>{const q=tr.querySelectorAll("input,select");return {category:q[0].value,severity:q[1].value,bus:q[2].value,driver:q[3].value,location:q[4].value,detail:q[5].value}}).filter(i=>i.category);
  r.challenges=[...document.querySelectorAll("#chRows tr")].map(tr=>{const q=tr.querySelectorAll("input,select");return ch(q[0].value,q[1].value)}).filter(c=>c.location);
  return r;
}
function calc(){
  const r=read();if(!r.km||!r.routes.some(t=>t.m)){$("#calc").innerHTML='<p class="note">Enter kilometres and dispatch to see the figures.</p>';return}
  const x=derive(r);const row=(l,v,bad)=>`<div class="row ${bad?"bad":""}"><span>${l}</span><b>${v}</b></div>`;
  $("#calc").innerHTML=row("Dispatched / planned",x.m+" / "+x.plan,x.m<x.plan)+row("Dispatch rate",pct(x.dispatchPct,1),x.dispatchPct<100)+row("Punctuality",pct(x.punct))+row("Fleet availability",pct(x.fa))+row("Under maintenance",x.maint)+row("Passengers per km",fmt(x.paxKm,1))+row("Load factor",fmt(x.lf))+row("Km per bus",fmt(x.kmBus))+row("Km per driver",fmt(x.kmDriver))+row("Drivers attended",x.att)+row("Drivers required (2 per bus)",x.need)+row(x.gap<0?"Driver shortage":"Spare drivers",sgn(x.gap),x.gap<0)+row("Drivers unavailable",x.un)+row("Total drivers",x.totalDrivers)+row("Variation vs pool",x.variation,x.variation!==0);
}

/* ---------- Word export ---------- */
function buildWord(){
  const sheet=document.querySelector(".sheet");if(!sheet){toast("Open a daily, weekly or monthly report to export it.");return}
  const c=sheet.cloneNode(true);
  c.querySelectorAll(".chart,.tw:has(.chart),.stack,.edhint,.guess,.legend").forEach(n=>n.remove());
  c.querySelectorAll("[contenteditable]").forEach(n=>n.removeAttribute("contenteditable"));
  c.querySelectorAll("a").forEach(n=>n.replaceWith(document.createTextNode(n.textContent)));
  const view=location.hash.slice(1);
  const name=view==="daily"?"Daily Report "+dmy(st.date).replace(/\//g,"-"):view==="weekly"?"Weekly Dispatch Review "+weekRange(st.week).map(x=>dmy(x).replace(/\//g,"-")).join(" to "):"Monthly Report "+monthLabel(st.month);
  const css=`body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000}h2{font-size:15pt;text-align:center;text-transform:uppercase}h3{font-size:12pt;text-transform:uppercase;margin:14pt 0 6pt}h4{font-size:11pt;text-transform:uppercase;color:#be0b12;margin:10pt 0 4pt}table{border-collapse:collapse;width:100%;margin:4pt 0}th,td{border:1px solid #777;padding:3pt 5pt;font-size:10pt;vertical-align:top}th{background:#fbe5e6;text-transform:uppercase;font-size:9pt}td.n,th.n{text-align:right}tr.tot td{font-weight:bold;background:#eef2f1}.lh{border-bottom:2pt solid #be0b12;padding-bottom:6pt}.lhlogo{width:150pt}.co{font-size:14pt;font-weight:bold;color:#be0b12;text-transform:uppercase}.co small{display:block;font-size:9pt;color:#555;text-transform:none;font-weight:normal}.meta{font-size:9pt;color:#555}.facts span{margin-right:14pt}.note,.srcnote{font-size:9pt;color:#555}.sign b{text-transform:uppercase}`;
  const rec=view==="daily"?RECORDS.find(o=>o.date===st.date):null;
  const embed=rec?`<!--DRA-DATA:${btoa(unescape(encodeURIComponent(JSON.stringify({app:"dispatch-report-app",v:1,report:rec,notes:{["d-"+rec.date+"-conclusion"]:NOTES["d-"+rec.date+"-conclusion"]}}))))}:DRA-DATA-->`:"";
  const html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(name)}</title><style>${css}</style></head><body>${c.innerHTML}${embed}</body></html>`;
  return {blob:window.htmlDocx.asBlob(`<!DOCTYPE html>${html}`,{orientation:"portrait",margins:{top:1000,bottom:1000,left:1100,right:1100}}),file:name+".docx"};
}
function exportWord(){const w=buildWord();if(!w)return;downloadBlob(w.blob,w.file);toast("Saved "+w.file+" to your downloads")}
function downloadBlob(blob,file){const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=file;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
function canShareFiles(){try{return !!(navigator.canShare&&navigator.canShare({files:[new File(["x"],"x.docx",{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"})]}))}catch(e){return false}}
function shareWord(){const w=buildWord();if(!w)return;const f=new File([w.blob],w.file,{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  navigator.share({files:[f],title:w.file}).catch(e=>{if(e&&e.name!=="AbortError"){downloadBlob(w.blob,w.file);toast("Sharing isn't available here, so the file was saved to your downloads instead.")}})}
function saveBackup(){downloadBlob(new Blob([api.backup()],{type:"application/json"}),"Dispatch Reports backup "+todayStr()+".json");toast("Backup saved to your downloads")}


/* ---------- Sign-in, people and start-up ---------- */
let ME=null;
const isHead=()=>!!ME&&(ME.role==="head"||ME.role==="admin");
const isAdmin=()=>!!ME&&ME.role==="admin";
function todayStr(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function entryBase(){
  const last=sorted().slice(-1)[0];
  const blank={routes:ROUTES.map(r=>({code:r.code,name:r.name,plan:"",m:"",e:""})),d:{reserve:["",""],relief:["",""],dayoff:["",""],sick:["",""],emergency:["",""],leave:["",""],absent:["",""]},
    rid:"",km:"",avail:"",used:"",women:"",men:"",plan:DEFAULT_PLAN.slice(),special:{shunting:["",""],cng:["",""],foo:["",""],women:"",men:"",sick:"",emergency:"",leave:"",absent:""}};
  if(!last)return blank;
  blank.fromDate=last.date;blank.plan=last.plan.slice();
  blank.routes=ROUTES.map(r=>{const p=last.routes.find(x=>x.code===r.code);return {code:r.code,name:r.name,plan:p?p.plan:"",m:"",e:""}});
  blank.women=last.women;blank.men=last.men;
  return blank;
}
async function boot(){
  $("#view").innerHTML='<p class="note">Loading…</p>';
  try{
    ME=await api.me();
    {const all=await api.loadAll();RECORDS=all.records;Object.assign(NOTES,all.notes);Object.assign(WEEK_STATUS,all.weekStatus);Object.assign(MONTH_STATUS,all.monthStatus);
      if(all.licence)LIC=all.licence;if(all.settings){const {routes,...rest}=all.settings;Object.assign(S,rest);if(routes&&routes.length)ROUTES=routes}}
  }catch(err){$("#view").innerHTML=`<div class="card"><h2>Could not open the saved reports</h2><p>${esc(err.message)}</p></div>`;return}
  $("#coName").textContent=S.company;
  $("#brandLogo").src=LOGO;$("#navMark").src=MARK;$("#favicon").href=MARK;
  if(!storageOK)document.querySelector("main").insertAdjacentHTML("afterbegin",`<div class="warnbar" role="alert"><b>Reports can't be kept here.</b> This window blocks saving, which happens when the file is opened inside a preview or a private window. You can still fill in and export a report, but it is lost when you close this. To keep reports, download the file and open it in Chrome, Edge or Safari.</div>`);
  route();
}

/* ---------- Install on the home screen (when served from a website) ---------- */
let installEvt=null;
if(location.protocol.startsWith("http")&&"serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvt=e;const b=$("#installBtn");if(b)b.hidden=false});
window.addEventListener("appinstalled",()=>{installEvt=null;const b=$("#installBtn");if(b)b.hidden=true;toast("Installed. Open Dispatch from your home screen.")});
document.addEventListener("click",e=>{if(e.target.id!=="installBtn"||!installEvt)return;installEvt.prompt();installEvt.userChoice.finally(()=>{installEvt=null;e.target.hidden=true})});
const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone;
function installHelp(){if(standalone())return "";
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  if(!location.protocol.startsWith("http"))return `<div class="card"><h2>Put the app on your home screen</h2><p class="note">This copy was opened as a file, so it can't be installed. Open the app's web address in Chrome or Safari to install it.</p></div>`;
  return `<div class="card"><h2>Put the app on your home screen</h2><p class="note">${ios?"In Safari, tap the Share button, then <b>Add to Home Screen</b>.":"Tap <b>Install app</b> in the menu, or open the browser menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>."} After that it opens like any other app and works without internet.</p></div>`}

/* ---------- Import reports, backup ---------- */
function reload(msg){api.loadAll().then(all=>{RECORDS=all.records;for(const k in NOTES)delete NOTES[k];Object.assign(NOTES,all.notes);if(msg)toast(msg);route()})}
function vImport(){return `<div class="bar"><h1>Import reports</h1></div>
  <div class="card"><h2>Add reports from your dispatchers</h2>
    <p>Choose the Word files (.docx) exported from this app. You can pick many at once. Each one adds that day's report to this device.</p>
    <label class="drop" id="dropZone" for="impFiles"><b>Choose files</b> or drop them here<input id="impFiles" type="file" multiple accept=".docx,.json" hidden></label>
    <div id="impResult" class="upres" style="margin-top:12px"></div>
    <p class="note" style="margin-top:10px">Only Word files exported from this app can be imported. If someone opens the file in Word and saves it again, ask them to export it again instead.</p></div>
  ${installHelp()}<div class="card"><h2>Data on this device</h2>
    <p class="note" style="margin-bottom:12px">${RECORDS.length} daily report${RECORDS.length===1?"":"s"} are saved in this browser. Save a backup now and then, especially before clearing the browser or changing phones.</p>
    <div class="bar"><button class="btn" data-act="backup">Save a backup</button><label class="btn" for="restoreFile">Restore a backup<input id="restoreFile" type="file" accept=".json" hidden></label><button class="btn" data-act="clear">Delete all data on this device</button></div></div>`}
function readDocxReport(buf){
  const z=XLSX.CFB.read(new Uint8Array(buf),{type:"array"});
  const i=z.FullPaths.findIndex(p=>/afchunk\.mht$/i.test(p));if(i<0)return null;
  let t=new TextDecoder().decode(z.FileIndex[i].content).replace(/=\r?\n/g,"").replace(/=3D/g,"=");
  const m=t.match(/DRA-DATA:([A-Za-z0-9+\/=]+):DRA-DATA/);if(!m)return null;
  const j=JSON.parse(decodeURIComponent(escape(atob(m[1]))));return j&&j.app==="dispatch-report-app"?j:null}
async function importFiles(files){
  const out=[],bad=[],notes={};
  for(const f of files){try{
    if(/\.json$/i.test(f.name)){const j=JSON.parse(await f.text());if(j.app==="dispatch-report-app"&&j.data){bad.push(f.name+" is a backup. Use Restore a backup for it.")}else bad.push(f.name+" is not a report file.");continue}
    const j=readDocxReport(await f.arrayBuffer());
    if(!j){bad.push(f.name+" has no report data. It may be a weekly or monthly report, or it was re-saved in Word.");continue}
    out.push(j.report);Object.assign(notes,j.notes||{});
  }catch(e){bad.push(f.name+" could not be read.")}}
  let res={added:0,replaced:0};
  if(out.length){res=await api.importReports(out);for(const k in notes)if(notes[k])await api.saveNote(k,notes[k])}
  const box=$("#impResult");
  if(box)box.innerHTML=(out.length?`<div><b>${out.length}</b> report${out.length===1?"":"s"} imported (${res.added} new, ${res.replaced} replaced): ${out.map(r=>dmy(r.date)).join(", ")}</div>`:"")+bad.map(b=>`<p class="uperr">${esc(b)}</p>`).join("");
  if(out.length)api.loadAll().then(all=>{RECORDS=all.records;Object.assign(NOTES,all.notes);toast(out.length+" report"+(out.length===1?"":"s")+" imported")});
}
document.addEventListener("change",e=>{const t=e.target;
  if(t.id==="impFiles"&&t.files.length){importFiles([...t.files]);t.value=""}
  if(t.id==="restoreFile"&&t.files[0]){t.files[0].text().then(x=>{api.restore(x);location.hash="overview";location.reload()}).catch(err=>toast("Could not restore: "+err.message));t.value=""}});
document.addEventListener("dragover",e=>{if(e.target.closest&&e.target.closest("#dropZone")){e.preventDefault();e.target.closest("#dropZone").classList.add("over")}});
document.addEventListener("dragleave",e=>{const z=e.target.closest&&e.target.closest("#dropZone");if(z)z.classList.remove("over")});
document.addEventListener("drop",e=>{const z=e.target.closest&&e.target.closest("#dropZone");if(!z)return;e.preventDefault();z.classList.remove("over");importFiles([...e.dataTransfer.files])});

boot();
