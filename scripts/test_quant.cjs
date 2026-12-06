const assert=require('node:assert/strict'),Q=require('../docs/tools/quant.js');
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
near(Q.variance([1,2,3]),1);near(Q.covariance([1,2,3],[2,4,6]),2);
assert.deepEqual(Q.returns([100,110,99]).map(v=>Number(v.toFixed(5))),[.1,-.1]);
near(Q.stats([.1,-.1]).total,-.01);near(Q.stats([.1,-.1]).drawdown,-.1);
assert.deepEqual(Q.drawdowns([100,120,90,125]),[0,0,-.25,0]);
const h=Q.historical([-.1,-.05,0,.05,.1],.8);near(h.var,.1);near(h.es,.1);
const a=[.01,-.02,.03,-.01],b=[-.01,.02,-.03,.01],p=Q.portfolio([a,b],[.75,.25]);
near(p[0],.005);near(p[1],-.01);near(Q.riskContributions([a,b],[.75,.25]).reduce((s,v)=>s+v,0),1);
const raw='Date,A,B\n'+Array.from({length:31},(_,i)=>`${new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)},${100+i},${200+i}`).join('\n');
assert.equal(Q.parseCSV(raw).dates.length,31);assert.throws(()=>Q.parseCSV(raw.replace('2026-01-02','2026-01-01')),/ascending/);assert.throws(()=>Q.parseCSV(raw.replace(',101,201',',,201')),/positive/);
assert.throws(()=>Q.parseCSV(raw.replace('2026-01-31','2026-02-30')),/valid/);assert.throws(()=>Q.parseCSV(raw.replace('Date,A,B','Date,A,A')),/unique/);
const demo=Q.demo();assert.equal(demo.dates.length,757);assert.ok(demo.prices.flat().every(x=>x>0));
const r=Q.portfolio(demo.prices.map(Q.returns),[.6,.3,.1]),sim=Q.simulate({r,initial:10000,years:1,paths:20});
assert.equal(sim.final.length,20);assert.ok(sim.low.every((v,i)=>v<=sim.mid[i]&&sim.mid[i]<=sim.high[i]));assert.deepEqual(sim,Q.simulate({r,initial:10000,years:1,paths:20}));
const flat=Q.simulate({r:[0],initial:10000,years:2,paths:10,mode:'gbm',mu:0,vol:0});assert.ok(flat.final.every(x=>x===10000));
const samples=Q.sampledPortfolios(demo.prices.map(Q.returns));assert.equal(samples.length,654);samples.forEach(x=>near(x.w.reduce((a,b)=>a+b,0),1));
console.log('Passed: sample moments, compounding, drawdowns, historical tails, weights, risk contributions, CSV validation, simulation reproducibility, allocation sampling.');

const fs=require('node:fs'),snapshot=Q.parseCSV(fs.readFileSync(require('node:path').join(__dirname,'../docs/tools/data/daily-prices.csv'),'utf8'));
assert.deepEqual(snapshot.names,['VTI','GLD']);assert.equal(snapshot.dates.length,5532);
const source=Object.fromEntries(fs.readFileSync(require('node:path').join(__dirname,'../data/portfolio-construction/VTI.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(line=>line.split(',')));
snapshot.dates.forEach((d,i)=>near(snapshot.prices[0][i],Number(source[d])));
console.log('Passed: aligned historical data matches repository source.');

assert.equal(Q.periodStart('2024-03-31','1m'),'2024-02-29');assert.equal(Q.periodStart('2025-03-31','1m'),'2025-02-28');assert.equal(Q.periodStart('2024-02-29','1y'),'2023-02-28');assert.equal(Q.periodStart('2026-11-13','3m'),'2026-08-13');assert.equal(Q.periodStart('2026-11-13','10y'),'2016-11-13');
const dist=Q.distribution([-.03,-.01,0,.01,.03]);near(dist.density.reduce((a,b)=>a+b,0)*dist.width,1);near(dist.mu,0);near(dist.normal[100].y,1/(dist.sigma*Math.sqrt(2*Math.PI)));assert.ok(Q.distribution([0,0,0]).density.every(Number.isFinite));
console.log('Passed: calendar period boundaries, leap years, histogram density and fitted normal scaling.');

{const rv=Q.rollingVol([.01,-.01,.01,-.01],2);assert.equal(rv.length,4);assert.equal(rv[0],null);near(rv[1],Math.sqrt(.0002)*Math.sqrt(252),1e-9);
const ew=Q.ewmaVol(Array(40).fill(.01));assert.equal(ew.length,40);assert.equal(ew[19],null);near(ew.at(-1)**2/252,(1-.94**20)*1e-4,1e-12);console.log('Passed: rolling and EWMA volatility.')}

// Orthogonal shocks give a closed-form two-asset frontier to compare against.
const x=[1,-1,1,-1],y=[1,1,-1,-1],ra=x.map(z=>.0003+.01*z),rb=y.map(z=>.0007+.02*z),ef=Q.efficientFrontier([ra,rb],.02);
const va=Q.variance(ra)*252,vb=Q.variance(rb)*252,wa=vb/(va+vb);
near(ef.minVariance.w[0],wa,1e-7);near(ef.minVariance.vol,Math.sqrt(va*vb/(va+vb)),1e-8);
assert.equal(ef.points.length,81);
for(const p of ef.points){near(p.w.reduce((a,b)=>a+b,0),1);assert.ok(p.w.every(v=>v>=0));const w=(ef.means[1]-p.ret)/(ef.means[1]-ef.means[0]);near(p.vol,Math.sqrt(w*w*va+(1-w)**2*vb),1e-7)}
const tangentA=(ef.means[0]-.02)/va,tangentB=(ef.means[1]-.02)/vb;near(ef.maxSharpe.w[0],tangentA/(tangentA+tangentB),1e-6);
const dup=Q.efficientFrontier([ra,ra,rb]);assert.ok(dup.points.every(p=>Number.isFinite(p.vol)&&p.w.every(v=>v>=0)));
assert.equal(Q.efficientFrontier([ra]).points.length,1);assert.throws(()=>Q.efficientFrontier([ra,rb.slice(1)]),/shared/);
const many=Q.efficientFrontier(demo.prices.map(Q.returns));for(let i=1;i<many.points.length;i++){assert.ok(many.points[i].ret>=many.points[i-1].ret-1e-8);assert.ok(many.points[i].vol>=many.points[i-1].vol-1e-8)}
console.log('Passed: analytical minimum variance, entire two-asset frontier, maximum Sharpe, duplicate assets, one asset and efficient-branch monotonicity.');

const series=['VTI','GLD'].map(symbol=>JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../docs/tools/data/prices/'+symbol+'.json'),'utf8')));
const horizons=Q.trailingFrontiers(series,'2026-12-04');assert.deepEqual(horizons.windows.map(x=>x.label),['15y','10y','5y','3y','1y']);assert.ok(horizons.windows.every(x=>x.available&&x.end===horizons.end&&x.frontier.points.length===81));
for(const window of horizons.windows){const maps=series.map(s=>new Map(s.dates.map((d,i)=>[d,s.adjusted_close[i]]))),dates=series[0].dates.filter(d=>d>=window.requestedStart&&d<=horizons.end&&maps.every(m=>m.has(d)));const expected=Q.efficientFrontier(maps.map(m=>Q.returns(dates.map(d=>m.get(d)))));near(window.frontier.minVariance.vol,expected.minVariance.vol);assert.equal(window.observations,dates.length-1)}
const short=series.map(s=>{const i=s.dates.findIndex(d=>d>='2024-01-01');return{dates:s.dates.slice(i),adjusted_close:s.adjusted_close.slice(i)}}),limited=Q.trailingFrontiers(short,'2026-12-04');assert.deepEqual(limited.windows.filter(x=>x.available).map(x=>x.label),['1y']);
const past=Q.trailingFrontiers(series,'2020-12-05');assert.ok(past.end<='2020-12-05');assert.ok(past.windows.filter(x=>x.available).every(x=>x.end===past.end));assert.equal(past.windows[0].available,false);assert.equal(Q.trailingFrontiers(series,'2000-01-01').end,null);assert.ok(Q.trailingFrontiers(series,'2000-01-01').windows.every(x=>!x.available));assert.equal(Q.trailingFrontiers(series,'2030-01-01').end,horizons.end);
console.log('Passed: trailing horizon alignment, independent frontier estimates, insufficient listing history, historical end dates and no future observations.');

const full=Q.efficientFrontier([ra,rb],.02,81,true);assert.equal(full.lower.length,81);near(full.lower[0].ret,Math.min(...full.means));near(full.lower.at(-1).vol,full.minVariance.vol);for(const p of full.lower){const w=(full.means[1]-p.ret)/(full.means[1]-full.means[0]);near(p.vol,Math.sqrt(w*w*va+(1-w)**2*vb),1e-7)}
const current=Q.trailingFrontiers(series,'2026-12-04',[1]).windows[0].frontier;assert.ok(current.points.length>1);const main=Q.efficientFrontier(series.map(s=>Q.returns(s.adjusted_close.slice(s.dates.findIndex(d=>d>='2025-12-04')))),.04,81,true);assert.ok(main.lower.length>1);assert.ok(Math.max(...main.lower.map(p=>p.vol))-Math.min(...main.lower.map(p=>p.vol))>.01);assert.throws(()=>Q.efficientFrontier([[.01,.02],[.02,.03]]),/three shared/);
console.log('Passed: complete minimum-variance boundary, analytical lower branch, short default efficient segment and minimum sample guard.');
