/* Каналы теплосети. Ввод по пикетам, у камер по наружной грани. */
(function(){
'use strict';
const I=window.ICH,ok=Number.isFinite,fmt=v=>I.fnum(v,3),esc=I.esc;
const clean=v=>String(v??'').trim();
const num=v=>/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(clean(v))&&Math.abs(I.num(v))<1e6?I.num(v):null;
const pos=x=>x>0&&x<=100;
const dims=['W','w','h','top','base','cells','pipes'];
const widths=x=>x.map((v,i)=>i%2?' / '+fmt(v)+' / ':fmt(v)).join('');
function shape(f,reversed,warn){
  const [W,clear,h,top,base]=dims.slice(0,5).map(k=>num(f[k]));
  const steps=clean(f.cells)?clean(f.cells).split(/[;\s]+/).map(num):[clear];
  if(reversed)steps.reverse();
  const w=steps.reduce((a,b)=>a+b,0),cells=[],ribs=[];
  const valid=steps.length%2===1&&steps.every(pos)&&[W,w,h,top,base].every(pos)&&W>w+.000001&&h+top+base<=100;
  if(!valid)warn('Проверьте габарит, плиты, чередование секций и перегородок. Сумма должна быть меньше наружной ширины.');
  let x0=0;
  if(valid)steps.forEach((v,i)=>{
    if(i%2)ribs.push([x0,x0+v]);else cells.push({x0,width:v});
    x0+=v;
  });
  const pipes=[];
  for(const item of clean(f.pipes).split(/[;\n]+/).filter(v=>v.trim())){
    const [mark,...line]=item.trim().split(/\s+/),[diam,iso,fromLeft,y,index=1]=line.map(num);
    const cell=reversed?cells.length+1-index:index,c=cells[cell-1];
    if(![4,5].includes(line.length)||!mark||!pos(diam/1000)||!ok(iso)||iso<0||!pos(fromLeft)||!pos(y)||!Number.isInteger(index)||!c){
      warn('Проверьте строку трубы «'+mark+'» и номер секции.');continue;
    }
    const r=(diam/2+iso)/1000,local=reversed?c.width-fromLeft:fromLeft,x=c.x0+local;
    if(local-r<-.00001||local+r>c.width+.00001||y-r<-.00001||y+r>h+.00001){
      warn('Труба '+mark+' с изоляцией выходит за сечение или пересекает перегородку.');continue;
    }
    if(pipes.some(p=>Math.hypot(p.x-x,p.y-y)<p.r+r-.0005))warn('Пересечение труб с учётом изоляции у '+mark+'.');
    if(pipes.some(p=>p.mark===mark))warn('Повторяется марка трубы '+mark+'.');
    pipes.push({mark,x,y,r,diam,iso,cell,local});
  }
  if(!pipes.length)warn('Укажите трубы в поперечном сечении.');
  return {W,w,h,top,base,steps,cells,ribs,pipes,valid};
}
// Строим по исходному ходу обмера. При смене начала линии переориентируем
// готовые сечения и весь массив переходов, включая обе стороны ступени.
function create(S,s,rows,id,face){
  const first=rows[0],last=rows.at(-1),key=JSON.stringify([first.key,last.key].sort());
  const cfg=S.proj.ducts?.[key]||{}, enabled=!!cfg.enabled;
  const name='Л'+s.l.id+' / К'+id+' · т. '+first.no+'–'+last.no;
  const d={id,name,key,cfg,enabled,rows,sheet:s.l.id,stamp:s.stamp,demo:!!S.demo};
  if(!enabled)return d;
  const issues=[],warn=v=>{if(!issues.includes(v))issues.push(v);};
  if(!cfg.confirmed)warn('Проверьте ось, привязки и обмеры канала.');
  if(!clean(cfg.type))warn('Нет марки и материала канала.');
  const reversed=cfg.origin===last.key;
  const stations=rows.map((r,i)=>{
    const sign=i===0?1:-1,q=rows[i+sign],n=r.node;
    const edge=n&&face(n,q.p.x-r.p.x,q.p.y-r.p.y,true);
    const roof=num(cfg.roofs?.[r.key]);
    if(!ok(roof))warn('Нет верха конструкции в т. '+r.no+'.');
    if(ok(roof)&&ok(r.ground)&&roof>r.ground)warn('Верх канала выше земли в т. '+r.no+'.');
    if(n&&!edge)warn('Нет контура камеры в т. '+r.no+'.');
    const st=n&&!edge?null:r.st+(edge?sign*edge.d:0);
    return {r,st,roof,i};
  });
  const order=reversed?[...stations].reverse():stations,sections=[],trace=[];
  const at=t=>v=>warn('Т. '+t.r.no+' — '+v);
  for(const [j,t] of order.entries()){
    const f=j?cfg.sections?.[t.r.key]:cfg;
    if(!f)continue;
    const sec={...shape(f,reversed,at(t)),j,st:t.st,r:t.r,f,code:'К'+id+'.'+(sections.length+1),mode:j?(f.mode==='linear'?'linear':'step'):'start'};
    if(sec.mode==='linear'){
      const a=sections.at(-1);
      const matches=a.pipes.length===sec.pipes.length&&a.pipes.every(p=>sec.pipes.some(q=>p.mark===q.mark&&p.diam===q.diam&&p.iso===q.iso&&p.cell===q.cell));
      if(!a.valid||!sec.valid||!ok(sec.st)||!ok(a.st)||(sec.st-a.st)*(reversed?-1:1)<=0||a.cells.length!==sec.cells.length||!matches){
        sec.broken=true;at(t)('Для плавного перехода нужны те же секции и трубы. Уточните обмеры или задайте ступень.');
      }else{
        // Минимум расстояния между осями на всём интервале, включая между пикетами.
        const end=p=>sec.pipes.find(q=>q.mark===p.mark);
        for(const [i,p] of a.pipes.entries())for(const q of a.pipes.slice(0,i)){
          const x=p.x-q.x,y=p.y-q.y,dx=end(p).x-end(q).x-x,dy=end(p).y-end(q).y-y;
          const k=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
          if(Math.hypot(x+k*dx,y+k*dy)<p.r+q.r-.0005)at(t)('Пересечение труб '+p.mark+' и '+q.mark+' внутри перехода.');
        }
      }
    }
    sections.push(sec);
  }
  if(Object.keys(cfg.sections||{}).some(k=>!sections.slice(1).some(a=>a.r.key===k)))warn('Обмер сечения потерял привязку к пикету. Проверьте ход.');
  function interpolate(a,b,t){
    if(b.broken||!ok(t.st))return {...a,valid:false,code:'?',pipes:[]};
    const k=(t.st-a.st)/(b.st-a.st),mix=(u,v)=>u+(v-u)*k;
    const f={cells:a.steps.map((v,i)=>mix(v,b.steps[i]).toFixed(7)).join(' ')};
    for(const key of ['W','h','top','base'])f[key]=mix(a[key],b[key]);
    f.pipes=a.pipes.map(p=>{
      const q=b.pipes.find(x=>x.mark===p.mark);
      return [p.mark,p.diam,p.iso,mix(p.local,q.local),mix(p.y,q.y),p.cell].join(' ');
    }).join('\n');
    return {...shape(f,false,at(t)),code:a.code+'–'+b.code};
  }
  function apply(t,sec,side){
    const ready=sec.valid&&ok(t.roof)&&ok(t.st);
    const ceil=ready?t.roof-sec.top:null,floor=ready?ceil-sec.h:null,bottom=ready?floor-sec.base:null;
    Object.assign(t,{sec,ready,ceil,floor,bottom,side});
    trace.push(t);
  }
  let j=0;
  for(const [i,t] of order.entries()){
    const a=sections[j],b=sections[j+1];
    if(b&&b.j===i){
      if(b.mode==='step')apply({...t},a,'до');
      if(b.broken)t.breakBefore=true;
      apply(t,b,b.mode==='step'?'после':'плавно');j++;
    }else apply(t,i&&b?.mode==='linear'?interpolate(a,b,t):a,i?'':'начало');
    const r=t.r,n=r.node;
    if(n){
      const q=rows[t.i? t.i-1:1],p=n.ports.find(v=>v.key===q.key);
      if(p){
        p.heat=true;
        if(t.sec.valid&&t.sec.ribs.length){
          p.multi=true;
          // На развёртке отсчёт по стене идёт против часовой стрелки.
          // У начала пролёта он противоположен отсчёту сечений слева направо.
          if(p.cfg.divider==='wall'&&p.measured&&p.mode==='duct'&&Math.abs(t.sec.w-p.size)<.001){
            p.ribs=t.sec.ribs.map(([a,b])=>t.i?[a,b]:[p.size-b,p.size-a]);
          }else if(!p.cfg.divider)p.warn.push('уточните, доходят ли перегородки до плоскости проёма');
        }
        if(t.ready&&(p.mode!=='duct'||!ok(p.span)||Math.abs(p.span-t.sec.w)>.001||!ok(p.top)||Math.abs(p.top-t.ceil)>.001||!ok(p.bottom)||Math.abs(p.bottom-t.floor)>.001))
          warn('Сверьте проём в У'+n.id+' с шириной в свету, потолком и полом канала.');
      }
    }else{
      r.channel=t;r.link=false;r.slope=null;
      r.z=t.roof;r.role='channel';r.zsrc='верх канала';
      r.depth=ok(r.ground)&&ok(t.roof)?r.ground-t.roof:null;r.blockLow=null;
    }
  }
  if(reversed)trace.reverse();
  for(let i=1;i<trace.length;i++){
    const a=trace[i-1],b=trace[i];
    b.join=ok(a.st)&&ok(b.st)&&a.sec.valid&&b.sec.valid&&!(reversed?a:b).breakBefore;
    if(!b.join)continue;
    if(a.r===b.r){b.jump=true;continue;}
    if(b.st<=a.st){warn('Пикет внутри камеры либо камеры пересекаются.');b.join=false;continue;}
    if(a.ready&&b.ready)b.slope=(b.floor-a.floor)*1000/(b.st-a.st);
  }
  const complex=sections.length>1||!!clean(cfg.cells);
  const maxWidth=Math.max(0,...sections.filter(z=>z.valid).map(z=>z.W));
  const {W,w,h,top,base,pipes}=sections[0];
  Object.assign(d,{W,w,h,top,base,pipes,issues,valid:maxWidth>0,stations,trace,sections,complex,reversed,maxWidth});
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
    '<p class="fine">Ход по оси канала. Стены равной толщины, пол и потолок общие. Участки без канала можно оставить выключенными.</p>'+
    s.spans.map(d=>{
      const tag='data-heat="'+d.id+'"', f=d.cfg;
      const field=(k,title,val,i='',extra='')=>'<label class="fld">'+title+'<input '+tag+' data-col="'+k+'" data-row="'+i+'" '+extra+' value="'+esc(val??'')+'" '+(k==='type'||k==='cells'?'maxlength="180"':'inputmode="decimal"')+'></label>';
      const order=d.reversed?[...d.rows].reverse():d.rows;
      const edit=(r,i)=>{
        const sec=d.sections.findIndex(a=>a.r===r),j=d.rows.indexOf(r),sub=i?'data-section="'+j+'"':'',target='data-duct="'+d.id+'" data-station="'+j+'"';
        if(sec<0)return '<button class="btn small" '+target+'>+ Сечение в т. '+r.no+'</button>';
        const obj=d.sections[sec].f;
        return '<details id="sec-'+d.id+'-'+j+'"'+(!i?' open':'')+'><summary>'+d.sections[sec].code+' · т. '+r.no+(i?'':' · начало')+'</summary>'+
          (i?'<label class="fld">Переход от предыдущего сечения<select '+tag+' '+sub+' data-col="mode"><option value="step">Ступень в этой точке</option><option value="linear"'+(obj.mode==='linear'?' selected':'')+'>Плавно от предыдущего обмера</option></select></label>':'')+
          '<div class="rtEnds">'+[['W','Ширина снаружи'],['w','В свету для 1 секции'],['h','Высота в свету'],['top','Плита сверху'],['base','Плита снизу']].map(([k,t])=>field(k,t,obj[k],'',sub)).join('')+'</div>'+
          field('cells','Секции и перегородки, м',obj.cells,'',sub+' placeholder="1,10 0,16 0,90"')+
          '<label class="fld">Трубы<textarea '+tag+' '+sub+' data-col="pipes" rows="3" placeholder="Т1 219 50 0,40 0,55 1">'+esc(obj.pipes||'')+'</textarea></label>'+
          (i?'<button class="btn small" '+target+' data-remove="1">Убрать сечение</button>':'')+
          '<button class="btn small" id="seeHeat-'+d.id+(sec?'-'+sec:'')+'">Показать сечение '+d.sections[sec].code+'</button></details>';
      };
      return '<details id="heat-'+d.id+'"><summary>'+esc(d.name)+'</summary>'+
        '<label class="rtOption"><input type="checkbox" '+tag+' data-col="enabled"'+(d.enabled?' checked':'')+'>Канальная прокладка</label>'+
        (!d.enabled?'':field('type','Марка, материал',f.type)+
        '<p class="fine">Верх конструкции в каждом пикете, у камер по наружной грани. Проём в карточке камеры задайте как «Канал» по внутреннему габариту.</p><div class="rtEnds">'+
        d.rows.map((r,j)=>field('roof','т. '+r.no+(r.node?' · стена':''),f.roofs?.[r.key],j)).join('')+'</div>'+
        '<p class="fine">Размеры в метрах. Смотрите от т. '+order[0].no+' к т. '+order.at(-1).no+'. Для нескольких секций введите по порядку ширину, перегородку, ширину и т. д. Сумма заменяет поле «В свету для 1 секции».</p>'+
        '<p class="fine">Каждая труба с новой строки. Марка, наружный Ø и изоляция в мм, до оси от левой грани своей секции и от пола в м, номер секции слева (по умолчанию 1). Например «Т2 219 60 0,45 0,55 2».</p>'+
        '<p class="fine">Добавьте обмер там, где меняется сечение. Плавный переход начинается с предыдущего обмера. Ступень сохраняет прежний габарит до текущей точки. Верх плиты в месте ступени общий.</p>'+
        order.map(edit).join('')+
        '<label class="rtOption"><input type="checkbox" '+tag+' data-col="confirmed"'+(f.confirmed?' checked':'')+'>Обмеры канала проверены</label>'+
        '<button class="btn small primary" id="applyHeat-'+d.id+'">Обновить лист</button>'+
        d.issues.map(t=>'<p class="issue">'+esc(t)+'</p>').join(''))+'</details>';
    }).join('')+'</details>';
}
function bind(S,s,update,refresh,show){
  if(!s?.spans.length)return;
  const repaint=(d,j)=>{
    const opened=Array.from(document.querySelectorAll('#fsDucts details[open]')).map(v=>v.id);
    refresh();
    for(const id of ['fsDucts','heat-'+d.id,...opened,'sec-'+d.id+'-'+j]){const e=document.querySelector('#'+id);if(e)e.open=true;}
  };
  document.querySelectorAll('[data-heat]').forEach(el=>el.oninput=()=>{
    const {heat,col,row,section}=el.dataset,d=s.spans[+heat-1],data=S.proj.ducts||={},cfg=data[d.key]||={origin:d.rows[0].key};
    if(col!=='confirmed'){
      cfg.confirmed=false;
      const chk=document.querySelector('#heat-'+heat+' [data-col="confirmed"]');if(chk)chk.checked=false;
    }
    if(col==='roof')(cfg.roofs||={})[d.rows[+row].key]=el.value;
    else if(section!=null)cfg.sections[d.rows[+section].key][col]=el.value;
    else cfg[col]=['enabled','confirmed'].includes(col)?el.checked:el.value;
    update();if(col==='enabled')repaint(d);
  });
  document.querySelectorAll('[data-duct]').forEach(el=>el.onclick=()=>{
    const {duct,station,remove}=el.dataset,d=s.spans[+duct-1],cfg=d.cfg,sub=cfg.sections||={},j=+station,key=d.rows[j].key;
    if(remove)delete sub[key];else{
      const k=d.reversed?d.rows.length-1-j:j,prev=d.sections.filter(z=>z.j<k).at(-1).f;
      sub[key]={mode:'step',...Object.fromEntries(dims.map(k=>[k,prev[k]??'']))};
    }
    cfg.confirmed=false;update();repaint(d,j);
  });
  for(const d of s.ducts){
    d.sections.forEach((v,j)=>{
      const btn=document.querySelector('#seeHeat-'+d.id+(j?'-'+j:''));
      if(btn)btn.onclick=()=>show(d,j);
    });
    const apply=document.querySelector('#applyHeat-'+d.id);
    if(apply)apply.onclick=()=>repaint(d);
  }
}
function profile(s,X,Y,line,label){
  const used=[];
  for(const d of s.ducts)if(d.complex)for(const z of d.sections){
    const t=d.stations.find(t=>t.r===z.r);
    if(!t.ready||!label)continue;
    const x=X(t.st),y=Y(Math.min(...d.trace.filter(a=>a.r===t.r&&a.ready).map(q=>q.bottom)));
    const dx=t.r.node?(t.i?-5:5):4;
    if(used.every(a=>Math.abs(a-x-dx)>=11)){
      line('ИЧ_Сечения',x,y,x+dx,y+2,5,.17);
      label('ИЧ_Сечения',z.code,x+dx,y+3.6,1.9,5,1,10);
      used.push(x+dx);
    }
  }
  for(const d of s.ducts)for(const [i,t] of d.trace.entries()){
    if(!t.join||!t.ready||!d.trace[i-1].ready)continue;
    const a=d.trace[i-1];
    for(const k of ['roof','ceil','floor','bottom'])if(!t.jump||a[k]!==t[k])
      line('ИЧ_Канал_профиль',X(a.st),Y(a[k]),X(t.st),Y(t[k]),5,k==='roof'||k==='bottom'?.36:.2);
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
    const at=(t,offset)=>{
      const i=t.i,p=pts[i];if(!p)return null;
      const a=normal(pts[i-1],p),b=normal(p,pts[i+1]);
      if(!a&&!b)return null;
      const v=a&&b?[a[0]+b[0],a[1]+b[1]]:a||b;
      const k=v[0]*(a||b)[0]+v[1]*(a||b)[1];
      if(k<.125)return null;
      return p.map((c,j)=>c+offset*v[j]/k);
    };
    const link=(u,v,c=8,l='ИЧ_Канал_план')=>{if(u&&v&&Math.hypot(u[0]-v[0],u[1]-v[1])>1e-7)tmp.line(l,...u,...v,c);};
    for(const [i,t] of d.trace.entries())if(t.join){
      const a=d.trace[i-1],left=a.sec,right=t.sec;
      for(const w of ['w','W'])for(const j of [-.5,.5])link(at(a,left[w]*j),at(t,right[w]*j),w==='W'?5:8);
      const rib=(q,x)=>at(q,q.sec.w/2-x);
      if(t.jump){
        for(const z of [a,t])for(const [u,v] of z.sec.ribs)link(rib(z,u),rib(z,v),5,'ИЧ_Перегородки');
      }else left.ribs.forEach((row,j)=>row.forEach((u,k)=>link(rib(a,u),rib(t,right.ribs[j][k]),5,'ИЧ_Перегородки')));
    }
  }
  for(const e of I.clipPrims(tmp.e,win))D.e.push(e);
}
function book(pack,sheet){
  if(!pack.ducts?.length)return;
  sheet('Каналы','Теплосеть. Каналы и оси труб','Размеры и отметки в метрах. Ø и изоляция в миллиметрах.',
    'Секции слева по ходу линии. До и после ступени указаны по направлению исходного обмера. Слева — от грани своей секции.',
    [26,23,10,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,63,18,16,36,13,13,13],
    ['Участок','Марка','Точка','S','Земля','Верх','Потолок','Пол','Низ','i пола, ‰','Ширина','Внутри','Высота','Труба','Ø','Изоляция','Слева','От пола','Ось Z','Проверить','Сечение','Переход','Секции / перегородки','Секция','Покрытие','Днище'],
    pack.ducts.flatMap(d=>d.trace.flatMap(t=>{
      const z=t.sec;
      return (z.pipes.length?z.pipes:[{}]).map(p=>[d.name,d.cfg.type,t.r.no,t.st,t.r.ground,t.roof,t.ceil,t.floor,t.bottom,t.slope,z.W,z.w,z.h,p.mark,p.diam,p.iso,p.local,p.y,t.ready&&ok(p.y)?t.floor+p.y:null,d.issues.join(' / '),z.code,t.side,z.valid?widths(z.steps):'',p.cell,z.top,z.base]);
    })),[3,4,5,6,7,8,9,10,11,12,14,15,16,17,18,23,24,25]);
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
function complexPage(d,j){
  const z=d.sections[j],t=d.stations.find(t=>t.r===z.r);
  const dy=Math.max(0,z.pipes.length-6)*7;
  const H=297+dy+Math.max(0,d.trace.length-10)*7;
  const p=I.detailPage(d,H,'Л'+d.sheet+' / '+z.code,'ТЕПЛОВАЯ СЕТЬ   /   '+d.name+'   /   СЕЧЕНИЕ В Т. '+z.r.no,
    d.cfg.type+'   ·   S = '+fmt(z.st)+' м   ·   '+(j?z.mode==='linear'?'конец плавного перехода':'после ступени по ходу обмера':'начальный обмер'));
  const {seg,text,box,table,dim,circle,scale}=p,L='ИЧ_Канал_разрез';
  text('01   ПОПЕРЕЧНЫЙ РАЗРЕЗ',18,33,3,5);
  box(18,39,216,145,8,.16);text('02   ОСИ ТРУБ И ИЗОЛЯЦИЯ',224,33,3,5);
  if(z.valid){
    const high=z.top+z.base+z.h,M=scale(z.W,high,151,64);
    const k=1000/M,x=117,y=91,half=z.W*k/2,side=z.w*k/2,bot=y+high*k/2,base=bot-z.base*k,ceil=base-z.h*k;
    text('М 1:'+M,212,33,2.4,7,2);
    box(x-half,y-high*k/2,x+half,bot,7,.48,L);
    dim(x-half,50,x+half,50,fmt(z.W));dim(31,y-high*k/2,31,bot,fmt(high));dim(206,ceil,206,base,fmt(z.h));
    for(const [i,c] of z.cells.entries()){
      const a=x-side+c.x0*k,b=a+c.width*k;
      box(a,ceil,b,base,7,.38,L);dim(a,132,b,132,fmt(c.width));
      text('С'+(i+1),(a+b)/2,138,2.4,5,1,b-a);
    }
    for(const q of z.pipes){
      const a=x-side+q.x*k,b=base-q.y*k,r=q.diam*k/2000;
      circle(a,b,r,5,.36,L);if(q.iso)circle(a,b,q.r*k,30,.25,L);
      seg(a-q.r*k-1,b,a+q.r*k+1,b,8,.14,L);seg(a,b-q.r*k-1,a,b+q.r*k+1,8,.14,L);
      text(q.mark,a,b-q.r*k-2.8,2.28,5,1,16,L);
    }
  }else text('Требуются размеры сечения',117,94,3,1,1);
  table(224,39,[23,20,20,22,32,31,34],[['Марка','Секция','Ø, мм','Из., мм','Слева, м','От пола, м','Ось Z, м'],
    ...z.pipes.map(q=>[q.mark,'С'+q.cell,q.diam,q.iso,fmt(q.local),fmt(q.y),fmt(t.ready?t.floor+q.y:null)])]);
  const notes=[
    'Покрытие '+fmt(z.top)+' м    /    Днище '+fmt(z.base)+' м    /    Стенка '+(z.valid?fmt((z.W-z.w)/2):'—')+' м',
    'Перегородки слева направо, м    '+(z.valid&&z.ribs.length?z.ribs.map(([a,b])=>fmt(b-a)).join('    /    '):'нет'),
    'Вид от т. '+d.rows[0].no+' к т. '+d.rows.at(-1).no+'. Секции пронумерованы слева направо.',
    'Привязки до оси от левой грани своей секции и от общего пола.',
    'Переходы по ходу обмера от т. '+d.sections[0].r.no+'. На ступени показаны оба сечения.',
    'Оранжевая окружность показывает наружную поверхность изоляции.'
  ];
  notes.forEach((v,i)=>text(v,224,98+dy+i*8,2.36,i<2?5:7,0,181));
  text('03   ПРОДОЛЬНЫЕ ОТМЕТКИ И ГАБАРИТЫ, м',18,153+dy,3,5);
  text('Ширины секций и перегородки чередуются слева направо.',406,153+dy,2.35,7,2);
  table(18,159+dy,[15,24,32,27,28,28,28,28,23,24,21,85,25],
    [['Т.','S','Сечение','Переход','Верх','Потолок','Пол','Низ','Ширина','Высота*','Секций','Проём / стенка / проём','i пола, ‰'],
    ...d.trace.map(a=>[a.r.no,fmt(a.st),a.sec.code,a.side,fmt(a.roof),fmt(a.ceil),fmt(a.floor),fmt(a.bottom),fmt(a.sec.W),fmt(a.sec.h),a.sec.cells.length,a.sec.valid?widths(a.sec.steps):null,I.fnum(a.slope,2)])]);
  text('* Высота в свету. Ширина снаружи. У камер S привязано к наружной грани стены. Высоты у ступени рассчитаны при общем верхе покрытия.',18,H-43,2.4,7);
  text(d.issues.length?d.issues[0]:'Продольный профиль канала показан на листе Л'+d.sheet+'. Проёмы в камерах приведены на листах узлов.',18,H-35,2.35,d.issues.length?1:3);
  return p;
}
function render(d,j=0){return d.complex?complexPage(d,j):draw(d);}
function pages(d){return d.sections.map((_,j)=>render(d,j));}
I.heat={attach,controls,bind,draw:render,pages,book,profile,map};
})();
