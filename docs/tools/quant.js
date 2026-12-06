(function(root){
'use strict';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const variance=a=>{const m=mean(a);return a.length<2?0:a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1)};
const std=a=>Math.sqrt(variance(a));
const covariance=(a,b)=>{const x=mean(a),y=mean(b);return a.reduce((s,v,i)=>s+(v-x)*(b[i]-y),0)/(a.length-1)};
const quantile=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.max(0,Math.min(s.length-1,Math.ceil(p*s.length)-1))]};
function rng(seed=42){let x=seed>>>0;return()=>{x=(1664525*x+1013904223)>>>0;return(x+.5)/4294967296}}
function normal(r){return Math.sqrt(-2*Math.log(r()))*Math.cos(2*Math.PI*r())}
const returns=p=>p.slice(1).map((v,i)=>v/p[i]-1);
function wealth(r,start=100){const a=[start];r.forEach(v=>a.push(a.at(-1)*(1+v)));return a}
function drawdowns(w){let high=w[0];return w.map(v=>{high=Math.max(high,v);return v/high-1})}
function stats(r,rf=.04){const m=mean(r),s=std(r),w=wealth(r);return{total:w.at(-1)/100-1,cagr:(w.at(-1)/100)**(252/r.length)-1,vol:s*Math.sqrt(252),sharpe:s?((m*252-rf)/(s*Math.sqrt(252))):null,drawdown:Math.min(...drawdowns(w)),best:Math.max(...r),worst:Math.min(...r),mean:m}}
const rollingVol=(r,w)=>r.map((_,j)=>j+1<w?null:std(r.slice(j+1-w,j+1))*Math.sqrt(252));
const ewmaVol=(r,l=.94,seed=20)=>{if(r.length<3)return r.map(()=>null);const k=Math.min(seed,r.length-1);let v=variance(r.slice(0,k));return r.map((x,j)=>{if(j<k)return null;v=l*v+(1-l)*x*x;return Math.sqrt(v*252)})};
function historical(r,confidence=.95){const q=quantile(r,1-confidence),tail=r.filter(x=>x<=q);return{var:-q,es:-mean(tail),cutoff:q,tail:tail.length}}
function demo(){const random=rng(71),names=['US equities','Treasury bonds','Gold'],prices=names.map(()=>[100]),dates=['2023-12-04'];let d=new Date('2023-12-04T12:00:00Z');for(let i=0;i<756;i++){do{d.setUTCDate(d.getUTCDate()+1)}while(d.getUTCDay()===0||d.getUTCDay()===6);dates.push(d.toISOString().slice(0,10));const z=normal(random),u=normal(random),g=normal(random);const shock=i===320?-.095:0;const rr=[.00035+.011*z+shock,.00012+.0045*(-.15*z+Math.sqrt(1-.15**2)*u),.00025+.009*(.08*z+Math.sqrt(1-.08**2)*g)];rr.forEach((v,j)=>prices[j].push(prices[j].at(-1)*(1+v)))}return{names,dates,prices,demo:true,source:'Illustrative data',label:'Synthetic sample · 756 daily returns'}}
function parseCSV(text){
 const raw=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());if(raw.length<32)throw Error('Use at least 31 price observations (30 daily returns).');
 const delimiter=raw[0].includes(';')?';':',';
 const split=line=>{const out=[];let x='',quoted=false;for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(quoted&&line[i+1]==='"'){x+='"';i++}else quoted=!quoted}else if(c===delimiter&&!quoted){out.push(x.trim());x=''}else x+=c}if(quoted)throw Error('Unclosed quote in CSV.');out.push(x.trim());return out};
 const headers=split(raw[0]);if(headers.length<2||headers.length>9||headers[0].toLowerCase()!=='date')throw Error('First column must be Date; include 1–8 asset columns.');
 const names=headers.slice(1);if(names.some(n=>!n)||new Set(names).size!==names.length)throw Error('Asset names must be present and unique.');if(raw.length>10001)throw Error('Maximum 10,000 price observations.');
 const dates=[],prices=names.map(()=>[]);let last='';for(let i=1;i<raw.length;i++){const row=split(raw[i]);if(row.length!==headers.length)throw Error(`Row ${i+1}: inconsistent number of columns.`);const date=row[0];if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw Error(`Row ${i+1}: use valid YYYY-MM-DD dates.`);if(date<=last)throw Error(`Row ${i+1}: dates must be unique and ascending.`);last=date;dates.push(date);row.slice(1).forEach((v,j)=>{const n=v===''?NaN:Number(v);if(!Number.isFinite(n)||n<=0)throw Error(`Row ${i+1}: prices must be positive numbers, without missing values.`);prices[j].push(n)})}
 return{names,dates,prices,demo:false,source:'Imported CSV',label:`Your CSV · ${dates.length-1} observations`}
}
function portfolio(assetReturns,weights){if(Math.abs(weights.reduce((a,b)=>a+b,0)-1)>1e-8)throw Error('Weights must sum to 100%.');return assetReturns[0].map((_,i)=>assetReturns.reduce((s,r,j)=>s+weights[j]*r[i],0))}
function riskContributions(rr,weights){const p=portfolio(rr,weights),v=variance(p);return weights.map((w,i)=>v?w*covariance(rr[i],p)/v:0)}
function sampledPortfolios(rr,rf=.04,count=650){const random=rng(16),n=rr.length,m=rr.map(mean),cov=rr.map(a=>rr.map(b=>covariance(a,b))),out=[];for(let k=0;k<count+n+1;k++){let w=k<n?Array.from({length:n},(_,i)=>i===k?1:0):k===n?Array(n).fill(1/n):Array.from({length:n},()=>-Math.log(random()));const sum=w.reduce((a,b)=>a+b,0);w=w.map(v=>v/sum);const ret=w.reduce((s,x,i)=>s+x*m[i],0)*252;let v=0;for(let i=0;i<n;i++)for(let j=0;j<n;j++)v+=w[i]*w[j]*cov[i][j]*252;const vol=Math.sqrt(Math.max(0,v));out.push({w,ret,vol,sharpe:vol?(ret-rf)/vol:0})}return out}
function simulate({r,initial,years,paths=600,mode='bootstrap',mu=.07,vol=.16,seed=9}){const random=rng(seed),steps=Math.round(years*252),stride=Math.max(1,Math.ceil(steps/120)),snapshots=[],final=[],selected=[];for(let k=0;k<paths;k++){let value=initial,trace=[value],idx=1;for(let t=1;t<=steps;t++){value*=mode==='bootstrap'?1+r[Math.floor(random()*r.length)]:Math.exp((mu-.5*vol*vol)/252+vol/Math.sqrt(252)*normal(random));if(t%stride===0||t===steps){trace.push(value);idx++}}final.push(value);if(k<16)selected.push(trace);trace.forEach((v,j)=>{(snapshots[j]??=[]).push(v)})}const low=snapshots.map(a=>quantile(a,.1)),mid=snapshots.map(a=>quantile(a,.5)),high=snapshots.map(a=>quantile(a,.9));return{low,mid,high,final,selected,loss:final.filter(x=>x<initial).length/paths}}
function periodStart(end,preset){
 if(preset==='custom')return null;
 const match=/^(\d+)(m|y)$/.exec(preset);if(!match)throw Error('Unknown period');
 const [year,month,day]=end.split('-').map(Number),months=Number(match[1])*(match[2]==='y'?12:1),anchor=new Date(Date.UTC(year,month-1-months,1));
 const lastDay=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0)).getUTCDate();
 anchor.setUTCDate(Math.min(day,lastDay));return anchor.toISOString().slice(0,10);
}
function distribution(values,count=30){
 const mu=mean(values),sigma=std(values);let min=Math.min(...values),max=Math.max(...values);
 if(max===min){min-=.005;max+=.005}const width=(max-min)/count,bins=Array(count).fill(0);
 values.forEach(v=>bins[Math.min(count-1,Math.max(0,Math.floor((v-min)/width)))]++);
 const density=bins.map(n=>n/(values.length*width));
 const normal=Array.from({length:201},(_,i)=>{const x=min+(max-min)*i/200;return{x,y:sigma>0?Math.exp(-.5*((x-mu)/sigma)**2)/(sigma*Math.sqrt(2*Math.PI)):0}});
 return{mu,sigma,min,max,width,bins,density,normal};
}
// Enumerate active sets (at most 8 assets). Each feasible face solves the
// convex minimum-variance problem with fully invested, nonnegative weights.
function efficientFrontier(rr,rf=.04,count=81,includeLower=false){
 const n=rr.length;if(!n||n>8||rr.some(a=>a.length!==rr[0].length||a.length<3||a.some(x=>!Number.isFinite(x))))throw Error('Use 1–8 assets with at least three shared daily returns.');
 const mu=rr.map(a=>mean(a)*252),cov=rr.map(a=>rr.map(b=>covariance(a,b)*252));
 const ridge=Math.max(1e-12,Math.max(...cov.map((row,i)=>row[i]))*1e-10);
 function inverse(a){const k=a.length,m=a.map((row,i)=>[...row,...Array.from({length:k},(_,j)=>+(i===j))]);for(let j=0;j<k;j++){let p=j;for(let i=j+1;i<k;i++)if(Math.abs(m[i][j])>Math.abs(m[p][j]))p=i;[m[j],m[p]]=[m[p],m[j]];const v=m[j][j];if(Math.abs(v)<1e-18)return null;for(let x=0;x<2*k;x++)m[j][x]/=v;for(let i=0;i<k;i++)if(i!==j){const f=m[i][j];for(let x=0;x<2*k;x++)m[i][x]-=f*m[j][x]}}return m.map(row=>row.slice(k))}
 function point(ids,weights){if(weights.some(w=>!Number.isFinite(w)||w< -1e-7))return null;const w=Array(n).fill(0),total=weights.reduce((s,x)=>s+Math.max(0,x),0);if(!total)return null;ids.forEach((id,i)=>w[id]=Math.max(0,weights[i])/total);const ret=w.reduce((s,x,i)=>s+x*mu[i],0),v=w.reduce((s,x,i)=>s+x*cov[i].reduce((z,c,j)=>z+c*w[j],0),0),vol=Math.sqrt(Math.max(0,v));return{w,ret,vol,sharpe:vol>1e-12?(ret-rf)/vol:null}}
 const faces=[];let min=null;
 for(let mask=1;mask<2**n;mask++){
  const ids=Array.from({length:n},(_,i)=>i).filter(i=>mask&(1<<i)),inv=inverse(ids.map(i=>ids.map(j=>cov[i][j]+(i===j?ridge:0))));if(!inv)continue;
  const u=inv.map(row=>row.reduce((s,x)=>s+x,0)),v=inv.map(row=>row.reduce((s,x,j)=>s+x*mu[ids[j]],0)),A=u.reduce((s,x)=>s+x,0),B=v.reduce((s,x)=>s+x,0),C=v.reduce((s,x,i)=>s+x*mu[ids[i]],0),D=A*C-B*B;
  const p=point(ids,u.map(x=>x/A));if(p&&(!min||p.vol<min.vol))min=p;
  faces.push({ids,u,v,A,B,C,D});
 }
 if(!min)throw Error('Unable to estimate this frontier. Try a longer period.');
 const maxReturn=Math.max(...mu),frontier=[min];
 function at(target){let best=null;for(const f of faces){let w;if(f.ids.length===1){if(Math.abs(mu[f.ids[0]]-target)>1e-9)continue;w=[1]}else{if(f.D<=1e-12*Math.max(1,Math.abs(f.A*f.C)))continue;w=f.u.map((u,i)=>((f.C-f.B*target)*u+(f.A*target-f.B)*f.v[i])/f.D)}const p=point(f.ids,w);if(p&&Math.abs(p.ret-target)<1e-7&&(!best||p.vol<best.vol))best=p}return best}
 if(maxReturn-min.ret>1e-10)for(let i=1;i<count;i++){const p=at(min.ret+(maxReturn-min.ret)*i/(count-1));if(p)frontier.push(p)}
 let best=frontier.filter(p=>p.sharpe!==null).reduce((a,b)=>!a||b.sharpe>a.sharpe?b:a,null);
 // Refine the maximum-Sharpe location between the adjacent plotted targets.
 if(best&&frontier.length>2){const k=frontier.indexOf(best);let lo=frontier[Math.max(0,k-1)].ret,hi=frontier[Math.min(frontier.length-1,k+1)].ret;for(let i=0;i<32;i++){const x=at(lo+(hi-lo)/3),y=at(hi-(hi-lo)/3);if(!x||!y)break;if(x.sharpe>best.sharpe)best=x;if(y.sharpe>best.sharpe)best=y;if(x.sharpe<y.sharpe)lo=x.ret;else hi=y.ret}}
 const lower=[];
 if(includeLower&&min.ret-Math.min(...mu)>1e-10){const low=Math.min(...mu);for(let i=0;i<count-1;i++){const p=at(low+(min.ret-low)*i/(count-1));if(p)lower.push(p)}lower.push(min)}
 return{points:frontier,lower,minVariance:min,maxSharpe:best,means:mu,covariance:cov};
}
function trailingFrontiers(series,end,years=[15,10,5,3,1],rf=.04){
 if(!series.length)return{end:null,windows:[]};
 const maps=series.map(s=>new Map(s.dates.map((d,i)=>[d,s.adjusted_close[i]]))),shared=series[0].dates.filter(d=>d<=end&&maps.every(m=>Number.isFinite(m.get(d))&&m.get(d)>0)),anchor=shared.at(-1);
 const windows=years.map(year=>{
  const label=year+'y';if(!anchor)return{year,label,available:false,reason:'No shared history before the end date.'};
  const requestedStart=periodStart(anchor,label),dates=shared.filter(d=>d>=requestedStart),start=dates[0];
  // Allow a closed-market week at the boundary, but never relabel a short
  // listing history as a longer window.
  if(dates.length<4||Date.parse(start)-Date.parse(requestedStart)>7*864e5)return{year,label,available:false,reason:'Insufficient shared history for '+label+'.'};
  const frontier=efficientFrontier(maps.map(m=>returns(dates.map(d=>m.get(d)))),rf);
  return{year,label,available:true,requestedStart,start,end:anchor,observations:dates.length-1,frontier};
 });return{end:anchor||null,windows};
}
const api={trailingFrontiers,efficientFrontier,rollingVol,ewmaVol,mean,variance,std,covariance,quantile,rng,normal,returns,wealth,drawdowns,stats,historical,demo,parseCSV,portfolio,riskContributions,sampledPortfolios,simulate,periodStart,distribution};if(typeof module!=='undefined')module.exports=api;root.Quant=api;
})(typeof window!=='undefined'?window:globalThis);
