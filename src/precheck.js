/* Локальная предпроверка Сводного плана. Группы и идентификаторы внутренние.
   Источники и пределы проверки перечислены в PRECHECK_SOURCES и README. */
(function(){
'use strict';
const I=window.ICH, fmt=(n,d=3)=>I.fnum(n,d);
const PRECHECK_SOURCES=[
  ['Сводный план Москвы, п. 1.3','https://base.garant.ru/414839865/62ca3c9a93aac147338fa0b3dccb5683/'],
  ['Регламент с 19.01.2027','https://base.garant.ru/414839865/a496d02287c1e8a2f8df9041972293a4/'],
  ['СП 126, раздел 10 и В.1','https://meganorm.ru/mega_doc/norm_update_26042025/akt_forma/0/sp_126_13330_2017_svod_pravil_geodezicheskie_raboty_v.html'],
  ['ГОСТ Р 51872-2024, приложения Г и Д','https://gostguru.com/documents/gost-r-51872-2024'],
  ['ГОСТ 21.705-2016, раздел 9 и приложения Г, Д. Рабочие чертежи теплосетей','https://helpeng.ru/public/normdoc/spds/gost_21.705-2016.pdf'],
  ['ГОСТ Р 51872-2024, раздел 6','https://base.garant.ru/411010194/'],
  ['СП 341, приложение К','https://meganorm.ru/mega_doc/norm_update_01092026/akt_forma/0/sp_341_1325800_2017_svod_pravil_podzemnye_inzhenernye.html']
];
const TYPES={};
function type(group,id,title,fields,manual,alias=''){
  TYPES[id]={group,id,title,fields:fields.split(' '),manual};
  // Символьные назначения можно использовать в «Моих кодах». Это не коды МГГТ.
  if(alias){
    const code='net:'+id,[main,...other]=alias.split(',');
    I.codeTypes[code]=title+' · предпроверка';
    I.FIELD_CODES.push([main,other.join(',')||main,title,code]);
    I.NETS.push({id,name:title,pipe:code,own:[code],kind:null});
  }
}
type(1,'vod','Водопровод и водоводы','purpose mat outer','Гидранты, врезки, арматура, упоры, заглушки и отключаемые участки.');
type(2,'vst','Водосток и ливневая сеть','flow mat','Решётки, дождеприёмники, лотки на входах и выходах, оголовки выпусков.');
type(3,'drain','Дренаж','purpose flow mat outer','Тип дрены, сечения, лотки и выпуск. Для открытого дренажа проверьте сечение по РД.','дренаж,дрена,dren');
type(4,'kan','Канализация','purpose flow mat','Назначение, колодцы и перепады. Для напорных участков проверьте упоры и арматуру.');
type(5,'tep','Теплосеть','mat outer count channel','Компенсаторы, опоры, стыки, дренаж. Сверьте каждую трубу, отметки канала и камер.');
type(6,'gaz','Газопровод','mat outer pressure','Врезки, коверы, арматура, контрольные трубки, стыки и выходы на стены.');
type(7,'air','Воздухопровод','purpose mat outer','Арматура, опоры и узлы врезки по проекту.','воздухопровод,воздпровод');
type(8,'no','Наружное освещение и ЭС','purpose cable voltage cables','Повороты, опоры и их номера, футляры, выходы, муфты и запас кабеля.');
type(8,'kl','Силовая кабельная линия','cable voltage cables','Стенки колодцев, муфты, вводы, футляры и выходы на опоры и стены.');
type(8,'fiber','Связь и ВОЛС','owner cable cables','Принадлежность, вводы, муфты, запас и канал для каждого кабеля.','волс,связь,оптоволокно');
type(8,'signal','Управление и сигнализация','purpose cable cables','Опоры, шкафы и точки подключения, светофорные и сигнальные цепи.','сигнализация,светофор,управление');
type(9,'kk','Блочная и кабельная канализация','count mat outer section high low','Положение, занятость каналов, отметки кабелей у стенок колодцев и состав блока.');
type(9,'tk','Телефонная канализация','count mat outer','Число отверстий по пролётам, развёртки, обечайки и дно, горловины и выходы к шкафам.');
type(10,'tunnel','Тоннель','purpose section high low','Плановое положение, сечения, конструкция тоннеля и каждая сеть внутри него.','тоннель,туннель');
type(11,'pipe','Труба или футляр','purpose mat outer count','Концы футляра, повороты и материал. Уточните назначение основной сети и метод перехода.');
type(12,'collector','Подземный коллектор','purpose section high low','Изменения сечения, повороты, камеры и люки, перечень сетей внутри коллектора.','коллектор,кабельныйколлектор');
type(13,'special','Специальные трубопроводы','purpose mat section','Сверьте с РД сечение или диаметр, узлы, опоры и особенности транспортируемой среды.','спецтрубопровод,продуктопровод,илопровод,золопровод,волновод,шлакопровод,шламопровод');
type(14,'well','Колодец','purpose section high low','Центры люка и колодца, обечайка, горловина, дно и отметки каждого ввода.','колодецсети,колодецобщ');
type(15,'chamber','Камера','purpose section high low','Углы, границы камеры, люки, арматура, отметки вводов и выходов.','камерасети,камера');
type(16,'cover','Ковер','purpose device','Привяжите ковер к конкретной арматуре и трассе. Сверьте положение.','ковер,ковёр');
type(17,'protection','Защита от электрокоррозии','purpose device','Контакты, перемычки, кабели, станции защиты и контур анодного заземления.','эхз,электрозащита');
type(18,'foundation','Подземная часть сооружения','purpose section high low','Контур относительно наземной части, привязки к осям и характерные отметки по схеме.','подземнаячасть,фундаментздания');
type(19,'power','Наземная ЛЭП свыше 35 кВ','voltage support height','Привязки опор, высоты, материал, пролёты и напряжение.','лэп,влэп');
// Для сетей из основного справочника ИЧ используем уже известные коды трасс.
for(const [id,k,aliases] of [['vod','водопровод','водовод'],['kan','канализация','канализ'],['gaz','газопровод','газ'],['tep','теплосеть','теплопровод'],['vst','водосток','ливнёвка,ливневка'],['kl','силовойкабель','кабельнаялиния']]){
  I.FIELD_CODES.push([k,aliases,TYPES[id].title,I.NETS.find(n=>n.id===id).pipe]);
}
const FIELDS={
  purpose:['Назначение'],mat:['Материал'],outer:['Наружный Ø, мм','positive'],inner:['Внутренний Ø, мм','positive'],
  count:['Труб / отверстий, шт.','integer'],cables:['Кабелей, шт.','integer'],pressure:['Давление газа',['Низкое','Среднее','Высокое']],
  channel:['Тип прокладки',['Бесканальная','Канальная']],channelType:['Тип канала',['Проходной','Полупроходной','Непроходной']],
  walls:['Материал канала'],section:['Размеры или сечение, мм'],high:['Верх, м','number'],low:['Низ / дно, м','number'],
  cable:['Марка кабеля'],voltage:['Напряжение, кВ','positive'],stations:['Направление, номера ТП'],owner:['Владелец'],
  device:['Устройство'],support:['Материал опор'],height:['Высота опоры, м','positive'],
  flow:['Режим',['Самотёк','Напорная']],direction:['Сток относительно связей',['По связям','Против связей']],
  state:['Состояние',['Действующая','Бездействующая','Проектируемая','Демонтирована']],
  method:['Прокладка',['Открытая','ГНБ','Прокол','В канале','В коллекторе','В футляре','Надземная','Другая']],
  bore:['Переход / № скважины'],rod:['Длина штанги, м','positive'],locator:['Локатор и зонд']
};
const number=v=>/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(String(v??'').trim())?Number(String(v).trim().replace(',','.')):NaN;
const has=v=>String(v??'').trim().length>0;
const unique=a=>[...new Set(a)];
const only=a=>a.length===1?a[0]:'';
const structure=id=>['well','chamber','cover','protection','foundation'].includes(id);
function fieldKeys(id,v){
  const t=TYPES[id];
  const keys=['state',...(structure(id)?[]:['method']),...t.fields];
  if(v.flow==='Самотёк' && keys.includes('flow'))keys.push('direction',...(id==='drain'?[]:['inner']));
  if(v.flow==='Напорная' && keys.includes('flow'))keys.push('outer');
  if(id==='tep'&&v.channel==='Канальная')keys.push('channelType','walls','section','high','low');
  if(['no','kl'].includes(id)&&number(v.voltage)>=6)keys.push('stations');
  if(keys.includes('method')&&v.method==='ГНБ')keys.push('bore','rod','locator');
  return unique(keys);
}
function okField(k,x){
  if(!has(x))return false;
  const rule=FIELDS[k][1];
  if(Array.isArray(rule))return rule.includes(x);
  if(!rule)return true;
  const n=number(x);
  return Number.isFinite(n)&&(rule==='number'||n>0)&&(rule!=='integer'||Number.isSafeInteger(n));
}
const isSitu=p=>/^7\d{2,}$/.test(p.code);
const maps=new Map();
for(const n of I.NETS)if(n.id!=='gnb')for(const c of n.own)maps.set(c,n.id);
function kind(p,kk){
  if(kk.has(p))return 'kk';
  if(p.code==='4028')return 'pipe';
  if(p.code==='47')return 'tk';
  if(p.code==='99'||I.NETS.some(n=>n.well===p.code))return 'well';
  if(I.NETS.some(n=>n.chamber===p.code))return 'chamber';
  return maps.get(p.code)||'';
}
// Группировка по фактическим связям. Одиночные точки одного вида показываем
// общим списком внутри выезда, без создания рёбер между соседними номерами.
function sections(S){
  const pts=S.parsed?.pts||[], {edges,invalid}=I.surveyLinks(pts),{kk,uncertain}=I.cableGroups(pts);
  const links=new Map(), types=new Map();
  for(const p of pts)if(!isSitu(p)){
    links.set(p,[]);types.set(p,kind(p,kk));
  }
  const cross=[];
  for(const [a,b] of edges){
    if(!links.has(a)||!links.has(b))continue;
    if(types.get(a)!==types.get(b)){cross.push([a,b]);continue;}
    links.get(a).push(b);links.get(b).push(a);
  }
  const seen=new Set(), groups=[], singles=new Map(), owner=new Map();
  for(const [p,nn] of links){
    if(seen.has(p))continue;
    const id=types.get(p),tag=JSON.stringify([p.ses,structure(id)?p.code:id||p.code]);
    let g=!nn.length&&singles.get(tag);
    if(!g){
      g={id,pts:[],edges:[]};groups.push(g);
      if(!nn.length)singles.set(tag,g);
    }
    const queue=[p];seen.add(p);
    for(const a of queue){
      g.pts.push(a);owner.set(a,g);
      for(const b of links.get(a))if(!seen.has(b)){seen.add(b);queue.push(b);}
    }
  }
  for(const [a,b] of edges)if(owner.has(a)&&owner.get(a)===owner.get(b))owner.get(a).edges.push([a,b]);
  const files=S.job?.surveys||[], options=S.proj?.audit?.sections||{};
  const runs=new Map();
  const offsets=(S.parsed?.sessions||[]).map(s=>{
    const seq=runs.get(s.s)||0;runs.set(s.s,seq+1);return seq;
  });
  for(const g of groups){
    g.pts.sort((a,b)=>a.n-b.n);
    const p=g.pts[0];
    const session=offsets[p.ses]||0;
    // Номера на листе могут сдвигаться при выключении предыдущей съёмки.
    g.key=JSON.stringify([files[p.s||0]?.id??p.s??0,session,g.pts.map(q=>[q.n0,q.txt,q.x,q.y,q.H,q.code,q.heightRole,q.link?.replace(/\d+/g,r=>+r-(q.n-q.n0))])]);
    g.cfg=options[g.key]||{};
    g.detected=g.id;
    if(Object.hasOwn(TYPES,g.cfg.type))g.id=g.cfg.type;
    g.label='Выезд '+(p.ses+1)+' · т. '+p.n+(g.pts.length>1?'…'+g.pts.at(-1).n:'');
    g.name=(TYPES[g.id]?.title||'Код '+p.code)+' / '+g.label;
  }
  return {groups,invalid,cross,uncertain};
}

// Каталоги относятся к конкретному участку. Исходный номер точки внутри выезда,
// X (север), Y (восток), H на той же поверхности. Без подбора ближайшей точки.
function catalog(text){
  const values=new Map(),errors=[],dups=new Set();
  for(const [i,row] of String(text||'').split(/\r?\n/).entries()){
    if(!row.trim())continue;
    const cols=/[;\t]/.test(row)?row.split(/[;\t]/).map(s=>s.trim()):row.trim().split(/\s+/);
    if(!values.size && /^(№|номер|n|num)$/i.test(cols[0])&&/^[xх]$/i.test(cols[1]))continue;
    const [n,X,Y,H]=cols.map(number);
    if(cols.length!==4||!/^\d+$/.test(cols[0])||!Number.isSafeInteger(n)||![X,Y,H].every(Number.isFinite)){
      errors.push('Строка '+(i+1)+' — нужны №, X, Y, H.');continue;
    }
    if(values.has(n)||dups.has(n)){
      values.delete(n);dups.add(n);errors.push('Повтор №'+n+'. Пара исключена.');continue;
    }
    values.set(n,{x:Y,y:X,H});
  }
  return {values,errors};
}
function pairLimits(p,q,project,gravity){
  const d=Math.hypot(p.x-q.x,p.y-q.y),dh=Number.isFinite(p.H)&&Number.isFinite(q.H)?q.H-p.H:null;
  const xy=project ? 0.6 : 0.1, z=project ? 0.6 : gravity ? 0.03 : 0.1;
  return {d,dh,xy,z,bad:d>xy+1e-8||dh!=null&&Math.abs(dh)>z+1e-8,missing:dh==null||!Number.isFinite(d)};
}
// Читаем список файлов обычного ZIP. Содержимое не распаковывается и не запускается.
function zipEntries(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  let k=bytes.length-22;
  for(;k>=Math.max(0,bytes.length-65557);k--)if(u32(k)===0x06054b50&&k+22+u16(k+20)===bytes.length)break;
  if(k<Math.max(0,bytes.length-65557)||u16(k+4)||u16(k+6)||u16(k+8)!==u16(k+10))throw Error('Нужен обычный однокомпонентный ZIP.');
  const count=u16(k+10),out=[],dec=new TextDecoder();
  let i=u32(k+16);
  if(count===65535||i+u32(k+12)!==k)throw Error('Повреждён ZIP или используется ZIP64.');
  for(let n=0;n<count;n++){
    if(i+46>k||u32(i)!==0x02014b50)throw Error('Неверный каталог ZIP.');
    const len=u16(i+28),offset=u32(i+42),end=i+46+len+u16(i+30)+u16(i+32);
    if(end>k||offset+30>u32(k+16)||u32(offset)!==0x04034b50||
       offset+30+u16(offset+26)+u16(offset+28)+u32(i+20)>u32(k+16))throw Error('Проверьте структуру ZIP.');
    const name=dec.decode(bytes.subarray(i+46,i+46+len));
    if(!name.endsWith('/'))out.push({name,size:u32(i+24),locked:!!(u16(i+8)&1)});
    i=end;
  }
  if(i!==k)throw Error('Неверный размер каталога ZIP.');
  return out;
}
function checkArchive(pack,add){
  if(!pack)return add('manual','ZIP','Откройте архив для проверки состава. Допустимые форматы ИЧ с 19.01.2027 — PDF, DWG, DGN, IFC, XML (GML).');
  if(pack.error)return add('error','ZIP',pack.error);
  const docs=pack.files.filter(f=>/\.(pdf|dwg|dgn|ifc|xml|gml)$/i.test(f.name)&&f.size&&!f.locked);
  if(!docs.length)add('error','ZIP','Нет непустого доступного ИЧ в разрешённом формате.');
  else add('info','ZIP',pack.name+' · подходящих файлов по расширению — '+docs.length+'. Содержимое, подписи и целостность файлов проверьте отдельно.');
  for(const f of pack.files){
    if(f.locked||!f.size)add('error','ZIP',f.name+' — пустой или зашифрованный файл.');
    if(/\.dxf$/i.test(f.name))add('error','ZIP',f.name+' — рабочий DXF. Подготовьте версию для подачи.');
    else if(/\.(csv|xlsx?)$/i.test(f.name))add('warning','ZIP',f.name+' — проверьте назначение таблицы. Протокол ГНБ передают отдельно.');
    else if(!/\.(pdf|dwg|dgn|ifc|xml|gml|sig|p7s)$/i.test(f.name))add('warning','ZIP',f.name+' — уточните формат приложения.');
  }
  if(docs.some(f=>/\.(dwg|dgn)$/i.test(f.name)))add('manual','Координаты','Проверьте местную систему координат Москвы. В DWG единица длины — метр, в DGN MasterUnits/SubUnits — 1/1000.');
}
const LEVELS={error:'Ошибка',warning:'Внимание',manual:'Вручную',info:'Сведения'};
function evaluate(S,pack,cache){
  const issues=[],data=sections(S),{groups}=data;
  const put=(g,level,rule,message)=>issues.push({index:g?g.index:-1,level,rule,message});
  const all=(...args)=>put(null,...args);
  const parsed=S.parsed, current=S.res, cfg=S.proj?.audit||{}, net=S.netSel;
  if(!parsed?.pts.length||!groups.length)all('error','Съёмка','Откройте точки сети в DXF, ARE или PCO. Одной ситуации недостаточно.');
  if(S.demo)all('warning','Пример','Учебная съёмка. Для выпуска нужен реальный объект.');
  if(S.job?.surveys.some(s=>s.on===false))all('warning','Выезды','Выключенные съёмки не проверены. Уточните границы этапа.');
  if(parsed?.dups)all('warning','Повторы','Исключено полных дублей при чтении — '+parsed.dups+'.');
  for(const p of parsed?.rejected||[])all('error','Чтение','Файл '+((p.s||0)+1)+' · №'+p.num+' · '+p.txt+' — '+p.reason+'. Проверьте «Коды».');
  for(const x of data.invalid)all('error','Связи','Точка '+x.p.n+' — связь «..'+x.r+'» без пары в своём выезде.');
  for(const [a,b] of data.cross)all('warning','Граница сетей','Точки '+a.n+' и '+b.n+' имеют разное назначение. Проверьте стык или границу футляра.');
  if(data.uncertain.size)all('warning','КК и НО','В одной цепочке есть признаки двух сетей. Проверьте т. '+[...data.uncertain].map(p=>p.n).join(', ')+'.');
  if(!S.geo?.G)all('warning','Геоподоснова','Загрузите DXF подосновы для проверки размещения чертежа.');
  else if(current?.D && !current.D.geoN)all('warning','Геоподоснова','В окне открытого чертежа нет элементов подосновы. Проверьте координаты.');
  if(S.err&&net?.kind)all('error',S.set?.splitRoutes?'ИЧ в обычном режиме':'Построение',S.err);
  if(S.set?.splitRoutes){
    try{
      const m=I.splitRoutes(S,data);
      if(!m.lines.length)all('error','Разбивка','Нет линий со связями. Проверьте выезды и коды точек.');
      else {
        all('info','Разбивка','Магистралей '+m.parts.length+', линий '+m.lines.length+', отрезков '+m.edgeCount+'. Сумма длин в плане '+fmt(m.length)+' м. Для сверки используйте исходные номера точек каждого выезда.');
        all('manual','Линии','Проверьте выбор магистралей и направление. Точка 1 каждого ответвления совпадает с узлом родительской линии. Раздельная нумерация выбрана в проекте ИЧ.');
      }
      for(const msg of m.warn)all('warning','Разбивка',msg);
      if(S.set.fullRouteSheets&&m.lines.length){
        const details=I.fullRoutes(S,m),sheets=details.sheets;
        for(const n of details.nodes){
          const tag='У'+n.id+' · '+n.name;
          for(const issue of n.errors)all('error',tag,issue);
          for(const issue of n.warn)all('warning',tag,issue);
          if(n.plan&&(n.g?.area??n.L*n.W*(n.round?Math.PI/4:1))>=4)all('manual',tag,'На плане 1:500 проверьте масштабный контур, углы и смещение люка.');
          all('manual',tag,'Проверьте план, разрез, привязки и направления всех вводов, оборудование и согласование с РД.'+
            (n.net==='tk'||n.net==='kk'?' Сверьте развёртки стен, материал и состав блока по пролётам.':''));
        }
        for(const d of details.ducts)all('manual',d.name,'Сверьте ось канала, наружные грани камер, отметки плит, трубы, стыки, дренаж и опоры с РД.');
        if(details.nodes.length||details.ducts.length)all('manual','Профили','По РД сверьте оба масштаба, проектные и фактические отметки, пересечения, покрытия, уклоны, футляры и состав каждого пролёта.');
        for(const sheet of sheets){
          const tag='Лист Л'+sheet.l.id;
          for(const issue of sheet.issues)all('warning',tag,issue);
          if(sheet.gaps)all('manual',tag,'Отдельных узлов или разрывов профиля — '+sheet.gaps+'. Сверьте типы отметок и вводы.');
          const changed=sheet.rows.filter(r=>r.edit.z||r.edit.ground||r.edit.role||r.edit.blockLow);
          if(changed.length)all('manual',tag,'Ручные правки листа в т. '+changed.map(r=>r.no).join(', ')+'. Проверьте соответствие КГС и протоколу.');
        }
      }
    }catch(e){all('error','Разбивка',e.message);}
  }
  if(current?.kind==='line'){
    try{
      // Объект не меняется за время одного открытия диалога.
      const no=cache?.no||I.prepareSubmission(S);
      if(cache)cache.no={errors:no.errors,notes:no.notes};
      for(const msg of no.errors)all('error','НО / ЭС · выпуск',msg);
      for(const msg of no.notes)all('warning','НО / ЭС · листы',msg);
    }catch(e){all('error','НО / ЭС · расчёт',e.message);}
  }else if(current?.kind==='wells'||current?.kind==='gnb'){
    for(const msg of current.warn||[])all('warning','Открытый чертёж',msg);
    for(const x of current.rows||[])if(x.bad||x.kind==='diff'||x.kind==='bad')all('warning','Проект',(x.el||'')+' '+(x.par||'')+' — '+(x.d?'расхождение '+x.d:'РД '+x.pv+', съёмка '+x.fv)+'.');
    if(current.fit)all('error','ТК','Переключите режим на «По факту» перед выпуском.');
    if(current.kind==='wells'&&!S.set.profile)all('manual','ТК','Профиль выключен. Уточните комплектность по проекту.');
  }
  if(current)all('info','Охват','Открыт режим «'+net.name+'». '+(current.kind==='line'?'Дополнительно запущена проверка выпуска НО / ЭС. ':'')+'Для всех участков проверяются данные съёмки и введённые параметры. Содержание листов других сетей сверяйте вручную.');
  const fileId=p=>S.job?.surveys[p.s||0]?.id??p.s;
  const pipeSet=new Set(I.directPipePoints(parsed?.pts||[]));
  const controls=new Map((current?.check?.control||[]).map(r=>[r.p.n,r]));
  let bores=0;
  groups.forEach((g,index)=>{
    g.index=index;
    const add=(...args)=>put(g,...args), {pts,edges,id}=g, first=pts[0];
    const defaults={}, specs=pts.map(p=>I.compOf(p.suf)).filter(Boolean);
    const mats=unique(pts.map(p=>p.material).filter(Boolean));
    const sizes=unique(specs.map(c=>c.d)),counts=unique([...specs.map(c=>c.n),...pts.map(p=>p.pipeCount).filter(Boolean)]);
    if(sizes.length>1||counts.length>1||mats.length>1)add('warning','Состав','В пределах участка меняются материал, число труб или диаметр. Сверьте места переходов.');
    defaults.mat=only(mats);defaults.outer=only(sizes);defaults.count=only(counts);
    if(['well','chamber'].includes(id))defaults.purpose=TYPES[maps.get(first.code)]?.title;
    if(id==='no')Object.assign(defaults,{cable:S.obj?.cable,cables:S.obj?.ncab,purpose:S.obj?.kind});
    const locator=pts.some(p=>p.dep!=null&&p.code==='4028');
    const active=locator&&current?.kind==='gnb'&&current.m.pts.some(p=>p.n===first.n);
    let model=null;
    if(pipeSet.has(first)&&edges.length===pts.length-1){
      const run=I.pipeRuns(pts).runs;
      if(run.length===1){
        const key=I.pipeKey(run[0],fileId(first));
        const opt=S.proj?.pipeOptions?.[key];
        model=current?.kind==='pipe'&&current.keys[current.ci]===key?current.m:I.buildPipe(run[0],opt||{},S.geo?.G);
        if(opt?.confirmed||opt?.manual?.diameter)defaults.outer=opt.diameter;
        if(opt?.confirmed||opt?.manual?.count)defaults.count=opt.count;
        if(opt?.material)defaults.mat=opt.material;
        if(opt?.terrainGnb)defaults.rod=opt.rod;
        for(const x of model.errors)add('error','Профиль',x);
        for(const x of model.warn)add('warning','Профиль',x);
        if(model.bore?.message)add('error','Расчёт ГНБ',model.bore.message);
        if(model.bore?.rows?.length)add('info','Расчёт ГНБ','Расчётных интервалов — '+model.bore.rows.length+'. Точек с землёй — '+(pts.length-model.missing)+' из '+pts.length+'.');
      }
    }
    if(active && S.gnb.confirmed)Object.assign(defaults,{outer:S.gnb.d,count:S.gnb.n,mat:S.gnb.mat,rod:S.gnb.rod,bore:S.gnb.no,locator:[S.gnb.locator,S.gnb.sonde].filter(Boolean).join(' ')});
    const inferredBore=locator||!!model?.terrain||pts.some(p=>/(?:^|_)(?:гнб|gnb|hdd)(?:_|$)/i.test(String(p.txt).replace(/\.\.[\d,]*/g,'')));
    if(inferredBore)defaults.method='ГНБ';
    const v=g.values={...defaults,...g.cfg.values}, spec=TYPES[id];
    g.keys=spec?fieldKeys(id,v):[];
    if(g.cfg.values?.outer && model?.cfg.confirmed && number(v.outer)!==number(model.cfg.diameter))add('error','Профиль','Диаметр в предпроверке отличается от принятого на чертеже.');
    if(!spec)add('error','Назначение','Выберите вид сети для этого участка. Назначение можно также задать в справочнике кодов.');
    else{
      if(g.detected!==id)add('info','Назначение','Вид задан вручную только для предпроверки. Код и чертёж не изменены.');
      if(g.detected==='pipe'&&id==='pipe'&&!has(v.purpose))add('warning','4028','Укажите основную сеть либо назначение футляра. Один диаметр этого не определяет.');
      if(g.detected==='no'&&!g.cfg.type&&pts.some(p=>p.code==='491')&&!pts.some(p=>p.code==='65'))
        add('warning','491','Проверьте назначение цепочки без опор. Выберите сеть для подтверждения.');
      const missing=g.keys.filter(k=>!has(v[k]));
      if(missing.length)add('warning','Характеристики','Заполните поля — '+missing.map(k=>FIELDS[k][0]).join(', ')+'.');
      for(const k of g.keys)if(has(v[k])&&!okField(k,v[k]))add('error','Значение','Проверьте поле «'+FIELDS[k][0]+'».');
      if(g.keys.includes('high')&&number(v.high)<=number(v.low))add('error','Высоты','Верх должен быть выше низа. Сравните отметки одного сечения.');
      if(id==='power'&&number(v.voltage)<=35)add('error','ЛЭП','Для этой группы нужно напряжение свыше 35 кВ. Проверьте тип линии.');
      if(g.keys.includes('outer')&&sizes.length===1&&number(v.outer)>0&&number(v.outer)!==sizes[0])add('warning','Диаметр','В коде Ø'+sizes[0]+' мм. Сверьте с введённым значением.');
      if(g.keys.includes('count')&&counts.length===1&&number(v.count)>0&&number(v.count)!==counts[0])add('warning','Состав','В коде указано '+counts[0]+' труб. Сверьте количество.');
      add('manual','Узлы по проекту',spec.manual);
    }
    if(model?.pts.some(p=>Number.isFinite(p.depth)&&p.depth< -1e-8)&&model.terrain)
      add('error','Глубина','Верх трубы выше земли. Исправьте отметки профиля ГНБ.');
    if(inferredBore||g.keys.includes('method')&&v.method==='ГНБ'){
      bores++;
      if(inferredBore&&v.method!=='ГНБ')add('error','Способ прокладки','В профиле выбран ГНБ. Сверьте способ прокладки.');
      if(locator&&!active)add('manual','ГНБ','Откройте этот переход в режиме локатора и проверьте расчёт профиля.');
      if(active&&current.m.pts.some(p=>p.ground<p.top))add('error','Глубина','Верх трубы выше земли. Проверьте профиль.');
      add('manual','ГНБ · журнал','Проверьте отдельный CSV, XLS или XLSX по журналу. Нужны оборудование, даты, точки входа и выхода, длина, уклон и глубина головки по каждой штанге, расширения и подписи. Расчёт по трубе не заменяет журнал.');
    }
    const pos=new Map((model?.pts||[]).map(p=>[p.n,p]));
    const gravity=g.keys.includes('flow')&&v.flow==='Самотёк';
    const pressure=['vod','gaz','air','tep'].includes(id)||g.keys.includes('flow')&&v.flow==='Напорная';
    const roles=p=>pos.get(p.n)?.role||p.heightRole||g.cfg.role;
    const refs=pts.filter(p=>p.code==='4028'||p.code.startsWith('net:')||I.NETS.some(n=>n.pipe===p.code)||!g.detected);
    const linear=!structure(id)&&refs.length>0;
    g.height=gravity||pressure;
    const xy=new Map(),connected=new Set(edges.flat().map(p=>p.n));
    for(const p of pts){
      if(!Number.isFinite(p.H))add('error','Высота','Нет H у т. '+p.n+'. Уточните исходную съёмку.');
      if(p.unparsed?.length)add('warning','Коды','Точка '+p.n+' — не разобрано «'+p.unparsed.join(', ')+'».');
      const key=p.x+'_'+p.y;
      if(xy.has(key))add('warning','План','Точки '+xy.get(key)+' и '+p.n+' совпадают в плане. Уточните, разные ли это уровни или элементы.');
      xy.set(key,p.n);
    }
    if(linear){
      const isolated=refs.filter(p=>!connected.has(p.n));
      if(isolated.length)add('warning','Связи','Без связей в этой сети — т. '+isolated.map(p=>p.n).join(', ')+'. Проверьте начало, продолжение и код «..».');
      if(pts.some(p=>p.autoLink))add('warning','Связи','Есть связи по порядку номеров. Проверьте переходы и ответвления.');
    }
    if(linear&&['kan','vst','drain'].includes(id)&&!okField('flow',v.flow))
      add('manual','Самотёк','Выберите режим работы. Без него нельзя подтвердить высотный допуск 3 см для самотёка.');
    if(g.height&&!locator){
      const wrong=refs.filter(p=>gravity?roles(p)!=='invert':!Number.isFinite(pos.get(p.n)?.top)&&roles(p)!=='top');
      if(wrong.length)add('warning','Тип H','Проверьте '+(gravity?'внутренний лоток':'верх трубы')+' в т. '+wrong.map(p=>p.n).join(', ')+'. Сравнивайте одинаковые поверхности.');
    }
    if(gravity&&locator)add('manual','Лотки','По локатору высота лотка не проверяется. Нужны отметки самотечной трубы.');
    if(id==='well'||id==='chamber'){
      for(const p of pts.filter(p=>I.NETS.some(n=>n.well===p.code))){
        const bottom=groups.filter(z=>z.pts[0].ses===p.ses&&z.pts[0].code==='99').flatMap(z=>z.pts).filter(q=>Math.hypot(p.x-q.x,p.y-q.y)<2);
        if(bottom.length===1 && Number.isFinite(p.H)&&Number.isFinite(bottom[0].H)){
          if(p.H<=bottom[0].H)add('error','Колодец','Обечайка т. '+p.n+' не выше предполагаемого дна т. '+bottom[0].n+'. Уточните привязку.');
        }else add('warning','Колодец','Точка '+p.n+' — '+(bottom.length?'несколько возможных отметок дна.':'рядом нет кода дна 99.')+' Проверьте обмер.');
      }
    }
    const edgeKeys=new Set();
    let slopes=0;
    for(const [a,b] of edges){
      const len=Math.hypot(a.x-b.x,a.y-b.y),label='т. '+a.n+' → '+b.n;
      const pair=[a.n,b.n].sort().join('/');
      if(edgeKeys.has(pair)){add('warning','Повтор связи',label);continue;}
      edgeKeys.add(pair);
      if(len<1e-8){add('error','Длина','Нулевая длина в плане, '+label+'. Проверьте вертикальный участок.');continue;}
      if(linear&&id!=='power'&&len>50+1e-8)add('warning','Шаг съёмки',label+' · '+fmt(len,2)+' м. Проверьте промежуточные точки и требования ППГР.');
      if(gravity&&!locator&&okField('direction',v.direction)&&[a,b].every(p=>roles(p)==='invert'&&Number.isFinite(pos.get(p.n)?.h??p.H))){
        const delta=(pos.get(a.n)?.h??a.H)-(pos.get(b.n)?.h??b.H);
        const slope=1000*delta/len*(v.direction==='По связям'?1:-1);
        slopes++;
        if(slope<=0)add('warning','Уклон',label+' · '+fmt(slope,2)+' ‰. '+(slope<0?'Обратный':'Нулевой')+' уклон по указанному стоку. Уточните направление, перепад и лотки.');
      }
    }
    if(gravity)add(slopes?'info':'manual','Самотёк','Проверено уклонов по лоткам — '+slopes+' из '+edges.length+'. Пределы проектных уклонов сверяются с РД.');
    // Сравнение по исходным номерам доступно для каждого вида сетей.
    for(const k of ['ich','rd']){
      const project=k==='rd',rule=project?'РД ↔ КГС':'ИЧ ↔ КГС';
      const supplied=has(g.cfg[k]);
      const input=catalog(g.cfg[k]),unused=new Set(input.values.keys());
      for(const err of input.errors)add('error',rule,err);
      let compared=0,invalid=0;
      const gaps=[];
      for(const p of pts){
        let q=input.values.get(p.n0);
        unused.delete(p.n0);
        if(!supplied&&!project){
          const edit=pos.get(p.n);
          if(edit&&!model.errors.length&&Number.isFinite(edit.h))q={x:p.x,y:p.y,H:edit.h};
          else q=controls.get(p.n)?.q;
        }
        if(!q){gaps.push(p.n0);continue;}
        const r=pairLimits(p,q,project,gravity);
        if(r.missing)gaps.push(p.n0);else compared++;
        if(r.bad){
          invalid++;
          add('error',rule,'№'+p.n0+' · Δ план '+fmt(r.d)+' м, ΔH '+fmt(r.dh)+' м. Пределы '+fmt(r.xy,2)+' / '+fmt(r.z,2)+' м.'+(project?' Уточните РД и необходимость пересогласования.':' Сверьте номер и поверхность.'));
        }
      }
      if(unused.size)add('warning',rule,'Нет пары в участке для №'+[...unused].join(', ')+'.');
      if((supplied||compared)&&gaps.length)add('warning',rule,'Нет полной пары X, Y, H для №'+gaps.join(', ')+'.');
      if(compared)add('info',rule,(supplied?'По каталогу':'По данным модели')+' · '+compared+' из '+pts.length+', превышений '+invalid+'.');
      else if(!supplied && !(project&&id==='no'&&current?.check?.segs?.length))
        add('manual',rule,'Вставьте каталог '+(project?'РД':'ИЧ')+' этого участка для сверки с точками съёмки.');
    }
    add('info','Съёмка',pts.length+' т. · связей внутри участка '+edgeKeys.size+'. '+(first.sname||''));
  });
  const docFields={scope:'заявленный участок',conclusion:'техническое заключение по РД',kgs:'реквизиты КГС'};
  const missing=Object.keys(docFields).filter(k=>!has(cfg[k])).map(k=>docFields[k]);
  if(missing.length)all('warning','Документы','Уточните реквизиты — '+missing.join(', ')+'.');
  all('manual','Чертёж','Сверьте каталог X, Y, H, границы охранных зон, пересечения, привязки и читаемость. Проверьте план, разрезы и оба масштаба профиля по проекту.');
  all('manual','Подача','Проверьте полноту КГС по участку, редакцию РД, согласования строительной и эксплуатирующей организаций и подпись заявителя.');
  checkArchive(pack,all);
  const counts=Object.fromEntries(Object.keys(LEVELS).map(k=>[k,issues.filter(x=>x.level===k).length]));
  return {issues,groups,counts,bores};
}
Object.assign(I,{precheck:evaluate,surveySections:sections,checkTypes:TYPES,checkFields:FIELDS,checkLevels:LEVELS,checkSources:PRECHECK_SOURCES,checkPairs:pairLimits,checkCatalog:catalog,zipEntries});
})();
