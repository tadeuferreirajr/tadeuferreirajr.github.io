'use strict';
const Q=Quant,$=id=>document.getElementById(id),colors=['#73a8ff','#65d4bd','#d9bc7d','#c6a5ed','#f09291','#86bed0','#d6b694','#aab5d7'];
const pct=(x,d=1)=>Number.isFinite(x)?(100*x).toFixed(d)+'%':'—',num=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):'—',money=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(x);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let frontierHistoryResult=null;
let loadAttempt=0,catalog=null,currentStock=null,basket=[],cache=new Map(),rangeStart='',rangeEnd='';
let data={names:[],dates:[],prices:[],demo:false,source:'Market data',label:''},weights=[],shocks=[],active='assets',bestMix=null,simResult=null,simSettings=null,simSeed=9;
const rr=()=>data.prices.map(Q.returns),normalized=()=>{const s=weights.reduce((a,b)=>a+b,0);return weights.map(x=>x/s)},portfolioReturns=()=>Q.portfolio(rr(),normalized()),riskFree=()=>Number($('rf').value)/100;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,3800)}
function download(name,content,type='text/csv'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
const csvCell=x=>'"'+String(x).replaceAll('"','""')+'"';
const csv=rows=>rows.map(a=>a.map(csvCell).join(',')).join('\n');
function metric(label,value,note='',cls=''){return `<div class="metric"><span class="label">${esc(label)}</span><strong class="${cls}">${esc(value)}</strong><small>${esc(note)}</small></div>`}
function dimensions(id){const el=$(id);return{el,w:Math.max(300,el.clientWidth||700),h:el.clientHeight||260}}

const ordinal=n=>n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');
function coneChart(id,rows){
 const{el,w,h}=dimensions(id),l=44,r=12,t=14,b=32,pw=w-l-r,ph=h-t-b,max=Math.max(...rows.flatMap(x=>[x.p95,x.cur]))*1.08,y=v=>t+(1-v/max)*ph,bw=pw/rows.length;let o='';
 for(let i=0;i<5;i++){const v=max*i/4,yy=y(v);o+=`<line x1="${l}" x2="${w-r}" y1="${yy}" y2="${yy}" stroke="#243148"/><text x="${l-8}" y="${yy+4}" text-anchor="end" fill="#91a3bd" font-size="11">${pct(v,0)}</text>`}
 rows.forEach((x,i)=>{const cx=l+bw*(i+.5);o+=`<line x1="${cx}" x2="${cx}" y1="${y(x.p95)}" y2="${y(x.p5)}" stroke="#3b4d6b" stroke-width="2"/><rect x="${cx-Math.min(16,bw/3)}" y="${y(x.p75)}" width="${2*Math.min(16,bw/3)}" height="${Math.max(1,y(x.p25)-y(x.p75))}" fill="#376deb" opacity=".55"/><line x1="${cx-Math.min(16,bw/3)}" x2="${cx+Math.min(16,bw/3)}" y1="${y(x.med)}" y2="${y(x.med)}" stroke="#edf2fa" stroke-width="1.5"/><circle cx="${cx}" cy="${y(x.cur)}" r="5" fill="#d9bc7d" stroke="#0e1829" stroke-width="1.5"><title>${x.w}-day: current ${pct(x.cur,1)} · ${ordinal(Math.round(100*x.rank))} percentile</title></circle><text x="${cx}" y="${h-10}" text-anchor="middle" fill="#91a3bd" font-size="11">${x.w}d</text>`});
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Volatility cone: current annualized volatility against its historical range for several windows">${o}</svg>`;
}
function drawVol(a){
 const {r,dates}=a,w=Number($('volWindow').value),empty=m=>{$('volMetrics').innerHTML='';$('volLegend').innerHTML='';$('volNote').textContent='';$('coneNote').textContent='';$('volChart').innerHTML=$('coneChart').innerHTML=`<p class="empty-chart">${m}</p>`};
 const roll=Q.rollingVol(r,w),ewma=Q.ewmaVol(r),start=roll.findIndex((v,i)=>v!==null&&ewma[i]!==null);
 if(start<0||roll.length-start<2){empty('Not enough observations for this window. Choose a longer period or a shorter window.');return}
 const rs=roll.slice(start),es=ewma.slice(start),avg=Q.mean(rs),cur=rs.at(-1);
 if(!currentStock._volFull)currentStock._volFull=Q.returns(currentStock.adjusted_close);
 const full=currentStock._volFull,hist=Q.rollingVol(full,w).filter(v=>v!==null),rank=hist.length?hist.filter(v=>v<=cur).length/hist.length:NaN;
 $('volMetrics').innerHTML=metric(`Current volatility, ${w}d`,pct(cur,1),'Annualized, at period end')+metric('EWMA volatility',pct(es.at(-1),1),'Decay factor 0.94')+metric('Period average',pct(avg,1),`${w}-day window, selected period`)+metric('Historical percentile',Number.isFinite(rank)?ordinal(Math.round(100*rank)):'—','Vs. full available history');
 $('volLegend').innerHTML=`<span><i style="background:${colors[0]}"></i>${w}-day rolling</span><span><i style="background:${colors[2]}"></i>EWMA (λ = 0.94)</span><span><i style="background:#6788ac"></i>Period average</span>`;
 lineChart('volChart',[{values:rs,color:colors[0],width:2},{values:es,color:colors[2],width:1.5},{values:rs.map(()=>avg),color:'#6788ac',width:1,opacity:.8}],{floor:0,format:x=>pct(x,0),first:dates[start+1],last:dates.at(-1),dates:dates.slice(start+1)});
 $('volNote').textContent='Sample standard deviation of daily returns × √252. Backward-looking, not a forecast.';
 const rows=[5,21,63,126,252].map(k=>{const v=Q.rollingVol(full,k).filter(x=>x!==null);if(v.length<30)return null;return{w:k,p5:Q.quantile(v,.05),p25:Q.quantile(v,.25),med:Q.quantile(v,.5),p75:Q.quantile(v,.75),p95:Q.quantile(v,.95),cur:Q.rollingVol(r,Math.min(k,r.length)).at(-1),rank:0}}).filter(Boolean);
 rows.forEach(x=>{const v=Q.rollingVol(full,x.w).filter(y=>y!==null);x.rank=v.filter(y=>y<=x.cur).length/v.length});
 const usable=rows.filter(x=>x.w<=r.length);
 if(usable.length)coneChart('coneChart',usable);else $('coneChart').innerHTML='<p class="empty-chart">Not enough observations in this period.</p>';
 $('coneNote').textContent='Rolling volatility over the full available history (5th–95th percentile range), against the value at the end of the selected period.'
}
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function dateTicks(dates,maxTicks){
 const n=dates.length,key=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7))-1,months=key(dates[n-1])-key(dates[0]),out=[];
 if(months<4){const count=Math.min(maxTicks,5);for(let j=0;j<count;j++){const i=Math.round(j*(n-1)/(count-1)),d=dates[i];if(!out.length||out.at(-1).i!==i)out.push({i,label:`${Number(d.slice(8,10))} ${MON[Number(d.slice(5,7))-1]} ${d.slice(0,4)}`})}return out}
 const step=[1,2,3,6,12,24,36,60,120].find(s=>months/s<=maxTicks)||120;let prev=-1;
 for(let i=0;i<n;i++){const k=key(dates[i]);if(k!==prev){prev=k;if(k%step===0)out.push({i,label:`${MON[k%12]} ${Math.floor(k/12)}`})}}
 return out;
}
function lineChart(id,series,{format=x=>num(x,0),first='',last='',band=null,zero=false,labels=true,floor=null,dates=null}={}){
 const{el,w,h}=dimensions(id),l=58,r=14,t=12,b=30,pw=w-l-r,ph=h-t-b,all=series.flatMap(s=>s.values).concat(band?band.low.concat(band.high):[]).filter(Number.isFinite);if(!all.length){el.innerHTML='';return}let min=Math.min(...all),max=Math.max(...all);if(zero){min=Math.min(0,min);max=Math.max(0,max)}const pad=(max-min||Math.abs(max)||1)*.08;min-=pad;max+=pad;if(floor!==null)min=Math.max(floor,min);const x=(i,n)=>l+i/Math.max(1,n-1)*pw,y=v=>t+(max-v)/(max-min)*ph;let out='';for(let i=0;i<5;i++){const v=min+(max-min)*i/4,yy=y(v);out+=`<line x1="${l}" x2="${w-r}" y1="${yy}" y2="${yy}" stroke="#243148" stroke-width="1"/><text x="${l-9}" y="${yy+4}" text-anchor="end" fill="#91a3bd" font-size="11">${esc(format(v))}</text>`}
 if(band){const points=band.high.map((v,i)=>`${x(i,band.high.length)},${y(v)}`).concat([...band.low].reverse().map((v,i)=>`${x(band.low.length-1-i,band.low.length)},${y(v)}`));out+=`<polygon points="${points.join(' ')}" fill="#3265a9" opacity=".24"/>`}
 for(const s of series){const pts=s.values.map((v,i)=>`${x(i,s.values.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ');out+=`<polyline fill="none" stroke="${s.color||colors[0]}" stroke-width="${s.width||2}" opacity="${s.opacity??1}" points="${pts}"/>`}
 if(labels&&dates&&dates.length>1){const n=dates.length;for(const tk of dateTicks(dates,Math.max(2,Math.floor(pw/95)))){const xx=x(tk.i,n),anchor=xx<l+34?'start':xx>w-r-34?'end':'middle';out+=`<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${t+ph}" y2="${t+ph+4}" stroke="#4a5d7c"/><text x="${xx.toFixed(1)}" y="${h-7}" fill="#91a3bd" font-size="11" text-anchor="${anchor}">${esc(tk.label)}</text>`}}
 else if(labels)out+=`<text x="${l}" y="${h-5}" fill="#91a3bd" font-size="11">${esc(first)}</text><text x="${w-r}" y="${h-5}" fill="#91a3bd" font-size="11" text-anchor="end">${esc(last)}</text>`;
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(el.dataset.label||'Historical or simulated time series')}">${out}</svg>`
}
function histChart(id,values,cutoff=null){if(id==='histChart')return normalHistogram(id,values);const{el,w,h}=dimensions(id),l=39,r=12,t=15,b=31,pw=w-l-r,ph=h-t-b,n=28,min=Math.min(...values),max=Math.max(...values),span=max-min||.01,bins=Array(n).fill(0);for(const v of values)bins[Math.min(n-1,Math.floor((v-min)/span*n))]++;const peak=Math.max(...bins),bw=pw/n;let html='';for(let i=0;i<4;i++){const val=Math.round(peak*i/3),yy=t+ph*(1-val/peak);html+=`<line x1="${l}" x2="${w-r}" y1="${yy}" y2="${yy}" stroke="#243148"/><text x="${l-8}" y="${yy+4}" fill="#91a3bd" font-size="10" text-anchor="end">${val}</text>`}bins.forEach((count,i)=>{const ht=count/peak*ph,v=min+span*(i+.5)/n;html+=`<rect x="${l+i*bw+1}" y="${t+ph-ht}" width="${Math.max(1,bw-2)}" height="${ht}" rx="1" fill="${cutoff!==null&&v<=cutoff?'#f09291':'#73a8ff'}" opacity=".8"><title>${pct(min+span*i/n,2)} to ${pct(min+span*(i+1)/n,2)}: ${count} observations</title></rect>`});for(let i=0;i<3;i++)html+=`<text x="${l+pw*i/2}" y="${h-7}" fill="#91a3bd" font-size="10" text-anchor="${i===0?'start':i===2?'end':'middle'}">${pct(min+span*i/2,1)}</text>`;el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Distribution of daily returns">${html}</svg>`}
function assetData(){
 if(!currentStock)return null;const indexes=currentStock.dates.map((d,i)=>d>=rangeStart&&d<=rangeEnd?i:-1).filter(i=>i>=0);
 const dates=indexes.map(i=>currentStock.dates[i]),adjusted=indexes.map(i=>currentStock.adjusted_close[i]),p=indexes.map(i=>currentStock.close[i]);
 return{symbol:currentStock.symbol,name:currentStock.name,dates,p,adjusted,r:Q.returns(adjusted),n:dates.length};
}
const benchmarkSymbol=()=>catalog?.assets?.find(a=>a.sector==='Benchmark'&&a.available)?.symbol||null;
function benchmarkSeries(a){
 const b=cache.get(benchmarkSymbol());if(!b)return null;const m=new Map(b.dates.map((d,i)=>[d,b.adjusted_close[i]])),idx=[];
 a.dates.forEach((d,i)=>{if(m.has(d))idx.push(i)});if(idx.length<3)return null;
 const dates=idx.map(i=>a.dates[i]),asset=idx.map(i=>a.adjusted[i]),bench=dates.map(d=>m.get(d)),rebase=v=>v.map(x=>100*x/v[0]);
 return{dates,asset:rebase(asset),bench:rebase(bench),assetR:Q.returns(asset),benchR:Q.returns(bench)};
}
function drawAsset(){
 const a=assetData();if(!a)return;
 if(a.r.length<2){$('assetMetrics').innerHTML='';['priceChart','histChart','returnsChart','volChart','coneChart'].forEach(id=>$(id).innerHTML='<p class="empty-chart">Not enough observations in this period.</p>');$('assetPriceNote').textContent='Choose dates within this security’s available history.';return}
 const {p,dates,r,symbol,name}=a,s=Q.stats(r,riskFree());
 const wantCompare=$('compareSpx').checked&&benchmarkSymbol();let cmp=null;
 if(wantCompare){if(cache.has(benchmarkSymbol()))cmp=benchmarkSeries(a);else fetchStock(benchmarkSymbol()).then(drawAsset).catch(()=>{$('compareSpx').checked=false;toast('S&P 500 history is unavailable.')})}
 const short=(Date.parse(dates.at(-1))-Date.parse(dates[0]))/864e5<360;
 $('assetMetrics').innerHTML=metric('Annualized return',pct(s.cagr),short?'Extrapolated from under 1 year':'Compound, dividends reinvested',s.cagr>=0?'positive':'negative')+metric('Annualized standard deviation',pct(s.vol),'Daily returns × √252')+metric('Sharpe ratio',num(s.sharpe),'Excess return / standard deviation')+metric('Maximum drawdown',pct(s.drawdown),'Peak-to-trough loss in period','negative');
 $('assetLegend').innerHTML=`<span><i style="background:${colors[0]}"></i>${esc(symbol)} · ${esc(name)}</span>`+(cmp?`<span><i style="background:${colors[2]}"></i>S&amp;P 500</span>`:'');
 $('priceTitle').textContent=cmp?'Total return, rebased to 100':'Price';$('pricePill').textContent=cmp?'Start = 100':'USD';
 if(cmp)lineChart('priceChart',[{values:cmp.asset,color:colors[0],width:2.5},{values:cmp.bench,color:colors[2],width:2}],{floor:0,format:x=>num(x,0),first:cmp.dates[0],last:cmp.dates.at(-1),dates:cmp.dates});
 else lineChart('priceChart',[{values:p,color:colors[0],width:2.5}],{floor:0,format:x=>'$'+num(x,x<10?2:0),first:dates[0],last:dates.at(-1),dates});
 $('assetPriceNote').textContent=cmp?`${symbol} vs S&P 500 · ${cmp.dates[0]} to ${cmp.dates.at(-1)} · common trading days.`:`${symbol} · USD · ${dates[0]} to ${dates.at(-1)} · closing price, split-adjusted.`;
 histChart('histChart',r);
 $('distributionNote').textContent=`Density scale · fitted normal: daily μ ${pct(Q.mean(r),3)}, sample σ ${pct(Q.std(r),2)} · returns use dividend-adjusted prices.`;
 lineChart('returnsChart',[{values:r,color:colors[0],width:1}],{format:x=>pct(x,0),first:dates[1],last:dates.at(-1),zero:true,dates:dates.slice(1)});
 drawVol(a);
 $('period').textContent=`${dates[0]} — ${dates.at(-1)}`;
}
function weightControls(){const norm=normalized();$('weightControls').innerHTML=data.names.map((name,i)=>`<div class="weight-row"><div class="weight-head"><label for="weight-${i}" style="color:${colors[i]}">${esc(name)}</label><button class="remove-asset" data-remove="${i}" aria-label="Remove ${esc(name)} from portfolio">×</button><input type="number" id="weight-${i}" data-weight="${i}" min="0" max="100" value="${weights[i]}" step="1" aria-label="${esc(name)} weight percent"></div><input type="range" min="0" max="100" value="${weights[i]}" step="1" data-slider="${i}" aria-label="${esc(name)} weight slider"></div>`).join('');$('weightTotal').textContent=`Input total: ${num(weights.reduce((a,b)=>a+b,0),1)}% · normalized to 100%`;}
function drawPortfolio(){if(data.dates.length<4){setTab('portfolio');return}const a=rr(),w=normalized(),r=Q.portfolio(a,w),s=Q.stats(r,riskFree());$('portfolioMetrics').innerHTML=metric('Annualized return',pct(s.cagr),'Compound return (CAGR)',s.cagr>=0?'positive':'negative')+metric('Annualized standard deviation',pct(s.vol),'Daily portfolio returns × √252')+metric('Sharpe ratio',num(s.sharpe),`Risk-free rate: ${pct(riskFree())}`)+metric('Maximum drawdown',pct(s.drawdown),'Selected period','negative');lineChart('portfolioChart',[...a.map((v,i)=>({values:Q.wealth(v),color:colors[i],opacity:.35,width:1})),{values:Q.wealth(r),color:'#edf2fa',width:2.5}],{first:data.dates[0],last:data.dates.at(-1)});$('correlations').innerHTML=`<table><thead><tr><th>Asset</th>${data.names.map((_,i)=>`<th>${i+1}</th>`).join('')}</tr></thead><tbody>${a.map((v,i)=>`<tr><th>${i+1} · ${esc(data.names[i])}</th>${a.map((z,j)=>{const sd=Q.std(v)*Q.std(z),c=sd?Q.covariance(v,z)/sd:null;return `<td style="background:rgba(${c<0?'101,212,189':'115,168,255'},${c===null?0:.06+Math.abs(c)*.25})">${num(c)}</td>`}).join('')}</tr>`).join('')}</tbody></table>`;const contrib=Q.riskContributions(a,w);$('contributions').innerHTML=data.names.map((name,i)=>`<div class="contrib"><div class="contrib-head"><span>${esc(name)} <span style="color:var(--muted)">(${pct(w[i],0)} weight)</span></span><span>${pct(contrib[i])}</span></div><div class="track"><div style="width:${Math.min(100,Math.abs(contrib[i])*100)}%;background:${contrib[i]<0?'var(--coral)':colors[i]}"></div></div></div>`).join('');const frontier=Q.efficientFrontier(a,riskFree(),81,true);bestMix=frontier.maxSharpe;$('applyMix').disabled=!bestMix;scatter(frontier,{ret:Q.mean(r)*252,vol:s.vol});$('frontierNote').textContent=`Long-only · fully invested · ${data.names.length} selected assets · ${r.length} shared daily returns · ${data.dates[0]} to ${data.dates.at(-1)}. Return axis: annualized arithmetic estimate; risk axis: annualized standard deviation. Historical estimates, not forecasts.${frontier.points.length===1?' One attainable efficient point: these inputs do not produce a distinct efficient curve.':frontier.points.at(-1).vol-frontier.minVariance.vol<.005?' The efficient section is short for these assets and this period.':''} Dashed line: lower minimum-variance boundary; solid green: efficient portfolios.`;drawFrontierHistory();}
function scatter(frontier,current){
 const points=frontier.points,lower=frontier.lower||[],assets=frontier.means.map((ret,i)=>({ret,vol:Math.sqrt(Math.max(0,frontier.covariance[i][i])),name:data.names[i]})),all=[...points,...lower,...assets,current],{el,w,h}=dimensions('frontierChart'),l=65,r=18,t=22,b=48,pw=w-l-r,ph=h-t-b,minVol=Math.min(...all.map(p=>p.vol)),maxVol=Math.max(...all.map(p=>p.vol)),padX=Math.max(.005,(maxVol-minVol)*.1),minX=Math.max(0,minVol-padX),maxX=Math.max(minX+.01,maxVol+padX),minRet=Math.min(...all.map(p=>p.ret)),maxRet=Math.max(...all.map(p=>p.ret)),padY=Math.max(.005,(maxRet-minRet)*.1),minY=minRet-padY,maxY=maxRet+padY,xx=v=>l+(v-minX)/(maxX-minX)*pw,yy=v=>t+(maxY-v)/(maxY-minY)*ph;
 let html='';for(let i=0;i<5;i++){const yv=minY+(maxY-minY)*i/4,xv=minX+(maxX-minX)*i/4;html+=`<line x1="${l}" x2="${w-r}" y1="${yy(yv)}" y2="${yy(yv)}" stroke="#243148"/><text x="${l-8}" y="${yy(yv)+4}" fill="#91a3bd" font-size="10" text-anchor="end">${pct(yv,0)}</text><text x="${xx(xv)}" y="${h-28}" fill="#91a3bd" font-size="10" text-anchor="middle">${pct(xv,0)}</text>`}
 if(lower.length>1)html+=`<polyline points="${lower.map(p=>`${xx(p.vol)},${yy(p.ret)}`).join(' ')}" fill="none" stroke="#91a3bd" stroke-width="2" stroke-dasharray="6 4"/>`;
 if(points.length>1)html+=`<polyline points="${points.map(p=>`${xx(p.vol)},${yy(p.ret)}`).join(' ')}" fill="none" stroke="#65d4bd" stroke-width="3"/>`;
 for(const p of assets)html+=`<circle cx="${xx(p.vol)}" cy="${yy(p.ret)}" r="4" fill="#73a8ff"><title>${esc(p.name)}: return ${pct(p.ret)}, standard deviation ${pct(p.vol)}</title></circle><text x="${xx(p.vol)-5}" y="${yy(p.ret)-9}" text-anchor="end" fill="#91a3bd" font-size="10">${esc(p.name)}</text>`;
 const mark=(p,color,label)=>p?`<circle cx="${xx(p.vol)}" cy="${yy(p.ret)}" r="6" fill="${color}" stroke="#101c2e" stroke-width="2"><title>${label}: annualized arithmetic return ${pct(p.ret)}, standard deviation ${pct(p.vol)}${p.w?'; '+p.w.map((v,i)=>data.names[i]+' '+pct(v)).join(', '):''}</title></circle>`:'';
 html+=mark(frontier.minVariance,'#c6a5ed','Minimum variance')+mark(bestMix,'#d9bc7d','Maximum Sharpe on frontier')+mark(current,'#fff','Your portfolio');
 html+=`<text x="${w/2}" y="${h-7}" text-anchor="middle" font-size="11" fill="#91a3bd">Annualized standard deviation</text><text x="${l}" y="12" font-size="10" fill="#91a3bd">Annualized expected return</text>`;
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Long-only efficient frontier with minimum variance, maximum Sharpe and your portfolio">${html}</svg>`;
}

function drawFrontierHistory(){
 const result=Q.trailingFrontiers(basket.map(symbol=>cache.get(symbol)),rangeEnd,[15,10,5,3,1],riskFree()),palette=['#73a8ff','#65d4bd','#d9bc7d','#c6a5ed','#f09291'],valid=result.windows.filter(x=>x.available),skipped=result.windows.filter(x=>!x.available);
 frontierHistoryResult=result;drawWeightHistory();
 $('frontierHistoryLegend').innerHTML=result.windows.map((x,i)=>`<span class="${x.available?'':'unavailable-window'}"><i style="background:${x.available?palette[i]:'#64748b'}"></i>${x.label}${x.available?'':' · unavailable'}</span>`).join('');
 $('frontierHistoryCoverage').innerHTML='<table><thead><tr><th>Window</th><th>From</th><th>To</th><th>Daily returns</th></tr></thead><tbody>'+result.windows.map(x=>`<tr><th>${x.label}</th><td>${x.available?x.start:'Insufficient history'}</td><td>${x.available?x.end:'—'}</td><td>${x.available?x.observations:'—'}</td></tr>`).join('')+'</tbody></table>';
 $('frontierHistoryNote').textContent=`${basket.join(' · ')} · End date: ${result.end||'no shared date'}. Windows use full available history, independently of the main chart’s start date. Long-only, fully invested. Markers show minimum variance.${skipped.length?' Omitted: '+skipped.map(x=>x.label).join(', ')+' — insufficient shared history.':''} Historical estimates, not forecasts.`;
 if(!valid.length){$('frontierHistoryChart').innerHTML='<p class="empty-chart">Not enough shared history for any of these windows. Choose an earlier-listed asset or a later end date.</p>';return}
 const all=valid.flatMap(x=>x.frontier.points),{el,w,h}=dimensions('frontierHistoryChart'),l=65,r=20,t=25,b=48,pw=w-l-r,ph=h-t-b,maxX=Math.max(.001,...all.map(p=>p.vol))*1.12,minY=Math.min(0,...all.map(p=>p.ret))-.01,maxY=Math.max(0,...all.map(p=>p.ret))+.02,xx=v=>l+v/maxX*pw,yy=v=>t+(maxY-v)/(maxY-minY)*ph;
 let html='';for(let i=0;i<6;i++){const yv=minY+(maxY-minY)*i/5,xv=maxX*i/5;html+=`<line x1="${l}" x2="${w-r}" y1="${yy(yv)}" y2="${yy(yv)}" stroke="#243148"/><text x="${l-8}" y="${yy(yv)+4}" text-anchor="end" fill="#91a3bd" font-size="11">${pct(yv,0)}</text><text x="${xx(xv)}" y="${h-28}" text-anchor="middle" fill="#91a3bd" font-size="11">${pct(xv,0)}</text>`}
 result.windows.forEach((window,i)=>{if(!window.available)return;const points=window.frontier.points,color=palette[i],p=window.frontier.minVariance;html+=`<polyline points="${points.map(p=>`${xx(p.vol)},${yy(p.ret)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5"><title>${window.label}: ${window.start} to ${window.end}; ${window.observations} daily returns</title></polyline><circle cx="${xx(p.vol)}" cy="${yy(p.ret)}" r="4" fill="${color}"><title>${window.label} minimum variance: annualized expected return ${pct(p.ret)}, standard deviation ${pct(p.vol)}</title></circle>`;
 for(const point of points)html+=`<circle cx="${xx(point.vol)}" cy="${yy(point.ret)}" r="4" fill="transparent"><title>${window.label}: annualized expected return ${pct(point.ret)}, standard deviation ${pct(point.vol)}; ${point.w.map((v,j)=>basket[j]+' '+pct(v)).join(', ')}</title></circle>`;
 });
 html+=`<text x="${l}" y="13" font-size="11" fill="#91a3bd">Annualized expected return</text><text x="${w/2}" y="${h-7}" text-anchor="middle" font-size="11" fill="#91a3bd">Annualized standard deviation</text>`;
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Efficient frontier comparison across trailing 15, 10, 5, 3 and 1 year windows">${html}</svg>`;
}

function drawWeightHistory(){
 const result=frontierHistoryResult;if(!result)return;const mode=$('weightHistoryMode').value,label=mode==='maxSharpe'?'Maximum Sharpe':'Minimum variance',windows=result.windows.map(x=>({...x,allocation:x.available?x.frontier[mode]:null})),usable=windows.filter(x=>x.allocation);
 $('weightHistoryLegend').innerHTML=basket.map((symbol,i)=>`<span><i style="background:${colors[i]}"></i>${esc(symbol)}</span>`).join('');
 $('weightHistoryNote').textContent=`${label} portfolios · End date: ${result.end||'no shared date'} · Each available bar sums to 100%. Range is the largest minus smallest weight across available windows, in percentage points. Displayed values are rounded; totals use unrounded weights.${mode==='maxSharpe'?' Sharpe uses the risk-free rate of '+pct(riskFree())+'; the optimum is selected on the efficient branch.':''}`;
 const {el,w,h}=dimensions('weightHistoryChart'),l=48,r=16,t=26,b=38,pw=w-l-r,ph=h-t-b,step=pw/Math.max(1,windows.length),bw=Math.min(100,step*.64),y=v=>t+(1-v)*ph;
 let html='';for(let i=0;i<=4;i++){const v=i/4,yy=y(v);html+=`<line x1="${l}" x2="${w-r}" y1="${yy}" y2="${yy}" stroke="#243148"/><text x="${l-8}" y="${yy+4}" text-anchor="end" fill="#91a3bd" font-size="11">${pct(v,0)}</text>`}
 windows.forEach((window,k)=>{const cx=l+(k+.5)*step,x=cx-bw/2;html+=`<text x="${cx}" y="${h-12}" text-anchor="middle" fill="#91a3bd" font-size="12">${window.label}</text>`;
 if(!window.allocation){html+=`<rect x="${x}" y="${t}" width="${bw}" height="${ph}" fill="#172134" stroke="#64748b" stroke-dasharray="5 4"/><text x="${cx}" y="${t+ph/2}" text-anchor="middle" fill="#91a3bd" font-size="11">N/A</text>`;return}
 let cumulative=0;window.allocation.w.forEach((weight,i)=>{if(weight<=0)return;const top=y(cumulative+weight),height=weight*ph;html+=`<rect x="${x}" y="${top}" width="${bw}" height="${height}" fill="${colors[i]}"><title>${window.label} · ${esc(basket[i])}: ${pct(weight,2)} · ${label}</title></rect>`;if(height>=24&&bw>=45)html+=`<text x="${cx}" y="${top+height/2+4}" text-anchor="middle" fill="#081322" font-size="11" font-weight="600" pointer-events="none">${pct(weight,0)}</text>`;cumulative+=weight});html+=`<text x="${cx}" y="${t-9}" text-anchor="middle" fill="#edf2fa" font-size="11">100%</text>`;
 });
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label} asset weights summing to 100 percent across 15, 10, 5, 3 and 1 year lookbacks">${html}</svg>`;
 $('weightHistoryTable').innerHTML='<table><thead><tr><th>Asset</th>'+windows.map(x=>`<th>${x.label}</th>`).join('')+'<th>Range (pp)</th></tr></thead><tbody>'+basket.map((symbol,i)=>{const weights=usable.map(x=>x.allocation.w[i]),range=weights.length>1?100*(Math.max(...weights)-Math.min(...weights)):null;return`<tr><th><span style="color:${colors[i]}">${esc(symbol)}</span></th>${windows.map(x=>`<td>${x.allocation?pct(x.allocation.w[i],1):'—'}</td>`).join('')}<td>${num(range,1)}</td></tr>`}).join('')+'<tr><th>Total</th>'+windows.map(x=>`<td>${x.allocation?pct(x.allocation.w.reduce((sum,w)=>sum+w,0),1):'—'}</td>`).join('')+'<td>—</td></tr></tbody></table>';
}
$('weightHistoryMode').addEventListener('change',drawWeightHistory);

function drawRisk(){const r=portfolioReturns(),c=Number($('confidence').value),v=Number($('riskValue').value),h=Q.historical(r,c),s=Q.stats(r);$('riskMetrics').innerHTML=metric(`Historical VaR · ${pct(c,0)}`,pct(h.var,2),`${money(h.var*v)} · one daily observation`,'negative')+metric('Expected shortfall',pct(h.es,2),`${money(h.es*v)} · average tail loss`,'negative')+metric('Worst observed day',pct(s.worst,2),`${money(s.worst*v)} portfolio impact`,'negative')+metric('Tail observations',String(h.tail),`Out of ${r.length}; limited sample`);lineChart('drawdownChart',[{values:Q.drawdowns(Q.wealth(r)),color:colors[4],width:2}],{format:x=>pct(x,0),first:data.dates[0],last:data.dates.at(-1),zero:true});histChart('riskHist',r,h.cutoff);$('shockControls').innerHTML=data.names.map((name,i)=>`<label>${esc(name)} shock (%)<input type="number" data-shock="${i}" min="-100" max="500" step="1" value="${shocks[i]}"></label>`).join('');drawStress();}
function drawStress(){const shock=normalized().reduce((s,w,i)=>s+w*shocks[i]/100,0);$('shockResult').textContent=pct(shock,2);$('shockResult').style.color=shock<0?'var(--coral)':'var(--teal)';$('shockMoney').textContent=money(shock*Number($('riskValue').value));}
function modelExplanation(){const gbm=$('simModel').value==='gbm';$('gbmControls').hidden=!gbm;$('simExplanation').textContent=gbm?'Independent normal log returns with your fixed expected return and volatility. Parameters are assumptions, not forecasts.':'Resamples selected-period daily portfolio returns with replacement. Assumes the past distribution remains relevant; ignores time ordering and volatility clustering.';}
function runSim(){modelExplanation();const initial=Number($('simCapital').value),years=Number($('simYears').value),mu=Number($('simMu').value)/100,vol=Number($('simVol').value)/100;if(!Number.isFinite(initial)||initial<=0||initial>1e8||mu<-.5||mu>.5||!Number.isFinite(mu)||vol<0||vol>1||!Number.isFinite(vol)){toast('Enter valid capital, return and volatility assumptions.');return}const btn=$('runSimulation');btn.disabled=true;btn.textContent='Calculating…';setTimeout(()=>{try{simSettings={initial,years,mode:$('simModel').value,mu,vol,seed:simSeed};simResult=Q.simulate({r:portfolioReturns(),...simSettings});drawSim()}catch(e){toast(e.message)}finally{btn.disabled=false;btn.textContent='Run 600 scenarios';}},25)}
function drawSim(){if(!simResult)return;const z=simResult,s=simSettings;$('simMetrics').innerHTML=metric('Median ending value',money(z.mid.at(-1)),`${s.years}-year simulated horizon`)+metric('10th–90th percentile',`${money(z.low.at(-1))}–${money(z.high.at(-1))}`,'Ending values across 600 paths')+metric('Finishes below start',pct(z.loss),'Simulated frequency, not a guarantee');lineChart('simulationChart',[...z.selected.map(v=>({values:v,color:'#73a8ff',opacity:.06,width:1})),{values:z.mid,color:'#73a8ff',width:2.6}],{format:x=>Math.abs(x)>=1000?'$'+(x/1000).toFixed(0)+'k':money(x),first:'Today',last:`Year ${s.years}`,band:z});$('simNote').textContent=`${s.mode==='bootstrap'?'Historical bootstrap · current portfolio weights':'Geometric Brownian motion · μ '+pct(s.mu)+', σ '+pct(s.vol)} · ${data.demo?'Synthetic input data · ':''}Seed ${s.seed} · No contributions, fees or taxes. Bands show pointwise percentiles.`;}
function updateHeader(){if(!currentStock)return;const sim=active==='simulation';$('period').textContent=sim?'600 paths · 252 steps / year':`${data.dates[0]} — ${data.dates.at(-1)}`;}
function setTab(tab){if(!['assets','portfolio','risk','simulation'].includes(tab))tab='assets';active=tab;document.querySelectorAll('.workspace').forEach(el=>el.hidden=el.id!==tab);document.querySelectorAll('.tool-nav .nav').forEach(el=>{el.classList.toggle('active',el.dataset.tab===tab);el.setAttribute('aria-current',el.dataset.tab===tab?'page':'false')});const info={assets:['Asset explorer','Look beyond the headline return.'],portfolio:['Portfolio builder','Find the balance. Understand the trade-offs.'],risk:['Risk laboratory','Explore the losses that averages can hide.'],simulation:['Scenario simulator','Make uncertainty part of the analysis.']};$('sectionTitle').textContent=info[tab][0];$('sectionDesc').textContent=info[tab][1];updateHeader();if(!currentStock)return;if(tab!=='assets'&&data.dates.length<4){['portfolioMetrics','riskMetrics','simMetrics'].forEach(id=>$(id).innerHTML='<p class="empty-chart">At least three shared daily returns are needed. Choose a wider period.</p>');['portfolioChart','correlations','contributions','frontierChart','drawdownChart','riskHist','simulationChart'].forEach(id=>$(id).innerHTML='');$('applyMix').disabled=true;bestMix=null;$('frontierChart').innerHTML='<p class="empty-chart">At least three shared daily returns are needed. Choose a wider period.</p>';$('frontierNote').textContent='';toast('The portfolio has too few shared observations in this period. Choose a wider range.');if(tab==='portfolio')drawFrontierHistory();return}$('applyMix').disabled=false;if(tab==='assets')drawAsset();if(tab==='portfolio')drawPortfolio();if(tab==='risk')drawRisk();if(tab==='simulation'){if(!simResult)runSim();else drawSim()}history.replaceState(null,'','#'+tab);}
function populate(){
 data.source='S&P 500 market data';
 data.label=catalog?.legacy?'VTI + GLD only · S&P 500 ingestion pending':`${catalog.sp500_available}/${catalog.sp500_total} current S&P 500 securities · up to 20y`;
 $('dataError').hidden=true;weightControls();updatePortfolioSelection();simResult=null;modelExplanation();setTab(active);
}
function buildBasket(){
 const series=basket.map(symbol=>cache.get(symbol)),maps=series.map(a=>new Map(a.dates.map((d,i)=>[d,a.adjusted_close[i]])));
 const dates=series.length?series[0].dates.filter(d=>d>=rangeStart&&d<=rangeEnd&&maps.every(m=>m.has(d))):[];
 data={...data,names:basket,dates,prices:maps.map(m=>dates.map(d=>m.get(d))),demo:false};
}
function applyRange(preset=false){
 const end=$('dateEnd').value||catalog?.latest_date,start=preset?Q.periodStart(end,$('periodSelect').value):$('dateStart').value;
 if(!start||!end||start>end){toast('Choose a valid start date on or before the end date.');return}
 rangeStart=start;rangeEnd=end;$('dateStart').value=start;$('dateEnd').value=end;buildBasket();populate();
}
let matches=[],activeOpt=-1;
const stockLabel=s=>`${s.display_symbol||s.symbol} · ${s.name}`;
function setActive(i){const items=[...$('stockResults').querySelectorAll('li[data-symbol]')];activeOpt=items.length?(i+items.length)%items.length:-1;items.forEach((li,k)=>li.setAttribute('aria-selected',k===activeOpt));const li=items[activeOpt];if(li){$('stockSearch').setAttribute('aria-activedescendant',li.id);li.scrollIntoView({block:'nearest'})}else $('stockSearch').removeAttribute('aria-activedescendant')}
function closeResults(){$('stockResults').hidden=true;$('stockSearch').setAttribute('aria-expanded','false');activeOpt=-1}
function renderCatalog(){
 const box=$('stockResults'),q=$('stockSearch').value.trim().toLowerCase();
 if(!q||!catalog){closeResults();matches=[];return}
 const score=a=>{const t=(a.display_symbol||a.symbol).toLowerCase(),n=a.name.toLowerCase();return t===q?0:t.startsWith(q)?1:n.startsWith(q)?2:n.split(/\s+/).some(w=>w.startsWith(q))?3:t.includes(q)||n.includes(q)?4:9};
 matches=(catalog.assets||[]).filter(a=>a.available&&a.sector!=='Benchmark').map(a=>[score(a),a]).filter(x=>x[0]<9).sort((x,y)=>x[0]-y[0]||x[1].name.localeCompare(y[1].name)).slice(0,8).map(x=>x[1]);
 box.innerHTML=matches.length?matches.map((a,i)=>`<li role="option" id="stockOpt${i}" data-symbol="${esc(a.symbol)}" aria-selected="false"><strong>${esc(a.display_symbol||a.symbol)}</strong><span>${esc(a.name)}</span></li>`).join(''):'<li class="none">No matching company</li>';
 box.hidden=false;$('stockSearch').setAttribute('aria-expanded','true');activeOpt=-1;
}
function pickStock(symbol){const s=catalog.assets.find(a=>a.symbol===symbol);if(!s)return;$('stockSearch').value=stockLabel(s);closeResults();$('stockSearch').blur();chooseStock(symbol)}
function showSelected(){const s=currentStock&&(catalog?.assets||[]).find(a=>a.symbol===currentStock.symbol);$('stockSearch').value=s?stockLabel(s):currentStock?currentStock.symbol:'';$('compareWrap').hidden=!benchmarkSymbol();if(!benchmarkSymbol())$('compareSpx').checked=false}
async function fetchStock(symbol){
 if(cache.has(symbol))return cache.get(symbol);const response=await fetch(`./data/prices/${encodeURIComponent(symbol)}.json`);if(!response.ok)throw Error('Daily history is unavailable for this security.');
 const payload=await response.json();if(!payload.dates||payload.dates.length<2||payload.close.length!==payload.dates.length||payload.adjusted_close.length!==payload.dates.length)throw Error('Invalid history in the database.');cache.set(symbol,payload);return payload;
}
async function chooseStock(symbol){
 const attempt=++loadAttempt;
 try{const stock=await fetchStock(symbol);if(attempt!==loadAttempt)return;currentStock=stock;drawAsset();}
 catch(e){toast(e.message)}finally{}
}
function normalHistogram(id,values){
 const {el,w,h}=dimensions(id),d=Q.distribution(values),l=48,r=12,t=15,b=32,pw=w-l-r,ph=h-t-b,peak=Math.max(...d.density,...d.normal.map(v=>v.y))*1.08,bw=pw/d.bins.length,x=v=>l+(v-d.min)/(d.max-d.min)*pw,y=v=>t+ph*(1-v/peak);let html='';
 for(let i=0;i<4;i++){const v=peak*i/3;html+=`<line x1="${l}" x2="${w-r}" y1="${y(v)}" y2="${y(v)}" stroke="#243148"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end" font-size="10" fill="#91a3bd">${num(v,0)}</text>`}
 d.density.forEach((v,i)=>{html+=`<rect x="${l+i*bw+1}" y="${y(v)}" width="${Math.max(1,bw-2)}" height="${t+ph-y(v)}" fill="#73a8ff" opacity=".65"><title>${pct(d.min+i*d.width,2)} to ${pct(d.min+(i+1)*d.width,2)}: ${d.bins[i]} daily returns</title></rect>`});
 if(d.sigma>0)html+=`<polyline fill="none" stroke="#d9bc7d" stroke-width="2.5" points="${d.normal.map(v=>`${x(v.x).toFixed(2)},${y(v.y).toFixed(2)}`).join(' ')}"/>`;
 for(let i=0;i<3;i++)html+=`<text x="${l+pw*i/2}" y="${h-6}" text-anchor="${i===0?'start':i===2?'end':'middle'}" font-size="10" fill="#91a3bd">${pct(d.min+(d.max-d.min)*i/2,1)}</text>`;
 html+=`<text x="${l}" y="10" font-size="10" fill="#91a3bd">Density</text>`;
 el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily return probability density compared with a fitted normal distribution">${html}</svg>`;
}
function changeWeights(index,value){if(!Number.isFinite(value)||value<0||value>100){toast('Use weights between 0 and 100.');weightControls();return}weights[index]=value;if(weights.every(x=>x===0)){weights=data.names.map(()=>100/data.names.length);toast('A portfolio needs an allocation. Equal weights restored.')}weightControls();simResult=null;if(active==='portfolio')drawPortfolio();if(active==='risk')drawRisk();}
document.querySelectorAll('.tool-nav .nav').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));window.addEventListener('hashchange',()=>setTab(location.hash.slice(1)));
$('stockSearch').addEventListener('input',renderCatalog);
$('stockSearch').addEventListener('focus',e=>{e.target.select();renderCatalog()});
$('stockSearch').addEventListener('blur',()=>{setTimeout(()=>{closeResults();showSelected()},120)});
$('stockSearch').addEventListener('keydown',e=>{if($('stockResults').hidden&&e.key!=='ArrowDown')return;if(e.key==='ArrowDown'){e.preventDefault();if($('stockResults').hidden)renderCatalog();setActive(activeOpt+1)}else if(e.key==='ArrowUp'){e.preventDefault();setActive(activeOpt-1)}else if(e.key==='Enter'){e.preventDefault();const m=matches[Math.max(0,activeOpt)];if(m)pickStock(m.symbol)}else if(e.key==='Escape'){closeResults();showSelected()}});
$('stockResults').addEventListener('mousedown',e=>{const li=e.target.closest('li[data-symbol]');if(li){e.preventDefault();pickStock(li.dataset.symbol)}});
$('compareSpx').addEventListener('change',drawAsset);
$('volWindow').addEventListener('change',()=>{const a=assetData();if(a&&a.r.length>=2)drawVol(a)});
$('rf').addEventListener('change',()=>{if(!Number.isFinite(Number($('rf').value))||Number($('rf').value)<-10||Number($('rf').value)>30){$('rf').value=4;toast('Risk-free rate restored to 4%.')}if(active==='assets')drawAsset();if(active==='portfolio')drawPortfolio()});
$('periodSelect').addEventListener('change',()=>{if($('periodSelect').value==='custom')return;$('dateEnd').value=catalog?.latest_date||rangeEnd;applyRange(true)});
['dateStart','dateEnd'].forEach(id=>$(id).addEventListener('change',()=>{$('periodSelect').value='custom'}));
$('applyDates').addEventListener('click',()=>applyRange());
$('addToPortfolio').addEventListener('click',()=>{if(!currentStock)return;if(basket.includes(currentStock.symbol)){toast('This asset is already in the portfolio.');return}if(basket.length>=8){toast('Use up to eight assets in one portfolio.');return}basket.push(currentStock.symbol);weights=weights.map(w=>w*.9);weights.push(10);shocks.push(-10);buildBasket();populate();toast('Asset added. Open Portfolio to adjust the weights.');});
$('weightControls').addEventListener('change',e=>{if(e.target.dataset.weight!==undefined)changeWeights(Number(e.target.dataset.weight),Number(e.target.value));if(e.target.dataset.slider!==undefined)changeWeights(Number(e.target.dataset.slider),Number(e.target.value))});
$('equalWeights').addEventListener('click',()=>{weights=data.names.map(()=>100/data.names.length);weightControls();simResult=null;drawPortfolio()});$('applyMix').addEventListener('click',()=>{weights=bestMix.w.map(x=>Number((100*x).toFixed(3)));weightControls();simResult=null;drawPortfolio();toast('Maximum Sharpe weights applied.');});
['confidence','riskValue'].forEach(id=>$(id).addEventListener('change',()=>{const v=Number($('riskValue').value);if(!Number.isFinite(v)||v<=0||v>1e9){$('riskValue').value=100000;toast('Portfolio value restored to $100,000.')}drawRisk()}));$('shockControls').addEventListener('input',e=>{if(e.target.dataset.shock===undefined)return;const v=Number(e.target.value);if(!Number.isFinite(v)||v< -100||v>500)return;shocks[Number(e.target.dataset.shock)]=v;drawStress()});$('shockControls').addEventListener('change',e=>{if(e.target.dataset.shock!==undefined)drawRisk()});
$('simModel').addEventListener('change',()=>{modelExplanation();simResult=null;runSim()});['simCapital','simYears','simMu','simVol'].forEach(id=>$(id).addEventListener('change',runSim));$('runSimulation').addEventListener('click',()=>{simSeed++;runSim()});
$('assetExport').addEventListener('click',()=>{const a=assetData();download('quant-lab-asset-returns.csv',csv([['Date','Asset','Simple return'],...a.r.map((v,i)=>[a.dates[i+1],a.symbol,v])]));});$('portfolioExport').addEventListener('click',()=>{const r=portfolioReturns(),s=Q.stats(r,riskFree()),h=Q.historical(r,.95);download('quant-lab-portfolio-report.csv',csv([['Metric','Value','Notes'],['Data source',data.source,data.label],['Dates',`${data.dates[0]} / ${data.dates.at(-1)}`,'Daily observations assumed'],...data.names.map((name,i)=>['Weight: '+name,normalized()[i],'Normalized allocation']),['Annualized return (CAGR)',s.cagr,'Constant daily weights; 252 trading days per year'],['Annualized standard deviation',s.vol,'252 observations per year'],['Sharpe',s.sharpe,'Annual risk-free rate '+riskFree()],['Maximum drawdown',s.drawdown,''],['Historical VaR 95%',h.var,'Nearest rank; one-observation horizon'],['Expected shortfall 95%',h.es,'Average at or below cutoff'],['Limitations','No transaction costs, taxes, slippage or FX conversion','Educational analysis']]));toast('Portfolio report exported.')});
function methods(){$('methodsDialog').showModal()}$('methodsBtn').addEventListener('click',methods);;$('closeMethods').addEventListener('click',()=>$('methodsDialog').close());$('methodsDialog').addEventListener('click',e=>{if(e.target===$('methodsDialog')){const b=$('methodsDialog').getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('methodsDialog').close()}});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(active==='assets')drawAsset();if(active==='portfolio')drawPortfolio();if(active==='risk')drawRisk();if(active==='simulation')drawSim()},150)});active=location.hash.slice(1)||'assets';setTab(active);

async function loadDatabase(notify=false){
 const attempt=++loadAttempt,previous=notify&&currentStock?{symbol:currentStock.symbol,basket:[...basket],weights:[...weights],shocks:[...shocks],start:rangeStart,end:rangeEnd}:null;if(notify)cache.clear();
 try{
  const response=await fetch('./data/catalog.json?v='+Date.now());if(!response.ok)throw Error('Market catalog unavailable');const next=await response.json();
  next.latest_date=next.assets.filter(a=>a.available).map(a=>a.last_date).sort().at(-1);if(!next.latest_date)throw Error('No securities available in database');
  const first=next.assets.find(a=>a.symbol===previous?.symbol&&a.available)||next.assets.find(a=>a.symbol==='AAPL'&&a.available)||next.assets.find(a=>a.available);
  const initial=(previous?.basket||['VTI','GLD']).filter(symbol=>next.assets.some(a=>a.symbol===symbol&&a.available));if(!initial.length)initial.push(first.symbol);
  const loaded=await Promise.all([...new Set([...initial,first.symbol])].map(fetchStock));if(attempt!==loadAttempt)return;
  catalog=next;basket=initial;currentStock=cache.get(first.symbol);weights=previous?basket.map(symbol=>previous.weights[previous.basket.indexOf(symbol)]||0):basket.length===2?[60,40]:[100];if(weights.every(w=>w===0))weights=basket.map(()=>100/basket.length);shocks=previous?basket.map(symbol=>previous.shocks[previous.basket.indexOf(symbol)]??-10):basket.map((_,i)=>i===0?-20:8);
  rangeEnd=previous&&$('periodSelect').value==='custom'?previous.end:next.latest_date;rangeStart=previous&&$('periodSelect').value==='custom'?previous.start:Q.periodStart(rangeEnd,$('periodSelect').value==='custom'?'1y':$('periodSelect').value);
  $('dateStart').value=rangeStart;$('dateEnd').value=rangeEnd;$('dateEnd').max=next.latest_date;$('dateStart').max=next.latest_date;
  showSelected();buildBasket();populate();if(notify)toast('Database reloaded.');
 }catch(error){
  if(attempt!==loadAttempt)return;
  try{
   const response=await fetch('./data/daily-prices.csv');if(!response.ok)throw error;const legacy=Q.parseCSV(await response.text());
   legacy.names.forEach((symbol,i)=>cache.set(symbol,{symbol,name:symbol,dates:legacy.dates,close:legacy.prices[i],adjusted_close:legacy.prices[i],close_available:false}));
   catalog={legacy:true,source:'Existing adjusted-price snapshot',latest_date:legacy.dates.at(-1),assets:legacy.names.map(symbol=>({symbol,name:symbol,available:true,last_date:legacy.dates.at(-1)}))};
   basket=legacy.names;currentStock=cache.get(basket[0]);weights=[60,40];shocks=[-20,8];rangeEnd=catalog.latest_date;rangeStart=Q.periodStart(rangeEnd,'1y');$('dateStart').value=rangeStart;$('dateEnd').value=rangeEnd;showSelected();buildBasket();populate();$('dataError').textContent='The S&P 500 database is being prepared. Only the existing VTI/GLD adjusted-price snapshot is available.';$('dataError').hidden=false;
  }catch(e){$('dataError').textContent='The market database could not be loaded. Please try Reload database.';$('dataError').hidden=false;}
 }finally{}
}
loadDatabase();

$('weightControls').addEventListener('click',e=>{if(e.target.dataset.remove===undefined)return;if(basket.length===1){toast('Keep at least one asset in the portfolio.');return}const i=Number(e.target.dataset.remove);basket.splice(i,1);weights.splice(i,1);shocks.splice(i,1);if(weights.every(w=>w===0))weights=basket.map(()=>100/basket.length);buildBasket();populate()});

// Portfolio selection is independent from the asset explorer.
let pendingPortfolio=new Set(),portfolioMatches=[],portfolioOption=-1;
function closePortfolioResults(){$('portfolioResults').hidden=true;$('portfolioSearch').setAttribute('aria-expanded','false');$('portfolioSearch').removeAttribute('aria-activedescendant');portfolioOption=-1}
function updatePortfolioSelection(){
 $('portfolioCount').textContent=`${basket.length} / 8 assets`;
 $('pendingAssets').innerHTML=[...pendingPortfolio].map(symbol=>`<button class="pending-chip" data-pending="${esc(symbol)}" aria-label="Deselect ${esc(symbol)}">${esc(symbol)} ×</button>`).join('');
 $('addPortfolioAssets').disabled=!pendingPortfolio.size;$('addPortfolioAssets').textContent=pendingPortfolio.size?`Add ${pendingPortfolio.size} selected asset${pendingPortfolio.size>1?'s':''}`:'Add selected assets';
 const n=data.dates.length;$('portfolioHistory').textContent=n?`${basket.join(' · ')} — shared history: ${data.dates[0]} to ${data.dates.at(-1)} (${n-1} daily returns).${n<61?' Short samples can produce unstable estimates.':''}`:'No shared prices in this period. Choose a wider period or remove an asset.';
}
function renderPortfolioResults(){
 const q=$('portfolioSearch').value.trim().toLowerCase();if(!q||!catalog){closePortfolioResults();return}
 const score=a=>{const t=(a.display_symbol||a.symbol).toLowerCase(),n=a.name.toLowerCase();return t===q?0:t.startsWith(q)?1:n.startsWith(q)?2:n.includes(q)?3:9};
 portfolioMatches=catalog.assets.filter(a=>a.available&&a.sector!=='Benchmark').map(a=>[score(a),a]).filter(x=>x[0]<9).sort((a,b)=>a[0]-b[0]||a[1].symbol.localeCompare(b[1].symbol)).slice(0,8).map(x=>x[1]);
 $('portfolioResults').innerHTML=portfolioMatches.length?portfolioMatches.map((a,i)=>`<li id="portfolioOpt${i}" role="option" aria-selected="${basket.includes(a.symbol)||pendingPortfolio.has(a.symbol)}" aria-disabled="${basket.includes(a.symbol)}" data-symbol="${esc(a.symbol)}"><strong>${basket.includes(a.symbol)||pendingPortfolio.has(a.symbol)?'✓ ':''}${esc(a.display_symbol||a.symbol)}</strong><span>${esc(a.name)}${basket.includes(a.symbol)?' · Added':''}</span></li>`).join(''):'<li class="none">No matching asset</li>';
 $('portfolioResults').hidden=false;$('portfolioSearch').setAttribute('aria-expanded','true');portfolioOption=-1;
}
function togglePortfolioAsset(symbol){if(basket.includes(symbol))return;if(pendingPortfolio.has(symbol))pendingPortfolio.delete(symbol);else if(basket.length+pendingPortfolio.size<8)pendingPortfolio.add(symbol);else{toast('Select up to eight assets. Remove one to add another.');return}updatePortfolioSelection();renderPortfolioResults()}
$('portfolioSearch').addEventListener('input',renderPortfolioResults);
$('portfolioSearch').addEventListener('focus',renderPortfolioResults);
$('portfolioSearch').addEventListener('keydown',e=>{
 if(e.key==='Escape'){closePortfolioResults();return}
 if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;if($('portfolioResults').hidden){if(e.key!=='Enter')renderPortfolioResults();else return}if(!portfolioMatches.length)return;e.preventDefault();
 if(e.key==='Enter'){togglePortfolioAsset(portfolioMatches[Math.max(0,portfolioOption)].symbol);return}
 const items=[...$('portfolioResults').querySelectorAll('[data-symbol]')];portfolioOption=(portfolioOption+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items.forEach((li,i)=>li.classList.toggle('focused',i===portfolioOption));const li=items[portfolioOption];$('portfolioSearch').setAttribute('aria-activedescendant',li.id);li.scrollIntoView({block:'nearest'});
});
$('portfolioResults').addEventListener('mousedown',e=>{const li=e.target.closest('[data-symbol]');if(li){e.preventDefault();togglePortfolioAsset(li.dataset.symbol)}});
document.addEventListener('click',e=>{if(!e.target.closest('.portfolio-picker .combo'))closePortfolioResults()});
$('pendingAssets').addEventListener('click',e=>{const button=e.target.closest('[data-pending]');if(button){pendingPortfolio.delete(button.dataset.pending);updatePortfolioSelection();renderPortfolioResults()}});
$('addPortfolioAssets').addEventListener('click',async()=>{
 const selected=[...pendingPortfolio].filter(s=>!basket.includes(s));if(!selected.length)return;const button=$('addPortfolioAssets');button.disabled=true;button.textContent='Loading assets…';
 try{await Promise.all(selected.map(fetchStock));const additions=selected.filter(s=>!basket.includes(s));if(basket.length+additions.length>8)throw Error('Use up to eight assets. Remove one before adding more.');basket.push(...additions);weights=basket.map(()=>100/basket.length);shocks=basket.map(()=>-10);selected.forEach(s=>pendingPortfolio.delete(s));$('portfolioSearch').value='';closePortfolioResults();buildBasket();populate();toast('Assets added with equal weights. Adjust the weights below.')}catch(e){toast(e.message)}finally{updatePortfolioSelection()}
});
