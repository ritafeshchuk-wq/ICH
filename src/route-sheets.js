/* Полные листы ИЧ. Общая модель для экрана, печати, DXF и ведомости.
   Z — отметка указанной поверхности. H прибора никогда не перезаписывается. */
(function(){
'use strict';
const I=window.ICH, fmt=I.fnum, finite=Number.isFinite;
const roles={raw:'съёмка',top:'верх',bottom:'низ',axis:'ось',invert:'лоток',cable:'кабель',well:'люк',pole:'опора',node:'узел',floor:'дно'};
const surfaceTitle=r=>r.channel?'верх к.':roles[r.role];
const separate=key=>['well','pole','node','floor'].includes(key);
const clean=s=>String(s??'').replace(/[\x00-\x1f]+/g,' ').replace(/\s+/g,' ').trim();
const number=v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(String(v??'').trim())?I.num(v):null;
const first=(...args)=>args.find(finite)??null;
const unique=list=>[...new Set(list.filter(Boolean))];
const join=list=>unique(list).join(' · ');
const partName=l=>'Л'+l.id+' — '+l.role;
const note=l=>l.from?'Точка 1 от '+I.routeLink(l.from)+(l.to?' до '+I.routeLink(l.to):''):'Начало хода';
const pointKey=(S,p,id)=>JSON.stringify([id,I.routeKey(p,S),p.txt,p.H]);
function typeOf(p,id,cfg){
  if(pole(p))return 'pole';
  if(I.NETS.some(n=>n.well===p.code)||p.code==='net:well')return 'well';
  if(p.code==='99')return 'floor';
  if(p.code==='net:chamber'||I.NETS.some(n=>n.chamber===p.code||n.neck===p.code)||['well','chamber','cover'].includes(id))return 'node';
  if(roles[p.heightRole])return p.heightRole;
  if(roles[cfg?.role])return cfg.role;
  if(id==='tk'&&['478','4028'].includes(p.code))return 'top';
  if(['no','kl','fiber','signal'].includes(id)&&p.code!=='4028')return 'cable';
  return 'raw';
}
function pole(p){return p.code==='65';}

// Вычисления трубы выполняются на исходном ходе. Разбиение и разворот
// меняют местные номера, но не превращают промежуточный низ в верх трубы.
function elevations(S,m,geo){
  const pts=S.parsed.pts, configs=new Map(), pipes=new Map(), locator=new Map();
  const surface=I.terrainFor(geo,pts,{terrainLayer:S.set.sheetLayer||'',terrainRadius:30});
  const heights=new Map(pts.map((p,i)=>[p.n,surface.values[i]]));
  for(const g of I.surveySections(S).groups)for(const p of g.pts)configs.set(p.n,g.cfg);
  const branching=new Set(m.lines.filter(l=>l.net==='pipe'&&l.from).map(l=>l.component));
  for(const run of I.pipeRuns(pts).runs){
    const key=I.pipeKey(run,S.job?.surveys[run[0].s||0]?.id??run[0].s), cfg=S.proj.pipeOptions?.[key];
    if(!cfg&&run.length<2)continue;
    const pipe=S.res?.kind==='pipe'&&S.res.keys[S.res.ci]===key?S.res.m:I.buildPipe(run,cfg||{},S.geo?.G);
    for(const p of pipe.pts)pipes.set(p.n,{pipe,p});
  }
  I.gnbChains(pts).forEach((chain,i)=>{
    const active=Number(S.gnb?.chain||0)===i;
    // Введённые параметры и отметки приямков относятся только к выбранному переходу.
    const options=active&&S.gnb?S.gnb:{...I.GNB_DEFAULT,chain:i};
    try {
      const model=I.buildGnb(pts,options);
      for(const p of model.pts)locator.set(p.n,{p,model});
    } catch(e){for(const p of chain)locator.set(p.n,{error:e.message});}
  });
  function row(l,{p,no,st}){
    const cfg=configs.get(p.n), values=cfg?.values||{}, key=pointKey(S,p,l.net);
    const edit=S.proj.sheetPoints?.[key]||{}, t=heights.get(p.n);
    const spec=I.compOf(p.suf), bore=locator.get(p.n);
    let z=first(p.H),role=typeOf(p,l.net,cfg),ground=first(t?.H),gsrc=ground!=null?'рельеф':'',zsrc='съёмка';
    let check='',mark='',srcH=p.H;
    if(bore&&(l.net==='pipe'||p.dep!=null)){
      role='top';
      if(bore.error){z=null;check=bore.error;}
      else{
        const q=bore.p;
        z=first(q.top);zsrc=q.dep!=null?'локатор':'приямок';
        if(q.gmark!=='*'){ground=first(q.ground);gsrc=q.gsrc;}
        mark=join(['ГНБ',bore.model.templatePending?'уточнить состав':S.gnb.n+'×Ø'+S.gnb.d+' '+S.gnb.mat]);
        if(bore.model.templatePending)check='Проверьте параметры ГНБ в обычном режиме.';
      }
    }else if(p.dep!=null&&p.code==='4028'){
      ground=first(p.H);gsrc='съёмка';z=null;role='top';check='Проверьте глубину локатора.';
    }else if(l.net==='pipe'&&pipes.has(p.n)){
      const {pipe,p:q}=pipes.get(p.n), explicit=pipe.cfg.edits?.[q.key]?.role;
      if(q.manualGround||pipe.terrain){
        ground=first(q.ground);gsrc=q.manualGround?'вручную':ground!=null?'рельеф ГНБ':'';
      }
      if(branching.has(l.component)&&!explicit&&!pipe.cfg.confirmed){
        role=roles[p.heightRole]?p.heightRole:'raw';z=first(q.h);
        check='Для ветвящейся трубы проверьте поверхность каждой точки.';
      }else if(q.role==='invert'){
        role='invert';z=first(q.h);zsrc='лоток';
      }else{
        role='top';z=first(q.top);zsrc=q.role==='top'?'верх трубы':'пересчёт от '+(q.role==='axis'?'оси':'низа');
      }
      mark=pipe.mark;
      if(!pipe.cfg.confirmed)check=check||'В обычном режиме не подтверждены параметры трубы.';
      if(pipe.errors.length)check=pipe.errors[0];
    }else{
      const d=first(spec?.d,number(values.outer));
      if(['tk','kk','vod','gaz','tep','air'].includes(l.net)&&['bottom','axis'].includes(role)&&z!=null&&d>0){
        z+=d/(role==='bottom'?1000:2000);role='top';zsrc='расчёт по Ø'+d;
      }
    }
    const autoZ=z,autoGround=ground,autoRole=role;
    if(Object.hasOwn(roles,edit.role))role=edit.role;
    if(role!==autoRole&&!clean(edit.z)){z=null;zsrc='укажите Z';}
    if(clean(edit.z)){z=number(edit.z);zsrc='вручную';}
    if(clean(edit.ground)){ground=number(edit.ground);gsrc='вручную';}
    if(!mark)mark=join([values.method,values.purpose,values.mat||p.material,
      spec?spec.n+'×Ø'+spec.d:values.outer?(values.count?values.count+'×':'')+'Ø'+values.outer:'',
      values.flow,values.pressure,values.section,values.cable,values.voltage?values.voltage+' кВ':'',values.support,values.device,values.owner,values.channel,values.cables?values.cables+' каб.':'']);
    const depth=!separate(role)&&ground!=null&&z!=null?ground-z:null;
    const low=number(edit.blockLow);
    const blockLow=role==='top'&&finite(z)&&finite(low)&&low<z&&z-low<=100?low:null;
    return {p,no,st,key,srcH,edit,blockLow,role,autoRole,autoZ,autoGround,z,ground,gsrc,zsrc,depth,check,mark,code:clean(p.txt),sources:p.sources.map(I.routeSource).join(', ')};
  }
  return {row,surface};
}
function fullRoutes(S,m){
  const geo=S.geo?.G||(S.demo&&S.exampleSheetGeo)||null;
  const {row,surface}=elevations(S,m,geo);
  const links=new Map(m.lines.map(l=>[l.id,[note(l)]]));
  for(const child of m.lines)for(const [t,n] of [[child.from,1],[child.to,child.rows.length]]){
    if(t)links.get(t.id).push('т. '+t.no+' — Л'+child.id+'.'+n);
  }
  const sheets=m.lines.map(l=>{
    const rows=l.rows.map(r=>row(l,r)),issues=[];
    let gaps=0;
    rows.forEach((r,i)=>{
      const a=rows[i-1];
      r.ds=a?r.st-a.st:null;r.slope=null;
      r.link=!!(a&&r.ds>0&&finite(a.z)&&finite(r.z)&&a.role===r.role&&!separate(r.role));
      if(r.link)r.slope=(r.z-a.z)/r.ds*1000;
      else if(i)gaps++;
    });
    const describe=(fn,label)=>{
      const missing=rows.filter(fn).map(r=>r.no);
      if(missing.length)issues.push(label+' · т. '+missing.slice(0,12).join(', ')+(missing.length>12?' и ещё '+(missing.length-12):''));
    };
    describe(r=>!finite(r.z),'Нет отметки профиля');
    describe(r=>!finite(r.ground),'Нет отметки земли');
    describe(r=>clean(r.edit.blockLow)&&!finite(r.blockLow),'Проверьте низ блока и тип Z его верха');
    if(l.net==='tk'||l.net==='kk')describe(r=>r.role==='top'&&!finite(r.blockLow),'Уточните низ блока');
    describe(r=>r.role==='raw','Проверьте тип H');
    if(l.net!=='power')describe(r=>r.depth<-.001&&!separate(r.role),'Отметка выше земли');
    if(rows.some(r=>r.check))issues.push(...unique(rows.map(r=>r.check)));
    if(l.to)issues.push('Уточните замыкание контура.');
    if(!geo)issues.push('Нет геоподосновы.');
    if(S.demo)issues.push('Учебный пример');
    if(m.isolated.length)issues.push('В съёмке есть отдельные точки без связей.');
    if(m.warn.some(w=>w.includes('пропущена')||w.includes('Не определена сеть')))issues.push('Проверьте пропуски в связях и кодах.');
    const o=S.obj, g=l.net==='pipe'?S.gnb:{};
    const stamp={org:o.org||g.org,object:o.object||g.object,author:o.author||g.geod,ks:o.ks,projNo:o.projNo||g.order,contract:o.contract,device:o.device,date:o.sheetDate};
    if(!stamp.org||!stamp.object||!stamp.author)issues.push('Заполните объект, организацию и составителя.');
    const labels=unique(rows.map(r=>r.mark));
    if(!labels.length&&!(l.net==='no'&&(o.cable||o.pipe)))issues.push('Уточните характеристики сети в «Авточекере».');
    const mark=join([l.net==='no'?join([o.cable,o.pipe]):'',...labels]);
    const ties=links.get(l.id);
    return {l,rows,issues,stamp,mark,ties,gaps,count:m.lines.length,geo};
  });
  return I.addRooms(S,{sheets,surface,model:m});
}
function sheetBook(pack,name){
  const {sheet,finish}=I.reportWorkbook(35);
  const list=pack.sheets;
  sheet('Листы','Исполнительные чертежи · '+clean(name),list.length+' листов · '+fmt(pack.model.length,3)+' м в плане',
    'Локальные номера от 1. Для привязки используйте выезд и номер прибора. Z относится к поверхности, указанной в ведомости.',
    [10,33,20,14,12,30,35,59],['Лист','Сеть','Вид','Длина, м','Точек','Привязка','Характеристики','Проверить'],
    list.map(s=>['Л'+s.l.id,s.l.network,s.l.role,s.l.length,s.rows.length,s.ties.join(' · '),s.mark,s.issues.join(' / ')]),[3]);
  for(const {l,rows,issues,ties,stamp} of list){
    sheet('Л'+l.id,partName(l)+' · '+l.network+' · '+clean(stamp.object||name),ties.join(' · '),
      'Все отметки и длины в метрах. h = земля минус Z. i от предыдущей точки. '+(issues.length?'Черновик. '+issues.join(' / '):''),
      [8,11,15,15,12,13,12,12,12,12,11,12,17,20,22,25,32,14],
      ['№','№ прибора','X (север)','Y (восток)','H прибора','Тип Z','Z профиля','Земля','h до Z','S от начала','Шаг','i, промилле','Источник Z','Источник земли','Код','Выезды / №','Характеристика','Низ блока'],
      rows.map(r=>[r.no,r.p.n0??r.p.n,r.p.y,r.p.x,r.srcH,surfaceTitle(r),r.z,r.ground,r.depth,r.st,r.ds,r.slope,r.zsrc,r.gsrc,r.code,r.sources,r.mark,r.blockLow]),
      [2,3,4,6,7,8,9,10,11,17]);
  }
  I.roomBook(pack,sheet);I.heat.book(pack,sheet);
  if(pack.model.warn.length)sheet('Проверить','Проверка связей','Все включённые выезды','Уточните по проекту до выпуска.',[10,120],['№','Замечание'],pack.model.warn.map((w,i)=>[i+1,clean(w)]),[]);
  return finish();
}


// Лист строится в координатах модели, план остаётся в исходных X и Y.
// Все размеры рамки и надписей задаются в мм от левого верхнего угла.
const scales=[10,20,25,50,100,200,250,500,1000,2000,2500,5000,10000,20000,50000,100000];
const scaleFor=n=>scales.find(q=>q>=n)||Math.ceil(n/1000)*1000;
const layers={frame:'ИЧ_Рамка',title:'ИЧ_Штамп',profile:'ИЧ_Продольный_профиль',ref:'ИЧ_Сетка',ground:'ИЧ_Земля',table:'ИЧ_Ведомость',notes:'ИЧ_Примечания',nums:'ИЧ_Номера',dims:'ИЧ_Промеры'};
function geometry(s){
  const {rows,l}=s;
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const {p} of rows){
    x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
  }
  for(const n of s.nodes)if(n.plan){
    const R=Math.hypot(n.L,n.W)/2+Math.hypot(n.ex,n.ey);
    x0=Math.min(x0,n.p.x-R);x1=Math.max(x1,n.p.x+R);y0=Math.min(y0,n.p.y-R);y1=Math.max(y1,n.p.y+R);
  }
  for(const d of s.ducts)if(d.valid)for(const {p} of d.rows){
    x0=Math.min(x0,p.x-d.maxWidth);x1=Math.max(x1,p.x+d.maxWidth);y0=Math.min(y0,p.y-d.maxWidth);y1=Math.max(y1,p.y+d.maxWidth);
  }
  const sizes=[[420,297,'А3'],[594,420,'А2'],[841,594,'А1'],[1189,841,'А0']];
  const [W,H,format]=sizes.find(([w,h])=>rows.length<=Math.floor((h-130)/6)&&
    (x1-x0)*2<=w-246&&(y1-y0)*2<=h*.49-57&&l.length*2<=w-250)||sizes.at(-1);
  const blocks=Math.ceil(rows.length/Math.floor((H-130)/6));
  const width=W+(blocks-1)*192;
  const left=18,right=W-202,top=39,bottom=Math.max(Math.round(H*.44),Math.min(Math.round(H*.49),Math.ceil((y1-y0)*2+60)));
  const ratio=Math.max((x1-x0)/(right-left-(s.ducts.length?20:24)),(y1-y0)/(bottom-top-20))*1000;
  const scale=ratio<=90?100:ratio<=200?200:scaleFor(Math.max(500,ratio));
  const k=1000/scale;
  const X0=(x0+x1)/2-(left+right)/(2*k),Y0=(y0+y1)/2-(H-(top+bottom)/2)/k;
  return {W:width,H,format:blocks>1?width+'×'+H+' мм':format,blocks,left,right,top,bottom,
    X0,Y0,scale,mmPerUnit:k};
}
const trim=(v,n)=>{const s=clean(v);return s.length>n?s.slice(0,Math.max(1,n-1))+'…':s;};
function buildSheet(s){
  const {l,rows,stamp,ties}=s,lay=geometry(s);
  const {W,H,left:A,right:B,top:T,bottom:U,mmPerUnit:k,X0,Y0}=lay;
  const D=new I.Dwg(), issues=[...s.issues];
  const X=x=>X0+x/k,Y=y=>Y0+(H-y)/k;
  const rule=(layer,x,y,u,v,c=7,weight=.18)=>{
    D.line(layer,X(x),Y(y),X(u),Y(v),c);D.e.at(-1).weight=weight;
  };
  const rect=(layer,x,y,u,v,c=7,weight=.18)=>{
    D.poly(layer,[[X(x),Y(y)],[X(u),Y(y)],[X(u),Y(v)],[X(x),Y(v)]],c,true);
    D.e.at(-1).weight=weight;
  };
  const label=(layer,str,x,y,h=2.25,c=7,al=0,w=0)=>{
    let v=clean(str)||'—';
    if(w){
      h=Math.min(h,Math.max(1.65,w/(v.length*.91)));
      v=trim(v,Math.floor(w/(h*.89)));
    }
    D.text(layer,v,X(x),Y(y),h/k,0,al,c);
  };
  const box=(x,y,u,v)=>[X(x),Y(v),X(u),Y(y)];
  const win=box(A+.5,T+.5,B-.5,U-.5),L=layers,blue=5,green=3;

  if(s.geo){
    I.addGeo(D,s.geo,win);
    D.e=I.clipPrims(D.e,win);
    for(const e of D.e){
      e.geo=true;
      if(e.t==='T')e.s=clean(e.s);
    }
  }
  D.geoN=D.e.length;
  if(!D.geoN){
    const reason=s.geo?'Подоснова вне окна плана.':'Нет геоподосновы.';
    if(!issues.includes(reason))issues.push(reason);
  }
  if(!D.geoN)s.issues=issues;
  I.roomMap(D,s,win);I.heat.map(D,s,win);
  const axisLayer=I.routeLayer(l);
  D.poly(axisLayer,rows.map(({p})=>[p.x,p.y]),1);D.e.at(-1).weight=.55;
  for(const [i,r] of rows.entries()){
    const {p}=r,structure=separate(r.role);
    D.circle(axisLayer,p.x,p.y,(structure?1.55:.96)/k,1);
    D.e.at(-1).weight=.34;
    if(!i)continue;
    const a=rows[i-1].p;
    const length=r.ds*k;
    if(length<22)continue;
    let angle=Math.atan2(p.y-a.y,p.x-a.x);
    if(Math.cos(angle)<0)angle+=Math.PI;
    const dimOff=Math.max(3.1,...s.ducts.filter(d=>d.rows.includes(r)&&d.rows.includes(rows[i-1])).map(d=>d.maxWidth*k/2+2.6));
    D.text(L.dims,fmt(r.ds,2),(a.x+p.x)/2+Math.sin(angle)*dimOff/k,(a.y+p.y)/2-Math.cos(angle)*dimOff/k,2/k,angle*180/Math.PI,1,blue);
    D.e.at(-1).halo=true;
  }
  const i0=D.e.length;
  I.routeAnnotate(D,rows.map(r=>({x:r.p.x,y:r.p.y,s:String(r.no),l:L.nums,c:1})),2.65/k,box(A+1,T+1,B-1,U-1));
  for(let i=i0;i<D.e.length;i++)D.e[i].halo=true;
  D.auditPoints=rows.map(r=>r.p);D.auditDigits=3;
  rect(L.frame,A,T,B,U);
  label(L.frame,'01   ПЛАН',A,T-4.8,2.95,blue);
  label(L.frame,'М 1:'+lay.scale+'    /    С ↑',B,T-4.8,2.45,7,2);
  if(!D.geoN)label(L.notes,'Без подосновы',(A+B)/2,T-4.8,2.3,1,1);
  D.box.map=box(A-2,T-9,B+2,U+2);

  // Профиль в масштабе по длине пути и по отметкам. Разрывы и разные
  // поверхности не соединяем. Редкие подписи не удаляют точек из ведомости.
  const profileTop=U+13, bottom=H-88, baseX=A+21, endX=B-6;
  const span=endX-baseX;
  const rp=I.roomProfileData(s),required=Math.max(10,(rp.end-rp.begin)*1000/span);
  const desired=k=>s.nodes.length||s.ducts.length?number(s.scales[k]):null;
  const scale=(k,min)=>desired(k)>=min&&desired(k)<=50000?desired(k):scaleFor(min);
  const hx=scale('h',required);
  let min=Infinity,max=-Infinity;
  for(const r of rows)for(const z of [r.z,r.ground,r.blockLow])if(finite(z)){min=Math.min(z,min);max=Math.max(z,max);}
  for(const {n} of rp.items){min=Math.min(min,n.floor);max=Math.max(max,n.rim,...n.lids.filter(t=>t.valid).map(t=>t.rim));}
  for(const d of s.ducts)for(const t of d.trace)if(t.ready){min=Math.min(min,t.bottom);max=Math.max(max,t.roof);}
  const hasHeight=finite(min);
  if(!hasHeight)min=max=0;
  const vz=scale('v',Math.max(10,(max-min+.2)*1000/(bottom-profileTop-10)));
  if((desired('h')&&desired('h')!==hx)||(desired('v')&&desired('v')!==vz)){
    const msg='Масштаб РД не помещается либо вне диапазона. Применён 1:'+hx+' / 1:'+vz+'.';
    if(!issues.includes(msg))issues.push(msg);if(!s.issues.includes(msg))s.issues.push(msg);
  }
  const yMid=(profileTop+bottom)/2,zMid=(min+max)/2;
  const yy=z=>yMid-(z-zMid)*1000/vz;
  const xSt=st=>baseX+(st-rp.begin)*1000/hx;
  const xx=r=>xSt(r.st);
  const tick=scaleFor(10*vz)/1000;
  const z0=zMid-(bottom-yMid)*vz/1000, z1=zMid+(yMid-profileTop)*vz/1000;
  label(L.profile,'02   ПРОДОЛЬНЫЙ ПРОФИЛЬ',A,U+7,2.85,blue);
  label(L.profile,'Гор. 1:'+hx+'    /    Верт. 1:'+vz,B,U+7,2.35,7,2);
  rect(L.ref,A,profileTop,B,bottom+39);
  for(const off of [0,6,17,28])rule(L.ref,A,bottom+off,B,bottom+off);
  rule(L.ref,A+16,profileTop,A+16,bottom+39);
  for(const [text,dy,c] of [['№ т.',3,7],['S, м',11.5,7],['Z, м',22.5,blue],['Земля',33.5,green]])
    label(L.ref,text,A+8,bottom+dy,2,c,1);
  if(hasHeight)for(let ti=Math.ceil(z0/tick);ti*tick<z1;ti++){
    const z=ti*tick,y=yy(z);
    if(y<profileTop+2||y>bottom-2)continue;
    rule(L.ref,A+16,y,B,y,8,.1);
    label(L.ref,fmt(z,tick<.1?3:tick<1?2:1),A+14.5,y,1.9,7,2,13);
  }
  if(!hasHeight)label(L.notes,'Нет отметок для профиля',(A+B)/2,yMid,2.5,1,1);
  let prev=-Infinity;
  for(const [i,r] of rows.entries()){
    const x=xx(r),a=rows[i-1],last=i===rows.length-1;
    const visible=!i||(x-prev>=5&&(last||xx(rows.at(-1))-x>=5));
    if(visible){
      prev=x;
      rule(L.ref,x,profileTop,x,bottom,8,.1);
      label(L.ref,r.no,x,bottom+3,2,blue,1,5);
      for(const [v,dy,col] of [[r.st,11.5,7],[r.z,22.5,blue],[r.ground,33.5,green]]){
        const str=fmt(v,2);
        D.text(L.ref,str,X(x),Y(bottom+dy),Math.min(1.95,10.6/(.88*str.length))/k,90,1,col);
      }
    }
    if(finite(r.ground)){
      if(a&&finite(a.ground))rule(L.ground,xx(a),yy(a.ground),x,yy(r.ground),green,.35);
      D.circle(L.ground,X(x),Y(yy(r.ground)),.59/k,green);
    }
    if(finite(r.blockLow)){
      const lowLayer='ИЧ_Низ_блока';
      if(r.link&&finite(a.blockLow))rule(lowLayer,xx(a),yy(a.blockLow),x,yy(r.blockLow),blue,.28);
      D.circle(lowLayer,X(x),Y(yy(r.blockLow)),.43/k,blue);
    }
    if(finite(r.z)){
      if(r.link)rule(L.profile,xx(a),yy(a.z),x,yy(r.z),blue,.48);
      if(separate(r.role))rect(L.profile,x-.95,yy(r.z)-.95,x+.95,yy(r.z)+.95,30,.3);
      else D.circle(L.profile,X(x),Y(yy(r.z)),.72/k,blue);
    }
  }
  I.roomProfile(rp,xSt,yy,rule,label);I.heat.profile(s,xSt,yy,rule,label);
  D.box.profile=box(A-2,U+1,B+2,bottom+41);
  // Ведомость расположена рядом с планом и профилем. Для длинного хода
  // добавляем колонки на том же листе без потери точек или сброса номеров.
  const xStart=B+8, limit=Math.floor((H-130)/6), cellH=6;
  const cells=[['№',8],['В / №',18],['X',22],['Y',22],['S',15],['Тип Z',16],['Z',17],['Земля',17],['h',14],['Шаг',14],['i, ‰',14]];
  const showLow=rows.some(r=>finite(r.blockLow));
  if(showLow){
    cells[1][1]=14;cells[2][1]=19;cells[3][1]=19;cells[4][1]=13;cells[5][1]=13;
    cells.splice(7,0,['Низ',15]);
  }
  const width=cells.reduce((a,b)=>a+b[1],0);
  let endY=0;
  for(let j=0;j<lay.blocks;j++){
    const data=rows.slice(j*limit,(j+1)*limit),x=xStart+192*j,firstY=T+8;
    label(L.table,'03   ВЕДОМОСТЬ ТОЧЕК',x,T-4.8,2.85,blue);
    label(L.table,'№ '+data[0].no+'–'+data.at(-1).no+'    /    м',x+width,T-4.8,2.25,7,2);
    const yEnd=firstY+data.length*cellH;endY=Math.max(yEnd,endY);
    rect(L.table,x,T,x+width,yEnd);
    rule(L.table,x,firstY,x+width,firstY);
    let at=x;
    for(const [i,[header,w]] of cells.entries()){
      if(i)rule(L.table,at,T,at,yEnd,8,.12);
      label(L.table,header,at+w/2,T+4,2.05,blue,1,w-1);
      at+=w;
    }
    for(const [i,r] of data.entries()){
      const y=firstY+i*cellH;
      if(i)rule(L.table,x,y,x+width,y,8,.11);
      const values=[r.no,(r.p.ses+1)+' / '+(r.p.n0??r.p.n),fmt(r.p.y,3),fmt(r.p.x,3),fmt(r.st,2),surfaceTitle(r),
        fmt(r.z,3),fmt(r.ground,3),fmt(r.depth,3),fmt(r.ds,2),fmt(r.slope,1)];
      if(showLow)values.splice(7,0,fmt(r.blockLow,3));
      at=x;
      for(const [n,[,w]] of cells.entries()){
        const col=n===0||n===6||showLow&&n===7?blue:n===(showLow?8:7)?green:7;
        label(L.table,values[n],at+w/2,y+cellH/2,2.04,col,1,w-1);
        at+=w;
      }
    }
  }
  const tableNote=(s,i,c=7)=>label(L.notes,s,xStart,endY+5+i*5.2,2.05,c,0,W-xStart-16);
  tableNote('В / № — выезд и номер прибора. X — север, Y — восток. S — от начала линии.',0);
  tableNote('Z — отметка указанной поверхности. h = земля минус Z. Шаг и уклон от предыдущей точки.',1);
  tableNote('Земля — '+(join(rows.map(r=>r.gsrc))||'нет данных')+'.',2,green);
  tableNote('Отметки профиля — '+join(rows.map(r=>r.zsrc))+'.'+(showLow?' Низ блока показан тонкой синей линией по введённым отметкам.':''),3,blue);
  if(s.ducts.length)tableNote('Верх к. — верх канала. Стены, потолок, пол и оси труб см. на листе сечения.',4,30);
  else if(s.nodes.length)tableNote('У — номер сооружения. Уклон через люк не вычисляют. Отметки вводов приведены отдельно.',4,30);
  else if(s.gaps)tableNote('Разрывов профиля — '+s.gaps+'. Отдельные элементы и разные поверхности не соединены.',4,30);
  const free=Math.floor((H-50-endY-31)/5.2);
  const items=unique(rows.map(r=>r.mark));
  let itemIndex=5;
  for(const d of s.ducts)if(itemIndex<free+4)tableNote(d.name+'   '+(d.cfg.type||'Канал')+(d.complex?'   /   сечения '+d.sections.map(q=>q.code).join(', '):'   /   в свету '+fmt(d.w,3)+' × '+fmt(d.h,3)+' м   /   '+d.pipes.map(p=>p.mark+' Ø'+p.diam).join(', ')),itemIndex++,blue);
  for(const q of items.slice(0,Math.max(0,free+4-itemIndex))){
    const ids=rows.filter(r=>r.mark===q).map(r=>r.no);
    tableNote('Т. '+(ids.length>1&&ids.at(-1)-ids[0]+1===ids.length?ids[0]+'–'+ids.at(-1):trim(ids.join(', '),30))+'   /   '+q,itemIndex++);
  }
  if(itemIndex===5&&free>1)tableNote('Характеристики — '+(s.mark||'по полевым данным'),itemIndex++);
  itemIndex=I.roomSummary(s,itemIndex,free+4,tableNote)||itemIndex;
  if(free>itemIndex-5+2){
    tableNote('Полевые коды',itemIndex++,blue);
    for(const code of unique(rows.map(r=>r.code))){
      if(itemIndex>=free+4)break;
      tableNote(trim(code,45)+'    /    т. '+rows.filter(r=>r.code===code).map(r=>r.no).join(', '),itemIndex++);
    }
  }
  D.box.table=box(xStart-2,T-10,W-8,H-45);

  // Рамка, ссылки между листами, условные обозначения и штамп.
  rect(L.frame,12,6,W-7,H-7,7,.35);
  rule(L.frame,12,28,W-7,28,blue,.36);
  label(L.title,'ИСПОЛНИТЕЛЬНЫЙ ЧЕРТЁЖ',A,13,3.8,blue);
  label(L.title,l.network+'   /   '+partName(l),A,22,3.3,7,0,B-A-2);
  label(L.title,'ЛИСТ  '+l.id+' / '+s.count,W-13,13,3.1,blue,2);
  label(L.title,lay.format+'    ·    '+fmt(l.length,3)+' м',W-13,22,2.45,7,2);
  label(L.title,issues.length?'ЧЕРНОВИК':'ПО СЪЁМКЕ',xStart,13,2.95,issues.length?1:green);
  label(L.title,note(l),xStart,22,2.45,7,0,W-xStart-65);
  const y=H-43;
  rule(L.title,12,y,W-7,y,7,.35);
  rule(L.title,B+3,y,B+3,H-7);
  for(const [i,[txt,c]] of [['Профиль Z',blue],['Земля',green],['План',1],['Отдельный узел',30]].entries()){
    const x=A+i*39;rule(L.notes,x,y+5,x+6,y+5,c,.52);
    label(L.notes,txt,x+8,y+5,2.2,c);
  }
  label(L.notes,join(ties),A,y+12,2.22,7,0,B-A);
  label(L.notes,s.mark||'Характеристики см. в ведомости и полевых кодах.',A,y+19,2.2,7,0,B-A);
  label(L.notes,issues.length?issues.join(' / '):'Длины и отметки в метрах. Привязка по контрольной съёмке.',A,y+26,2.12,issues.length?1:7,0,B-A);
  label(L.notes,'КС № '+(stamp.ks||'—')+'    /    Договор '+(stamp.contract||'—')+'    /    Прибор '+(stamp.device||'—'),A,y+32,2.12,7,0,B-A);
  const rx=W-12;
  for(const off of [12,20,28])rule(L.title,B+3,y+off,W-7,y+off);
  label(L.title,'Объект',xStart,y+6,2.12,blue);
  const object=clean(stamp.object||'—');
  const cols=Math.floor((rx-xStart-26)/2.18);
  label(L.title,object.slice(0,cols),xStart+25,y+(object.length>cols?3.5:6),2.33,7,0,rx-xStart-25);
  if(object.length>cols)label(L.title,object.slice(cols),xStart+25,y+8.5,2.33,7,0,rx-xStart-25);
  label(L.title,'Организация',xStart,y+16,2.12,blue);
  label(L.title,stamp.org,xStart+25,y+16,2.27,7,0,rx-xStart-25);
  label(L.title,'Составил',xStart,y+24,2.12,blue);
  label(L.title,stamp.author,xStart+25,y+24,2.23,7,0,rx-xStart-84);
  label(L.title,'Подпись',rx-54,y+24,2.12,blue);
  rule(L.title,rx-35,y+26,rx,y+26);
  label(L.title,'Шифр РД',xStart,y+32,2.12,blue);
  label(L.title,stamp.projNo,xStart+25,y+32,2.2,7,0,rx-xStart-84);
  label(L.title,'Дата',rx-54,y+32,2.12,blue);
  label(L.title,stamp.date,rx-35,y+32,2.2,7,0,34);
  D.mmPerUnit=k;
  D.box.plan=D.box.all=box(0,0,W,H);
  return {D,lay,issues,draft:!!issues.length};
}


// Подписи сторонней подосновы могут содержать знаки шрифтов AutoCAD.
// Сохраняем исходники в DXF. В PDF показываем только поддерживаемые знаки.
function sheetPDF(pages){
  const map=I.pdfFont.map;
  const safe=pages.map(({D,lay})=>{
    const e=D.e.map(v=>{
      if(v.t!=='T'||!v.geo)return v;
      const str=v.s.replace(/%%[Pp]/g,'±').replace(/%%[Dd]/g,'°').replace(/%%[Cc]/g,'Ø');
      return {...v,s:Array.from(str,c=>map[c.codePointAt(0)]?c:'?').join('')};
    });
    return {D:{e},lay};
  });
  return I.pdfNO(safe);
}
function routeSheetSVG(D){
  const layers=new Map();
  for(const e of D.e){
    const cl=e.geo?'fsGeo':e.halo?'fsHalo':'fsInk';
    const weight=e.weight??(e.geo ? .15 : .21);
    const key=cl+'-'+weight;
    if(!layers.has(key))layers.set(key,{cl,weight,e:[]});
    layers.get(key).e.push(e);
  }
  return [...layers.values()].sort((a,b)=>a.cl==='fsHalo'&&b.cl!=='fsHalo'?1:b.cl==='fsHalo'&&a.cl!=='fsHalo'?-1:0)
    .map(g=>'<g class="'+g.cl+'" stroke-width="'+g.weight/D.mmPerUnit+'">'+I.toSVG(g)+'</g>').join('');
}

Object.assign(I,{routeSheetSVG,fullRoutes,buildRouteSheet:buildSheet,fullRouteBook:sheetBook,fullRoutePDF:sheetPDF,sheetRoles:roles});
})();
