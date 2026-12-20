(() => {
"use strict";
const $ = id => document.getElementById(id);
let points = [], track = null, lastRows = [], lastSummary = "", selected = null, sourceName = "";
const R = 6371000;

function haversine(a,b){
 const rad=x=>x*Math.PI/180, p1=rad(a.lat),p2=rad(b.lat),dp=rad(b.lat-a.lat),dl=rad(b.lon-a.lon);
 const x=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
 return 2*R*Math.asin(Math.min(1,Math.sqrt(x)));
}
function parseGPX(text){
 const doc=new DOMParser().parseFromString(text,"application/xml");
 if(doc.querySelector("parsererror")) throw Error("The file is not valid GPX/XML.");
 const nodes=[...doc.getElementsByTagNameNS("*","trkpt")];
 const raw=[];
 for(const n of nodes){
  const lat=Number(n.getAttribute("lat")),lon=Number(n.getAttribute("lon"));
  const ts=n.getElementsByTagNameNS("*","time")[0]?.textContent?.trim();
  const epoch=Date.parse(ts||"");
  if(Number.isFinite(lat)&&Number.isFinite(lon)&&Number.isFinite(epoch)) raw.push({epoch,lat,lon});
 }
 raw.sort((a,b)=>a.epoch-b.epoch);
 const clean=raw.filter((p,i)=>i===0||p.epoch>raw[i-1].epoch);
 if(clean.length<2) throw Error("This GPX has fewer than two timestamped trackpoints.");
 const t0=clean[0].epoch; let dist=0;
 const pts=[{t:0,d:0,lat:clean[0].lat,lon:clean[0].lon}];
 for(let i=1;i<clean.length;i++){
  const a=clean[i-1],b=clean[i],dt=(b.epoch-a.epoch)/1000;
  let step=haversine(a,b);
  // Filter impossible running GPS jumps; retain elapsed time.
  if(dt<=0||step/dt>12) step=0;
  dist+=step; pts.push({t:(b.epoch-t0)/1000,d:dist,lat:b.lat,lon:b.lon});
 }
 return pts;
}
class Track{
 constructor(pts){this.p=pts;this.maxD=pts.at(-1).d;this.maxT=pts.at(-1).t;}
 interp(x,key,other){
  const p=this.p, max=key==="d"?this.maxD:this.maxT;
  if(x<0||x>max) return null;
  let lo=0,hi=p.length-1;
  while(lo<hi){const m=(lo+hi)>>1;if(p[m][key]<x)lo=m+1;else hi=m;}
  if(lo===0)return p[0][other];
  const a=p[lo-1],b=p[lo],span=b[key]-a[key];
  if(span<=0)return b[other];
  return a[other]+(x-a[key])/span*(b[other]-a[other]);
 }
 timeAtDistance(d){return this.interp(d,"d","t")}
 distanceAtTime(t){return this.interp(t,"t","d")}
 segment(kind,startD,endD){
  const st=this.timeAtDistance(startD),en=this.timeAtDistance(endD);
  if(st===null||en===null||en<=st)return null;
  return makeSeg(kind,startD,endD,st,en);
 }
}
function makeSeg(kind,startD,endD,startT,endT){
 const dist=endD-startD,dur=endT-startT;
 return {kind,startD,endD,startT,endT,dist,dur,pace:dur/dist*1000,speed:dist/dur*3.6};
}
function fmtTime(sec){sec=Math.max(0,Math.round(sec));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;return h?`${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`:`${m}:${String(s).padStart(2,"0")}`;}
function fmtPace(sec){if(!Number.isFinite(sec))return "—";const n=Math.round(sec);return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`;}
function num(id){const v=Number($(id).value);if(!Number.isFinite(v))throw Error("Please check all numeric settings.");return v;}
function makeCandidates(){
 const count=num("count"),len=num("length"),rec=num("recovery"),tol=num("tolerance");
 if(!$("start").value.trim())throw Error("Please enter the approximate first start in minutes or km.");
 const startValue=num("start"),startUnit=$("startUnit").value;
 const window=num("window")*60,step=num("resolution");
 if(count<1||count>20||!Number.isInteger(count)||len<50||rec<0||tol<0||step<1||window<0||startValue<0)throw Error("Please enter valid workout settings.");
 const expectedD=startUnit==="km"?startValue*1000:track.distanceAtTime(startValue*60);
 const approx=startUnit==="km"?track.timeAtDistance(expectedD):startValue*60;
 if(expectedD===null||approx===null)throw Error(startUnit==="km"?"Approximate start distance is outside this activity.":"Approximate start time is outside this activity.");
 const starts=[];
 for(let t=Math.max(0,approx-window);t<=Math.min(track.maxT,approx+window)+.001;t+=2){
  const d=track.distanceAtTime(t);if(d!==null&&d+len<=track.maxD)starts.push(d);
 }
 const minRec=Math.max(0,rec-tol),maxRec=rec+tol,recLengths=[];
 for(let d=minRec;d<=maxRec+.001;d+=step)recLengths.push(d);
 // Always include the stated target, even when the search step does not land on it.
 if(rec>=minRec&&rec<=maxRec)recLengths.push(rec);
 if(!recLengths.length||recLengths.at(-1)<maxRec-.1)recLengths.push(maxRec);
 const uniqueRecLengths=[...new Set(recLengths.map(d=>Math.round(d*1000)/1000))].sort((a,b)=>a-b);
 return {count,len,rec,approx,window,starts,recLengths:uniqueRecLengths,minRec,maxRec,expectedD,startValue,startUnit};
}
function search(cfg){
 const beamWidth=320;
 const slowPref=$("maxrec").value==="light";
 const startWeight=.08;
 const slowBonusWeight=slowPref?.018:0;
 // Recovery distance is a constraint/target, not time to be minimised.
 // Compare distance deviation first, then fast-running time. This avoids
 // systematically favouring the shortest allowed recovery.
 const compare=(a,b)=>{
  const deviation=a.recoveryDeviation-b.recoveryDeviation;
  if(Math.abs(deviation)>1e-6)return deviation;
  const paceScore=(a.fastScore-a.slowBonus)-(b.fastScore-b.slowBonus);
  if(Math.abs(paceScore)>1e-6)return paceScore;
  return b.slowBonus-a.slowBonus;
 };
 let beam=[];
 for(const d of cfg.starts){
  const fast=track.segment("Interval 1",d,d+cfg.len);if(!fast)continue;
  const fastScore=fast.dur+Math.abs(fast.startT-cfg.approx)*startWeight;
  beam.push({segments:[fast],recoveryDeviation:0,fastScore,slowBonus:0,endD:fast.endD});
 }
 beam.sort(compare);beam=beam.slice(0,beamWidth);
 for(let i=1;i<cfg.count;i++){
  const next=[];
  for(const state of beam){
   for(const recD of cfg.recLengths){
    const recovery=track.segment(`Recovery ${i}`,state.endD,state.endD+recD);if(!recovery)continue;
    const fast=track.segment(`Interval ${i+1}`,recovery.endD,recovery.endD+cfg.len);if(!fast)continue;
    const pace=Math.min(recovery.pace,900);
    const slowBonus=slowPref?Math.min(Math.max(pace-360,0),300)*slowBonusWeight:0;
    next.push({
     segments:[...state.segments,recovery,fast],
     recoveryDeviation:state.recoveryDeviation+Math.abs(recD-cfg.rec),
     fastScore:state.fastScore+fast.dur,
     slowBonus:state.slowBonus+slowBonus,
     endD:fast.endD
    });
   }
  }
  if(!next.length)throw Error(`No feasible sequence found through interval ${i+1}. Try widening the start window or recovery tolerance.`);
  next.sort(compare);
  const seen=new Set(),kept=[];
  for(const s of next){const bin=Math.round(s.endD/8);if(seen.has(bin))continue;seen.add(bin);kept.push(s);if(kept.length>=beamWidth)break;}
  beam=kept;
 }
 beam.sort(compare);
 return beam[0];
}
function subStep(length){
 const mode=$("subdivision").value;
 if(mode==="none")return 0;
 if(mode==="auto")return length<=500?0:(length<=1000?250:500);
 const step=Number(mode);
 return Number.isFinite(step)&&length>step?step:0;
}
function addRow(rows,seg,label=seg.kind){
 rows.push({section:label,type:seg.kind.startsWith("Interval")?"fast":seg.kind.startsWith("Recovery")?"recovery":"easy",
 start_elapsed:fmtTime(seg.startT),end_elapsed:fmtTime(seg.endT),
 start_distance_km:(seg.startD/1000).toFixed(3),end_distance_km:(seg.endD/1000).toFixed(3),
 distance_m:seg.dist.toFixed(1),duration:fmtTime(seg.dur),pace_min_per_km:fmtPace(seg.pace),speed_kmh:seg.speed.toFixed(2)});
}
function render(best,cfg){
 const fast=best.segments.filter(s=>s.kind.startsWith("Interval"));
 const recs=best.segments.filter(s=>s.kind.startsWith("Recovery"));
 const totalD=fast.reduce((a,s)=>a+s.dist,0),totalT=fast.reduce((a,s)=>a+s.dur,0);
 const avgP=totalT/totalD*1000,avgS=totalD/totalT*3.6;
 $("metrics").innerHTML=[
  [fmtPace(avgP),"Average fast pace"],
  [avgS.toFixed(2)+" km/h","Average fast speed"],
  [(totalD/1000).toFixed(2)+" km","Fast distance"],
  [fmtTime(totalT),"Fast running time"]
 ].map(([v,l])=>`<div class="metric"><strong>${v}</strong><span>${l}</span></div>`).join("");
 $("fitText").textContent=`First interval: ${fmtTime(fast[0].startT)} at ${(fast[0].startD/1000).toFixed(3)} km. Approximate start entered: ${cfg.startValue} ${cfg.startUnit}. Recovery distances found: ${recs.map(s=>Math.round(s.dist)+" m").join(", ")||"none"}. Search start window: ±${(cfg.window/60).toFixed(1)} min; recovery range: ${Math.round(cfg.minRec)}–${Math.round(cfg.maxRec)} m. Recovery distances are prioritised by closeness to your target (${cfg.rec} m).`;
 const rows=[];let html="";
 const warm=track.segment("Warm-up",0,fast[0].startD);
 if(warm){addRow(rows,warm);html+=rowHTML(rows.at(-1),"warmcool");}
 for(let i=0;i<fast.length;i++){
  const f=fast[i];addRow(rows,f);html+=rowHTML(rows.at(-1),"interval");
  const step=subStep(f.dist);
  if(step){
   let pos=f.startD,part=1;
   while(pos<f.endD-.5){const end=Math.min(pos+step,f.endD),sub=track.segment(`Part ${part}`,pos,end);if(sub){addRow(rows,sub,`${f.kind} – part ${part}`);html+=rowHTML(rows.at(-1),"subrow");}pos=end;part++;}
  }
  if(recs[i]){addRow(rows,recs[i]);html+=rowHTML(rows.at(-1),"recovery");}
 }
 const cool=track.segment("Cool-down",fast.at(-1).endD,track.maxD);
 if(cool){addRow(rows,cool);html+=rowHTML(rows.at(-1),"warmcool");}
 $("resultRows").innerHTML=html;lastRows=rows;selected=best;
 const warmTxt=warm?`Warm-up ${ (warm.dist/1000).toFixed(2)} km at ${fmtPace(warm.pace)}/km.`:"";
 const coolTxt=cool?` Cool-down ${(cool.dist/1000).toFixed(2)} km at ${fmtPace(cool.pace)}/km.`:"";
 lastSummary=`${sourceName}\n${warmTxt}\n${fast.map((s,i)=>`Interval ${i+1}: ${s.dist.toFixed(0)} m, ${fmtTime(s.dur)}, ${fmtPace(s.pace)}/km (${s.speed.toFixed(2)} km/h)`).join("\n")}\n${recs.map((s,i)=>`Recovery ${i+1}: ${s.dist.toFixed(0)} m, ${fmtTime(s.dur)}, ${fmtPace(s.pace)}/km`).join("\n")}\n${coolTxt}\nAverage fast pace ${fmtPace(avgP)}/km; average speed ${avgS.toFixed(2)} km/h.`;
 drawChart();
 $("results").classList.remove("hidden");
}
function rowHTML(r,cls){return `<tr class="${cls}"><td>${escapeHTML(r.section)}</td><td>${r.distance_m} m</td><td>${r.duration}</td><td>${r.pace_min_per_km}/km</td><td>${r.speed_kmh}</td></tr>`;}
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function drawChart(){
 const canvas=$("paceChart"),ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);const margin={l:48,r:15,t:15,b:32},pw=w-margin.l-margin.r,ph=h-margin.t-margin.b;
 const valid=[];
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dd=b.d-a.d,dt=b.t-a.t;if(dd>1&&dt>0){const pace=dt/dd*1000;if(pace>=180&&pace<=1800)valid.push({t:(a.t+b.t)/2,pace});}}
 if(!valid.length)return;
 const min=Math.min(...valid.map(p=>p.pace)),max=Math.max(...valid.map(p=>p.pace));
 const yMin=Math.max(180,Math.floor(min/60)*60),yMax=Math.min(1800,Math.ceil(max/60)*60);
 const x=t=>margin.l+t/track.maxT*pw,y=p=>margin.t+(p-yMin)/(yMax-yMin||1)*ph;
 // shade intervals and recoveries
 for(const s of selected.segments){ctx.fillStyle=s.kind.startsWith("Interval")?"rgba(22,163,74,.13)":"rgba(37,99,235,.10)";ctx.fillRect(x(s.startT),margin.t,x(s.endT)-x(s.startT),ph);}
 ctx.strokeStyle="#cbd5e1";ctx.lineWidth=1;ctx.font="12px system-ui";ctx.fillStyle="#64748b";
 for(let i=0;i<=4;i++){const yy=margin.t+i*ph/4;ctx.beginPath();ctx.moveTo(margin.l,yy);ctx.lineTo(w-margin.r,yy);ctx.stroke();const val=yMin+(yMax-yMin)*i/4;ctx.fillText(fmtPace(val),3,yy+4);}
 ctx.strokeStyle="#2563eb";ctx.lineWidth=2;ctx.beginPath();
 valid.forEach((p,i)=>{const xx=x(p.t),yy=y(p.pace);if(i===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);});ctx.stroke();
 for(let i=0;i<=4;i++){const xx=margin.l+i*pw/4;ctx.fillText(fmtTime(track.maxT*i/4),xx-18,h-8);}
}
function download(name,blob){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$("gpxFile").addEventListener("change",e=>{const f=e.target.files[0];$("fileName").textContent=f?f.name:"No file selected yet.";sourceName=f?.name||"";});
$("startUnit").addEventListener("change",()=>{
 const isKm=$("startUnit").value==="km";
 // Clear the old number so a value in minutes is never mistaken for km (or vice versa).
 $("start").value="";
 $("start").step=isKm?"0.01":"0.1";
 $("start").placeholder=isKm?"e.g. 3.5":"e.g. 25.5";
});
$("analyse").addEventListener("click",async()=>{
 const status=$("status");status.className="status";status.textContent="Reading and analysing…";
 try{
  const file=$("gpxFile").files[0];if(!file)throw Error("Please choose a GPX file first.");
  const text=await file.text();points=parseGPX(text);track=new Track(points);
  if(track.maxD<100)throw Error("The recorded GPS distance is too short.");
  const cfg=makeCandidates(),best=search(cfg);render(best,cfg);
  status.textContent=`Analysed ${points.length.toLocaleString()} GPS points · ${(track.maxD/1000).toFixed(2)} km · ${fmtTime(track.maxT)}.`;
  $("results").scrollIntoView({behavior:"smooth",block:"start"});
 }catch(err){status.className="status error";status.textContent=err.message||String(err);$("results").classList.add("hidden");}
});
$("csv").addEventListener("click",()=>{
 if(!lastRows.length)return;
 const cols=Object.keys(lastRows[0]),lines=[cols.join(","),...lastRows.map(r=>cols.map(k=>`"${String(r[k]).replace(/"/g,'""')}"`).join(","))];
 download("run_interval_analysis.csv",new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
});
$("share").addEventListener("click",async()=>{
 if(!lastSummary)return;
 if(navigator.share){try{await navigator.share({title:"Run interval analysis",text:lastSummary});}catch(e){}}
 else if(navigator.clipboard){await navigator.clipboard.writeText(lastSummary);$("status").textContent="Summary copied to clipboard.";}
 else $("status").textContent="Sharing is not supported by this browser.";
});
if("serviceWorker" in navigator && (location.protocol==="https:"||location.hostname==="localhost")){
 window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
})();