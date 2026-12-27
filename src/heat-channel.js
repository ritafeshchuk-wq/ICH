/* Сечение теплового канала постоянно между отмеченными узлами.
   У обечайки отметка относится к наружной грани камеры со стороны пролёта. */
(function(){
'use strict';
const I=window.ICH,ok=Number.isFinite,fmt=v=>I.fnum(v,3),esc=I.esc;
const clean=v=>String(v??'').trim();
const num=v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(clean(v))&&Math.abs(I.num(v))<1e6?I.num(v):null;
const pos=x=>x>0&&x<=100;
function create(S,s,rows,id,face){
  const first=rows[0],last=rows.at(-1),key=JSON.stringify([first.key,last.key].sort());
  const cfg=S.proj.ducts?.[key]||{}, enabled=!!cfg.enabled;
  const name='Л'+s.l.id+' / К'+id+' · т. '+first.no+'–'+last.no;
  const d={id,name,key,cfg,enabled,rows,sheet:s.l.id,stamp:s.stamp,demo:!!S.demo};
  if(!enabled)return d;
  const issues=[],warn=v=>issues.push(v);
  const [W,w,h,top,base]=['W','w','h','top','base'].map(k=>num(cfg[k]));
  const valid=[W,w,h,top,base].every(pos)&&W>w&&h+top+base<=100;
  if(!valid)warn('Проверьте ширину, высоту в свету и толщины плит канала.');
  if(!cfg.confirmed)warn('Проверьте ось, привязки и обмеры канала.');
  if(!clean(cfg.type))warn('Нет марки и материала канала.');
  const reversed=cfg.origin===last.key;
  const pipes=[];
  for(const item of clean(cfg.pipes).split(/[;\n]+/).filter(v=>v.trim())){
    const [mark,...line]=item.trim().split(/\s+/),[diam,iso,fromLeft,y]=line.map(num);
    if(line.length!==4||!mark||!pos(diam/1000)||!ok(iso)||iso<0||!pos(fromLeft)||!pos(y)){
      warn('Проверьте строку трубы «'+mark+'».');continue;
    }
    const r=(diam/2+iso)/1000, x=reversed?w-fromLeft:fromLeft;
    if(!valid||x-r<0||x+r>w||y-r<0||y+r>h){warn('Труба '+mark+' с изоляцией выходит за сечение.');continue;}
    if(pipes.some(p=>Math.hypot(p.x-x,p.y-y)<p.r+r-.0005))warn('Пересечение труб с учётом изоляции у '+mark+'.');
    pipes.push({mark,x,y,r,diam,iso});
  }
  if(!pipes.length)warn('Укажите трубы в поперечном сечении.');
  const stations=rows.map((r,i)=>{
    const sign=i===0?1:-1,q=rows[i+sign],n=r.node;
    const edge=n&&face(n,q.p.x-r.p.x,q.p.y-r.p.y,true);
    const roof=num(cfg.roofs?.[r.key]);
    const good=ok(roof)&&valid;
    if(!ok(roof))warn('Нет верха конструкции в т. '+r.no+'.');
    if(ok(roof)&&ok(r.ground)&&roof>r.ground)warn('Верх канала выше земли в т. '+r.no+'.');
    if(n&&!edge)warn('Нет контура камеры в т. '+r.no+'.');
    const st=n&&!edge?null:r.st+(edge?sign*edge.d:0);
    const ceil=good?roof-top:null,floor=good?ceil-h:null,bottom=good?floor-base:null;
    const t={r,st,roof,ceil,floor,bottom,ready:good&&ok(st)};
    if(n){
      const p=n.ports.find(t=>t.key===q.key);
      if(p){
        p.heat=true;
        if(t.ready&&(p.mode!=='duct'||!ok(p.span)||Math.abs(p.span-w)>.001||!ok(p.top)||Math.abs(p.top-ceil)>.001||!ok(p.bottom)||Math.abs(p.bottom-floor)>.001))
          warn('Сверьте проём в У'+n.id+' с шириной в свету, потолком и полом канала.');
      }
    }else{
      r.channel=t;r.link=false;r.slope=null;
      r.z=roof;r.role='channel';r.zsrc='верх канала';
      r.depth=ok(r.ground)&&ok(roof)?r.ground-roof:null;
      r.blockLow=null;
    }
    return t;
  });
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i];
    if(!a.ready||!b.ready)continue;
    if(b.st<=a.st){warn('Пикет внутри камеры либо камеры пересекаются.');b.ready=false;continue;}
    b.slope=(b.floor-a.floor)*1000/(b.st-a.st);
  }
  Object.assign(d,{W,w,h,top,base,pipes,issues,valid,stations,reversed});
  s.issues.push(...issues.map(t=>name+' — '+t));
  return d;
}
function attach(S,pack,face){
  pack.ducts=[];
  for(const s of pack.sheets){
    s.ducts=[];s.spans=[];
    if(s.l.net!=='tep')continue;
    let a=0;
    for(let i=1;i<s.rows.length;i++)if(i===s.rows.length-1||s.rows[i].node){
      const d=create(S,s,s.rows.slice(a,i+1),s.spans.length+1,face);a=i;s.spans.push(d);
      if(d.enabled){s.ducts.push(d);pack.ducts.push(d);}
    }
  }
}
function controls(s){
  if(!s?.spans.length)return '';
  return '<details id="fsDucts" class="rtSettings heatFields"><summary>Каналы теплосети · '+s.spans.length+'</summary>'+
    '<p class="fine">Включайте только для участков с постоянным прямоугольным сечением. Ход должен проходить по оси канала. Между камерами можно оставить бесканальную прокладку.</p>'+
    s.spans.map(d=>{
      const tag='data-heat="'+d.id+'"', f=d.cfg;
      const field=(k,title,val,i='')=>'<label class="fld">'+title+'<input '+tag+' data-col="'+k+'" data-row="'+i+'" value="'+esc(val??'')+'" '+(k==='type'?'maxlength="43"':'inputmode="decimal"')+'></label>';
      return '<details id="heat-'+d.id+'"><summary>'+esc(d.name)+'</summary>'+
        '<label class="rtOption"><input type="checkbox" '+tag+' data-col="enabled"'+(d.enabled?' checked':'')+'>Канальная прокладка</label>'+
        (!d.enabled?'':'<p class="fine">Ширины и отметки в метрах. Стены равной толщины.</p><div class="rtEnds">'+
        [['type','Марка, материал'],['W','Ширина снаружи'],['w','Ширина в свету'],['h','Высота в свету'],['top','Плита сверху'],['base','Плита снизу']].map(([k,t])=>field(k,t,f[k])).join('')+
        '</div><p class="fine">Верх конструкции в каждом пикете, у камер по наружной грани. Проём в карточке камеры задайте как «Канал» по внутренним размерам и высотам.</p><div class="rtEnds">'+
        d.rows.map((r,j)=>field('roof','т. '+r.no+(r.node?' · стена':''),f.roofs?.[r.key],j)).join('')+'</div>'+
        '<p class="fine">По одной трубе в строке. Марка, наружный Ø и толщина изоляции в мм, затем до оси от левой грани в свету и от пола в м. Смотрите от т. '+(d.reversed?d.rows.at(-1).no:d.rows[0].no)+' по ходу к другой камере.</p>'+
        '<textarea '+tag+' data-col="pipes" rows="4" placeholder="Т1 219 50 0,40 0,55">'+esc(f.pipes||'')+'</textarea>'+
        '<label class="rtOption"><input type="checkbox" '+tag+' data-col="confirmed"'+(f.confirmed?' checked':'')+'>Обмеры канала проверены</label>'+
        '<button class="btn small" id="seeHeat-'+d.id+'">Показать сечение</button><button class="btn small primary" id="applyHeat-'+d.id+'">Обновить лист</button>'+
        d.issues.map(t=>'<p class="issue">'+esc(t)+'</p>').join(''))+'</details>';
    }).join('')+'</details>';
}
function bind(S,s,update,refresh,show){
  if(!s?.spans.length)return;
  const repaint=d=>{
    refresh();
    for(const id of ['fsDucts','heat-'+d.id]){const e=document.querySelector('#'+id);if(e)e.open=true;}
  };
  document.querySelectorAll('[data-heat]').forEach(el=>el.oninput=()=>{
    const {heat,col,row}=el.dataset,d=s.spans[+heat-1],data=S.proj.ducts||={},cfg=data[d.key]||={origin:d.rows[0].key};
    if(col!=='confirmed'){
      cfg.confirmed=false;
      const chk=document.querySelector('#heat-'+heat+' [data-col="confirmed"]');if(chk)chk.checked=false;
    }
    if(col==='roof')(cfg.roofs||={})[d.rows[+row].key]=el.value;
    else cfg[col]=['enabled','confirmed'].includes(col)?el.checked:el.value;
    update();if(col==='enabled')repaint(d);
  });
  for(const d of s.ducts){
    const btn=document.querySelector('#seeHeat-'+d.id);
    if(btn)btn.onclick=()=>show(d);
    const apply=document.querySelector('#applyHeat-'+d.id);
    if(apply)apply.onclick=()=>repaint(d);
  }
}
function profile(s,X,Y,line){
  for(const d of s.ducts)for(const [i,t] of d.stations.entries()){
    if(!i||!t.ready||!d.stations[i-1].ready)continue;
    const a=d.stations[i-1];
    for(const k of ['roof','ceil','floor','bottom'])line('ИЧ_Канал_профиль',X(a.st),Y(a[k]),X(t.st),Y(t[k]),5,k==='roof'||k==='bottom'?.36:.2);
  }
}
function map(D,s,win){
  if(!s.ducts.length)return;
  const tmp=new I.Dwg();
  for(const d of s.ducts)if(d.valid){
    const pts=d.stations.map(({r,st},i)=>{
      if(!ok(st))return null;
      const p=r.p;
      if(!r.node)return [p.x,p.y];
      const q=d.rows[i?i-1:1].p,k=Math.abs(st-r.st)/Math.hypot(q.x-p.x,q.y-p.y);
      return [p.x+(q.x-p.x)*k,p.y+(q.y-p.y)*k];
    });
    const normal=(a,b)=>{
      if(!a||!b)return null;
      const x=a[1]-b[1],y=b[0]-a[0],m=Math.hypot(x,y);
      return m?[x/m,y/m]:null;
    };
    for(const w of [d.w,d.W])for(const side of [-1,1]){
      const line=pts.map((p,i)=>{
        if(!p)return null;
        const a=normal(pts[i-1],p),b=normal(p,pts[i+1]);
        if(!a&&!b)return null;
        const v=a&&b?[a[0]+b[0],a[1]+b[1]]:a||b;
        const t=v[0]*(a||b)[0]+v[1]*(a||b)[1];
        if(t<.125)return null;
        return p.map((c,j)=>c+side*w*v[j]/(2*t));
      });
      for(let i=1;i<line.length;i++)if(line[i-1]&&line[i]&&d.stations[i].st>d.stations[i-1].st)
        tmp.line('ИЧ_Канал_план',...line[i-1],...line[i],w===d.W?5:8);
    }
  }
  for(const e of I.clipPrims(tmp.e,win))D.e.push(e);
}
function book(pack,sheet){
  if(!pack.ducts?.length)return;
  sheet('Каналы','Теплосеть. Каналы и оси труб','Размеры и отметки в метрах. Ø и изоляция в миллиметрах.',
    'S у камеры по наружной грани. Смещение от левой грани в свету по направлению линии.',
    [26,23,10,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,63],
    ['Участок','Марка','Точка','S','Земля','Верх','Потолок','Пол','Низ','i пола, ‰','Ширина','В свету','Высота','Труба','Ø','Изоляция','Слева','От пола','Ось Z','Проверить'],
    pack.ducts.flatMap(d=>d.stations.flatMap(t=>(d.pipes.length?d.pipes:[{}]).map(p=>[d.name,d.cfg.type,t.r.no,t.st,t.r.ground,t.roof,t.ceil,t.floor,t.bottom,t.slope,d.W,d.w,d.h,p.mark,p.diam,p.iso,p.x,p.y,t.ready&&ok(p.y)?t.floor+p.y:null,d.issues.join(' / ')]))),[3,4,5,6,7,8,9,10,11,12,14,15,16,17,18]);
}
function draw(d){
  const D=new I.Dwg(),W=420,H=297+Math.max(0,d.stations.length-11)*7+Math.max(0,d.pipes.length-7)*7;
  const L='ИЧ_Канал_разрез',T='ИЧ_Канал_таблица',lay={W,H,X0:0,Y0:0,mmPerUnit:1};D.mmPerUnit=1;
  const seg=(x,y,a,b,c=7,w=.22,l=T)=>{D.line(l,x,H-y,a,H-b,c);D.e.at(-1).weight=w;};
  const box=(x,y,a,b,c=7,w=.25,l=T)=>{D.poly(l,[[x,H-y],[a,H-y],[a,H-b],[x,H-b]],c,true);D.e.at(-1).weight=w;};
  const txt=(v,x,y,h=2.5,c=7,align=0,max=200)=>{
    const str=clean(v)||'—',limit=Math.floor(max/(h*.8));
    D.text(T,str.length>limit?str.slice(0,limit-1)+'…':str,x,H-y,h,0,align,c);
  };
  const draft=d.demo||d.issues.length||!d.stamp.object||!d.stamp.org||!d.stamp.author;
  const table=(x,y,ws,rows)=>{
    const u=x+ws.reduce((a,b)=>a+b),b=y+7*rows.length;
    box(x,y,u,b);
    for(let i=1;i<rows.length;i++)seg(x,y+i*7,u,y+i*7,8,.14);
    for(const [j,w] of ws.entries()){
      if(j)seg(x,y,x,b,8,.14);
      rows.forEach((row,i)=>txt(row[j],x+w/2,y+3.5+i*7,2.1,i?7:5,1,w-1));
      x+=w;
    }
  };
  box(12,6,413,H-7,7,.38);seg(12,26,413,26,5,.42);
  txt('ТЕПЛОВАЯ СЕТЬ   /   КАНАЛ   /   '+d.name,18,13,3.8,5);
  txt(d.cfg.type,18,21,2.9);txt(d.demo?'УЧЕБНЫЙ ПРИМЕР':draft?'ЧЕРНОВИК':'ПО ОБМЕРАМ',302,13,2.9,draft?1:3);
  txt('СЕЧЕНИЕ К'+d.id,405,13,3.2,5,2);
  txt('01   ПОПЕРЕЧНЫЙ РАЗРЕЗ',18,33,3,5);box(18,39,208,139,8,.2);
  if(d.valid){
    const high=d.top+d.base+d.h,scale=[10,15,20,25,30,40,50,75,100,150,200,500,1000,2000,5000].find(x=>x>=Math.max(d.W/145,high/64)*1000);
    const k=1000/scale,x=113,y=89,half=d.W*k/2,side=d.w*k/2,bot=y+high*k/2,base=bot-d.base*k,ceil=base-d.h*k;
    box(x-half,y-high*k/2,x+half,bot,7,.48,L);box(x-side,ceil,x+side,base,7,.38,L);
    txt('М 1:'+scale,208,33,2.4,7,2);
    const dim=(a,b,u,v,t)=>{
      seg(a,b,u,v,8,.18,L);
      for(const [h,j] of [[a,b],[u,v]])seg(h-1,j+1,h+1,j-1,5,.23,L);
      if(a===u)D.text(L,fmt(t),a-2.7,H-(b+v)/2,2.3,90,1,5);
      else txt(fmt(t),(a+u)/2,b-2.3,2.3,5,1);
    };
    dim(x-half,50,x+half,50,d.W);dim(x-side,130,x+side,130,d.w);
    dim(31,y-high*k/2,31,bot,high);dim(198,ceil,198,base,d.h);
    for(const p of d.pipes){
      const a=x-side+p.x*k,b=base-p.y*k,r=p.diam*k/2000;
      D.circle(L,a,H-b,r,5);if(p.iso)D.circle(L,a,H-b,p.r*k,30);
      seg(a-p.r*k-1,b,a+p.r*k+1,b,8,.14,L);seg(a,b-p.r*k-1,a,b+p.r*k+1,8,.14,L);
      txt(p.mark,a,b-p.r*k-2.5,2.24,5,1,15);
    }
  }else txt('Заполните размеры сечения',113,90,3,1,1);
  txt('02   ТРУБОПРОВОДЫ',219,33,3,5);
  table(219,39,[28,25,28,33,33,38],[['Марка','Ø, мм','Изол., мм','Слева, м','От пола, м','Ось в начале, м'],
    ...d.pipes.map(p=>[p.mark,p.diam,p.iso,fmt(p.x),fmt(p.y),fmt(d.stations[0].ready?d.stations[0].floor+p.y:null)])]);
  const dy=Math.max(0,d.pipes.length-7)*7;
  txt('Плита покрытия   '+fmt(d.top)+' м      /      Днище   '+fmt(d.base)+' м',219,103+dy,2.6,5);
  txt('Вид от т. '+d.rows[0].no+' к т. '+d.rows.at(-1).no+'. Привязка осей от внутренних граней.',219,111+dy);
  txt('Изоляция задана на одну сторону. Высоты осей отсчитаны от пола.',219,118+dy);
  txt('Сечение постоянно на участке. Расстояния S отсчитаны от начала линии.',219,125+dy);
  txt('У камер отметки приведены на наружной грани со стороны канала.',219,132+dy);
  txt('03   ПРОДОЛЬНЫЕ ОТМЕТКИ, м',18,148+dy,3,5);
  table(18,154+dy,[27,30,37,42,37,39,39,39,32,63],[['№ т.','S','Земля у т.','Верх покрытия','Потолок','Пол','Низ днища','В свету','i пола, ‰','Привязка'],
    ...d.stations.map(t=>[t.r.no,fmt(t.st),fmt(t.r.ground),fmt(t.roof),fmt(t.ceil),fmt(t.floor),fmt(t.bottom),fmt(d.h),I.fnum(t.slope,2),t.r.node?'Грань У'+t.r.node.id:'Ось канала'])]);
  txt(d.issues.length?d.issues.slice(0,2).join(' '):'Сверьте с РД оборудование, стыки, дренаж, тип опор и пересечения.',18,H-42,2.4,d.issues.length?1:3,0,383);
  txt('Продольный профиль канала показан на листе Л'+d.sheet+'. Проёмы в камерах приведены на листах узлов.',18,H-35,2.35);
  seg(12,H-28,413,H-28,7,.32);txt(d.stamp.object,18,H-21,2.8,7,0,303);
  txt([d.stamp.org,d.stamp.author,d.stamp.date].filter(Boolean).join('   /   '),18,H-13,2.4,7,0,303);
  txt(d.stamp.projNo,405,H-21,2.6,5,2,70);txt('К'+d.id+'   /   Л'+d.sheet,405,H-13,2.45,7,2);
  D.box.all=D.box.plan=[0,0,W,H];
  return {D,lay,draft:!!draft,issues:d.issues};
}
I.heat={attach,controls,bind,draw,book,profile,map};
})();
