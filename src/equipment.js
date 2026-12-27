/* Обмеры камеры. Отсчёт u,v от центра основного люка, угол от +u против часовой.
   В плане х и у соответствуют востоку и северу, в ведомостях X — север. */
(function(){
'use strict';
const I=window.ICH, esc=I.esc, fmt=(v,k=3)=>I.fnum(v,k), ok=Number.isFinite;
const clean=v=>String(v??'').replace(/[\x00-\x1f]+/g,' ').trim();
const num=v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(clean(v))&&Math.abs(I.num(v))<1e6?I.num(v):null;
const pos=x=>x>0&&x<=100;
const rotate=(x,y,a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
const types={gate:'Задвижка',ball:'Кран шаровой',check:'Клапан обратный',disc:'Затвор дисковый',plug:'Кран пробковый'};
const diff=(a,b)=>ok(a)&&ok(b)?a-b:null;
const rows=(obj,key)=>Array.isArray(obj[key])?obj[key]:[];
function page(n,H,code,title,subtitle){
  const D=new I.Dwg(),W=420,lay={W,H,X0:0,Y0:0,mmPerUnit:1};D.mmPerUnit=1;
  const F='ИЧ_Детали_рамка',A='ИЧ_Промеры';
  const seg=(x,y,a,b,c=7,w=.22,l=F)=>{D.line(l,x,H-y,a,H-b,c);D.e.at(-1).weight=w;};
  const poly=(ps,c=7,w=.3,l=F)=>{D.poly(l,ps.map(([x,y])=>[x,H-y]),c,true);D.e.at(-1).weight=w;};
  const box=(x,y,a,b,...style)=>poly([[x,y],[a,y],[a,b],[x,b]],...style);
  const circle=(x,y,r,c=7,w=.28,l=F)=>{D.circle(l,x,H-y,r,c);D.e.at(-1).weight=w;};
  const text=(v,x,y,h=2.5,c=7,align=0,width=380,l=F)=>{
    let t=clean(v)||'—';
    h=Math.min(h,Math.max(1.7,width/(.8*t.length)));
    const lim=Math.floor(width/(.8*h));if(t.length>lim)t=t.slice(0,lim-1)+'…';
    D.text(l,t,x,H-y,h,0,align,c);
  };
  const table=(x,y,ws,list,dy=7)=>{
    const end=x+ws.reduce((a,b)=>a+b,0),bt=y+list.length*dy;
    box(x,y,end,bt);seg(x,y+dy,end,y+dy,5,.25);
    for(let i=2;i<list.length;i++)seg(x,y+dy*i,end,y+dy*i,8,.12);
    ws.forEach((v,j)=>{
      if(j)seg(x,y,x,bt,8,.14);
      list.forEach((row,i)=>text(row[j],x+v/2,y+(i+.5)*dy,2.25,i&&j?7:5,1,v-1));
      x+=v;
    });
  };
  const dim=(x,y,u,v,t)=>{
    seg(x,y,u,v,8,.14,A);
    for(const [a,b] of [[x,y],[u,v]])seg(a-1,b+1,a+1,b-1,5,.25,A);
    if(x===u)D.text(A,t,x-2.6,H-(y+v)/2,2.1,90,1,5);
    else text(t,(x+u)/2,y-2.6,2.2,5,1,Math.max(12,Math.abs(u-x)),A);
  };
  const scale=(rx,ry,w,h)=>[5,10,15,20,25,30,40,50,75,100,150,200,250,500,1000,2000,5000,10000].find(v=>v>=1000*Math.max(rx/w,ry/h))||10000;
  const draft=!!(n.demo||n.issues.length||!n.stamp.object||!n.stamp.org||!n.stamp.author);
  box(12,6,413,H-7,7,.38);seg(12,26,413,26,5,.42);
  text(title,18,13,3.8,5,0,247);text(subtitle,18,20.7,2.75,7,0,245);
  text(n.demo?'УЧЕБНЫЙ ПРИМЕР':draft?'ЧЕРНОВИК':'ПО ОБМЕРАМ',271,13,2.85,draft?1:3);
  text(code,406,13,3.3,5,2,68);
  seg(12,H-28,413,H-28,7,.3);seg(283,H-28,283,H-7);
  text(n.stamp.object,18,H-21.5,2.8,7,0,258);
  text([n.stamp.org,n.stamp.author,n.stamp.date].filter(Boolean).join('   /   '),18,H-13.5,2.45,7,0,258);
  text(n.stamp.projNo,289,H-21.5,2.65,5,0,112);text(code+'   /   '+(H===297?'А3':W+' × '+H+' мм'),289,H-13.5,2.4,7,0,115);
  D.box.all=D.box.plan=[0,0,W,H];
  return {D,lay,issues:n.issues,draft,seg,poly,box,circle,text,table,dim,scale};
}
I.detailPage=page;
function clearance(n,u,v){
  if(!n.plan||!ok(u)||!ok(v))return null;
  const x=u-n.ex,y=v-n.ey;
  if(n.round)return n.l/2-Math.hypot(x,y);
  if(!n.g)return Math.min(n.l/2-Math.abs(x),n.w/2-Math.abs(y));
  const path=n.g.inner;
  let inside=false,best=Infinity;
  for(let i=0;i<path.length;i++){
    const [a,b]=path[i],[c,d]=path[(i+1)%path.length],dx=c-a,dy=d-b;
    if((b>y)!==(d>y)&&x<a+dx*(y-b)/dy)inside=!inside;
    const k=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));
    best=Math.min(best,Math.hypot(x-a-dx*k,y-b-dy*k));
  }
  return inside?best:-best;
}
function attach(n){
  const {cfg}=n;
  const locate=(f,name)=>{
    const absolute=clean(f.X)||clean(f.Y),x=num(f.X),y=num(f.Y);
    const [u,v]=absolute?(ok(x)&&ok(y)&&ok(n.angle)?rotate(y-n.p.x,x-n.p.y,-n.angle):[null,null]):[num(f.u),num(f.v)];
    const gap=clearance(n,u,v);
    const [dy,dx]=ok(u)&&ok(v)&&ok(n.angle)?rotate(u,v,n.angle):[null,null];
    if(!ok(u)||!ok(v))n.warn.push(name+(absolute?' — укажите обе координаты X и Y.':' — укажите u и v от основного люка.'));
    return {u,v,gap,X:ok(dx)?n.p.y+dx:null,Y:ok(dy)?n.p.x+dy:null};
  };
  n.lids=[{id:'Лк1',name:clean(cfg.lidName)||'Основной',u:0,v:0,diam:n.hatch,rim:n.rim,ground:n.ground,X:n.p.y,Y:n.p.x,valid:n.section}];
  const names=new Set();
  for(const [i,f] of rows(cfg,'lids').entries()){
    const id='Лк'+(i+2),loc=locate(f,id),diam=num(f.diam),rim=num(f.rim),ground=num(f.ground),name=clean(f.name)||id;
    const valid=ok(loc.gap)&&pos(diam)&&loc.gap>=diam/2-1e-6;
    if(!pos(diam)||!ok(rim)||!ok(ground))n.warn.push(id+' — заполните диаметр, обечайку и землю рядом с люком.');
    if(pos(diam)&&ok(loc.gap)&&!valid)n.errors.push(id+' — горловина выходит за внутренний контур.');
    if(ok(rim)&&ok(n.roof)&&rim<n.roof)n.errors.push(id+' — обечайка ниже верха перекрытия.');
    let clear=true;
    for(const t of n.lids)if(valid&&pos(t.diam)&&ok(t.u)&&ok(t.v)&&Math.hypot(t.u-loc.u,t.v-loc.v)<(t.diam+diam)/2-.0001){
      n.errors.push(id+' — пересечение с '+t.id+'.');clear=false;
    }
    if(ok(rim)&&ok(n.floor)&&rim-n.floor>100)n.errors.push(id+' — проверьте единицы высоты.');
    n.lids.push({...loc,name,id,diam,rim,ground,valid:valid&&clear&&ok(n.roof)&&ok(n.floor)&&ok(rim)&&rim>=n.roof&&rim-n.floor<=100,plan:valid});
  }
  n.devices=rows(cfg,'devices').map((f,i)=>{
    const id='А'+(i+1),name=clean(f.name)||id,kind=Object.hasOwn(types,f.kind)?f.kind:'gate';
    const loc=locate(f,id),z=num(f.z),angle=num(f.angle),dn=num(f.dn),length=num(f.length),top=num(f.top),pipe=clean(f.pipe);
    if(!clean(f.name)||!pipe||!ok(z)||!ok(angle)||!(dn>0&&dn<=10000)||!pos(length))n.warn.push(id+' — нужны позиция, трубопровод, DN, длина, направление и отметка оси.');
    if(!Object.hasOwn(types,f.kind))n.warn.push(id+' — подтвердите вид арматуры.');
    if(names.has(name))n.errors.push('Повтор позиции арматуры '+name+'.');names.add(name);
    if(ok(loc.gap)&&loc.gap<0)n.errors.push(id+' — арматура за пределами камеры.');
    if(ok(z)&&(ok(n.floor)&&z<n.floor||ok(n.slab)&&z>n.slab))n.errors.push(id+' — ось вне высоты камеры.');
    if(clean(f.top)&&(!ok(top)||ok(z)&&top<z))n.errors.push(id+' — проверьте отметку верха привода.');
    if(ok(top)&&ok(n.slab)&&top>n.slab)n.warn.push(id+' — проверьте проход привода через плиту или горловину.');
    const a=angle*Math.PI/180;
    let valid=ok(loc.gap)&&loc.gap>=0&&ok(angle)&&pos(length);
    if(valid){
      const [x,y]=rotate(length/2,0,a);
      if([-1,1].some(k=>clearance(n,loc.u+k*x,loc.v+k*y)<-.0001)){
        valid=false;n.errors.push(id+' — монтажная длина выходит за грань камеры.');
      }
    }
    return {...loc,id,name,kind,kindName:types[kind],pipe,dn,length,z,top,angle,a,valid,mark:clean(f.mark)};
  });
  n.hasKit=n.lids.length>1||n.devices.length>0;
}
// Интервалы реального пересечения горловин лучом разреза от Лк1.
function cuts(n,a,limit){
  const parts=[];
  for(const h of n.lids.slice(1))if(h.valid){
    const t=h.u*Math.cos(a)+h.v*Math.sin(a),v=h.v*Math.cos(a)-h.u*Math.sin(a);
    const r2=h.diam*h.diam/4-v*v;
    if(r2<=1e-9||t<=0)continue;
    const b=Math.sqrt(r2);
    if(t+b<=limit+.0001)parts.push({left:t-b,right:t+b,h});
  }
  return parts.sort((p,q)=>p.left-q.left);
}
function cap(n,angle,outer,inner,X,Y,seg){
  const T=Y(n.roof),B=Y(n.slab),y=Y(n.rim);
  let u=n.hatch/2;
  seg(X(u),y,X(u),B,30,.32);
  for(const p of cuts(n,angle,inner)){
    const a=X(p.left),b=X(p.right),z=Y(p.h.rim);
    seg(X(u),T,a,T,30,.35);seg(X(u),B,a,B,30,.22);
    seg(a,B,a,z,30,.32);seg(b,B,b,z,30,.32);seg(a,z,b,z,30,.54);
    u=p.right;
  }
  seg(X(u),T,X(outer),T,30,.35);seg(X(u),B,X(inner),B,30,.22);
}
// Знаки проходной арматуры ориентированы вдоль оси. Для обратного
// клапана +угол указывает направление от светлого треугольника к тёмному.
function sign(t,x,y,size,seg,circle){
  const at=(u,v)=>{const [a,b]=rotate(u*size,v*size,t.a);return [x+a,y-b];};
  const ln=(a,b,c,d,w=.32)=>seg(...at(a,b),...at(c,d),7,w,'ИЧ_Арматура');
  const ring=(r,w)=>circle(x,y,r*size,7,w,'ИЧ_Арматура');
  for(const j of [-1,1]){
    ln(j*1.35,0,j*.82,0);ln(j*.82,.51,j*.82,-.51);
    if(t.kind==='disc'){ln(-.82,j*.51,.82,j*.51);continue;}
    const r=t.kind==='ball'?.23:0;
    for(const k of [-1,1])ln(j*.82,k*.51,j*r,k*r*.62);
  }
  if(t.kind==='gate')ln(0,.5,0,-.5);
  if(t.kind==='check')for(let i=1;i<=21;i++)ln(i*.039,-i*.024,i*.039,i*.024,.27);
  if(t.kind==='disc')ln(-.41,.51,.41,-.51);
  if(t.kind==='ball')ring(.27,.34);
  if(t.kind==='disc'||t.kind==='plug')ring(.08,.52);
}
function draw(n){
  const hatches=n.lids, devices=n.devices;
  const H=297+Math.max(0,hatches.length+devices.length-9)*7;
  const p=page(n,H,'У'+n.id+' / ОБ','ЛЮКИ И АРМАТУРА   /   '+n.name,n.network+'   /   '+n.refs.join('   ·   '));
  const {seg,text,box,table,dim,circle,scale,poly}=p;
  const L='ИЧ_Люки',A='ИЧ_Арматура';
  text('01   ПЛАН КАМЕРЫ',18,33,3,5);text('02   ОСИ И ВЫСОТЫ',224,33,3,5);
  box(18,39,216,149,8,.16);box(224,39,406,149,8,.16);
  if(n.plan){
    const M=scale(n.L,n.W,155,73),k=1000/M;
    const X=u=>117+(u-n.ex)*k,Y=v=>94-(v-n.ey)*k;
    text('М 1:'+M,212,33,2.5,7,2);
    for(const [i,[a,b]] of [[n.L,n.W],[n.l,n.w]].entries()){
      if(n.round)circle(117,94,a*k/2,7,.38,L);
      else if(n.g)poly((i?n.g.inner:n.g.outer).map(([u,v])=>[117+u*k,94-v*k]),7,.38,L);
      else box(117-a*k/2,94-b*k/2,117+a*k/2,94+b*k/2,7,.38,L);
    }
    dim(117-n.L*k/2,50,117+n.L*k/2,50,(n.round?'Ø':'')+fmt(n.L));
    if(!n.round)dim(29,94-n.W*k/2,29,94+n.W*k/2,fmt(n.W));
    const busy=[],labels=[];
    // Очерёдность кандидатов одинакова в PDF, DXF и на экране.
    const place=(str,x,y,r,c,l,above)=>{
      const v=above?-1:1;
      const test=[[x,y+v*(r+3)],[x,y-v*(r+3)],[x+r+5,y],[x-r-5,y],[x+r+3,y+v*(r+2)],[x-r-3,y+v*(r+2)]];
      const [a,b]=test.find(([u,t])=>u>35&&u<199&&t>53&&t<138&&busy.every(([m,n,r])=>Math.hypot(Math.max(0,Math.abs(m-u)-3.4),Math.max(0,Math.abs(t-n)-1.5))>r+.5))||test[0];
      busy.push([a,b,3]);text(str,a,b,2.3,c,1,20,l);
    };
    for(const h of hatches)if(h.plan||h.id==='Лк1'&&pos(h.diam)&&h.diam<=Math.min(n.l,n.w)){
      const x=X(h.u),y=Y(h.v);
      circle(x,y,k*h.diam/2,30,.45,L);seg(x-1.6,y,x+1.6,y,30,.2,L);seg(x,y-1.6,x,y+1.6,30,.2,L);
      busy.push([x,y,k*h.diam/2]);labels.push(()=>place(h.id,x,y,k*h.diam/2,30,L,true));
    }
    for(const t of devices)if(t.valid){
      const x=X(t.u),y=Y(t.v),size=Math.min(5,Math.max(2.4,k*t.length/2));
      sign(t,x,y,size,seg,circle);
      busy.push([x,y,size*1.35]);labels.push(()=>place(t.id,x,y,size*1.35,5,A,false));
    }
    labels.forEach(fn=>fn());
    const nx=Math.sin(n.angle),ny=-Math.cos(n.angle);
    seg(205,54,205+nx*6,54+ny*6,5,.36);text('С',205+nx*9,54+ny*9,2.4,5,1);
    text('От Лк1 ось u направлена вправо, v вверх. Поворот от востока '+fmt(n.angle*180/Math.PI,1)+'°.',117,143,2.2,7,1,187);
  }else text('Требуются обмеры камеры',117,94,3,1,1);
  // Высоты приведены на общей шкале, расстояния между столбцами условны.
  const items=[...hatches,...devices],levels=[n.floor,n.slab,n.roof,...hatches.filter(t=>t.valid).map(t=>t.rim)];
  if(n.section&&levels.every(ok)){
    const high=Math.max(...levels),y=z=>129-(z-n.floor)*72/(high-n.floor);
    const edges=[[n.roof,'Верх плиты'],[n.slab,'Низ плиты'],[n.floor,'Пол']];
    edges.forEach(([z,key],i)=>{
      const b=y(z),w=[76,91,129][i];
      seg(267,b,401,b,8,.2);seg(261,w,267,b,8,.17);
      text(key,229,w-2.7,2.25,7);text(fmt(z),229,w+2.6,2.6,5);
    });
    const space=127/items.length;
    items.forEach((t,i)=>{
      const x=271+(i+.5)*space,b=y(n.floor);
      if(t.valid&&t.rim!=null){
        const r=Math.min(space*.21,4.2),z=y(t.rim);
        for(const a of [-r,r])seg(x+a,z,x+a,y(n.slab),30,.28,L);
        seg(x-r,z,x+r,z,30,.56,L);
        text(fmt(t.rim),x,z-3,2.1,30,1,space-.5);
      }else if(t.valid&&ok(t.z)&&t.z>=n.floor&&t.z<=n.slab){
        if(y(t.z)+6<b)seg(x,b,x,y(t.z)+6,8,.16);circle(x,y(t.z),1.3,5,.4,A);
        if(ok(t.top)&&t.top>=t.z&&t.top<=high){seg(x,y(t.z),x,y(t.top),5,.27,A);seg(x-2,y(t.top),x+2,y(t.top),5,.4,A);}
        text(fmt(t.z),x,y(t.z)+4,2.1,5,1,space-.5);
      }
      text(t.id,x,134,2.25,t.rim!=null?30:5,1,space);
    });
    text('Схема высот. Порядок позиций условный, в таблицах даны фактические привязки.',315,143,2.18,7,1,174);
  }else text('Проверьте отметки и размеры камеры',315,94,2.75,1,1);
  text('03   ЛЮКИ',18,156,3,5);text('Координаты и отметки в метрах. X — север, Y — восток.',405,156,2.3,7,2);
  table(18,161,[18,48,30,30,40,40,26,35,35,40,46],[['№','Обозначение','u','v','X','Y','Ø, м','Земля','Обечайка','До верха плиты','До пола'],
    ...hatches.map(t=>[t.id,t.name,fmt(t.u),fmt(t.v),fmt(t.X),fmt(t.Y),fmt(t.diam),fmt(t.ground),fmt(t.rim),fmt(diff(t.rim,n.roof)),fmt(diff(t.rim,n.floor))])]);
  const top=161+7*(hatches.length+1)+7;
  text('04   АРМАТУРА',18,top,3,5);text('Угол от +u. Для обратного клапана угол задаёт направление потока. Знаки условные.',405,top,2.2,7,2);
  if(devices.length)table(18,top+5,[14,25,45,21,17,23,23,22,25,25,27,34,34,53],
    [['№','Позиция','Вид','Труба','DN','u','v','Угол, °','Длина','Z оси','Верх','X','Y','Марка / привод'],
    ...devices.map(t=>[t.id,t.name,t.kindName,t.pipe,t.dn,fmt(t.u),fmt(t.v),fmt(t.angle,1),fmt(t.length),fmt(t.z),fmt(t.top),fmt(t.X),fmt(t.Y),t.mark])]);
  else text('Арматура не указана.',18,top+10,2.4,8);
  text(n.issues.length?n.issues[0]:'Основной люк задаёт начало обмеров. Горловины вне плоскости разреза показаны только на плане и схеме высот.',18,H-35,2.34,n.issues.length?1:3);
  return p;
}
function controls(n){
  const group=(key,title,cols)=>{
    const item=key==='lids'?'Лк':'А',tag='data-kit="'+n.id+'" data-set="'+key+'" ';
    return rows(n.cfg,key).map((obj,i)=>{
      const attrs=tag+'data-index="'+i+'" ';
      return '<div class="fine">'+item+(i+(key==='lids'?2:1))+'</div><div class="rtEnds">'+cols.map(([k,label,mode])=>{
        const attr=attrs+'data-col="'+k+'" ',v=esc(obj[k]??'');
        return '<label class="fld">'+label+(k==='kind'?'<select '+attr+'>'+Object.entries(types).map(([id,t])=>'<option value="'+id+'"'+(id===v?' selected':'')+'>'+t+'</option>').join('')+'</select>':
          '<input '+attr+'value="'+v+'" '+(mode?'maxlength="45"':'inputmode="decimal"')+'>')+'</label>';
      }).join('')+'</div><button class="btn small" '+attrs+'data-action="delete">Убрать '+item+(i+(key==='lids'?2:1))+'</button>';
    }).join('')+'<button class="btn small" '+tag+'data-action="add">'+title+'</button>';
  };
  const uv=[['u','u, м'],['v','v, м'],['X','Или X (север)'],['Y','Или Y (восток)']];
  return '<details id="kit-'+n.id+'"><summary>Люки ('+n.lids.length+') и арматура ('+n.devices.length+')</summary>'+
    '<p class="fine">Лк1 — точка линии. Все координаты u и v отсчитывайте от неё по осям камеры. Если указаны X и Y съёмки, они имеют приоритет над u и v. Добавленные люки не меняют нумерацию трассы. Высоты абсолютные, в метрах.</p>'+
    group('lids','Добавить люк',[['name','Обозначение',1],...uv,['diam','Ø горловины, м'],['rim','Обечайка'],['ground','Земля']])+
    '<p class="fine">Арматура. Привязка по центру. Угол от +u против часовой стрелки, у обратного клапана по потоку. Верх привода заполняйте при наличии обмера.</p>'+
    group('devices','Добавить арматуру',[['name','Позиция',1],['kind','Вид'],['pipe','Труба',1],['dn','DN'],...uv,['angle','Угол, °'],['length','Длина, м'],['z','Ось Z'],['top','Верх привода'],['mark','Марка / привод',1]])+
    '<button class="btn small" id="kitView-'+n.id+'">План и высоты</button></details>';
}
function bind(S,pack,update,repaint,show){
  for(const n of pack.nodes){
    const btn=document.querySelector('#kitView-'+n.id);
    if(btn)btn.onclick=()=>show(n,true);
  }
  document.querySelectorAll('[data-kit]').forEach(el=>{
    const {kit,set,index,col,action}=el.dataset,n=pack.nodes[+kit-1];
    el[action?'onclick':'oninput']=()=>{
      const f=(S.proj.rooms||={})[n.key]||={},list=f[set]||=[];
      if(action==='add')list.push(set==='lids'?{}:{kind:'gate'});
      else if(action==='delete')list.splice(+index,1);
      else list[+index][col]=el.value;
      f.confirmed=false;
      const chk=document.querySelector('[data-node="'+kit+'"][data-k="confirmed"]');
      if(chk)chk.checked=false;
      update();if(action)repaint();
    };
  });
}
function book(pack,sheet){
  const items=pack.nodes.filter(n=>n.hasKit);
  if(!items.length)return;
  sheet('Люки','Люки и горловины','Координаты, диаметры и высоты в метрах. Лк1 задаёт начало обмеров.',
    'Отсчёт от центра основного люка. X на север, Y на восток.',
    [10,20,10,26,13,13,16,16,13,14,14,16,14,55],
    ['Узел','Камера','№','Обозначение','u','v','X','Y','Ø','Земля','Обечайка','До плиты','До пола','Проверить'],
    pack.nodes.flatMap(n=>n.lids.map(t=>['У'+n.id,n.name,t.id,t.name,t.u,t.v,t.X,t.Y,t.diam,t.ground,t.rim,diff(t.rim,n.roof),diff(t.rim,n.floor),n.issues.join(' / ')])),[4,5,6,7,8,9,10,11,12]);
  if(items.some(n=>n.devices.length))sheet('Арматура','Арматура в камерах','Угол от +u в градусах. Линейные размеры в метрах.',
    'У обратного клапана направление по потоку. Отметки абсолютные.',
    [10,19,10,16,25,15,12,12,12,12,12,12,12,16,16,28,55],
    ['Узел','Камера','№','Позиция','Вид','Труба','DN','u','v','Угол','Длина','Z оси','Верх','X','Y','Марка / привод','Проверить'],
    items.flatMap(n=>n.devices.map(t=>['У'+n.id,n.name,t.id,t.name,t.kindName,t.pipe,t.dn,t.u,t.v,t.angle,t.length,t.z,t.top,t.X,t.Y,t.mark,n.issues.join(' / ')])),[6,7,8,9,10,11,12,13,14]);
}
I.equipment={attach,draw,cap,cuts,book,controls,bind};
})();
