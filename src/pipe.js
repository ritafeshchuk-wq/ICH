/* Съёмка трубы по абсолютным отметкам. Способ прокладки из кода 4028 не следует. */
(function () {
'use strict';
const I = window.ICH, fmt = I.fnum;
const roles = { top: 'верх', bottom: 'низ', invert: 'лоток', axis: 'ось' };
const patterns = { codes:'Из допкодов, иначе по концам', ends: 'Концы — верх, внутри — низ', top: 'Везде верх', bottom: 'Везде низ', axis: 'Везде ось', invert:'Везде лоток' };
const session = p => p.ses ?? p.s ?? 0;
const pointId = p => p.n0 ?? p.n;

// «..» ссылается на предыдущий пикет в выезде. Не проводим фиктивное
// звено через пропуск, точку ситуации, развилку или границу выездов.
function pipeRuns(points) {
  const all = [...points].sort((a,b) => a.n-b.n), direct = new Set(I.directPipePoints(all));
  const tail = new Map(), runs = [], issues = [];
  all.forEach((p,i) => {
    if (!direct.has(p)) return;
    let run;
    if (p.link) {
      const match = /^\.\.(\d*)$/.exec(p.link);
      const ref = match && (match[1] ? Number(match[1]) : !p.gap ? all[i-1]?.n : undefined);
      const prev = match && tail.get(ref);
      if (prev && session(prev.at(-1)) === session(p)) {
        run = prev;
        tail.delete(ref);
      } else issues.push('Точка ' + p.n + ' начинает отдельный участок. Проверьте связь «' + p.link + '».');
    }
    if (!run) { run = []; runs.push(run); }
    run.push(p); tail.set(p.n,run);
  });
  return {runs, issues};
}

// Привязка по исходному выезду и наблюдениям устойчива к сдвигу номеров
// при включении других файлов. Изменённая съёмка не наследует чужие правки.
function pipeKey(run, fileId) {
  return JSON.stringify([fileId, ...run.map(p => [pointId(p),p.x,p.y,p.H,p.txt])]);
}
function pipeDefaults(run) {
  const specs = run.map(p => I.compOf(p.suf)).filter(Boolean);
  const same = specs.length && specs.every(s => s.t === specs[0].t);
  const mats = [...new Set(run.map(p=>p.material).filter(Boolean))];
  const counts = [...new Set(run.map(p=>p.pipeCount).filter(Boolean))];
  return { count: same ? specs[0].n : counts.length===1 ? counts[0] : 1, diameter: same ? specs[0].d : 200,
    label: 'Труба', material: mats.length===1?mats[0]:'', pattern: run.some(p=>p.heightRole)?'codes':'ends', reverse: false, confirmed: false, marks: true,
    edits: {}, conflict: (specs.length>0 && !same) || mats.length>1 || counts.length>1 };
}
const value = x => /^[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(String(x).trim()) ? I.num(x) : null;
const clean = s => String(s || '').replace(/[\r\n\t]+/g,' ').trim();
function buildPipe(run, options = {}, geo = null) {
  const cfg = {...pipeDefaults(run), ...options}, errors = [], warn = [];
  const count = value(cfg.count), mm = value(cfg.diameter), d = mm/1000;
  if (!Number.isSafeInteger(count) || count<1) errors.push('Число труб должно быть целым и положительным.');
  if (!(mm>0) || !Number.isFinite(mm)) errors.push('Укажите наружный диаметр в миллиметрах.');
  if (cfg.conflict && !cfg.confirmed) warn.push('В кодах разный состав труб. Уточните характеристики участка.');
  if (run.length < 2) errors.push('Для профиля нужны минимум две связанные точки. Проверьте продолжение 4028..');
  if (!Object.hasOwn(patterns,cfg.pattern)) errors.push('Выберите схему отметок.');
  const wall=value(cfg.wall), validWall=wall>0 && wall*2<mm;
  const terrain=cfg.terrainGnb?I.terrainFor(geo,run,cfg):null;
  if(terrain?.warning)warn.push(terrain.warning);
  const pts = run.map((p,i) => {
    const key = String(i), edit = cfg.edits?.[key] || {};
    const fromEnd=i===0 || i===run.length-1 ? 'top':'bottom';
    const role = edit.role || (cfg.pattern==='codes' ? p.heightRole||fromEnd : cfg.pattern==='ends'?fromEnd:cfg.pattern);
    const h = edit.h == null || edit.h === '' ? p.H : value(edit.h);
    const autoGround=terrain?.values[i], manualGround=!!String(edit.ground??'').trim();
    const ground=manualGround?value(edit.ground):autoGround?.H??null;
    if (!Number.isFinite(h)) errors.push('Проверьте H в т. ' + p.n + '.');
    if (!Object.hasOwn(roles,role)) errors.push('Уточните тип H в т. ' + p.n + '.');
    if (ground == null && String(edit.ground ?? '').trim()) errors.push('Проверьте землю в т. ' + p.n + '.');
    if(role==='invert' && !validWall)errors.push('Точка '+p.n+' — лоток. Нужна толщина стенки больше нуля и меньше половины наружного диаметра.');
    const top = Number.isFinite(h) && d>0 && Object.hasOwn(roles,role) && (role!=='invert'||validWall)
      ? h + (role==='invert'? (mm-wall)/1000 : role==='bottom' ? d : role==='axis' ? d/2 : 0) : null;
    const bottom = top == null ? null : top-d;
    const depth = ground==null || top==null ? null : ground-top;
    if (depth < -1e-8) warn.push('Точка ' + p.n + ' выше земли. Проверьте отметки.');
    const axis=top==null?null:top-d/2;
    return {...p,key,role,h,top,bottom,axis,ground,depth,autoGround,manualGround,
      axisDepth:depth==null?null:depth+d/2, bottomDepth:depth==null?null:depth+d,
      gmark:ground==null?'':manualGround?'В':'Р',k:p.n,original:pointId(p)};
  });
  if (cfg.reverse) pts.reverse();
  let Lplan=0, Lprof=0;
  const segs=[];
  pts.forEach((p,i) => {
    if (i) {
      const a=pts[i-1], L=Math.hypot(p.x-a.x,p.y-a.y), dh=p.top==null||a.top==null?null:p.top-a.top;
      if (!(L>0)) errors.push('Совпадают координаты т. '+a.n+' и '+p.n+'.');
      const len=dh==null?null:Math.hypot(L,dh);
      segs.push({a,b:p,L,len,slope:L>0 && dh!=null ? dh/L : null}); Lplan+=L; Lprof=len==null||Lprof==null?null:Lprof+len;
    }
    p.st=Lplan;
  });
  const missing = pts.filter(p => p.ground==null).length;
  if (missing) warn.push('Без отметок земли — '+missing+' из '+pts.length+'. В этих точках глубина не вычислена.');
  if (!cfg.confirmed) warn.push('Проверьте диаметр и типы отметок. Пока это предварительный расчёт.');
  if(terrain){
    const auto=pts.filter(p=>p.gmark==='Р');
    const far=auto.filter(p=>p.autoGround.distance>15);
    if(far.length)warn.push('Опорные пикеты дальше 15 м для т. '+far.map(p=>p.n).join(', ')+'. Проверьте землю в ведомости.');
    if(auto.some(p=>p.autoGround.anchors.some(a=>a.byText)))warn.push('Есть отметки по месту подписи без знака пикета. Проверьте их положение.');
    if(terrain.conflicts)warn.push('Исключено неоднозначных пикетов подосновы — '+terrain.conflicts+'.');
  }
  const mark = [terrain?'ГНБ':'',clean(cfg.label)||'Труба', count+' × Ø'+mm+' мм', clean(cfg.material),pts.some(p=>p.role==='invert') && validWall?'стенка '+wall+' мм':''].filter(Boolean).join('  ');
  const model={kind:'pipe',cfg,pts,mark,segs,Lplan,Lprof,errors,warn,missing,terrain,
    draft: !cfg.confirmed || missing>0 || errors.length>0 || pts.some(p => p.depth < -1e-8)};
  if(terrain)model.bore=I.calculateBore(model);
  return model;
}

const layers = {plan:'ИЧ_Труба', numbers:'ИЧ_Номера', marks:'ИЧ_Отметки', dim:'ИЧ_Длины',
  grid:'ИЧ_Профиль', pipe:'ИЧ_Труба_профиль', ground:'ИЧ_Земля', table:'ИЧ_Таблица'};
function drawPipe(D,m) {
  const P=m.pts,L=layers, start=D.e.length, ok=!m.errors.length;
  const dir=(p,q) => I.unit([p.x,p.y],[q.x,q.y]);
  if(P.length>1) D.poly(L.plan,P.map(p=>[p.x,p.y]),1);
  P.forEach((p,i) => {
    const u=dir(P[Math.max(0,i-1)],P[Math.min(P.length-1,i+1)]);
    const side=u[0]<0?-1:1, nx=-u[1]*side, ny=u[0]*side;
    D.circle(L.numbers,p.x,p.y,0.22,1);
    D.text(L.numbers,p.n,p.x-nx*1.1,p.y-ny*1.1,.78,0,1,1);
    if(ok && m.cfg.marks) D.text(L.marks,fmt(p.top),p.x+nx*1.15,p.y+ny*1.15,.55,0,1,5);
  });
  if (ok) {
    m.segs.forEach(({a,b,L:len},i) => {
      const x=(a.x+b.x)/2, y=(a.y+b.y)/2, u=dir(a,b), off=(i%2 ? 6.3 : 4.1)*(u[0]<0?-1:1);
      const tx=x-u[1]*off,ty=y+u[0]*off;
      D.line(L.dim,x,y,tx,ty,5);
      D.line(L.dim,tx,ty,tx+3.45,ty,5);
      D.text(L.dim,fmt(len),tx+1.72,ty+.62,.67,0,1,5);
    });
    // Выбор выноски с наименьшим числом наложений на подписи подосновы.
    const labels=D.e.slice(0,start).filter(e=>e.t==='T');
    const baseY=Math.min(...P.map(p=>p.y)), width=Math.max(23,m.mark.length*.72);
    let best;
    for (const f of [.5,.375,.625,.25,.75]) for(const drop of [4,7,10,13]) {
      const c=P[Math.round((P.length-1)*f)], y=baseY-drop;
      const collisions=labels.filter(e=>e.x>=c.x-5 && e.x<=c.x+width && e.y>=y-4.5 && e.y<=y+3);
      const cost=collisions.length*6+drop*.5+Math.abs(f-.5)*8;
      if(!best || cost<best.cost) best={center:c,x:c.x,y,cost};
    }
    const {center,x,y}=best;
    D.line(L.dim,x,center.y,x,y,1);
    D.line(L.dim,x,y,x+Math.max(21,m.mark.length*.64),y,1);
    D.text(L.dim,m.mark,x+.6,y+.94,.95,0,0,1);
    D.text(L.dim,'В плане '+fmt(m.Lplan)+' м, по профилю '+fmt(m.Lprof)+' м',x+.6,y-1.1,.77,0,0,1);
    if(m.draft) D.text(L.dim,'Предварительный чертёж',x+.6,y-2.7,.76,0,0,1);
  }
  D.mark('plan',start);
  // Учтём правый край выноски и текст (рамка Dwg учитывает только якорь).
  for (let i=start;i<D.e.length;i++) if(D.e[i].t==='T'){
    const e=D.e[i], w=e.s.length*e.h*.83;
    D.box.plan[0]=Math.min(D.box.plan[0],e.x-e.al*w/2);
    D.box.plan[2]=Math.max(D.box.plan[2],e.x+(2-e.al)*w/2);
  }
  D.planEnd=D.e.length;
  if(!ok) { D.mark('all',0); return; }
  // Координаты плана остаются натурными. Профиль располагаем за геоподосновой.
  D.auditPoints=P.map(p=>({x:p.x,y:p.y,H:p.h}));
  D.mark('base',0);
  const begin=D.e.length, scale=5, x0=Math.max(D.box.base[2],D.box.plan[2])+85, y0=Math.min(...P.map(p=>p.y));
  const hh=P.flatMap(p=>[p.bottom,p.top,p.ground]).filter(Number.isFinite);
  const low=Math.floor(Math.min(...hh))-1, high=Math.ceil(Math.max(...hh))+1;
  const X=p=>x0+p.st*scale, Y=h=>y0+(h-low)*scale;
  const left=x0-55, right=X(P.at(-1)), top=Y(high), mid=(left+right)/2;
  const txt=(t,x,y,size=1.5,col=7,align=1,angle=0)=>D.text(L.table,t,x,y,size,angle,align,col);
  txt((m.terrain?'ГНБ · Расчётный профиль':'Продольный профиль')+'   /   т. '+P[0].n+' – '+P.at(-1).n,mid,top+14,2.4,5);
  txt(m.mark,mid,top+9.5,1.8);
  txt('В плане '+fmt(m.Lplan)+' м     По профилю '+fmt(m.Lprof)+' м',mid,top+5.4,1.6);
  txt('М гор. и верт. 1:100',left,y0+7,1.4,7,0);
  txt('Усл. горизонт '+fmt(low)+' м',left,y0+3,1.4,7,0);
  const step=Math.max(1,Math.ceil((high-low)/30));
  for(let i=0;i<=30 && low+i*step<=high;i++){
    const h=low+i*step;
    D.line(L.grid,x0-2,Y(h),right,Y(h),8);
    if (i) txt(fmt(h),x0-3,Y(h),1.25,7,2);
  }
  const rows=[['Земля, м',p=>p.ground],['Верх трубы, м',p=>p.top],['Низ трубы, м',p=>p.bottom],
    ['Глубина до верха, м',p=>p.depth],['Длина в плане, м'],['Уклон, промилле'],['Длина по профилю, м'],['Номер точки']];
  if(m.terrain)rows.splice(4,0,['Глубина до оси, м',p=>p.axisDepth],['Глубина до низа, м',p=>p.bottomDepth]);
  const values=rows.length-4;
  const rh=m.terrain?13:10, rowY=i=>y0-rh*(i+.5), base=y0-rh*rows.length;
  for(let i=0;i<=rows.length;i++) D.line(L.table,left,y0-rh*i,right,y0-rh*i,7);
  D.line(L.table,left,base,left,y0,7);
  rows.forEach(([label],i)=>txt(label,left+2,rowY(i),1.65,7,0));
  P.forEach((p,i)=>{
    const x=X(p);
    D.line(L.grid,x,y0,x,top,8);
    D.line(L.table,x,y0,x,base,7);
    rows.slice(0,values).forEach(([,read],j)=>{
      const marker=m.terrain && (j===0||j>=3)?p.gmark:'';
      txt(fmt(read(p),m.terrain?3:2)+marker,x-1.45,rowY(j),1.45,j===1?1:7,1,90);
    });
    txt(p.n,x-1.6,rowY(values+3),1.5,5);
    if(p.ground!=null) {
      D.circle(L.ground,x,Y(p.ground),.33,3);
      if(i && P[i-1].ground!=null) D.line(L.ground,X(P[i-1]),Y(P[i-1].ground),x,Y(p.ground),3);
    }
    D.circle(L.pipe,x,Y(p.top),.25,1);
  });
  for (const k of ['top','bottom']) D.poly(L.pipe,P.map(p=>[X(p),Y(p[k])]),1);
  m.segs.forEach(s=>{
    const x=(X(s.a)+X(s.b))/2;
    [fmt(s.L),fmt(s.slope*1000,1),fmt(s.len)].forEach((t,j)=>txt(t,x,rowY(j+values),1.45,7,1,s.L<1.6?90:0));
  });
  let y=base;
  if(m.terrain){
    txt('Р — земля по геоподоснове. В — ввод вручную. Глубины расчётные.',left,y-=4,1.5,7,0);
    txt('Сверить с полевыми данными и журналом бурения.',left,y-=4,1.5,1,0);
  }
  if(m.draft) txt('Предварительный чертёж. Проверьте исходные данные.',left,y-=4,1.6,1,0);
  if(m.missing) txt('Прочерк означает отсутствие данных о земле и глубине.',left,y-=4,1.5,7,0);
  if(m.cfg.marks) txt('На плане подписан верх трубы. Отметки в метрах.',left,y-=4,1.5,7,0);
  D.mark('profile',begin); D.mark('all',0);
  const half=Math.max(34,m.mark.length*.78);
  D.box.profile[0]=Math.min(left,mid-half);
  D.box.profile[2]=Math.max(right,mid+half,left+68);
  D.box.all[2]=Math.max(D.box.all[2],D.box.profile[2]);
}
Object.assign(I,{pipeRoles:roles,pipePatterns:patterns,pipeRuns,pipeKey,pipeDefaults,buildPipe,drawPipe});
})();
