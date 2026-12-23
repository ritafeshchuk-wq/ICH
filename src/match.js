/* ИЧ — сверка НО/ЭС. Внутренние координаты DXF в метрах: x — восток, y — север. */
(function () {
'use strict';
const I = window.ICH;
const PROJECT = 0.60, OUTPUT = 0.10, EPS = 1e-8;
const dist = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
const valid = p => Number.isFinite(p.x) && Number.isFinite(p.y);
const height = h => Number.isFinite(h) ? h : null;
const xyKey = p => p.x.toFixed(3) + ',' + p.y.toFixed(3);
const poleLayer = /опор|фонар|pole|светильн|мачт/i;
const power = /(?:^|[^а-яa-z])(?:но|эс|эн|кл|н[оа]р|eo|en|lighting|power|el|no|es)(?:$|[^а-яa-z])|освещ|кабел|электр|трасс|cable|светил/i;
const reject = /сущест|сущ[_. -]|демонт|размер|выноск|текст|рамк|штамп|геопод|строени|обознач|пикет|разрез|профил|подпис|футляр|сечен|defpoints|existing/i;
const poleName = /^(?:оп(?:ора)?[.\s№_-]*)[А-ЯA-Zа-яa-z0-9._/-]*\d[А-ЯA-Zа-яa-z0-9._/-]*$/i;
const Htag = /^(?:H|Z|ОТМ|ОТМЕТКА|ELEVATION)$/i;
const get = (g,c,def) => { for(let i=0;i<g.length;i+=2) if(g[i]===c) return g[i+1]; return def; };

// Сохраняется сама геометрия, поэтому она доступна и после импорта .ich.json.
function readDesign(G, name) {
  const segments=[], nodes=[], labels=[];
  function anchor(a) {
    if(valid(a) && (a.t === 'POINT' || poleLayer.test(a.block+' '+a.l))) nodes.push({...a, pole:poleLayer.test(a.block+' '+a.l)});
  }
  I.explode(G,null,e=>{
    if(e.t==='T') {
      const t=e.s.trim();
      if(poleName.test(t) || (poleLayer.test(e.l) && /^[A-ZА-Я]?\d+[-./\wА-Я]*$/i.test(t))) labels.push({x:e.x,y:e.y,name:t,l:e.l});
    } else if(e.t==='C' && e.r > 0 && e.r<=2 && valid(e)) {
      nodes.push({x:e.x,y:e.y,H:height(e.H),l:e.l,t:'CIRCLE',pole:true});
    } else if(e.p && !e.closed) {
      const v=e.p.map(([x,y],i)=>({x,y,H:height(e.z ? e.z[i] : e.elevation)}));
      for(let i=1;i<v.length;i++) if(valid(v[i-1]) && valid(v[i]) && dist(v[i-1],v[i])>EPS)
        segments.push({l:e.l,a:v[i-1],b:v[i]});
    }
  },{anchor});
  // Верхнеуровневые INSERT с атрибутами, включая контрольные блоки _block2.
  let cur;
  for(const ent of G.model) {
    const g=ent.g;
    if(ent.t==='INSERT' && +get(g,67,0)!==1 && !G.layers.get(get(g,8,'0'))?.off) {
      const block=get(g,2,''),l=get(g,8,'0');
      cur={x:+get(g,10),y:+get(g,20),H:height(+get(g,30)||null),block,l,t:'INSERT',pole:poleLayer.test(block+' '+l)};
      if(+get(g,230,1)<0) cur.x=-cur.x;
    } else if(cur && ent.t==='ATTRIB') {
      const tag=get(g,2,'').trim(),t=get(g,1,'').trim();
      if(Htag.test(tag) && /^-?\d+(?:[.,]\d+)?$/.test(t)) cur.H=I.num(t);
      if(/^TXT$/i.test(tag)) cur.code=t.split(/[._]/)[0];
      if(poleName.test(t) || (/^(№|номер|num|name|no)$/i.test(tag) && t)) cur.name=t;
    } else if(cur) {
      if(cur.code==='65') cur.pole=true;
      if(valid(cur) && (cur.pole || cur.H!=null || cur.block==='_block2')) nodes.push(cur);
      cur=null;
    }
  }
  for(const n of nodes) {
    if(!n.pole || n.name) continue;
    const near=labels.filter(t=>dist(n,t)<=5).sort((a,b)=>dist(n,a)-dist(n,b));
    if(near.length && (!near[1] || dist(n,near[1])-dist(n,near[0])>0.10)) n.name=near[0].name;
  }
  return {name,segments,nodes, layers:[...new Set(segments.map(s=>s.l))].sort(),
    nodeLayers:[...new Set(nodes.map(n=>n.l))].sort()};
}

function interpolate(a,b,t) {
  const H=t<=EPS?a.H:t>=1-EPS?b.H:a.H!=null && b.H!=null?a.H+t*(b.H-a.H):null;
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,H:height(H)};
}
function project(p,s) {
  const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y, l=dx*dx+dy*dy;
  const t=l?Math.max(0,Math.min(1,((p.x-s.a.x)*dx+(p.y-s.a.y)*dy)/l)):0;
  const q=interpolate(s.a,s.b,t);
  return {...q,d:dist(p,q),l:s.l,t};
}
function diff(p,q,tol) {
  const d=q?dist(p,q):null, dh=q && q.H!=null && p.H!=null ? p.H-q.H:null;
  return {d,dh,badXY:d!=null && d>tol+EPS,badH:dh!=null && Math.abs(dh)>tol+EPS};
}
function itemsByCell(items,cell=20) {
  const map=new Map(), large=[];
  function bins(a,b,r,fn) {
    const x0=Math.floor((Math.min(a.x,b.x)-r)/cell), y0=Math.floor((Math.min(a.y,b.y)-r)/cell);
    const x1=Math.floor((Math.max(a.x,b.x)+r)/cell), y1=Math.floor((Math.max(a.y,b.y)+r)/cell);
    if((x1-x0+1)*(y1-y0+1)>2000 || ![x0,x1,y0,y1].every(Number.isSafeInteger)) return false;
    for(let i=x0;i<=x1;i++) for(let j=y0;j<=y1;j++) fn(i+','+j);
    return true;
  }
  for(const it of items) if(!bins(it.a||it,it.b||it,0,k=>{ if(!map.has(k))map.set(k,[]);map.get(k).push(it); })) large.push(it);
  return (a,b,r)=>{
    const set=new Set(large);
    return bins(a,b,r,k=>{for(const x of map.get(k)||[]) set.add(x);})?[...set]:items;
  };
}
function chooseLayers(rd,opts) {
  if(Array.isArray(opts.axes)) return opts.axes.filter(l=>rd.layers.includes(l));
  const named=rd.layers.filter(l=>power.test(l)&&!reject.test(l)&&!poleLayer.test(l));
  if(named.length) return named;
  const all=rd.layers.filter(l=>!reject.test(l)&&!poleLayer.test(l));
  return all.length===1 ? all : [];
}
function stations(rd,layers,opts) {
  const by=new Map();
  for(const n of rd.nodes) {
    if(Array.isArray(opts.nodes) ? !opts.nodes.includes(n.l)
       : reject.test(n.l) || !(layers.includes(n.l)||power.test(n.l)||poleLayer.test(n.l+' '+(n.block||''))||n.code||n.name||!rd.layers.length))continue;
    const key=xyKey(n)+'|'+!!n.pole, prev=by.get(key);
    if(!prev)by.set(key,{...n});
    else {
      if(n.name && !prev.name)prev.name=n.name;
      if(n.H!=null && prev.H==null)prev.H=n.H;
      if((n.name && prev.name!==n.name)||(n.H!=null && Math.abs(prev.H-n.H)>EPS))prev.conflict=true;
    }
  }
  return [...by.values()];
}
function interval(a,b,x,y) {
  // Часть [0,1] на которой линейная координата между x и y.
  if(Math.abs(a-b)<EPS) return (a>=x-EPS && a<=y+EPS)?[0,1]:null;
  const p=(x-a)/(b-a),q=(y-a)/(b-a),l=Math.max(0,Math.min(p,q)),r=Math.min(1,Math.max(p,q));
  return l<=r+EPS?[l,r]:null;
}
function gaps(intervals) {
  let prev=0; const result=[];
  intervals.sort((a,b)=>a[0]-b[0]).forEach(([l,r])=>{if(l>prev+EPS)result.push([prev,l]);prev=Math.max(prev,r);});
  if(prev<1-EPS)result.push([prev,1]);
  return result;
}
// Аналитическое покрытие отрезка коридором оси. Торцы — полукруги радиусом tol.
function corridor(a,b,s,tol) {
  const x=s.b.x-s.a.x,y=s.b.y-s.a.y,L=Math.hypot(x,y);
  if(!L) return [];
  const u=p=>((p.x-s.a.x)*x+(p.y-s.a.y)*y)/L;
  const v=p=>((p.x-s.a.x)*y-(p.y-s.a.y)*x)/L;
  const i=interval(u(a),u(b),0,L),j=interval(v(a),v(b),-tol,tol),out=[];
  if(i && j && Math.max(i[0],j[0])<=Math.min(i[1],j[1]))out.push([Math.max(i[0],j[0]),Math.min(i[1],j[1])]);
  const l=dist(a,b); if(l>EPS)for(const p of [s.a,s.b]){
    const t=((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/(l*l);
    const h2=tol*tol-Math.pow(((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))/l,2);
    if(h2>=-EPS){ const d=Math.sqrt(Math.max(0,h2))/l;if(t+d>=0&&t-d<=1)out.push([Math.max(0,t-d),Math.min(1,t+d)]); }
  }
  return out;
}
function compareNO(m,rd,opts={}) {
  const axes=rd?chooseLayers(rd,opts):[], segs=rd?rd.segments.filter(s=>axes.includes(s.l)):[], nodes=rd?stations(rd,axes,opts):[];
  const known=nodes.filter(n=>n.pole), lines=itemsByCell(segs), pts=itemsByCell(nodes);
  const rows=[],used=new Set(),matches=new Map(),coverage=new Map(),flags=[],excess=[];
  const observed=m.sourcePairs || m.points.map(point=>({point,source:point}));
  const control=observed.map(({point,source})=>{
    const plotted={x:I.rnd(point.x,3),y:I.rnd(point.y,3),H:point.H==null?null:I.rnd(point.H,2)};
    return {p:source,q:plotted,pk:point.pk,point, ...diff(source,plotted,OUTPUT)};
  });
  const result={rd,axes,segs,nodes,rows,flags,control,known,pending:[],unseen:[],excess};
  if(!rd)return result;
  if(!segs.length)flags.push('Проектная ось не выбрана. Укажите слои трассы в настройках сверки.');
  if(axes.length===1 && !power.test(axes[0]) && !opts.axes)flags.push('Единственный слой выбран автоматически. Проверьте назначение слоя «'+axes[0]+'».');
  if(known.length && m.poles.length) {
    const candidates=m.poles.map(p=>({p,near:pts(p,p,10).filter(n=>n.pole && dist(n,p)<=10).sort((x,y)=>dist(x,p)-dist(y,p))}));
    const claim=new Map();
    for(const c of candidates)if(c.near.length) {
      const n=c.near[0];claim.set(n,(claim.get(n)||0)+1);
    }
    for(const {p,near} of candidates) {
      const q=near[0],amb=q && (claim.get(q)>1 || q.conflict || (near[1] && dist(p,near[1])-dist(p,q)<0.10));
      matches.set(p,{q:q||null,amb:!!amb});
      if(q && !amb)used.add(q);
    }
  }
  function axis(p) {
    const all=lines(p,p,30).map(s=>project(p,s)).filter(q=>q.d<=30+EPS).sort((a,b)=>a.d-b.d);
    const q=all[0]||null;
    const amb=q && all.some(t=>t!==q && t.d-q.d<=0.05+EPS &&
      (dist(q,t)>0.05 || (q.H!=null && t.H!=null && Math.abs(q.H-t.H)>EPS)));
    return {q,amb:!!amb};
  }
  for(const {source:p,point} of observed) {
    const isPole=p.code===m.net.pole;
    let {q,amb}=isPole && known.length?matches.get(point)||{}:axis(p);
    if(!isPole) {
      const near=pts(p,p,2).filter(n=>!n.pole && (!n.code||n.code===p.code) && dist(n,p)<=2).sort((a,b)=>dist(a,p)-dist(b,p));
      if(near[0] && (!q || dist(near[0],p)<=q.d+0.05)) {
        q=near[0]; amb=q.conflict || !!(near[1] && dist(near[1],p)-dist(q,p)<0.05);
      }
    }
    if(isPole && !known.length && q) q={...q,H:null}; // H кабеля нельзя принимать за отметку опоры.
    const delta=diff(p,q,PROJECT);
    if(isPole && q?.name && !amb && !point.manualName)point.name=q.name;
    const row={p,q,pk:point.pk,point,pole:isPole,amb:!!amb,...delta};
    rows.push(row);
    if(!amb && (delta.badXY||delta.badH))excess.push(row);
  }
  m.relabel();
  result.pending=known.filter(n=>!used.has(n));
  if(!known.length && m.poles.length)flags.push('Опоры проекта не найдены. Для них проверена только ось в плане, номера нужно сверить.');
  if(known.length && new Set(known.map(n=>n.name).filter(Boolean)).size<known.filter(n=>n.name).length)flags.push('Повторяются номера опор в проекте. Сверьте подписи.');
  for(const e of m.edges) {
    if(!segs.length || !e.len) continue;
    const near=lines(e.a,e.b,PROJECT), iv=[];
    for(const s of near) {
      const covered=corridor(e.a,e.b,s,PROJECT);
      if(!covered.length) continue;
      iv.push(...covered);
      const pa=project(e.a,s),pb=project(e.b,s),du=pb.t-pa.t;
      // Учитываем только подтверждённый диапазон вдоль оси, без удлинения конца этапа.
      if(Math.abs(du)>EPS && Math.abs((e.b.x-e.a.x)*(s.b.x-s.a.x)+(e.b.y-e.a.y)*(s.b.y-s.a.y)) > 0.70*e.len*dist(s.a,s.b)) {
        if(!coverage.has(s))coverage.set(s,[]);
        for(const [i,j] of covered) {
          const t=project(interpolate(e.a,e.b,i),s).t,u=project(interpolate(e.a,e.b,j),s).t;
          // Поперечное пересечение ровно в середине не отменяет весь интервал.
          if([.5,.25,.75].some(f=>{
            const p=interpolate(e.a,e.b,i+(j-i)*f),mid=axis(p);
            return !mid.amb && mid.q && dist(mid.q,project(p,s))<EPS;
          }))
            coverage.get(s).push([Math.min(t,u),Math.max(t,u)]);
        }
      }
    }
    for(const [i,j] of gaps(iv)) {
      const p=interpolate(e.a,e.b,(i+j)/2),{q,amb}=axis(p);
      result.unseen.push({a:interpolate(e.a,e.b,i),b:interpolate(e.a,e.b,j),len:(j-i)*e.len,p,q,amb,pk:e.a.pk+'–'+e.b.pk});
    }
  }
  result.rest=segs.flatMap(s=>gaps(coverage.get(s)||[]).map(([l,r])=>({a:interpolate(s.a,s.b,l),b:interpolate(s.a,s.b,r),l:s.l,len:(r-l)*dist(s.a,s.b)})));
  return result;
}

// Длина оси без повторного подсчёта совпадающих прямолинейных фрагментов РД.
function uniqueLength(parts) {
  const groups=new Map();
  for(const {a,b} of parts||[]) {
    const L=dist(a,b); if(L<EPS) continue;
    const k=(b.x<a.x || b.x===a.x && b.y<a.y)?-1:1;
    const ux=k*(b.x-a.x)/L,uy=k*(b.y-a.y)/L;
    const id=[Math.round(ux*1e9),Math.round(uy*1e9),Math.round((a.x*uy-a.y*ux)*1e5)].join('/');
    const x=a.x*ux+a.y*uy, y=b.x*ux+b.y*uy;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push([Math.min(x,y),Math.max(x,y)]);
  }
  let sum=0;
  for(const intervals of groups.values()) {
    let end=-Infinity;
    for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])) {
      sum+=Math.max(0,b-Math.max(a,end)); end=Math.max(end,b);
    }
  }
  return sum;
}
Object.assign(I,{readDesign,compareNO,uniqueLength,xyKey,designLimits:{project:PROJECT,output:OUTPUT},designDiff:diff});
})();

// Проверка фактически сериализованной графики, включая обрезку листов и округление.
(function () {
'use strict';
const I=window.ICH;
function checkSheet(bytes,m,lay) {
  const geo=I.readGeo(I.decode(bytes,true)), w=lay.win, eps=.001;
  const inSheet=p=>p.x>w[0]+eps && p.y>w[1]+eps && p.x<w[2]-eps && p.y<w[3]-eps;
  const inCore=p=>p.x>=lay.core[0] && p.y>=lay.core[1] && p.x<=lay.core[2] && p.y<=lay.core[3];
  const vertices=new Map(),supports=new Map(),points=new Map();
  const key=p=>Math.round(p.x*1000)+','+Math.round(p.y*1000);
  const track=(map,p)=>{const k=key(p);if(!map.has(k))map.set(k,[]);map.get(k).push(p);};
  const get=(map,p)=>map.get(key(p))||[];
  const edges=new Set(m.edges.flatMap(e=>[e.a,e.b]));
  // Из DXF берём пары соседних вершин. Направление полилинии несущественно,
  // а перестановка точек, пропуск, замыкание и повтор ребра меняют набор пар.
  const actual=new Map(), pair=(a,b)=>a<b?a+'|'+b:b+'|'+a;
  const record=(a,b)=>{
    const ka=key(a),kb=key(b);
    if(ka===kb)return; // касание рамки короче точности записи
    const k=pair(ka,kb);
    actual.set(k,(actual.get(k)||0)+1);
  };
  I.explode(geo,null,e=>{
    if(e.l===I.NO_LAYERS.cab && e.p && e.p.length>1) {
      const path=e.p.map(([x,y])=>({x,y}));
      for(const p of path)track(vertices,p);
      for(let i=1;i<path.length;i++)record(path[i-1],path[i]);
      if(e.closed)record(path[path.length-1],path[0]);
    }
    if(e.l===I.NO_LAYERS.pole && e.t==='C')track(supports,e);
  },{anchor:p=>{if(p.t==='POINT' && p.l==='ИЧ_Контроль_XYH')track(points,p);}});
  const faults=new Set();
  // Вычисляем видимую часть каждого измеренного ребра независимо от построения
  // графики. Это охватывает и листы, где оба пикета находятся за рамкой.
  function visible(a,b) {
    let lo=0,hi=1;
    for(const [start,delta,min,max] of [[a.x,b.x-a.x,w[0],w[2]],[a.y,b.y-a.y,w[1],w[3]]]) {
      if(!delta) { if(start<min || start>max)return null; continue; }
      const u=(min-start)/delta,v=(max-start)/delta;
      lo=Math.max(lo,Math.min(u,v)); hi=Math.min(hi,Math.max(u,v));
      if(hi<=lo)return null;
    }
    return [lo,hi].map(t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}));
  }
  // При пересечении рамки ровно на половине миллиметра расчёт от другого
  // конца отрезка может изменить направление округления из-за погрешности JS.
  const bins=v=>{
    const n=v*1000;
    return Math.abs(n-Math.floor(n)-0.5)<1e-6?[Math.floor(n),Math.ceil(n)]:[Math.round(n)];
  };
  const keys=p=>bins(p.x).flatMap(x=>bins(p.y).map(y=>x+','+y));
  function take(a,b) {
    for(const x of keys(a))for(const y of keys(b)) {
      const k=pair(x,y), count=actual.get(k);
      if(!count)continue;
      if(count===1)actual.delete(k); else actual.set(k,count-1);
      return true;
    }
    return false;
  }
  for(const {a,b} of m.edges) {
    const span=visible(a,b);
    if(!span || key(span[0])===key(span[1]))continue;
    if(!take(...span))faults.add('ПК '+a.pk+'–'+b.pk+' — отрезок трассы отсутствует или изменён');
  }
  if(actual.size)faults.add('Лишних или повторных отрезков трассы: '+[...actual.values()].reduce((a,b)=>a+b,0));
  for(const {point:p,source} of m.sourcePairs) {
    if(!inSheet(p) && !inCore(p))continue;
    const issues=[];
    // В полосе перекрытия условный знак опоры целиком может не поместиться.
    // На соседнем листе центр обязательно попадает внутрь основного окна.
    const isPole=p.code===m.net.pole && (inCore(p) || Math.min(p.x-w[0],w[2]-p.x,p.y-w[1],w[3]-p.y)>=0.05);
    if(edges.has(p) && !get(vertices,p).length)issues.push('вершина трассы');
    if(isPole && !get(supports,p).length)issues.push('центр опоры');
    const stored=get(points,p);
    if(p.H!=null && !stored.some(q=>q.H!=null && Math.abs(q.H-I.rnd(p.H,2))<eps))issues.push('отметка');
    for(const q of [...get(vertices,p),...get(supports,p),...stored]) {
      const d=I.designDiff(source,q,I.designLimits.output);
      if(d.badH||d.badXY)issues.push('отклонение свыше 10 см');
    }
    if(issues.length)faults.add('ПК '+p.pk+' — '+[...new Set(issues)].join(', '));
  }
  return [...faults];
}
function numberStages(m,proj,reverse) {
  I.numberPickets(m,reverse);
  const by=proj.pickets || (proj.pickets={}), used=new Set();
  if(proj.reverseOrder!==undefined && proj.reverseOrder!==reverse) {
    for(const k of Object.keys(by))delete by[k];
  }
  proj.reverseOrder=reverse;
  const aliases=new Map();
  for(const {source,point} of m.sourcePairs) {
    if(!aliases.has(point))aliases.set(point,new Set());
    aliases.get(point).add(I.xyKey(source));
  }
  let max=0;
  for(const v of Object.values(by))if(Number.isSafeInteger(v) && v>0)max=Math.max(max,v);
  const names=proj.poleNames||(proj.poleNames={});
  if(proj.poles && proj.poles.length) {
    m.poles.forEach((p,i)=>{ if(proj.poles[i])names[I.xyKey(p)]=proj.poles[i]; });
    proj.editNames=true;proj.poles=[];
  }
  for(const p of m.pickets) {
    const keys=[I.xyKey(p),...aliases.get(p)];
    const prev=keys.map(k=>by[k]).filter(n=>Number.isSafeInteger(n)&&n>0&&!used.has(n));
    p.pk=prev.length?Math.min(...prev):++max;
    used.add(p.pk);
    for(const k of keys)by[k]=p.pk;
    const name=keys.map(k=>names[k]).find(Boolean);
    if(name && p.code===m.net.pole) { p.name=name; p.manualName=true;for(const k of keys)names[k]=name; }
  }
  m.pickets.sort((a,b)=>a.pk-b.pk);
  m.relabel();
}
Object.assign(I,{checkSheet,numberStages});
})();
