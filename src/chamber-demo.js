/* Условный квартал для демонстрации обмеров. К рабочим проектам не применяется. */
window.ICH.roomDemo=function(S){
'use strict';
const I=window.ICH;
const raw=[],base=[],X=2500,Y=1400;
const rnd=(n)=>+n.toFixed(3);
const ground=(x,y)=>rnd(148.528+.0073*x+.008*y+.042*Math.sin(x/6)+.015*Math.sin(y*.55));
const p=(x,y,txt,H=ground(x,y))=>{
  raw.push({x:rnd(X+x),y:rnd(Y+y),H:rnd(H),num:String(raw.length+1),txt});
  base.push(0,'POINT',8,'Рельеф',10,rnd(X+x),20,rnd(Y+y),30,ground(x,y));return raw.length
};
const add=(x,y,z,count,join='')=>p(x,y,'478..'+join+'_'+count+'d110',z);
const well=(x,y,type=3)=>p(x,y,'476.._ккс-'+type);
const A=p(0,0,'476_ккс-3');
add(1.63,0,147.285,4); add(8.42,0,147.333,4);add(16.83,0,147.336,4);add(24.37,0,147.296,4);
const B=well(26,0,4);
add(27.632,.302,147.311,4);add(34.1,1.5,147.379,4);add(43.01,3.15,147.435,4);add(51.368,4.698,147.381,4);
const C=well(53,5,4);
add(54.62,5,147.404,4);add(62.21,5,147.477,4);add(71.37,5,147.578,4);add(79.4,5,147.551,4);
const D=well(81,5);
add(26,1.48,147.494,2,B);add(26,5.25,147.533,2);add(26,7.85,147.564,2);add(21.05,12.8,147.597,2);add(17.23,12.8,147.561,2);
const E=well(15.8,12.8,3);
add(14.38,12.8,147.551,2);add(10.47,12.8,147.49,2);add(5.41,12.8,147.426,2);well(4,12.8,2);
add(53,3.45,147.673,2,C);add(53,-1.72,147.611,2);add(53,-3.04,147.636,2);add(57.1,-8,147.695,2);add(63.11,-8,147.768,2);
const F=well(64.53,-8,3);
add(65.95,-8,147.756,2);add(70.68,-8,147.814,2);add(74.59,-8,147.786,2);well(76,-8,2);
add(54.15,6.15,147.87,1,C);add(56.7,8.7,147.92,1);add(59,10.2,147.986,1);add(62.3,10.2,148.056,1);add(65.93,10.2,148.165,1);
p(66.5,10.2,'65..');
add(14.78,13.82,147.714,1,E);add(11.8,16.8,147.741,1);add(7.6,16.8,147.737,1);add(2.72,16.8,147.807,1);p(2.15,16.8,'65..');
add(65.682,-8.864,148.042,1,F);add(68.13,-10.7,148.112,1);add(70.53,-12.5,148.138,1);add(74.41,-12.5,148.192,1);add(77.98,-12.5,148.283,1);
p(78.53,-12.5,'65..');
// Условная подоснова квартала
function line(x,y,a,b,l='Ситуация'){base.push(0,'LINE',8,l,10,X+x,20,Y+y,11,X+a,21,Y+b)}
function poly(points,l='Ситуация'){for(let i=1;i<points.length;i++)line(...points[i-1],...points[i],l)}
function circle(x,y,r,l='Условные знаки'){base.push(0,'CIRCLE',8,l,10,X+x,20,Y+y,40,r)}
function label(x,y,s,h=.82){base.push(0,'TEXT',8,'Подписи',10,X+x,20,Y+y,40,h,1,s)}
function tree(x,y,r=1.05){
  poly(Array.from({length:25},(_,j)=>[x+r*Math.cos(j*Math.PI/12),y+r*Math.sin(j*Math.PI/12)]),'Зелёные насаждения');circle(x,y,.10);
  for(let i=0;i<5;i++){let a=2*Math.PI*i/5;line(x+r*.68*Math.cos(a),y+r*.68*Math.sin(a),x+r*Math.cos(a),y+r*Math.sin(a))}
}
function block(x,y,w,h,n){
  const u=x+w,v=y+h;
  poly([[x,y],[u,y],[u,v],[x,v],[x,y]],'Застройка');
  for(const a of [x+3,u-6]){poly([[a,y],[a,y-.9],[a+3,y-.9],[a+3,y]]);line(a,y-.6,a+3,y-.6);line(a,y-.3,a+3,y-.3)}
  label(x+w/2-2.7,y+h/2-.4,n,.92);
}
for(const b of [[-18,20,22,10,'5КЖ  1'],[8,19.5,24,13,'9КЖ  3'],[40,14,24,11,'9КЖ  5'],[73,15.2,22,10,'5КЖ  7'],[-13,-18.5,28,8.5,'7КЖ  2'],[22,-20,22,11,'5КЖ  4'],[48,-24.3,17,10,'9КЖ  6'],[73,-25,26,9,'7КЖ  8']])block(...b);
for(const y of [-7.35,-7.15,-3.45,-3.25,-1.23])poly([[-23,y],[28,y],[45,y+3.0],[107,y+3.0]],'Борт');
for(let x=-18;x<=100;x+=4.5){
const y=t=>-5.3+3.0*Math.max(0,Math.min(1,(t-28)/17));
if(x<1||x>19&&x<50||x>79)line(x,y(x),x+2.25,y(x+2.25),'Разметка')}
label(2.8,-5.78,'Кленовый проезд',.92);label(62.2,-2.78,'Кленовый проезд',.92);
for(const y of [6.8,8.9])line(-20,y,22,y,'Тротуар');
for(const y of [6.8,8.9])line(29,y,46,y,'Тротуар');
for(const y of [7.2,9.1])line(79.8,y,100,y,'Тротуар');
for(const x of [35,37])line(x,7,x,28,'Тротуар');
for(const x of [68.8,71])line(x,9.1,x,24,'Тротуар');
for(const t of [[-11,13],[-5,12],[-4,4],[4,4],[12,4],[20,4],[30.7,4.6],[40.6,5.1],[47.4,10.5],[53,11.3],[64.1,8.35,.67],[74,11.2],[82.4,11.2],[87.6,11.2],[72,-10.2],[76.5,-10.2],[94.4,-9],[85,-7.2],[90,-7.2],[55,-9.6],[50,-8.5],[39,-7.92,.75],[4.4,19,.76],[12,10.6,.68],[30.3,11.8]])tree(...t);
for(const [x,y,no] of [[0,0,1],[26,0,2],[53,5,3],[81,5,4],[15.8,12.8,5],[4,12.8,6],[64.53,-8,7],[76,-8,8]]){
  circle(x,y,.35);circle(x,y,.30);

}
for(const [x,y,s] of [[-2.8,2.4,1],[21.75,2.8,2],[49.98,6.25,3],[82.35,3.05,4],[14.6,10.55,5],[2.5,10.55,6],[63,-6.4,7],[74.6,-6.4,8]])label(x,y,'ККС №'+s,s===3||s===4?.40:.53);
for(const [x,y,name] of [[66.5,10.2,1],[2.15,16.8,2],[78.53,-12.5,3]]){
  circle(x,y,.23);circle(x,y,.33);
  line(x-.23,y-.23,x+.23,y+.23);line(x-.23,y+.23,x+.23,y-.23);
  label(x-1.1,y+(name===3?-1.35:1.04),'Оп. '+name,.38)
}
for(const [x,y] of [[-6,9.8],[6.1,5.35],[18.4,10.05],[28.9,13.7],[30.4,2.65],[38.33,10.76],[50.38,9.45],[59.13,7.85],[61.85,11.72],[73,3.65],[59.55,-6.25],[62,-10.1],[80.65,-6.25],[86,-10.34],[-6.5,15.1],[-1.1,11.7]]){
  line(x-.1,y,x+.1,y);line(x,y-.1,x,y+.1);label(x+.24,y-.16,ground(x,y).toFixed(2),.42);
}
const geo=I.readGeo([0,'SECTION',2,'ENTITIES',...base,0,'ENDSEC',0,'EOF'].join('\n'));
S.demo=true; S.exampleSheetGeo=geo;S.raw=raw;S.file='ТК · Кленовый проезд';S.parsed=I.parsePoints(raw);S.set.splitRoutes=true;S.set.fullRouteSheets=true;
Object.assign(S.obj,{org:'Учебная группа геодезии',object:'Телефонная канализация. Кленовый проезд, квартал 1 (условно)',author:'Геодезист (пример)',ks:'УЧ-01',projNo:'ТК-01-У',contract:'учебный',device:'TS15',sheetDate:'27.12.2026'});
const part=I.splitRoutes(S).parts[0]; I.chooseTrunk(S,part,part.ends.find(t=>t.n===A),part.ends.find(t=>t.n===D));

S.routeId=1;
S.set.roomScales={h:'500',v:'100'};
S.proj.rooms={};S.proj.sheetPoints={};
const mock=I.fullRoutes(S,I.splitRoutes(S));
S.proj.scalesByLine={};
for(const sheet of mock.sheets)if(sheet.l.id>1)S.proj.scalesByLine[sheet.scaleKey]={h:sheet.l.id<4?'250':'100'};
for(const sheet of mock.sheets)for(const r of sheet.rows)if(r.role==='top'){
  S.proj.sheetPoints[r.key]={blockLow:rnd(r.z-(I.compOf(r.p.suf).n===4?.25:.11))};
}
for(const n of mock.nodes){
  // Вымышленные обмеры, а не справочные габариты и не пересчёт КГС.
  const [type,L,W]=n.def;
  const cfg=S.proj.rooms[n.key]={name:'ККС №'+n.id,type,material:'Железобетон',L,W,l:rnd(L-.24),w:rnd(W-.24),
    angle:0,ex:0,ey:0,hatch:.7,roof:rnd(n.rim-.3),slab:rnd(n.rim-.46),floor:rnd(n.rim-2.15),confirmed:true,ports:{}};
  if(n.id===3){
    cfg.shape='poly';
    cfg.outer='-0.85 -0.65; 0.85 -0.65; 1.195 -0.35; 1.195 0.35; 0.85 0.65; -0.85 0.65; -1.195 0.35; -1.195 -0.35';
    cfg.inner='-0.8 -0.53; 0.8 -0.53; 1.075 -0.35; 1.075 0.35; 0.8 0.53; -0.8 0.53; -1.075 0.35; -1.075 -0.35';
  }
  for(const p of n.ports){
    const t=raw[p.neighbor-1], rows=p.count===4?2:1;
    cfg.ports[p.key]={top:t.H,low:rnd(t.H-(rows===2?.25:.11)),rows,gap:p.count===1?0:30,mat:'ПНД'};
  }
}
};

// Пример четырёх независимых ходов. Все размеры и отметки учебные.
window.ICH.utilityDemo=function(S){
  const I=window.ICH,raw=[],geo=[],round=v=>+v.toFixed(3);
  const defs=[
    ['4074','4071','Теплосеть',0],['4044','4041','Водопровод',30],
    ['4054','4051','Канализация',60],['4094','4091','Водосток',90]
  ];
  for(const [a,b,name,v] of defs){
    const y=930+v;
    for(const [j,dx] of [0,5,12,19,25,30].entries()){
      const x=1840+dx,rim=round(131.82+v*.01-dx*.006);
      const well=j===0||j===5;
      raw.push({x,y,H:well?rim:round(rim-(v===0?.85:v===30?1.71:2.1)),
        txt:(well?a:b)+(j?'..':'')+(well?'':v===0?'_2d219':v===30?'_1d200':v===60?'_1d300':'_1d500'),num:String(raw.length+1)});
      geo.push(0,'POINT',8,'Рельеф',10,x,20,y,30,rim);
    }
    for(const h of [-4.3,-4.1,4.1,4.3,6])geo.push(0,'LINE',8,'Борт',10,1830,20,y+h,11,1880,21,y+h);
    for(const x of [1837,1846,1855,1864,1873])geo.push(0,'CIRCLE',8,'Ситуация',10,x,20,y+5.1,40,.54);
    geo.push(0,'TEXT',8,'Ситуация',10,1851,20,y-3.57,40,.45,1,'Проезд №'+(v/30+1));
  }
  S.demo=true;S.exampleSheetGeo=I.readGeo([0,'SECTION',2,'ENTITIES',...geo,0,'ENDSEC',0,'EOF'].join('\n'));
  S.raw=raw;S.file='Примеры камер и канала';S.parsed=I.parsePoints(raw);S.set.splitRoutes=true;S.set.fullRouteSheets=true;
  Object.assign(S.obj,{org:'Учебная группа геодезии',object:'Инженерные сети. Примеры обмеров сооружений',author:'Геодезист (пример)',ks:'УЧ-02',projNo:'ИС-02-У',contract:'учебный',device:'TS15',sheetDate:'27.12.2026'});
  S.set.roomScales={h:'200',v:'100'};S.proj.rooms={};S.proj.ducts={};S.proj.sheetPoints={};
  const data=I.fullRoutes(S,I.splitRoutes(S));
  for(const s of data.sheets){
    const net=s.l.net,heat=net==='tep',water=net==='vod',sewer=net==='kan';
    if(heat)S.routeId=s.l.id;
    const d=s.spans[0],roofs={};
    const diameter=water?200:sewer?300:500;
    for(const [i,r] of s.rows.entries()){
      const z=round(r.ground-(heat?.85:water?1.71:2.1));
      if(!r.node){
        S.proj.sheetPoints[r.key]={role:water||heat?'top':'invert',z};
        if(heat)roofs[r.key]=z;
        continue;
      }
      const n=r.node,j=i?2:1,depth=heat?3.2:water?2.45:2.4;
      const shape=heat||water?'rect':!sewer&&i?'poly':'circle';
      const f=S.proj.rooms[n.key]={name:({tep:'ТК-',vod:'ВК-',vst:'ДК-',kan:'К-'})[net]+j,shape,
        type:shape==='circle'?'Смотровой колодец':heat?'Тепловая камера':water?'Водопроводная камера':'Дождевая камера',
        material:'Железобетон',hatch:.7,roof:round(n.rim-.35),slab:round(n.rim-.55),floor:round(n.rim-depth),confirmed:true,ports:{}};
      if(shape==='poly'){
        f.outer='-1.8 -1.35; 0.9 -1.35; 1.8 -0.5; 1.8 0.5; 0.9 1.35; -1.8 1.35';
        f.inner='-1.6 -1.15; 0.82 -1.15; 1.6 -0.42; 1.6 0.42; 0.82 1.15; -1.6 1.15';
      }else if(shape==='circle')Object.assign(f,{L:1.74,l:1.5,angle:45});
      else{
        const L=heat?4:3,W=heat?3.2:!i?3:2.4;
        Object.assign(f,{L,W,l:L-.4,w:W-.4,ex:i?-.25:0});
      }
      const p=n.ports[0];
      if(heat){
        const roof=roofs[r.key]=round(z+(i?.0135:-.012));
        f.ports[p.key]={mode:'duct',mat:'Железобетон',span:1.8,top:round(roof-.18),low:round(roof-1.38)};
      }else{
        const low=round(z+(water?-.2:-.02));
        f.ports[p.key]={mode:water?'top':'invert',mat:water?'ПЭ':'Железобетон',count:1,diam:diameter,top:round(low+diameter/1000),
          low,invert:water?'':z,flow:water?'':i?'in':'out'};
      }
    }
    if(heat)S.proj.ducts[d.key]={enabled:true,confirmed:true,origin:s.rows[0].key,type:'Непроходной канал · железобетон',
      roofs,W:2.2,w:1.8,h:1.2,top:.18,base:.2,pipes:'Т1 219 60 0,48 0,55\nТ2 219 60 1,32 0,55'};
  }
};

// Пример для проверки нескольких горловин, арматуры и переходов канала.
// Номера, координаты, размеры и высоты условные.
window.ICH.complexDemo=function(S){
  const I=window.ICH;
  I.utilityDemo(S);
  S.raw=S.raw.slice(0,12);S.parsed=I.parsePoints(S.raw);
  S.file='Люки, арматура и каналы';S.set.roomDetails=true;
  Object.assign(S.obj,{object:'Теплосеть и водопровод. Обмеры камер и переходы канала',projNo:'ИС-03-У',ks:'УЧ-03'});
  const data=I.fullRoutes(S,I.splitRoutes(S)),[a,b,c,e]=data.nodes,d=data.ducts[0],r=d.rows;
  const hatch=(name,u,v,rim,diam=.7)=>({name,u,v,diam,rim,ground:rim});
  const valve=(name,kind,pipe,dn,u,v,z,top,angle,length,mark)=>({name,kind,pipe,dn,u,v,z,top,angle,length,mark});
  a.cfg.lidName='Вход';
  a.cfg.lids=[hatch('Монтажный',1.08,0,131.808,.8),hatch('Обслуживание',-.96,.77,131.835)];
  a.cfg.devices=[valve('ЗД-01','gate','Т1',200,.46,.55,130.128,130.84,0,.4,'Ручная'),
    valve('ЗТ-02','disc','Т2',200,.64,-.63,130.128,130.65,0,.28,'Редукторная')];
  b.cfg.lids=[hatch('Западный',-1.28,0,131.65)];
  b.cfg.devices=[valve('КШ-03','ball','Т1',200,-.57,.42,129.973,130.51,0,.36,'Рычаг'),
    valve('ЗД-04','gate','Т2',200,.72,-.42,129.973,130.72,0,.4,'Ручная')];
  c.cfg.lids=[hatch('Северный',.48,.69,132.13,.65)];
  c.cfg.devices=[valve('КО-01','check','В1',200,-.79,0,130.31,null,0,.32,'Обратный'),
    valve('ЗД-02','gate','В1',200,.79,0,130.31,131.11,0,.4,'Ручная')];
  e.cfg.devices=[valve('КП-03','plug','В1',200,-.89,0,130.13,130.5,0,.3,'Рычаг')];
  const base={W:2.56,w:'',h:1.2,top:.18,base:.2,cells:'1,10 0,16 0,90',pipes:'Т1 219 60 0,53 0,55 1\nТ2 219 60 0,45 0,55 2'};
  const single={W:d.cfg.W,w:d.cfg.w,h:d.cfg.h,top:d.cfg.top,base:d.cfg.base,pipes:d.cfg.pipes,cells:''};
  Object.assign(d.cfg,base,{sections:{
    [r[3].key]:{...base,mode:'linear',W:2.9,h:1.45,cells:'1,32 0,16 1,02',pipes:'Т1 219 60 0,66 0,80 1\nТ2 219 60 0,51 0,80 2'},
    [r[4].key]:{...single,mode:'step'}
  }});
  Object.assign(a.cfg.ports[a.ports[0].key],{span:2.16,divider:'wall'});
  S.proj.rooms=Object.fromEntries(data.nodes.map(n=>[n.key,n.cfg]));
  S.routeId=d.sheet;
};
