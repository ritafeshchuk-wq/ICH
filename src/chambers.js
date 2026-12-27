/* Обмеры сооружений привязаны к исходной точке, а вводы — к паре точек.
   Номер линии, направление хода и номер листа не входят в ключи. */
(function(){
'use strict';
const I=window.ICH, fmt=(x,k=3)=>I.fnum(x,k), esc=I.esc, ok=Number.isFinite;
const clean=v=>String(v??'').replace(/[\x00-\x1f]+/g,' ').trim();
const number=v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(clean(v))&&Math.abs(I.num(v))<1e6?I.num(v):null;
const read=(v,d=null)=>clean(v)?number(v):d;
const pos=(n,max=100)=>ok(n)&&n>0&&n<=max;
const vec=(x,y,a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
const TAU=Math.PI*2;
const faceNames=['А','Б','В','Г'],G=I.roomShapes;
const faces=n=>n.g?n.widths.map((_,i)=>'С'+(i+1)):faceNames;
const surfaces={block:'Блок',top:'Верх трубы',invert:'Лоток',cable:'Кабель',duct:'Канал'};
const label=n=>'У'+n.id+' · '+n.name;
const isWell=p=>I.NETS.some(t=>t.well===p.code)||p.code==='net:well';
const isRoom=p=>I.NETS.some(t=>t.chamber===p.code)||p.code==='net:chamber';
const isNode=r=>isWell(r.p)||isRoom(r.p)||r.role==='well';
const fieldDim=s=>/^(\d+[.,]\d+)x(\d+[.,]\d+)$/i.exec(s);
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const joint=(s,r)=>'Л'+s.l.id+' / т. '+r.no;
const diff=(a,b)=>ok(a)&&ok(b)?a-b:null;

// Оси обмера u,v направлены вдоль длины и ширины. Отсчёт развёртки
// против часовой стрелки от угла (-L/2,-B/2), у круга от луча +u.
function hit(n,dx,dy,outer=false){
  const [u,v]=vec(dx,dy,-n.angle), d=Math.hypot(u,v);
  if(!n.plan||!d)return null;
  const a=u/d,b=v/d,L=outer?n.L:n.l,W=outer?n.W:n.w;
  if(n.g)return G.ray(n.g,a,b,outer);
  const {ex,ey}=n;
  if(n.round){
    const t=a*ex+b*ey, h=t+Math.sqrt(Math.max(0,L*L/4-ex*ex-ey*ey+t*t));
    const ang=(Math.atan2(b*h-ey,a*h-ex)+TAU)%TAU;
    return {d:h,side:0,offset:ang*L/2};
  }
  const tx=a===0?Infinity:(ex+Math.sign(a)*L/2)/a;
  const ty=b===0?Infinity:(ey+Math.sign(b)*W/2)/b;
  const h=Math.min(tx,ty),x=a*h-ex,y=b*h-ey;
  const side=tx<ty?(a>0?1:3):(b>0?2:0);
  return {d:h,side,offset:[x+L/2,y+W/2,L/2-x,W/2-y][side]};
}
function atWall(n,p){
  const {side,offset:t}=p;
  if(n.g)return G.place(n.g,side,t);
  if(n.round)return [n.l/2*Math.cos(2*t/n.l),n.l/2*Math.sin(2*t/n.l)];
  return [[t-n.l/2,-n.w/2],[n.l/2,t-n.w/2],[n.l/2-t,n.w/2],[-n.l/2,n.w/2-t]][side];
}

function structure(S,s,r,idx,centers,aux){
  const p=r.p, net=s.l.net, cfg=S.proj.rooms?.[r.key]||{},warn=[],errors=[];
  const def=I.WELL_TYPES[p.suf], dim=fieldDim(p.suf),defaultCircle=['kan','vst'].includes(net)&&isWell(p)&&!dim,round=cfg.shape==='circle'||!cfg.shape&&defaultCircle;
  const neck=I.NETS.find(t=>t.id===net)?.neck;
  const candidates=aux.filter(q=>q.ses===p.ses&&distance(p,q)<2&&ok(q.H));
  const pick=(fn,what)=>{
    const a=candidates.filter(fn);
    if(a.length>1||a.some(q=>centers.some(z=>z.n!==p.n&&z.ses===q.ses&&distance(z,q)<2))){
      warn.push('Неоднозначная привязка замера «'+what+'». Укажите вручную.');return null;
    }
    return a[0]||null;
  };
  const hints={};
  if(!clean(cfg.floor))hints.floor=pick(q=>q.code==='99','дно');
  for(const [key,tag] of [['slab','np'],['roof','vp']]){
    if(neck&&!clean(cfg[key]))hints[key]=pick(q=>q.code===neck&&q.suf===tag,tag);
  }
  let L=number(cfg.L),W=round?L:number(cfg.W),l=number(cfg.l),w=round?l:number(cfg.w);
  const a=read(cfg.angle,0);
  let ex=read(cfg.ex,0),ey=read(cfg.ey,0),g=null;
  if(cfg.shape==='poly'){
    try{g=G.geometry(cfg.outer,cfg.inner);({L,W,l,w,ex,ey}=g);}
    catch(e){errors.push(e.message);L=W=l=w=null;}
  }
  const rim=r.role==='well'?r.z:null, ground=r.ground;
  const floor=read(cfg.floor,hints.floor?.H),slab=read(cfg.slab,hints.slab?.H),roof=read(cfg.roof,hints.roof?.H);
  const hatch=number(cfg.hatch);
  const geometry=[L,W,l,w].every(v=>pos(v))&&[ex,ey,a].every(ok)&&L>l&&W>w&&
    (g?true:round?Math.hypot(ex,ey)<l/2:Math.abs(ex)<l/2&&Math.abs(ey)<w/2);
  const plan=geometry&&r.role==='well';
  if(![L,W,l,w].every(v=>pos(v)))warn.push('Нужны наружные и внутренние габариты в метрах.');
  else if(!geometry)errors.push('Проверьте толщины стен, угол и смещение центра относительно люка.');
  if(g&&[1,-1].some(v=>G.ray(g,v,0)?.multiple||G.ray(g,v,0,true)?.multiple))warn.push('Вогнутая камера. Разрез показывает ближайшие к люку стены. Добавьте разрезы остальных частей.');
  if(!ok(rim))warn.push('Задайте тип Z «люк» и отметку обечайки в профиле. Угол камеры не является центром люка.');
  if(!ok(ground))warn.push('Нет отметки земли у люка.');
  if(!pos(hatch))warn.push('Нет диаметра горловины.');
  if(plan&&pos(hatch)&&(g?hatch/2>g.radius+.000001:round?Math.hypot(ex,ey)+hatch/2>l/2:Math.abs(ex)+hatch/2>l/2||Math.abs(ey)+hatch/2>w/2))errors.push('Горловина выходит за внутренние грани.');
  const levels=[rim,roof,slab,floor];
  if(!ok(floor)||!ok(slab)||!ok(roof))warn.push('Укажите дно, верх и низ плиты перекрытия.');
  if((ok(rim)&&ok(roof)&&rim<roof)||(ok(rim)&&ok(slab)&&rim<=slab)||(ok(roof)&&ok(slab)&&roof<=slab)||
    (ok(floor)&&[rim,roof,slab].some(z=>ok(z)&&z<=floor)))errors.push('Нарушен порядок отметок обечайки, плиты и дна.');
  if(levels.every(ok)&&rim-floor>100)errors.push('Глубина больше 100 м. Сверьте единицы.');
  if(!cfg.confirmed)warn.push('Сверьте обмеры, ориентацию стен и вводы с полевым эскизом.');
  const type=clean(cfg.type)||def?.[0]||(dim?'Камера':'');
  if(!type||!clean(cfg.material))warn.push('Уточните тип и материал сооружения.');
  if(!clean(cfg.name))warn.push('Укажите номер сооружения по РД.');
  const n={key:r.key,p,id:idx,net,network:s.l.network,stamp:s.stamp,demo:!!S.demo,cfg,hints,def,dim,round,
    name:clean(cfg.name)||'т. '+I.routeSource(p),type,material:clean(cfg.material),angle:a*Math.PI/180,ex,ey,
    L,W,l,w,rim,ground,slab,roof,floor,hatch,plan,g,defaultCircle,
    section:plan&&levels.every(ok)&&pos(hatch)&&!errors.length,
    widths:plan?(g?g.widths:round?[Math.PI*l]:[l,w,l,w]):[],refs:[],ports:[],warn,errors};
  I.equipment.attach(n);
  return n;
}
function port(n,s,r,q){
  const cfg=n.cfg.ports?.[q.key]||{}, code=I.compOf(q.p.suf),dx=q.p.x-r.p.x,dy=q.p.y-r.p.y;
  const inner=hit(n,dx,dy),outer=hit(n,dx,dy,true);
  const guessed=['tk','kk'].includes(n.net)?'block':q.role==='invert'?'invert':q.role==='cable'?'cable':
    ['collector','tunnel'].includes(n.net)?'duct':'top';
  const mode=Object.hasOwn(surfaces,cfg.mode)?cfg.mode:guessed;
  const error=[],warn=[],tag=joint(s,q);
  const side=n.round?0:read(cfg.side,inner?.side??null);
  const offset=read(cfg.offset,inner&&inner.side===side?inner.offset:null);
  const width=n.widths[side];
  const count=read(cfg.count,code?.n??null),diam=read(cfg.diam,code?.d??null);
  const rows=read(cfg.rows,count===1?1:null),gap=read(cfg.gap,count===1?0:null);
  const top=number(cfg.top),low=number(cfg.low),invert=number(cfg.invert);
  const span=mode==='duct'?number(cfg.span):null;
  const box=mode==='block'||mode==='duct';
  const scalar=mode==='invert'?invert:top;
  const validCount=Number.isInteger(count)&&pos(count,256),validD=pos(diam,10000);
  const layout=validCount&&validD&&Number.isInteger(rows)&&rows>=1&&rows<=count&&count%rows===0&&ok(gap)&&gap>=0&&gap<10000;
  const size=mode==='duct'?span:layout?((diam+gap)*(count/rows)-gap)/1000:null;
  if(inner?.multiple||outer?.multiple)warn.push('луч пересекает несколько стен, показана ближайшая');
  if(inner&&ok(offset)&&clean(cfg.offset)&&(side!==inner.side||Math.abs(offset-inner.offset)>.1))warn.push('сверьте смещение ввода относительно направления трассы');
  if(['vst','kan'].includes(n.net)&&mode!=='invert')warn.push('уточните напорный режим или лоток самотёка');
  if(!clean(cfg.mat))warn.push('материал ввода');
  if(!ok(offset)||!width)warn.push('стена и привязка');
  if(mode==='duct'?!pos(span):!layout)warn.push(mode==='duct'?'ширина канала':'число, Ø, ряды и зазор');
  if(!ok(scalar)||box&&!ok(low))warn.push(mode==='invert'?'лоток':box?'верх и низ':'верх');
  if(mode==='invert'&&(!ok(top)||!ok(low)))warn.push('наружный верх и низ трубы для сечения');
  if(!ok(n.slab)||!ok(n.floor))warn.push('отметки сооружения');
  if(ok(top)&&ok(low)&&top<=low)error.push('верх не выше низа');
  if(ok(invert)&&mode==='invert'&&(ok(top)&&invert>=top||ok(low)&&invert<low))error.push('лоток вне трубы');
  const bottom=ok(low)?low:(!box&&mode!=='invert'&&rows===1&&validD&&ok(top)?top-diam/1000:null);
  if(ok(top)&&ok(n.slab)&&top>n.slab+.0005||ok(bottom)&&ok(n.floor)&&bottom<n.floor-.0005)error.push('ввод выходит за плиту или дно');
  if(mode==='invert'&&ok(invert)&&(ok(n.floor)&&invert<n.floor-.0005||ok(n.slab)&&invert>n.slab+.0005))error.push('лоток вне высоты сооружения');
  if(width&&ok(offset)&&(offset<0||offset>width||ok(size)&&(!n.round&&(offset-size/2<-.0005||offset+size/2>width+.0005)||size>width+.001)))error.push('ввод вне грани');
  if(mode!=='duct'&&layout&&ok(top)&&ok(bottom)){
    const extent=(top-bottom)*1000;
    if(extent<diam*rows-1.01||rows===1&&Math.abs(extent-diam)>1.01)error.push('высота не соответствует Ø и рядам');
  }
  if(mode!=='duct'&&count>1&&ok(rows)&&count%rows)error.push('неравномерные ряды, нужен отдельный эскиз');
  if(outer&&outer.d>distance(r.p,q.p)+.01&&!isNode(q))warn.push('пикет внутри контура, проверьте ввод');
  if(mode==='block'&&code&&(count!==code.n||diam!==code.d))warn.push('состав отличается от кода у стенки');
  if(mode==='invert'&&!['in','out'].includes(cfg.flow))warn.push('направление стока');
  if(!box&&rows>1&&!ok(bottom))warn.push('низ группы');
  if(mode==='duct'&&ok(span)&&span<=0)error.push('ширина канала должна быть положительной');
  const measured=ok(offset)&&width&&pos(size)&&ok(top)&&ok(bottom)&&!error.length;
  return {cfg,key:q.key,number:n.ports.length+1,tag,neighbor:q.p.n,mode,guessed,code,inner,outer,side,offset,
    count,diam,rows,gap,top,bottom,low,invert,span,size,scalar,box,measured,warn,error,
    face:n.round?'Круг':faces(n)[side]||'—',ref:joint(s,r),
    direction:cfg.flow==='in'?'вход':cfg.flow==='out'?'выход':'',
    caption:mode==='duct'?fmt(span)+' м':(validCount?count:'—')+'×Ø'+(validD?diam:'—')};
}
function atNode(S,pkg){
  const nodes=new Map(), pts=S.parsed.pts;
  const aux=pts.filter(q=>q.code==='99'||['np','vp'].includes(q.suf));
  const centers=[...new Set([...pts.filter(p=>isWell(p)||isRoom(p)),...pkg.sheets.flatMap(s=>s.rows.filter(isNode).map(r=>r.p))])];
  for(const s of pkg.sheets){
    s.nodes=[];s.commonScales=S.set.roomScales||{};
    s.scaleKey=JSON.stringify([s.rows[0].key,s.rows.at(-1).key].sort());
    s.localScales=S.proj.scalesByLine?.[s.scaleKey]||{};
    s.scales={...s.commonScales,...s.localScales};
    for(const [i,r] of s.rows.entries()){
      if(!isNode(r))continue;
      if(!nodes.has(r.key))nodes.set(r.key,structure(S,s,r,nodes.size+1,centers,aux));
      const n=nodes.get(r.key);r.node=n;
      if(!s.nodes.includes(n))s.nodes.push(n);
      n.refs.push(joint(s,r));
      for(const q of [s.rows[i-1],s.rows[i+1]])if(q&&!n.ports.some(t=>t.key===q.key)){
        n.ports.push(port(n,s,r,q));
      }
    }
  }
  I.heat.attach(S,pkg,hit);
  pkg.nodes=[...nodes.values()];
  pkg.detail=S.set.roomDetails!==false;
  const names=new Set();
  for(const n of pkg.nodes){
    if(names.has(n.name))n.warn.push('Повторяется обозначение сооружения. Проверьте номер.');
    names.add(n.name);
    for(const [i,p] of n.ports.entries()){
      for(const q of n.ports.slice(0,i)){
        if(q.side!==p.side||!q.measured||!p.measured)continue;
        const d=Math.abs(p.offset-q.offset);
        if(Math.min(d,n.round?n.widths[0]-d:Infinity)<(p.size+q.size)/2-.001&&
          p.top>q.bottom+.001&&q.top>p.bottom+.001)p.error.push('габарит пересекает ввод '+q.number);
      }
      if(p.warn.length)n.warn.push('Ввод '+p.number+' ('+p.tag+') — '+p.warn.join(', ')+'.');
      if(p.error.length)n.errors.push('Ввод '+p.number+' ('+p.tag+') — '+p.error.join(', ')+'.');
    }
    n.issues=n.errors.concat(n.warn);
  }
  for(const s of pkg.sheets){
    s.detail=pkg.detail;
    for(const [i,r] of s.rows.entries()){
      const q=s.rows[i+1];
      if(!q||!r.node||!q.node)continue;
      const a=r.node.ports.find(t=>t.key===q.key),b=q.node.ports.find(t=>t.key===r.key);
      if(a?.outer&&b?.outer&&a.outer.d+b.outer.d>=q.st-r.st)s.issues.push('Проверьте пересечение сооружений в т. '+r.no+' и '+q.no+'.');
      if(a&&b&&a.mode!==b.mode)s.issues.push('Разные типы отметок вводов в т. '+r.no+' и '+q.no+'.');
    }
    for(const n of s.nodes)if(n.issues.length)s.issues.push(label(n)+' — '+n.issues[0]+(n.issues.length>1?' Ещё '+(n.issues.length-1)+'.':''));
    if(s.nodes.length&&!pkg.detail)s.issues.push('Приложения узлов выключены. Проверьте отдельные листы.');
    if((s.nodes.length||s.ducts.length)&&(!pos(number(s.scales.h),50000)||!pos(number(s.scales.v),50000)))s.issues.push('Сверьте масштабы профиля с проектом.');
  }
  return pkg;
}
function measures(n){
  const size=(x,y)=>n.round?'Ø'+fmt(x):fmt(x)+' × '+fmt(y);
  return [size(n.L,n.W),size(n.l,n.w)];
}
function book(pack,sheet){
  if(!pack.nodes?.length)return;
  I.equipment.book(pack,sheet);
  sheet('Сооружения','Колодцы и камеры','Размеры и отметки в метрах. Угол от востока против часовой стрелки.',
    'Смещение от люка к центру в местных осях u, v. Ссылки на все связанные линии.',
    [9,20,24,33,16,16,19,19,22,22,12,12,12,12,12,12,12,12,12,12,14,65],
    ['Узел','Номер','Сеть','Линии','X люка','Y люка','Тип','Материал','Снаружи','В свету','Угол','du','dv','Ø горл.','Земля','Обечайка','Верх пл.','Низ пл.','Дно','Глубина','Высота','Проверить'],
    pack.nodes.map(n=>['У'+n.id,n.name,n.network,n.refs.join(', '),n.p.y,n.p.x,n.type,n.material,...measures(n),n.angle*180/Math.PI,n.ex,n.ey,n.hatch,n.ground,n.rim,n.roof,n.slab,n.floor,diff(n.rim,n.floor),diff(n.slab,n.floor),n.issues.join(' / ')]),[4,5,10,11,12,13,14,15,16,17,18,19,20]);
  const vertices=pack.nodes.filter(n=>n.g).flatMap(n=>['outer','inner'].flatMap(key=>n.g[key].map(([x,y],i)=>{
    const u=x+n.ex,v=y+n.ey,[dx,dy]=vec(u,v,n.angle);
    const q=n.g[key][(i+1)%n.g[key].length];
    return ['У'+n.id,n.name,key==='outer'?'Снаружи':'В свету',i+1,u,v,n.p.y+dy,n.p.x+dx,Math.hypot(q[0]-x,q[1]-y)];
  })));
  if(vertices.length)sheet('Углы','Углы камер','Локальные оси от центра люка. X — север, Y — восток.','Длина от вершины до следующей против часовой стрелки.',
    [12,26,16,12,16,16,17,17,18],['Узел','Номер','Контур','Вершина','u','v','X','Y','Грань, м'],vertices,[4,5,6,7,8]);
  sheet('Вводы','Вводы по стенам','По внутренним граням. Расстояния и отметки в метрах, диаметр и зазор в мм.',
    'Смещение до центра пакета от начала грани. У круглого колодца по дуге от +u против часовой стрелки.',
    [10,21,10,18,18,12,12,15,18,17,11,11,11,12,14,14,14,14,15,15,15,53],
    ['Узел','Номер','Ввод','Из узла','К точке','Стена','Отступ','Привязка','Вид','Материал','Кол-во','Ø','Ряды','Зазор','Ширина','Верх','Низ','Лоток','От плиты','От пола','Сток','Проверить'],
    pack.nodes.flatMap(n=>n.ports.map(p=>['У'+n.id,n.name,p.number,p.ref,p.tag,p.face,p.offset,clean(p.cfg.offset)?'обмер':'геометрия',surfaces[p.mode],clean(p.cfg.mat),p.count,p.diam,p.rows,p.gap,p.size,p.top,p.bottom,p.invert,diff(n.slab,p.top),diff(p.bottom,n.floor),p.direction,p.error.concat(p.warn).join(', ')])),[6,14,15,16,17,18,19]);
}

// Приложение к ИЧ. Изображения в метрах модели, рамка и надписи в мм.
function draw(n){
  const D=new I.Dwg(), L='ИЧ_Развёртки',P='ИЧ_Вводы',F='ИЧ_Узел_рамка',A='ИЧ_Габариты';
  const W=420, H=297+Math.max(0,n.ports.length-6)*7;
  const lay={W,H,X0:0,Y0:0,mmPerUnit:1};D.mmPerUnit=1;
  const seg=(x,y,u,v,c=7,w=.22,l=L)=>{D.line(l,x,H-y,u,H-v,c);D.e.at(-1).weight=w;};
  const box=(x,y,u,v,c=7,w=.25,l=L)=>{D.poly(l,[[x,H-y],[u,H-y],[u,H-v],[x,H-v]],c,true);D.e.at(-1).weight=w;};
  const ring=(x,y,r,c=7,w=.24,l=L)=>{D.circle(l,x,H-y,r,c);D.e.at(-1).weight=w;};
  const txt=(s,x,y,h=2.5,c=7,a=0,w=0,l=F)=>{
    let t=clean(s)||'—';
    if(w){
      h=Math.min(h,Math.max(1.7,w/(.87*t.length)));
      const max=Math.floor(w/(.85*h));if(t.length>max)t=t.slice(0,max-1)+'…';
    }
    D.text(l,t,x,H-y,h,0,a,c);
  };
  const dim=(x,y,x2,y2,val)=>{
    const horizontal=y===y2;
    seg(x,y,x2,y2,8,.16,A);
    for(const [a,b] of [[x,y],[x2,y2]])seg(a-1,b+1,a+1,b-1,5,.25,A);
    if(horizontal)txt(val,(x+x2)/2,y-2.8,2.1,5,1,Math.max(x2-x,14),A);
    else D.text(A,val,x-2.4,H-(y+y2)/2,2.1,90,1,5);
  };
  const total=n.widths.reduce((x,y)=>x+y,0),height=diff(n.slab,n.floor),deep=diff(n.rim,n.floor);
  const kFor=(r)=>1000/([10,15,20,25,30,40,50,75,100,150,200,250,500,1000,2000].find(x=>x>=r)||5000);
  const k=n.plan?kFor(1000*Math.max(n.L/91,n.W/50,(n.section?Math.max(deep,...n.lids.filter(t=>t.valid).map(t=>t.rim-n.floor)):0)/58)):1;
  const scale=k=>'М 1:'+Math.round(1000/k);
  const draft=n.demo||n.issues.length||!n.stamp.object||!n.stamp.org||!n.stamp.author;
  box(12,6,413,H-7,7,.38,F);seg(12,26,413,26,5,.42,F);
  txt('КОЛОДЦЫ И КАМЕРЫ   /   '+label(n),18,12.7,3.8,5,0,191);
  txt(n.network+'   /   '+[n.type,n.material].filter(Boolean).join(' · '),18,20.7,2.85,7,0,185);
  txt(n.demo?'УЧЕБНЫЙ ПРИМЕР':draft?'ЧЕРНОВИК':'ПО ОБМЕРАМ',211,12.7,2.9,draft?1:3);
  txt(n.refs.join('   ·   '),211,20.7,2.5,7,0,191);
  txt('УЗЕЛ У'+n.id,406,12.7,3.25,5,2);
  txt('01   ПЛАН',18,32,2.95,5);txt('02   РАЗРЕЗ ЧЕРЕЗ ЛЮК ВДОЛЬ u',148,32,2.95,5);
  txt('03   ОБМЕРЫ, м',279,32,2.95,5);
  for(const x of [18,148,279])box(x,37,x+(x===279?127:124),116,8,.18,F);
  if(n.plan){
    txt(scale(k),138,32,2.4,7,2);txt(scale(k),268,32,2.4,7,2);
    const x=80,y=76, hx=x-n.ex*k,hy=y+n.ey*k;
    if(n.g){
      for(const path of [n.g.outer,n.g.inner]){
        D.poly(L,path.map(([u,v])=>[x+u*k,H-y+v*k]),7,true);D.e.at(-1).weight=.37;
      }
      n.widths.forEach((v,i)=>{
        const [u,w]=G.place(n.g,i,v/2),[a,b]=G.normal(n.g,i);
        txt('С'+(i+1),x+u*k+7*a,y-w*k-7*b,1.9,5,1);
      });
    }else for(const [a,b] of [[n.L,n.W],[n.l,n.w]]){
      if(n.round)ring(x,y,a*k/2,7,.4);
      else box(x-a*k/2,y-b*k/2,x+a*k/2,y+b*k/2,7,.4);
    }
    if(pos(n.hatch)&&n.hatch<=Math.min(n.l,n.w))ring(hx,hy,n.hatch*k/2,30,.32);
    for(const t of n.lids.slice(1))if(t.plan)ring(hx+t.u*k,hy-t.v*k,t.diam*k/2,30,.32);
    seg(hx-1.6,hy,hx+1.6,hy,30);seg(hx,hy-1.6,hx,hy+1.6,30);
    dim(x-n.L*k/2,47,x+n.L*k/2,47,(n.round?'Ø':'')+fmt(n.L));
    if(!n.round){
      dim(24,y-n.W*k/2,24,y+n.W*k/2,fmt(n.W));
      if(!n.g)for(const [i,[a,b]] of [[x+5,y+n.W*k/2+3.5],[x+n.L*k/2+3.5,y-5],[x+5,y-n.W*k/2-3.5],[x-n.L*k/2-3.5,y-5]].entries())txt(faceNames[i],a,b,2.35,5,1);
    }
    const nx=Math.sin(n.angle),ny=-Math.cos(n.angle);
    seg(132,48,132+nx*5,48+ny*5,5,.4);
    txt('С',132+nx*7.7,48+ny*7.7,2.15,5,1);
    txt('u вправо, v вверх. Угол u от востока '+fmt(n.angle*180/Math.PI,1)+'°.',80,111.2,2.05,7,1,116);
    for(const p of n.ports)if(p.inner&&ok(p.offset)&&p.offset>=0&&p.offset<=n.widths[p.side]){
      const [u,v]=atWall(n,p),a=x+k*u,b=y-k*v;
      const [ux,uy]=n.g?G.normal(n.g,p.side).map((v,j)=>j?-v:v):n.round?[2*u/n.l,-2*v/n.l]:[[0,1],[1,0],[0,-1],[-1,0]][p.side];
      seg(a,b,a+ux*6,b+uy*6,1,.65,P);ring(a,b,1.1,1,.35,P);
      txt(p.number,a-ux*3.4,b-uy*3.4,2.3,1,1,0,P);
    }
  }else txt('Нужны обмеры стен и привязка люка',80,76,2.55,30,1);
  if(n.section){
    const x=202,y=106,Y=z=>y-k*(z-n.floor),R=Y(n.rim),T=Y(n.roof),B=Y(n.slab);
    const wide=L=>n.round?Math.sqrt(L*L/4-n.ey*n.ey):L/2;
    const off=x-n.ex*k,h=n.hatch*k/2, ends=[];
    for(const j of [-1,1]){
      const a=n.g?G.ray(n.g,j,0,true).d*k-j*n.ex*k:wide(n.L)*k;
      const b=n.g?G.ray(n.g,j,0).d*k-j*n.ex*k:wide(n.l)*k;
      ends.push(x+j*a);
      seg(x+j*a,y,x+j*a,T,7,.4);seg(x+j*b,y,x+j*b,B,7,.32);
      I.equipment.cap(n,j>0?0:Math.PI,a/k+j*n.ex,b/k+j*n.ex,d=>off+j*d*k,Y,seg);
    }
    seg(ends[0],y,ends[1],y,7,.42);seg(off-h,R,off+h,R,30,.6);
    dim(153,R,153,y,fmt(deep));dim(264,B,264,y,fmt(height));
    txt('Обечайка '+fmt(n.rim),off,R-3.5,2.1,30,1,35);
    txt('Дно '+fmt(n.floor),x,111,2.25,5,1);
  }else txt('Проверьте габариты, горловину и высоты',210,76,2.5,30,1);
  const [outside,inside]=measures(n);
  const metrics=[['Наружный габарит',outside],['В свету',inside],['Горловина, Ø',fmt(n.hatch)],['От люка к центру, u / v',fmt(n.ex)+' / '+fmt(n.ey)],
    ['X / Y люка',fmt(n.p.y)+' / '+fmt(n.p.x)],['Земля / обечайка',fmt(n.ground)+' / '+fmt(n.rim)],['Верх / низ плиты',fmt(n.roof)+' / '+fmt(n.slab)],['Дно / высота в свету',fmt(n.floor)+' / '+fmt(height)],['Глубина / горловина до плиты',fmt(deep)+' / '+fmt(diff(n.rim,n.roof))]];
  metrics.forEach(([a,b],i)=>{
    const y=41.4+i*8.75;if(i)seg(279,y-4.4,406,y-4.4,8,.12,F);
    txt(a,282,y,2.4,7,0,58);txt(b,402,y,2.48,5,2,60);
  });
  const ready=n.plan&&pos(height)&&!n.errors.some(v=>v.startsWith('Нарушен'));
  const k2=ready?kFor(1000*Math.max(total/365,height/54)):1;
  txt('04   РАЗВЁРТКА ВНУТРЕННИХ СТЕН',18,123,2.95,5);
  txt(n.g?'От первой вершины внутреннего контура против часовой стрелки. Стены С1–С'+n.widths.length+'.':n.round?'От луча +u против часовой стрелки. Длина по дуге.':'От угла А–Г против часовой стрелки. Порядок граней А, Б, В, Г.',160,123,2.3,7,0,201);
  if(ready){
    txt(scale(k2),406,123,2.4,7,2);
    let at=212-total*k2/2;
    const top=163-height*k2/2,btm=163+height*k2/2;
    dim(at-6,top,at-6,btm,fmt(height));
    n.widths.forEach((v,j)=>{
      const x=at+v*k2;
      box(at,top,x,btm,7,.34);dim(at,top-3,x,top-3,fmt(v));
      txt(n.round?'По окружности':faces(n)[j],(at+x)/2,btm+3.5,2.45,5,1);
      for(const p of n.ports.filter(q=>q.side===j&&q.measured)){
        const cx=at+k2*p.offset,y1=top+(n.slab-p.top)*k2,y2=top+(n.slab-p.bottom)*k2;
        const wrap=a=>n.round?at+((a-at)%(x-at)+(x-at))%(x-at):a;
        if(p.mode==='duct'){
          const half=p.size*k2/2;
          if(n.round&&(cx-half<at||cx+half>x)){
            box(at,y1,wrap(cx+half),y2,5,.35,P);box(wrap(cx-half),y1,x,y2,5,.35,P);
          }else box(cx-half,y1,cx+half,y2,5,.35,P);
          for(const rib of p.ribs||[])for(const offset of rib){
            const u=wrap(cx-half+offset*k2);
            seg(u,y1,u,y2,5,.3,'ИЧ_Перегородки');
          }
        }else{
          const cols=p.count/p.rows,rad=p.diam*k2/2000;
          for(let index=0;index<p.count;index++){
            const row=Math.floor(index/cols);
            const xx=wrap(cx+((index%cols)-(cols-1)/2)*(p.diam+p.gap)*k2/1000);
            const yy=p.rows===1?(y1+y2)/2:y1+rad+row*(y2-y1-2*rad)/(p.rows-1);
            if(n.round&&(xx-rad<at||xx+rad>x)){
              for(let i=0;i<48;i++){
                const xy=a=>[wrap(xx+rad*Math.cos(a*TAU/48)),yy+rad*Math.sin(a*TAU/48)];
                const a=xy(i),b=xy(i+1);if(Math.abs(a[0]-b[0])<(x-at)/2)seg(...a,...b,5,.29,P);
              }
            }else ring(xx,yy,rad,5,.31,P);
          }
        }
        txt(p.number,cx,y1-2.25,2.3,1,1,0,P);
      }
      at=x;
    });
  }else txt('Для развёртки нужны размеры в свету, наружные размеры, низ плиты и дно.',212,160,2.9,30,1);
  txt('05   ВВОДЫ',18,199,2.95,5);
  txt('Отступ до центра от начала стены. По вертикали указаны просветы от низа плиты и от пола. Размеры в м, Ø и зазор в мм.',406,199,2.14,7,2,327);
  const rows=[['№','К точке','Стена','Отступ','Вид','Состав','Рядов','Зазор','Верх','Низ','Лоток','От плиты','От пола','Материал','Сток'],
    ...n.ports.map(p=>[p.number,p.tag,p.face,fmt(p.offset)+(ok(p.offset)&&!clean(p.cfg.offset)?'*':''),surfaces[p.mode],p.caption,p.rows,p.gap,fmt(p.top),fmt(p.bottom),fmt(p.invert),fmt(diff(n.slab,p.top)),fmt(diff(p.bottom,n.floor)),p.cfg.mat,p.direction])];
  const widths=[10,34,17,21,32,36,17,18,24,24,22,25,24,39,25],end=203+rows.length*7;
  let xx=18;
  for(const [i,w] of widths.entries()){
    if(i)seg(xx,203,xx,end,8,.14,F);
    rows.forEach((row,j)=>txt(row[i],xx+w/2,206.5+7*j,2.22,j?i?7:1:5,1,w-1.4));xx+=w;
  }
  box(18,203,xx,end,7,.24,F);
  for(let i=1;i<rows.length;i++)seg(18,203+7*i,xx,203+7*i,8,.14,F);
  txt(n.issues.length?n.issues.slice(0,2).join(' / ')+' См. ведомость узлов.':'Номер ввода соответствует красной цифре на плане и развёртке. Высоты по обмерам.',18,H-39,2.24,n.issues.length?1:3,0,384);
  txt('* Отступ вычислен по направлению линии. Проверьте по эскизу. Ряды блока равномерные.'+(n.hasKit?' Люки и арматура на листе У'+n.id+' / ОБ.':''),18,H-33,2.14,7,0,384);
  seg(12,H-28,413,H-28,7,.35,F);seg(272,H-28,272,H-7,7,.23,F);
  txt(n.stamp.object,18,H-21.5,2.74,7,0,246);
  txt([n.stamp.org,n.stamp.author,n.stamp.date].filter(Boolean).join('   /   '),18,H-13.5,2.3,7,0,247);
  txt(n.stamp.projNo,278,H-21.5,2.65,5,0,110);
  txt('Узел У'+n.id+'   /   '+(H===297?'А3':W+' × '+H+' мм'),278,H-13.5,2.4);
  D.box.all=D.box.plan=[0,0,W,H];
  return {D,lay,draft:!!draft,issues:n.issues};
}

// Геометрия на плане и продольном профиле. Длину сооружения по ходу
// считаем по пересечению лучей по обе стороны люка с наружным контуром.
function map(D,s,win){
  const temp=new I.Dwg();
  for(const n of s.nodes){
    if(!n.plan)continue;
    const world=(u,v)=>{
      const [x,y]=vec(u+n.ex,v+n.ey,n.angle);
      return [n.p.x+x,n.p.y+y];
    };
    for(const t of n.lids)if(t.valid||t.plan)temp.circle('ИЧ_Люки',...world(t.u-n.ex,t.v-n.ey),t.diam/2,30);
    for(const t of n.devices)if(t.valid){
      const xy=k=>world(t.u-n.ex+k*Math.cos(t.a),t.v-n.ey+k*Math.sin(t.a));
      temp.line('ИЧ_Арматура',...xy(-t.length/2),...xy(t.length/2),5);
    }
    if(n.g)for(const path of [n.g.outer,n.g.inner])temp.poly('ИЧ_Габариты',path.map(q=>world(...q)),30,true);
    else for(const [a,b] of [[n.L,n.W],[n.l,n.w]]){
      const shape=n.round?Array.from({length:48},(_,i)=>world(a/2*Math.cos(TAU*i/48),a/2*Math.sin(TAU*i/48))):
        [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>world(a*u/2,b*v/2));
      temp.poly('ИЧ_Габариты',shape,30,true);
    }
    for(const p of n.ports)if(p.measured)temp.circle('ИЧ_Вводы',...world(...atWall(n,p)),.055,5);
  }
  for(const e of I.clipPrims(temp.e,win))D.e.push(e);
}
function profileData(s){
  const items=[];
  for(const [i,r] of s.rows.entries())if(r.node?.section){
    const n=r.node;
    const sides=[-1,1].map(sign=>{
      const q=s.rows[i+sign],v=q||s.rows[i-sign];
      const adjust=q?1:-1;
      const dx=(v.p.x-r.p.x)*adjust,dy=(v.p.y-r.p.y)*adjust;
      return {q,sign,angle:Math.atan2(dy,dx)-n.angle,outer:hit(n,dx,dy,true)?.d,inner:hit(n,dx,dy)?.d,p:q&&n.ports.find(t=>t.key===q.key)};
    });
    if(!sides.every(t=>ok(t.outer)&&ok(t.inner)))continue;
    items.push({n,r,sides,lo:r.st-sides[0].outer,hi:r.st+sides[1].outer});
  }
  let begin=0,end=s.l.length;
  for(const item of items){begin=Math.min(begin,item.lo);end=Math.max(end,item.hi);}
  return {items,begin,end};
}
function profile({items},X,Y,line,txt){
  const L='ИЧ_Камеры_профиль',P='ИЧ_Вводы_профиль';
  const byRow=new Map(items.map(item=>[item.r,item]));
  for(const {n,r,sides,lo,hi} of items){
    const x=X(r.st),y=Y(n.rim),floor=Y(n.floor),slab=Y(n.slab),roof=Y(n.roof);
    line(L,X(lo),floor,X(hi),floor,30,.45);
    line(L,X(r.st-n.hatch/2),y,X(r.st+n.hatch/2),y,30,.54);
    for(const {q,p,sign,inner,outer,angle} of sides){
      const a=X(r.st+sign*outer),b=X(r.st+sign*inner),h=X(r.st+sign*n.hatch/2);
      line(L,a,floor,a,roof,30,.35);line(L,b,floor,b,slab,30,.2);
      I.equipment.cap(n,angle,outer,inner,d=>X(r.st+sign*d),Y,(...args)=>line(L,...args));
      if(!p||p.error.length)continue;
      for(const z of [p.top,p.bottom,p.mode==='invert'?p.invert:null]){
        if(ok(z)&&z>=n.floor&&z<=n.slab)line(P,a,Y(z),b,Y(z),5,.44);
      }
      if(p.heat)continue;
      if(q.node){
        const next=byRow.get(q),other=next?.sides[0].p;
        if(sign>0&&other&&!other.error.length&&other.mode===p.mode&&hi<next.lo){
          if(ok(p.scalar)&&ok(other.scalar))line(P,a,Y(p.scalar),X(next.lo),Y(other.scalar),5,.42);
          if(p.box&&ok(p.bottom)&&ok(other.bottom))line('ИЧ_Низ_блока',a,Y(p.bottom),X(next.lo),Y(other.bottom),5,.28);
        }
        continue;
      }
      if(!ok(q.z)||!ok(p.scalar)||p.scalar<n.floor||p.scalar>n.slab||Math.abs(q.st-r.st)<outer-.001)continue;
      const expect=p.mode==='invert'?'invert':p.mode==='cable'?'cable':'top';
      if(q.role===expect){
        line(P,a,Y(p.scalar),X(q.st),Y(q.z),5,.42);
        if(p.box&&ok(p.bottom)&&ok(q.blockLow))line('ИЧ_Низ_блока',a,Y(p.bottom),X(q.st),Y(q.blockLow),5,.28);
      }
    }
    txt(L,'У'+n.id,x,floor+2.55,1.95,30,1);
  }
}
function roomTable(s,start,limit,T){
  if(!s.nodes.length||start+3>limit)return;
  T('Сооружения   /   обечайка, низ плиты, дно   /   м',start++,5);
  for(const n of s.nodes){
    if(start>=limit-1){T('Полный перечень — в ведомости сооружений.',start++,30);break;}
    T('У'+n.id+'   '+n.name+'   ·   т. '+s.rows.filter(r=>r.node===n).map(r=>r.no).join(', ')+'   /   '+[n.rim,n.slab,n.floor].map(v=>fmt(v)).join('   /   ')+'   ·   '+measures(n)[0]+(n.hasKit?'   ·   Лк '+n.lids.length+', А '+n.devices.length:''),start++);
  }
  return start;
}
function controls(pack,s){
  if(!pack.nodes.length&&!pack.ducts.length)return s?'<p class="fine">Для добавления колодца в точке линии выберите тип Z «люк» и задайте обечайку.</p>':'';
  const selected=s?s.nodes:pack.nodes;
  const fields=(data,i,j,arr)=>'<div class="rtEnds">'+arr.map(([k,t,ph,list])=>{
    const v=data[k]??'',tag='data-node="'+i+'" data-port="'+j+'" data-k="'+k+'"';
    return '<label class="fld">'+t+(list?'<select '+tag+'>'+list.map(([val,title])=>'<option value="'+esc(val)+'"'+(String(v)===String(val)?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select>':
      '<input '+tag+' value="'+esc(v)+'" placeholder="'+esc(ph??'')+'" '+(['name','material','type','mat','lidName'].includes(k)?'maxlength="36"':'inputmode="decimal"')+'>')+'</label>';
  }).join('')+'</div>';
  const apply='<button class="btn small primary" data-redraw>Обновить чертёж</button>';
  const desc='<p class="fine">Общие узлы на всех линиях. Все обмеры в метрах, Ø труб и зазоры в мм. Укажите Z обечайки в «Отметках профиля» (тип «люк»). Отдельно проверьте угловые точки камер.</p>';
  const nodeHtml=n=>{
    const i=n.id, f=n.cfg;
    const hint=k=>n.hints[k]&&fmt(n.hints[k].H)+' · т. '+n.hints[k].n;
    const box=n.def?n.def.slice(1).map(v=>fmt(v)).join(' × '):n.dim?n.dim.slice(1).join(' × '):'';
    const portHtml=p=>{
      const k=p.number,q=p.inner,mode=p.mode;
      const z=pack.sheets.find(a=>a.l.id===+p.tag.slice(1).split(' ')[0])?.rows.find(r=>r.key===p.key);
      const opts=[['mode','Вид',null,[['','Авто · '+surfaces[!p.cfg.mode?mode:p.guessed]],...Object.entries(surfaces)]],['mat','Материал'],
        ...(!n.round?[['side','Стена',null,[['','Авто · '+(faces(n)[q?.side]||'—')],...faces(n).map((x,j)=>[j,x])]]]:[]),['offset',n.round?'По дуге':'Отступ от угла',q&&fmt(q.offset)],
        ['top','Верх у стенки'],['low','Низ у стенки'],['invert','Лоток'],['flow','Сток',null,[['','Не задан'],['in','Вход'],['out','Выход']]],
        ['count','Количество',p.code?.n],['diam','Ø трубы, мм',p.code?.d],['rows','Число рядов',p.count===1?'1':''],['gap','Зазор по ширине, мм',p.count===1?'0':''],['span','Ширина канала, м']];
      if(p.multi)opts.push(['divider','Перегородки',null,[['','Уточнить'],['wall','Доходят до проёма'],['stop','Общий проём']]]);
      return '<details id="port-'+i+'-'+k+'"><summary>Ввод '+k+' · к '+p.tag+' · '+p.face+'</summary>'+
        '<p class="fine">Соседняя точка — '+esc(z?.channel?'верх канала':I.sheetRoles[z?.role])+' '+fmt(z?.z)+'. Укажите собственные отметки у стены. Отступ до центра блока, по умолчанию по направлению линии.</p>'+
        fields(p.cfg,i,k,opts)+apply+'</details>';
    };
    return '<details class="roomItem" id="room-'+i+'"><summary>'+esc(label(n))+' · '+n.ports.length+' вв.</summary><p class="fine">'+esc(n.refs.join(' · '))+'</p>'+
      '<div class="row"><button id="roomView-'+i+'" class="btn small">Открыть развёртку У'+i+'</button></div>'+
      (box?'<p class="fine">Ориентир из кода '+esc(box)+' м. Уточните обмером, какие это грани.</p>':'')+
      G.chooser(n)+fields(f,i,0,[['name','Номер по РД',n.name],['type','Тип',n.type],['shape','Форма',null,[['','Авто · '+(n.defaultCircle?'круг':'прямоугольник')],['rect','Прямоугольник / квадрат'],['circle','Круг'],['poly','По вершинам']]],['material','Материал'],
        ['L','Длина / Ø снаружи'],['W','Ширина снаружи'],['l','Длина / Ø в свету'],['w','Ширина в свету'],
        ['lidName','Лк1 · обозначение','Основной'],['hatch','Ø горловины, м'],['angle','Поворот, °','0'],['ex','Смещение u','0'],['ey','Смещение v','0'],
        ['roof','Верх плиты',hint('roof')],['slab','Низ плиты',hint('slab')],['floor','Дно / пол',hint('floor')]])+
      '<p class="fine">Для круга заполните два диаметра, ширины оставьте пустыми. Ось u от востока против часовой стрелки, v перпендикулярно влево. Смещения от люка к центру. Грани А, Б, В, Г от нижнего левого угла против часовой стрелки, для круга от +u.</p>'+
      (f.shape==='poly'?'<p class="fine">Многоугольник. Задайте каждую вершину парой u v через пробел от центра люка в метрах. По одной на строку, обход против часовой стрелки. При u на восток вводите ΔY ΔX. Габариты и смещение вычисляются по вершинам. Обновите чертёж перед привязкой вводов.</p>'+
        [['outer','Наружный контур'],['inner','Контур в свету']].map(([key,title])=>'<label class="fld">'+title+'<textarea rows="5" data-node="'+i+'" data-port="0" data-k="'+key+'">'+esc(f[key]||'')+'</textarea></label>').join(''):'')+
      n.ports.map(portHtml).join('')+I.equipment.controls(n)+
      '<label class="rtOption"><input type="checkbox" data-node="'+i+'" data-port="0" data-k="confirmed"'+(f.confirmed?' checked':'')+'>Обмеры и вводы проверены</label>'+apply+
      n.issues.map(t=>'<p class="issue">'+esc(t)+'</p>').join('')+'</details>';
  };
  return '<details id="fsRooms" class="rtSettings"><summary>Колодцы и камеры · '+selected.length+'</summary>'+
    '<label class="rtOption"><input type="checkbox" id="fsRoomPages"'+(pack.detail?' checked':'')+'>Развёртки в комплекте PDF и ZIP, листы люков и арматуры</label>'+
    desc+'<p class="fine">Масштабы профиля по РД для листов с узлами. Введите знаменатель. Если лист мал, программа предупредит и уменьшит изображение.</p>'+
    fields(pack.sheets[0].commonScales,0,0,[['h','Горизонтальный','Авто'],['v','Вертикальный','Авто']])+
    (s?'<p class="fine">Для Л'+s.l.id+' можно задать другие масштабы. Пустое поле оставляет общий масштаб.</p>'+
      fields(s.localScales,-1,s.l.id,[['h','Горизонтальный',s.commonScales.h||'Авто'],['v','Вертикальный',s.commonScales.v||'Авто']]):'')+apply+
    selected.map(nodeHtml).join('')+'</details>';
}
function bind(S,pack,update,refresh,show){
  const key='#fsRooms';
  const repaint=()=>{
    const opened=Array.from(document.querySelectorAll(key+' details[open]')).map(el=>el.id);
    refresh();
    const d=document.querySelector(key);if(!d)return;d.open=true;
    for(const id of opened){const el=document.querySelector('#'+id);if(el)el.open=true;}
  };
  I.equipment.bind(S,pack,update,repaint,show);
  const page=document.querySelector('#fsRoomPages');
  if(page)page.onchange=()=>{S.set.roomDetails=page.checked;update();repaint();};
  document.querySelectorAll('[data-redraw]').forEach(b=>b.onclick=repaint);
  document.querySelectorAll('[data-node]').forEach(el=>el.oninput=()=>{
    const {node,port,k}=el.dataset,n=pack.nodes[+node-1];
    let cfg;
    if(+node===-1){
      const map=S.proj.scalesByLine||={};
      cfg=map[pack.sheets[+port-1].scaleKey]||={};
    }else if(!n)cfg=S.set.roomScales||={};
    else{
      const data=S.proj.rooms||={};
      cfg=data[n.key]||={};
      if(k!=='confirmed'){
        cfg.confirmed=false;
        const check=document.querySelector('[data-node="'+node+'"][data-k="confirmed"]');
        if(check)check.checked=false;
      }
      if(+port){const ports=cfg.ports||={};cfg=ports[n.ports[+port-1].key]||={};}
    }
    if(k==='confirmed')cfg[k]=el.checked;
    else if(clean(el.value))cfg[k]=el.value;else delete cfg[k];
    update();
    if(k==='shape')repaint();
  });
  for(const n of pack.nodes){
    const el=document.querySelector('#roomView-'+n.id);
    if(el)el.onclick=()=>show(n);
    const button=document.querySelector('#use-'+n.id);
    if(button)button.onclick=()=>{
      const data=S.proj.rooms||={};
      G.apply(n,data[n.key]||={},document.querySelector('#sample-'+n.id).value);
      update();repaint();
    };
  }
}
Object.assign(I,{addRooms:atNode,roomBook:book,roomControls:controls,bindRooms:bind,drawRoom:draw,
  roomMap:map,roomProfileData:profileData,roomProfile:profile,roomSummary:roomTable});
})();
