/* Обмеры от центра люка по локальным осям. Геометрия развёртки и сечения
   строится по граням. Огибающий прямоугольник нужен только для компоновки. */
(function(){
'use strict';
const I=window.ICH, eps=1e-8, minus=([x,y],[a,b])=>[x-a,y-b], cross=([x,y],[a,b])=>x*b-y*a;
const dist=([x,y])=>Math.hypot(x,y);
const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]]);
const area=p=>edges(p).reduce((s,[a,b])=>s+cross(a,b),0)/2;
function inside(p,[x,y]){
  let odd=false;
  for(const [[a,b],[c,d]] of edges(p))if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)odd=!odd;
  return odd;
}
function side(a,b,c){return cross(minus(b,a),minus(c,a));}
function meets([a,b],[c,d]){
  for(const i of [0,1])if(Math.max(a[i],b[i])+eps<Math.min(c[i],d[i])||Math.min(a[i],b[i])-eps>Math.max(c[i],d[i]))return false;
  return side(a,b,c)*side(a,b,d)<=eps&&side(c,d,a)*side(c,d,b)<=eps;
}
function readPoints(str){
  const list=String(str||'').trim().split(/[;\n]+/).filter(s=>s.trim());
  if(list.length>65)throw Error('До 64 вершин на контур.');
  const p=list.map(s=>{
    const a=s.trim().split(/\s+/).map(v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(v)?I.num(v):NaN);
    if(a.length!==2||a.some(v=>!Number.isFinite(v)||Math.abs(v)>100))throw Error('В каждой строке задайте u и v в метрах.');
    return a;
  });
  if(p.length>1&&dist(minus(p[0],p.at(-1)))<eps)p.pop();
  if(p.length<3||p.length>64||Math.abs(area(p))<eps)throw Error('Нужны от 3 до 64 вершин и ненулевая площадь.');
  const e=edges(p);
  for(const [i,[a,b]] of e.entries()){
    if(dist(minus(b,a))<.005)throw Error('Совпадающие или слишком близкие вершины.');
    const c=p[(i+2)%p.length];
    if(Math.abs(side(a,b,c))<eps&&minus(c,b).reduce((s,v,j)=>s+v*(a[j]-b[j]),0)>0)throw Error('Обратный ход по одной грани.');
    for(let j=i+2;j<e.length;j++)if(!(i===0&&j===e.length-1)&&meets(e[i],e[j]))throw Error('Самопересечение контура.');
  }
  if(!inside(p,[0,0]))throw Error('Центр люка должен быть внутри обоих контуров.');
  return area(p)>0?p:[p[0],...p.slice(1).reverse()];
}
function geometry(s,t){
  const outer=readPoints(s),inner=readPoints(t);
  if(!inner.every(pt=>inside(outer,pt))||edges(inner).some(e=>edges(outer).some(f=>meets(e,f))))throw Error('Внутренний контур должен лежать строго внутри наружного.');
  const bounds=p=>[0,1].map(i=>{
    const a=p.map(pt=>pt[i]),lo=Math.min(...a),hi=Math.max(...a);
    return {span:hi-lo,c:(hi+lo)/2};
  });
  const [u,v]=bounds(outer),[a,b]=bounds(inner),ex=u.c,ey=v.c;
  const local=p=>p.map(q=>minus(q,[ex,ey]));
  const radius=Math.min(...edges(inner).map(([a,b])=>{
    const [x,y]=minus(b,a),t=Math.max(0,Math.min(1,-(a[0]*x+a[1]*y)/(x*x+y*y)));
    return dist([a[0]+x*t,a[1]+y*t]);
  }));
  if(radius<eps)throw Error('Люк на границе камеры.');
  return {outer:local(outer),inner:local(inner),radius,area:area(outer),ex,ey,
    L:u.span,W:v.span,l:a.span,w:b.span,widths:edges(inner).map(([a,b])=>dist(minus(a,b)))};
}
function ray(g,u,v,outer=false){
  const p=outer?g.outer:g.inner,dir=[u,v],hits=[];
  for(const [i,[a,b]] of edges(p).entries()){
    const rel=[a[0]+g.ex,a[1]+g.ey],e=minus(b,a),c=cross(dir,e);
    if(Math.abs(c)<eps)continue;
    const t=cross(rel,e)/c,d=cross(rel,dir)/c;
    if(t>0&&d>=-eps&&d<=1+eps)hits.push({d:t,side:i,offset:Math.max(0,Math.min(1,d))*dist(e)});
  }
  hits.sort((a,b)=>a.d-b.d);
  if(hits.length)hits[0].multiple=hits.some(t=>t.d-hits[0].d>eps);
  return hits[0]||null;
}
function place(g,i,d){
  const a=g.inner[i],b=g.inner[(i+1)%g.inner.length],k=d/g.widths[i];
  return a.map((v,j)=>v+(b[j]-v)*k);
}
function normal(g,i){
  const [x,y]=minus(g.inner[(i+1)%g.inner.length],g.inner[i]);
  return [y/g.widths[i],-x/g.widths[i]];
}
// Наружный габарит изделия по таблицам каталогов из README. Высота корпуса без надстройки.
const catalog=[
  ['ККС-1М-10(80)',1370,1030,745],['ККС-1-10(80)',1370,1050,845],
  ['ККС-2М-10(80)',1370,1030,1360],['ККС-2-10(80)',1350,1030,1560],['ККС-2,5-10(80)',1370,1050,1560],
  ['ККС-3-10',1950,1160,1760],['ККС-3-80',1950,1160,1800],['ККС-3,5-10(80)',1950,1160,1800],
  ['ККС-4-10',2390,1300,1980],['ККС-4-80',2390,1300,2000],['ККС-5-10',2990,1600,2000],['ККС-5-80',2990,1600,2020],
  ['ККС-1-10 · вариант',1450,1100,860]
];
function chooser(n){
  const ring=['vst','kan','vod','gaz'].includes(n.net),tk=['kk','tk'].includes(n.net);
  if(!ring&&!tk)return '';
  const variants=tk?catalog.map(([name,...nums],i)=>[i,name+' · '+nums.join(' × ')]):[700,1000,1250,1500,2000,2500].map(d=>['r'+d,'КС · в свету Ø'+d]);
  return '<details><summary>'+(tk?'Габариты ККС, мм':'Кольца КС, мм')+'</summary><p class="fine">'+
    (tk?'Длина × ширина × высота корпуса снаружи. Переносятся только тип и наружные размеры в плане. Для контура по вершинам действуют ваши координаты.':'Вставится только диаметр в свету. Уточните наружный диаметр по обмеру.')+
    ' Сверьте исполнение по паспорту и обмерам.</p><select class="roomChoice" id="sample-'+n.id+'">'+variants.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+
    '</select><button class="btn small" id="use-'+n.id+'">Подставить размеры</button></details>';
}
function apply(n,cfg,v){
  if(v.startsWith('r')){cfg.shape='circle';cfg.l=Number(v.slice(1))/1000;}
  else{
    const [type,x,y]=catalog[Number(v)];
    Object.assign(cfg,{type,L:x/1000,W:y/1000});
    if(cfg.shape==='circle')delete cfg.shape;
  }
  cfg.confirmed=false;
}
I.roomShapes={ray,place,normal,geometry,catalog,chooser,apply};
})();
