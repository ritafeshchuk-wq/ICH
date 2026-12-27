/* Рабочие схемы линий. Локальный номер принадлежит строке линии,
   а не точке съёмки. Один узел может входить в несколько каталогов. */
(function(){
'use strict';
const I=window.ICH, fmt=I.fnum;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const sourceNumber=p=>p.n0??p.n;
const sourceLabel=p=>'В'+(1+(p.ses??0))+' / '+sourceNumber(p);
const linkLabel=t=>t?'Л'+t.id+' · т. '+t.no:'';
const title=l=>'Л'+l.id+' · '+l.role;
const pole=p=>p.code==='65';
const keyFor=(p,S)=>JSON.stringify([S.job?.surveys[p.s||0]?.id??p.s??0,
  p.visit,sourceNumber(p),p.x,p.y,p.code]);

// Общие коды определяются по соседям всей цепочки. Не связываем разные
// сети из-за одинаковых XY или пересечения линий на плане.
function networks(S,warn,data){
  const pts=S.parsed?.pts||[], {edges,invalid}=I.surveyLinks(pts);
  const {groups,uncertain}=data, ids=new Map(), flex=new Set();
  const original=new Map(pts.map(p=>[p.n,p])), neighbors=new Map(), fixed=new Set(), visits=new Map(), counts=new Map();
  for(const [i,s] of (S.parsed?.sessions||[]).entries()){
    const n=counts.get(s.s)||0; visits.set(i,n);counts.set(s.s,n+1);
  }
  for(const g of groups)for(const p of g.pts){
    let id=g.id;
    if(g.cfg.type && id===g.cfg.type)fixed.add(p);
    else {
      const owner=I.NETS.find(n=>n.well===p.code||n.chamber===p.code);
      if(owner)id=owner.id;
      if(['4028','65','47','99','net:well','net:chamber','net:cover'].includes(p.code)||
        (uncertain.has(p)&&p.code==='491'&&!/(^|_)(но|эс|no|es)(_|\.|$)/i.test(p.txt)))flex.add(p);
    }
    ids.set(p,id);neighbors.set(p,[]);
  }
  for(const [a,b] of edges)if(ids.has(a)&&ids.has(b)){
    neighbors.get(a).push(b);neighbors.get(b).push(a);
  }
  // Учитываем и ручную привязку отдельно снятого футляра к НО.
  if(S.proj?.links?.add?.length){
    const byCoord=new Map();
    for(const p of ids.keys())if(ids.get(p)==='no'||ids.get(p)==='pipe'){
      const k=p.x.toFixed(3)+','+p.y.toFixed(3);
      byCoord.set(k,byCoord.has(k)?null:p);
    }
    for(const [x,y] of S.proj.links.add){
      const a=byCoord.get(x),b=byCoord.get(y);
      if(a&&b){neighbors.get(a).push(b);neighbors.get(b).push(a);}
    }
  }
  const seen=new Set();
  for(const p of flex)if(!seen.has(p)){
    const chain=[p], adjacent=new Set();seen.add(p);
    for(const a of chain)for(const b of neighbors.get(a)){
      if(!flex.has(b)){if(ids.get(b))adjacent.add(ids.get(b));continue;}
      if(!seen.has(b)){chain.push(b);seen.add(b);}
    }
    if(adjacent.size===1){
      for(const q of chain)ids.set(q,[...adjacent][0]);
    }else if(adjacent.size>1)warn.push('У т. '+p.n+' несколько видов сетей. Проверьте принадлежность в «Авточекере».');
    else if(chain.some(q=>q.code==='65'))for(const q of chain)if(q.code==='4028')ids.set(q,'no');
  }
  if(uncertain.size)warn.push('Коды 491 и 65 рядом с КК. Проверьте принадлежность ответвлений и опор.');
  for(const {p,r} of invalid)if(ids.has(p))warn.push('Т. '+p.n+' — связь «..'+r+'» пропущена. Проверьте выезд и номера.');
  const result=new Map(), unknown=[];
  for(const p of pts){
    if(!ids.has(p))continue;
    const id=ids.get(p);
    if(!id){unknown.push(p.n);continue;}
    if(!neighbors.get(p).length&&!fixed.has(p)&&['99','47','46','44','45','49'].includes(p.code))continue;
    if(!result.has(id))result.set(id,{id,pts:[],pairs:[]});
    result.get(id).pts.push({...p,visit:visits.get(p.ses)||0});
  }
  if(unknown.length)warn.push('Не определена сеть у '+unknown.length+' т. ('+unknown.slice(0,10).join(', ')+'). Уточните коды или задайте вид участка в «Авточекере».');
  for(const [a,b] of edges){
    const id=ids.get(a);
    if(!id||!ids.get(b))continue;
    if(id===ids.get(b))result.get(id).pairs.push([a,b]);
    else warn.push('Разные сети у т. '+a.n+' и '+b.n+'. Связь между ними пропущена.');
  }
  // По принятой для ТК схеме концы пролётов могут не иметь явной связи
  // с центром обечайки. Только один подходящий колодец в том же выезде.
  for(const g of result.values())if(['tk','kk'].includes(g.id)){
    const net=I.NETS.find(n=>n.id===g.id), wells=g.pts.filter(p=>p.code===net.well);
    const joined=new Set();
    for(const p of g.pts){
      if(p.code!==net.pipe&&p.code!==net.cas)continue;
      const near=neighbors.get(original.get(p.n))||[];
      if(near.length!==1||ids.get(near[0])!==g.id||near[0].code===net.well)continue;
      const candidates=wells.filter(w=>w.ses===p.ses&&dist(w,p)<2);
      if(candidates.length>1){warn.push('У т. '+p.n+' несколько колодцев ближе 2 м. Задайте связь явно.');continue;}
      if(candidates.length){
        const w=candidates[0];g.pairs.push([w,p]);joined.add(w.n);
      }
    }
    if(joined.size)warn.push('По расстоянию менее 2 м добавлены связи с центрами колодцев ('+[...joined].join(', ')+'). Сверьте эти вводы с планом.');
  }
  return result;
}

// Строим остов в порядке исходных связей. Замыкающие отрезки остаются
// отдельными линиями с указанием обеих привязок.
function components(graph){
  const parent=new Map(), adj=new Map(), extra=[];
  for(const p of graph.P){parent.set(p,p);adj.set(p,[]);p.sources=[];}
  for(const pair of graph.sourcePairs)pair.point.sources.push(pair.source);
  function root(p){
    while(parent.get(p)!==p){parent.set(p,parent.get(parent.get(p)));p=parent.get(p);}
    return p;
  }
  for(const {a,b} of graph.edges){
    const x=root(a),y=root(b);
    if(x===y){extra.push([a,b]);continue;}
    parent.set(y,x);adj.get(a).push(b);adj.get(b).push(a);
  }
  const groups=new Map(), singles=[];
  for(const p of graph.P){
    if(!adj.get(p).length){singles.push(p);continue;}
    const r=root(p);
    if(!groups.has(r))groups.set(r,{pts:[],adj,extra:[]});
    groups.get(r).pts.push(p);
  }
  for(const [a,b] of extra)groups.get(root(a)).extra.push([a,b]);
  return {groups:[...groups.values()],singles};
}

function splitTree(model,c,S){
  const {pts,adj,extra,id}=c, {lines,warn}=model;
  const leaves=pts.filter(p=>adj.get(p).length===1), plain=leaves.filter(p=>!pole(p));
  // Два прохода по дереву дают самый длинный путь по длине в плане.
  // При наличии двух обычных концов отвод на опору остаётся веткой.
  function walk(start,allowed){
    const prev=new Map([[start,null]]), d=new Map([[start,0]]), queue=[start];
    let far=start;
    for(const a of queue){
      for(const b of adj.get(a))if(!prev.has(b)){
        prev.set(b,a);d.set(b,d.get(a)+dist(a,b));queue.push(b);
        if(allowed.has(b)&&(d.get(b)>d.get(far)||d.get(b)===d.get(far)&&b.n<far.n))far=b;
      }
    }
    return {far,prev,queue};
  }
  const ends=new Set(plain.length>=2?plain:leaves);
  let a=plain.length===1?plain[0]:walk(pts[0],ends).far;
  let b=walk(a,ends).far;
  if(a.n>b.n)[a,b]=[b,a];
  c.ends=leaves;
  const byKey=new Map(leaves.map(p=>[keyFor(p,S),p]));
  const choices=(Array.isArray(S.proj?.trunks)?S.proj.trunks:[]).filter(x=>x?.id===id&&(byKey.has(x.a)||byKey.has(x.b)));
  if(choices.length){
    const x=choices[0];
    if(choices.length===1&&byKey.has(x.a)&&byKey.has(x.b)&&x.a!==x.b){
      a=byKey.get(x.a);b=byKey.get(x.b);c.manual=true;
    }else warn.push('Участок у т. '+pts[0].n+' изменился. Магистраль выбрана заново, проверьте концы.');
  }
  c.from=a;c.to=b;
  const {queue,prev}=walk(a,ends), trunk=[];
  for(let p=b;p;p=prev.get(p))trunk.push(p);
  trunk.reverse();
  // Для каждой оставшейся развилки вычисляем самое длинное продолжение.
  // Без рекурсии, чтобы длинная съёмка не переполнила стек.
  const next=new Map(), max=new Map(), toPole=new Map();
  for(let i=queue.length-1;i>=0;i--){
    const p=queue[i];max.set(p,0);toPole.set(p,pole(p));
    for(const q of adj.get(p))if(prev.get(q)===p){
      const d=max.get(q)+dist(p,q);
      const same=toPole.get(p)===toPole.get(q);
      if(!next.has(p)||(!same&&!toPole.get(q))||(same&&(d>max.get(p)||d===max.get(p)&&q.n<next.get(p).n))){
        next.set(p,q);max.set(p,d);toPole.set(p,toPole.get(q));
      }
    }
  }
  const owner=new Map(), pending=[];
  function append(path,role,from,to){
    let len=0;
    const line={id:lines.length+1,net:id,network:c.network,role,from,to,component:c.index};
    line.rows=path.map((p,i)=>{
      if(i)len+=dist(path[i-1],p);
      if(!owner.has(p))owner.set(p,{id:line.id,no:i+1});
      return {p,no:i+1,st:len};
    });
    line.length=len;lines.push(line);
    if(!to)for(let i=from?1:0;i<path.length;i++){
      const p=path[i];
      for(const q of adj.get(p))if(q!==path[i+1]&&prev.get(q)===p)pending.push([p,q]);
    }
    return line;
  }
  c.main=append(trunk,'Магистраль');
  for(const [p,q] of pending){
    const path=[p];
    for(let v=q;v;v=next.get(v))path.push(v);
    append(path,pole(path.at(-1))?'К опоре':'Ответвление',owner.get(p));
  }
  if(extra.length)warn.push('Л'+c.main.id+' — замкнутый контур. Проверьте порядок обхода и замыкающие линии ('+extra.length+').');
  for(const [p,q] of extra)append([p,q],'Замыкание',owner.get(p),owner.get(q));
}

function splitRoutes(S,data=I.surveySections(S)){
  const warn=[], lines=[], parts=[], model={warn,lines,parts,edgeCount:0,length:0,joined:0,duplicates:0,isolated:[]};
  const nets=networks(S,warn,data);
  if(S.job?.surveys?.some(s=>s.on===false))warn.push('В разбивку включены только отмеченные выезды.');
  if(S.parsed?.pts.some(p=>p.autoLink))warn.push('Есть связи по порядку номеров. Проверьте места присоединения ветвей.');
  if(S.parsed?.skipped?.length)warn.push('При чтении пропущено точек — '+S.parsed.skipped.length+'. Проверьте «Коды и связи».');
  for(const {id,pts,pairs} of nets.values()){
    const net=I.NETS.find(n=>n.id===id)||{id,pipe:'4028'};
    const network=I.checkTypes[id].title;
    const opt={join:(S.set?.join??10)/100};
    if(id==='no'){opt.add=S.proj?.links?.add;opt.cut=S.proj?.links?.cut;}
    const graph=I.networkGraph(pts,net,opt,pairs);
    const {groups,singles}=components(graph);
    model.joined+=graph.joined;model.duplicates+=graph.duplicates;
    model.edgeCount+=graph.edges.length;
    for(const e of graph.edges)model.length+=e.len;
    for(const msg of graph.warn)warn.push(network+'. '+msg);
    if(groups.length>1)warn.push(network+' — раздельных участков '+groups.length+'. У каждого своя магистраль. Проверьте стыки.');
    if(singles.length){
      for(const p of singles)model.isolated.push(p);
      warn.push(network+'. Без связей остались '+singles.length+' т. ('+singles.slice(0,10).map(p=>p.n).join(', ')+'). В линии они не включены.');
    }
    for(const g of groups){
      const c={...g,index:parts.length,id,network};
      parts.push(c);splitTree(model,c,S);
    }
  }
  let n=0,len=0;
  for(const l of lines){
    n+=l.rows.length-1;len+=l.length;
    for(const [t,i] of [[l.from,0],[l.to,l.rows.length-1]]){
      if(t&&lines[t.id-1]?.rows[t.no-1]?.p!==l.rows[i].p)throw Error('Проверьте узел присоединения Л'+l.id+'.');
    }
  }
  if(n!==model.edgeCount||Math.abs(len-model.length)>1e-6*Math.max(1,len))throw Error('Разбивка не совпадает с исходными связями. Проверьте сеть.');
  return model;
}
function chooseTrunk(S,c,a,b){
  const keys=new Set(c.pts.map(p=>keyFor(p,S)));
  const list=Array.isArray(S.proj.trunks)?S.proj.trunks:[];
  S.proj.trunks=list.filter(x=>x?.id!==c.id||(!keys.has(x.a)&&!keys.has(x.b)));
  if(a&&b&&a!==b)S.proj.trunks.push({id:c.id,a:keyFor(a,S),b:keyFor(b,S)});
}

const color=l=>!l.from?5:l.to?1:l.role==='К опоре'?6:3;
const layer=l=>'ИЧ_'+l.net.toUpperCase()+'_Л'+l.id+'_'+l.role.replace(/ /g,'_');
const attachment=l=>l.from?'Т. 1 от '+linkLabel(l.from)+(l.to?' до '+linkLabel(l.to):''):'Начало хода';
function routeBook(m,name){
  const {sheet,finish}=I.reportWorkbook(32);
  const clean=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').slice(0,32000);
  name=clean(name).slice(0,200);
  sheet('Линии',name+' · разбивка по линиям',m.parts.length+' магистр. · '+m.lines.length+' линий · '+fmt(m.length,3)+' м в плане · '+m.edgeCount+' отрезков',
    'Рабочая схема. Номера внутри линий начинаются с 1. У общего узла совпадают координаты. '+(m.warn.length?'См. лист «Проверить».':'Сверьте выбор магистрали с РД.'),
    [11,34,19,21,21,11,15,34],['Линия','Сеть','Вид','От линии','К линии','Точек','Длина, м','Слой DXF'],
    m.lines.map(l=>['Л'+l.id,l.network,l.role,linkLabel(l.from),linkLabel(l.to),l.rows.length,l.length,layer(l)]),[6]);
  for(const l of m.lines){
    sheet('Л'+l.id,title(l)+' · '+l.network,attachment(l)+' · '+fmt(l.length,3)+' м · '+name,
      'H по съёмке. В столбцах B–E номер из прибора и X, Y, H. В графе «Источники» выезд и номер каждой совмещённой точки.',
      [9,11,15,15,12,14,10,19,26,27],['№ на линии','№ прибора','X (север), м','Y (восток), м','H, м','От начала, м','Выезд','Код','Источники','Файл'],
      l.rows.map(({p,no,st})=>[no,sourceNumber(p),p.y,p.x,p.H,st,(p.ses??0)+1,clean(p.txt),clean(p.sources.map(sourceLabel).join(', ')),clean(p.sname)]),[2,3,4,5]);
  }
  if(m.warn.length)sheet('Проверить','Перед использованием схемы','Проверьте связи и принадлежность точек.','Обычный режим и исходные номера доступны в проекте.',[10,120],['№','Замечание'],m.warn.map((w,i)=>[i+1,w]),[]);
  return finish();
}

// Раскладываем подписи вокруг узла, включая несколько локальных номеров.
// Ближайшие подписи и точки храним в сетке, чтобы не обходить весь чертёж.
function annotate(D,items,h,bounds){
  const cells=new Map(),size=h*6;
  function boxes(box,put){
    const [x0,y0,x1,y1]=box;
    for(let i=Math.floor(x0/size);i<=Math.floor(x1/size);i++)for(let j=Math.floor(y0/size);j<=Math.floor(y1/size);j++){
      const key=i+','+j;
      if(put){if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box);}
      else if(cells.get(key)?.some(([a,b,c,d])=>a<x1&&c>x0&&b<y1&&d>y0))return true;
    }
    return false;
  }
  for(const {x,y} of items)boxes([x-h*.42,y-h*.42,x+h*.42,y+h*.42],true);
  // Подпись не должна лежать на вертикальном или наклонном отрезке.
  for(let i=1;i<items.length;i++){
    const a=items[i-1],b=items[i];
    if(a.l!==b.l)continue;
    const steps=Math.min(512,Math.ceil(dist(a,b)/(.6*h)));
    for(let j=1;j<steps;j++){
      const x=a.x+(b.x-a.x)*j/steps,y=a.y+(b.y-a.y)*j/steps;
      boxes([x-.12*h,y-.12*h,x+.12*h,y+.12*h],true);
    }
  }
  for(const {x,y,s,l,c} of items){
    const w=h*(s.length*.46+.18), b=h*.84;
    let X=x+w+h*.6,Y=y+b+h*.5,ok=false;
    for(let ring=0;ring<=5&&!ok;ring++){
      for(const [u,v] of [[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0]]){
        const a=x+u*(w+h*(.6+ring)),d=y+v*(b+h*(.6+ring*1.72));
        if(bounds&&(a-w<bounds[0]||a+w>bounds[2]||d-b<bounds[1]||d+b>bounds[3]))continue;
        if(!boxes([a-w,d-b,a+w,d+b])){X=a;Y=d;ok=true;break;}
      }
    }
    if(!ok&&bounds){X=Math.min(bounds[2]-w,Math.max(bounds[0]+w,X));Y=Math.min(bounds[3]-b,Math.max(bounds[1]+b,Y));}
    boxes([X-w,Y-b,X+w,Y+b],true);
    if(Math.hypot(X-x,Y-y)>w+2*h)D.line(l,x,y,X,Y+Math.sign(y-Y)*b,8);
    D.text(l,s,X,Y,h,0,1,c);
  }
}

function routeDrawing(lines,D=new I.Dwg()){
  const start=D.e.length,items=[],points=new Set();
  for(const l of lines){
    const path=l.rows.map(r=>[r.p.x,r.p.y]);
    D.poly(layer(l),path,color(l));
    for(const {p} of l.rows)points.add(p);
  }
  if(!lines.length)return D;
  D.mark('plan',start);
  const [a,b,c,d]=D.box.plan;
  const h=Math.min(1.3,Math.max(.16,Math.max(c-a,d-b)/58));
  for(const l of lines){
    const name=layer(l),col=color(l);
    for(const {p,no} of l.rows){
      D.circle(name,p.x,p.y,h*(pole(p)?.46:.27),col);
      const s=(lines.length>1?'Л'+l.id+'.':'')+no;
      items.push({x:p.x,y:p.y,s,l:name,c:col});
    }
  }
  annotate(D,items,h);
  D.mark('plan',start);D.mark('all',0);
  D.auditPoints=[...points];
  return D;
}

// Рабочие страницы A4. Продолжение длинной линии показывает последний узел
// предыдущего листа с тем же номером. Масштаб подбирается для каждого окна.
function routePdf(lines,name){
  const pages=[], limit=18;
  const clean=Array.from(name).map(s=>I.pdfFont.map[s.codePointAt(0)]?s:' ').join('').slice(0,55);
  for(const l of lines){
    const count=Math.ceil((l.rows.length-1)/(limit-1));
    for(let page=0;page<count;page++){
      const D=new I.Dwg(), L='Схема', col=color(l), offset=page*(limit-1);
      const rows=l.rows.slice(offset,offset+limit);
      const text=(s,x,y,h=1.35,c=7,al=0)=>D.text(L,s,x,y,h,0,al,c);
      const rule=(x,y,x1,y1,c=8)=>D.line(L,x,y,x1,y1,c);
      text(title(l),5,98,2.7,col);text(clean,143,98,1.5,7,2);
      text(l.network+'   /   '+attachment(l),5,92.6,1.6);
      text(fmt(l.length,3)+' м   /   '+l.rows.length+' т.',143,92.6,1.55,col,2);
      rule(5,89,143,89,col);
      text('План · т. '+rows[0].no+'–'+rows.at(-1).no,5,85,1.45,col);
      text('С ↑',62,85,1.45,7,2);
      const columns=[69,80,95,111.5,125.5,137.5];
      ['№','Выезд / №','X, м','Y, м','H, м','S, м'].forEach((s,i)=>text(s,columns[i],85,1.28,col,1));
      rule(65,82.6,143,82.6);
      const xs=rows.map(r=>r.p.x),ys=rows.map(r=>r.p.y);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const k=Math.min(49/(x1-x0||.00001),56/(y1-y0||.00001));
      const items=rows.map(({p,no,st},i)=>{
        const y=80-3.54*i;
        [no,(p.ses+1)+' / '+sourceNumber(p),fmt(p.y,3),fmt(p.x,3),fmt(p.H,3),fmt(st,3)].forEach((s,j)=>text(s,columns[j],y,1.23,j===0?col:7,1));
        if(i%2)rule(65,y-1.6,143,y-1.6);
        return {x:33.5+(p.x-(x0+x1)/2)*k,y:48.6+(p.y-(y0+y1)/2)*k,s:String(no),l:L,c:col};
      });
      D.poly(I.NO_LAYERS.cab,items.map(q=>[q.x,q.y]),col);
      for(const {x,y} of items)D.circle(L,x,y,.43,col);
      annotate(D,items,1.32,[5,15,62,82]);
      rule(5,15,143,15,col);
      text('X — север, Y — восток. H по съёмке. S от точки 1 по плану.',5,11,1.3);
      text('Л'+l.id+'   /   лист '+(page+1)+' из '+count,143,11,1.4,col,2);
      text('Рабочая схема без масштаба. Проверьте связи по проекту перед оформлением ИЧ.',5,6.6,1.25,7);
      pages.push({D,lay:{W:297,H:210,X0:0,Y0:0}});
    }
  }
  return I.pdfNO(pages);
}
Object.assign(I,{routeKey:keyFor,routeAnnotate:annotate,splitRoutes,chooseTrunk,routeBook,routePdf,routeDrawing,routeTitle:title,routeLink:linkLabel,routeSource:sourceLabel,routeLayer:layer});
})();
