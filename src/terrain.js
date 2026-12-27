/* ГНБ по абсолютным отметкам трубы. Расчётную поверхность строим только
   из опорных высот выбранных слоёв. Исходная геоподоснова не изменяется. */
(function(){
'use strict';
const I=window.ICH, cache=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const key=p=>p.x.toFixed(4)+'/'+p.y.toFixed(4);
const tail=name=>name.split(/[|$]/).at(-1).trim();
const relief=name=>/^(?:[0-9._ -]+)?(?:горизонтали|рельеф|отметки[ _-]+(?:земли|рельефа|высот)|высотные[ _-]+(?:отметки|точки)|земля|ground|terrain|spot[ _-]*(?:height|elevation)s?|relief|dtm)$/i.test(tail(name).replace(/ё/gi,'е'));
const valid=p=>Number.isFinite(p.x)&&Number.isFinite(p.y);
const positive=v=>/^\d+(?:[.,]\d+)?$/.test(String(v).trim()) && I.num(v)>0?I.num(v):null;
function collect(G){
  if(cache.has(G))return cache.get(G);
  const layers=new Map();
  function layer(l){
    if(!layers.has(l))layers.set(l,{name:l,auto:relief(l),anchors:[],labels:[]});
    return layers.get(l);
  }
  I.explode(G,null,t=>{
    if(t.t!=='T'||!valid(t)||!/^[-+]?\d{1,4}[.,]\d{1,3}$/.test(t.s.trim()))return;
    const H=I.num(t.s);
    if(H!=null && H!==0)layer(t.l).labels.push({...t,H});
  },{anchor:p=>{
    if(!valid(p))return;
    if(p.t==='POINT'||/^(?:piket|пикет|отм|высот|spot|ground)/i.test(tail(p.block))||Number.isFinite(p.H))
      layer(p.l).anchors.push(p);
  }});
  for(const [name,l] of layers)if(!l.labels.length && !l.anchors.some(p=>Number.isFinite(p.H)))layers.delete(name);
  const entry={layers,surfaces:new Map()};
  cache.set(G,entry);
  return entry;
}
// Подпись у пикета бывает сдвинута или повёрнута. Её координаты служат
// только для поиска знака. Для интерполяции используем центр знака.
function readLayer(l){
  const pool=new Map(), buckets=new Map(), step=6;
  let rejected=0;
  function put(p){
    if(!pool.has(key(p)))pool.set(key(p),{x:p.x,y:p.y,l:l.name,block:p.block||'',values:new Set()});
    const v=pool.get(key(p));
    if(Number.isFinite(p.H))v.values.add(I.rnd(p.H,4));
    return v;
  }
  for(const p of l.anchors)put(p);
  for(const p of pool.values()){
    const k=Math.floor(p.x/step)+'/'+Math.floor(p.y/step);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(p);
  }
  for(const t of l.labels){
    if(!l.anchors.length){put(t).byText=true;continue;}
    const angle=t.ang*Math.PI/180, ca=Math.cos(angle),sa=Math.sin(angle);
    const dx=(1-t.al)*1.6*t.h, dy=(t.v===3?-.5:t.v===2?0:.5)*t.h;
    const mid={x:t.x+dx*ca-dy*sa,y:t.y+dx*sa+dy*ca};
    const radius=Math.min(6,Math.max(1.2,4*t.h)), hits=[];
    for(let i=Math.floor(mid.x/step)-1;i<=Math.floor(mid.x/step)+1;i++)
      for(let j=Math.floor(mid.y/step)-1;j<=Math.floor(mid.y/step)+1;j++)
        for(const p of buckets.get(i+'/'+j)||[]){
          const d=distance(mid,p);
          if(d<=radius)hits.push({p,d});
        }
    hits.sort((a,b)=>a.d-b.d);
    if(!hits.length){rejected++;continue;}
    if(hits.length>1 && hits[1].d-hits[0].d<.15*t.h){
      for(const h of hits)if(h.d-hits[0].d<.15*t.h)h.p.uncertain=true;
      rejected++;continue;
    }
    const p=hits[0].p;
    p.values.add(t.H);
  }
  return {pool,rejected};
}
// Триангуляция Делоне. Координаты окружности считаются относительно
// вершины для устойчивости при больших значениях X, Y.
function triangle(a,b,c){
  const u=b.x-a.x,v=b.y-a.y,s=c.x-a.x,t=c.y-a.y,D=u*t-v*s;
  if(Math.abs(D)<1e-10)return null;
  const h=u*u+v*v,k=s*s+t*t,x=(h*t-v*k)/(2*D),y=(u*k-h*s)/(2*D);
  return {a,b,c,u,v,s,t,D,x:a.x+x,y:a.y+y,r2:x*x+y*y,edge:a.x+x+Math.hypot(x,y)};
}
function triangulate(points){
  if(points.length<3)return [];
  const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
  let lo=Infinity,hi=-Infinity;
  sorted.forEach((p,i)=>{lo=Math.min(lo,p.y);hi=Math.max(hi,p.y);p.id=i;});
  const x=(sorted[0].x+sorted.at(-1).x)/2,y=(hi+lo)/2;
  const r=64*Math.max(sorted.at(-1).x-sorted[0].x,hi-lo,1);
  let open=[triangle({x:x-r,y:y-r,id:-1},{x:x+r,y:y-r,id:-2},{x,y:y+r,id:-3})];
  const final=[];
  const keep=q=>{if(q.a.id>=0 && q.b.id>=0 && q.c.id>=0)final.push(q);};
  for(const p of sorted){
    const bounds=new Map(), rest=[];
    function edge(a,b){
      const k=a.id<b.id?a.id+'/'+b.id:b.id+'/'+a.id;
      if(bounds.has(k))bounds.delete(k);else bounds.set(k,[a,b]);
    }
    for(const q of open){
      if(q.edge<p.x-1e-8){keep(q);continue;}
      if((q.x-p.x)**2+(q.y-p.y)**2>q.r2+1e-10){rest.push(q);continue;}
      edge(q.a,q.b);edge(q.b,q.c);edge(q.c,q.a);
    }
    for(const [a,b] of bounds.values()){
      const q=triangle(a,b,p);if(q)rest.push(q);
    }
    open=rest;
  }
  open.forEach(keep);
  return final;
}
function makeSurface(entry,chosen){
  if(entry.surfaces.has(chosen))return entry.surfaces.get(chosen);
  const sources=[...entry.layers.values()].filter(l=>chosen?l.name===chosen:l.auto);
  const all=new Map();let rejected=0;
  for(const l of sources){
    const group=readLayer(l);rejected+=group.rejected;
    for(const [k,p] of group.pool){
      if(!all.has(k))all.set(k,p);
      else {
        const a=all.get(k);for(const h of p.values)a.values.add(h);
        if(p.uncertain)a.uncertain=true;
      }
    }
  }
  const points=[],conflicts=[];
  for(const p of all.values()){
    if(p.uncertain||p.values.size!==1){if(p.values.size||p.uncertain)conflicts.push(p);continue;}
    p.H=[...p.values][0];points.push(p);
  }
  const surface={points,conflicts,rejected,triangles:triangulate(points),names:sources.map(l=>l.name)};
  if(entry.surfaces.size>=4)entry.surfaces.clear();
  entry.surfaces.set(chosen,surface);
  return surface;
}
function estimate(surface,p,radius){
  if(!radius)return {reason:'Проверьте радиус поиска.'};
  if(surface.conflicts.some(q=>distance(q,p)<.001))return {reason:'В этой точке противоречивые отметки.'};
  const exact=surface.points.find(q=>distance(q,p)<.001);
  if(exact)return {H:exact.H,anchors:[exact],distance:0,weights:[1]};
  for(const q of surface.triangles){
    const x=p.x-q.a.x,y=p.y-q.a.y;
    const b=(x*q.t-y*q.s)/q.D,c=(q.u*y-q.v*x)/q.D,a=1-b-c;
    if(Math.min(a,b,c)<-1e-9)continue;
    const pts=[q.a,q.b,q.c],weights=[a,b,c],anchors=pts.filter((_,i)=>weights[i]>1e-9);
    const max=Math.max(...anchors.map(z=>distance(z,p)));
    if(max>radius)return {reason:'Опорный пикет дальше '+I.fnum(radius,1)+' м.'};
    const H=I.rnd(a*q.a.H+b*q.b.H+c*q.c.H,3);
    return {H,anchors,weights:weights.filter(w=>w>1e-9),distance:max};
  }
  return {reason:'Нет окружающих отметок земли.'};
}
function terrainFor(G,run,cfg){
  const radius=positive(cfg.terrainRadius??30), chosen=cfg.terrainLayer||'';
  const base={layers:[],names:[],count:0,rejected:0,conflicts:0,radius,values:[]};
  if(!G)return {...base,warning:'Откройте геоподоснову DXF или укажите землю вручную.'};
  const entry=collect(G),s=makeSurface(entry,chosen);
  const layers=Array.from(entry.layers.keys()).sort((a,b)=>a.localeCompare(b,'ru'));
  const warning=!radius?'Укажите положительный радиус поиска.':!s.names.length?
    'Слой рельефа не найден. Выберите его вручную.':!s.points.length?'Нет однозначных отметок на выбранном слое.':'';
  return {layers,names:s.names,radius,warning,count:s.points.length,conflicts:s.conflicts.length,rejected:s.rejected,
    values:run.map(p=>estimate(s,p,radius))};
}
function groundSource(p){
  if(p.manualGround)return 'Вручную';
  const a=p.autoGround;
  if(a?.H==null)return a?.reason||'Нет отметки';
  return (a.anchors.length===1?'Пикет':'Интерполяция')+(a.anchors.some(q=>q.byText)?' по подписям':'')+
    ' · до '+I.fnum(a.distance,1)+' м';
}
// Разбивка идёт по пространственной длине оси. Последний остаток
// показываем отдельно. Отметки между точками линейны по отрезку.
function calculateBore(m){
  const rod=positive(m.cfg.rod??3.05);
  const issue=message=>({rod,rows:[],message});
  if(m.errors.length)return issue('Исправьте ошибки в отметках и характеристиках трубы.');
  if(!rod || m.Lprof/rod>10000)return issue('Проверьте длину штанги. Допускается до 10 000 интервалов.');
  const missing=m.pts.filter(p=>p.ground==null);
  if(missing.length)return issue('Введите землю в точках '+missing.map(p=>p.n).join(', ')+'.');
  if(m.pts.some(p=>p.depth<0))return issue('Верх трубы выше земли. Проверьте отметки.');
  const rows=[];let i=0,passed=0;
  function at(s){
    while(i<m.segs.length-1 && s>passed+m.segs[i].len){
      passed+=m.segs[i++].len;
    }
    const {a,b,len}=m.segs[i],t=Math.min(1,Math.max(0,(s-passed)/len));
    const interp=k=>a[k]+(b[k]-a[k])*t;
    const ground=interp('ground'),axis=interp('axis');
    return {s,st:interp('st'),ground,axis,depth:ground-axis};
  }
  let prev=at(0);
  for(let k=1;prev.s<m.Lprof-1e-8;k++){
    const end=at(Math.min(rod*k,m.Lprof)), length=end.s-prev.s;
    const slope=100*(end.axis-prev.axis)/(end.st-prev.st);
    if(!Number.isFinite(slope))return issue('Проверьте длины участков.');
    rows.push({k,length,partial:length<rod-1e-8,...end,slope});
    prev=end;
  }
  return {rod,rows,message:''};
}
Object.assign(I,{terrainFor,groundSource,calculateBore});
})();
