/* ИЧ — исполнительный чертёж телефонной канализации по съёмке.
   Вся работа идёт в браузере: файлы никуда не отправляются. */
(function () {
'use strict';

// ---------------- справочники ----------------
const WELL_TYPES = { 'kks-1':['ККС-1',1.37,1.05], 'kks-4':['ККС-4',2.39,1.30], 'kks-5':['ККС-5',2.99,1.60], 'kks-2': ['ККС-2', 1.35, 1.03], 'kks-3': ['ККС-3', 1.95, 1.16] };
const PIPE_MARK = d => 'Труба ПНД ПЭ 80 SDR 13,6 d=' + d + 'мм';
const CASING_WALL = { 325: 0.007, 273: 0.007, 820: 0.010 };
const R_WELL = 2.0, KX = 2.0, KY = 10.0;
const L = { route: 'ТК_пркл', cas: 'НС_Футляры', txt: 'Текст связь пр', prof: '260_НС_НСС_Профиль',
  net: '265_НС_НСС_Сеть на профиле', otm: 'Пр.отм.', val: 'S_NET_PROFILE_TABLE', tab: 'Текст и таблицы' };

// округление «5 вверх», как в ведомостях
const rnd = (v, n) => { const k = Math.pow(10, n === undefined ? 2 : n); return Math.sign(v || 0) * Math.floor(Math.abs(v) * k + 0.5 + 1e-7) / k; };
const fnum = (v, n) => v == null ? '—' : rnd(v, n === undefined ? 2 : n).toFixed(n === undefined ? 2 : n).replace('.', ',');
const sgn = v => (v >= 0 ? '+' : '−') + Math.abs(rnd(v)).toFixed(2).replace('.', ',');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => { if (v === '' || v == null) return null; const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };

// ---------------- чтение файлов ----------------
function decode(bytes, isDXF) {
  const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, 4000));
  let enc = 'utf-8';
  if (isDXF) {
    const ver = (/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d+)/.exec(ascii) || [])[1] || 'AC1032';
    if (ver < 'AC1021') enc = 'windows-1251';
  } else {
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { enc = 'windows-1251'; }
  }
  let s = new TextDecoder(enc).decode(bytes);
  if (isDXF) s = s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  return s;
}
// Для плана НО нужны только координаты. Отсутствие H не должно выпрямлять повороты.
function surveyNumber(v) {
  const s = String(v == null ? '' : v).trim().replace(',', '.');
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
}
function readDXF(text) {
  const ln = text.split(/\r?\n/), T = [];
  for (let i = 0; i + 1 < ln.length; i += 2) T.push([parseInt(ln[i], 10), ln[i + 1]]);
  let a = T.findIndex((t, i) => t[0] === 0 && t[1] === 'SECTION' && T[i + 1] && T[i + 1][1] === 'ENTITIES');
  if (a < 0) throw new Error('в файле нет раздела ENTITIES — это точно DXF?');
  const pts = []; let cur = null, ent = null;
  const flush = () => {
    if (!ent) return;
    if (ent.type === 'INSERT') { cur = { blk: ent.g[2], x: surveyNumber(ent.g[10]), y: surveyNumber(ent.g[20]), att: {} }; if (String(cur.blk).trim().toLowerCase() === '_block2') pts.push(cur); else cur = null; }
    else if (ent.type === 'ATTRIB' && cur) { const v = ent.g[1] == null ? '' : ent.g[1], tag = String(ent.g[2]).trim().toUpperCase(); cur.att[tag] = v; if (!cur.first) cur.first = { tag, v }; }
    else if (ent.type === 'SEQEND') cur = null;
  };
  for (let i = a + 2; i < T.length; i++) {
    const [c, v] = T[i];
    if (c === 0) { flush(); if (v === 'ENDSEC') break; ent = { type: v, g: {} }; }
    else if (ent && !(c in ent.g)) ent.g[c] = v;
  }
  // номер — атрибут «№»; если имя тега испорчено перекодировкой, берём первый атрибут блока
  const numOf = p => p.att['№'] != null ? p.att['№'] : (p.first && !/^(H|TXT|HV|HI)$/.test(p.first.tag) ? p.first.v : '');
  return pts.map(p => ({ num: String(numOf(p) || '').trim(), txt: String(p.att.TXT || '').trim(), H: surveyNumber(p.att.H), x: p.x, y: p.y }));
}
function readARE(text) {   // .are / .pco: 5 — номер, 4 — код, 37 — X (север), 38 — Y (восток), 39 — H
  const pts = []; let cur = null;
  text.replace(/\x1a/g, 'x').split(/\r?\n/).forEach(l => {
    const i = l.indexOf('='); if (i < 0) return;
    const k = l.slice(0, i).trim(), v = l.slice(i + 1).trim();
    if (k === '5') { cur = { num: v, txt: '', H: null, x: null, y: null }; pts.push(cur); }
    else if (cur && k === '4') cur.txt = v;
    else if (cur && k === '37') cur.y = surveyNumber(v);
    else if (cur && k === '38') cur.x = surveyNumber(v);
    else if (cur && k === '39') cur.H = surveyNumber(v);
  });
  return pts;
}
// Поле TXT может содержать рабочий код со связями, только пояснения
// или оба варианта в одном выезде. Исходный TXT хранится без переписывания.
const compactCode = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g,'').replace(/(\d)[×х*](?=\d|д|d|ф|ø)/g,'$1x');
const GNB_TOKEN = /^(?:гнб|gnb|hdd|прокол|prokol)$/;
const codeModes = {auto:'Авто',pipe:'Труба / футляр',no:'НО / ЭС',tk:'Телефонная канализация',numeric:'Только с кодом МГГТ'};
const linkModes = {auto:'Авто',explicit:'Только связи «..»',number:'Допкоды по порядку номеров'};

function composition(word) {
  // Десятичные диаметры меньше 10 даны в метрах. Размеры колодцев
  // (1,95x1,16 или 1950x1160) разбираются отдельно.
  const norm = word.replace(/(?:мм|mm)$/,'').replace(/^(\d+)(?:шт|sht|тр|tr|труб[аы]?|кан|к)(?=\d)/,'$1d')
    .replace(/^(\d+)x?(?:дн|ду|диам|д|ф|dn|du|ø|⌀|∅|d)[=:]?/,'$1d')
    .replace(/^(?:дн|ду|диам|д|ф|dn|du|ø|⌀|∅|d)[=:]?/,'d')
    .replace(/^(\d+)(?:шт|sht|тр|tr|труб[аы]?)d/,'$1d');
  let m=/^(?:(\d{1,2})[dx]|d)?(\d{1,4}(?:[.,]\d+)?)$/.exec(norm);
  if(!m) {
    const rev=/^(\d{2,4})x(\d{1,2})$/.exec(norm);
    if(!rev || +rev[2]>48 || +rev[1]<16) return null;
    m=[null,rev[2],rev[1]];
  }
  let n=+(m[1]||1),d=num(m[2]);
  if(/[.,]/.test(m[2]) && d<10)d=Math.round(d*1000);
  if(n<1 || d<=0 || !Number.isInteger(d) || (norm.includes('x') && d<16))return null;
  return {n,d,t:n+'d'+d};
}
// Справочник пояснений «Абриса» и полевые сокращения ИЧ.
const FIELD_CODES = [
  ["лот","лоток,л,lot,lotok,l","лоток внутри трубы","invert"],
  ["низ","н,нт,н.т.,н.тр.,д.т.,д.тр.,n.t.,n.tr.,d.tr.,niz,нтрубы,низтрубы,bottom,н.ф.,д.ф.","низ трубы","bottom"],
  ["верх","в,вт,втр,vtr,в.тр,в.т.,в.тр.,v.t.,v.tr.,vt,verh,verkh,втрубы,верхтрубы,top,в.ф.","верх трубы","top"],
  ["нп","низпл,низплиты,нпл,np,npl","низ плиты","np"],
  ["вп","верхпл,верхплиты,впл,vp,vpl","верх плиты","vp"],
  ["бо","б.о.,б/о,безотм,безотметки,bo,b.o.,b/o,bezotm","без отметки","none"],
  ["грунт","гр,grunt,gr","по грунту, без высоты сети","none"],
  ["земля","пилон,фундамент,фунд,pilon,fund,zemlya","пилон или фундамент","feature"],
  ["врщ","vrsh,vrsch,vrshch","ВРЩ, металлический ящик","feature"],
  ["низтр","низ.тр,низтраншеи,нтр,днотр,дт,niztr,niz.tr,ntr,dnotr,dt","низ траншеи","trench"],
  ["верхтр","верх.тр,верхтраншеи,втр,бровка,бр,verhtr,verh.tr,vtr,brovka,br","верх траншеи, бровка","trench"],
  ["сущ","сущ.,существ,существующий,sush,susch,sus,exist","существующая сеть вне трассы","situ"],
  ["ось","os,axis,осьтр,ось.т.,ось.тр.,os","ось трубы (положение)","axis"],
  ["впкнс","vpkns,впл.кнс,vp.kns,кнс.вп","верх плиты КНС","feature"],
  ["кнс","kns","канализационная насосная станция","feature"],
  ["шкаф","shkaf,shk,шк,ящик","металлический шкаф","feature"],
  ["мя","mya,м/я,m/ya,myа,metyash,мящ","металлический ящик","feature"],
  ["кр","kr,круг,krug,round,окр,окружн,kruglaya","круглая камера","feature"],
  ["дно","dno","дно колодца","dno"],
  ["закр","закрыт,zakr,zakryt","колодец закрыт, не вскрывался","note"],
  ["засып","засыпан,zasyp,zasypan","колодец или трасса засыпаны","note"],
  ["затоп","затоплен,вода,zatop,voda","колодец затоплен","note"],
  ["ти","трассоиск,ti,tras","положение по трассоискателю","note"],
  ["шурф","shurf","снято в шурфе","note"],
  ["ввод","vvod","ввод в здание","path"],
  ["стояк","stoyak","выход на стояк, опору","path"],
  ["пов","поворот,уп,pov,up","угол поворота трассы","path"],
  ["кон","конец,kon,konec","конец трассы","end"],
  ["врез","врезка,vrez,vrezka","врезка, присоединение","path"],
  ["пер","пересеч,per,peresech","пересечение с другой сетью","feature"],
  ["рез","резерв,rez,rezerv","резервная труба, канал","path"],
  ["пуст","пустая,pust,pustaya","труба пустая, без кабеля","path"],
  ["муфта","муф,mufta,muf","кабельная муфта","path"],
  ["запас","петля,zapas,petlya","петля запаса кабеля","path"],
  ["гнб","прокол,gnb,prokol,hdd","прокол, горизонтальное бурение","gnb"],
  ["пнд","пэ,pe,pnd","труба ПНД","пнд"],
  ["пвх","pvc","труба ПВХ","пвх"],
  ["ст","сталь,st,stal","сталь","ст"],
  ["чуг","чугун,chug","чугун","чуг"],
  ["ац","а/ц,асб,ac","асбестоцемент","ац"],
  ["жб","ж/б,zhb","железобетон","жб"],
  ["труба","тр,tr,truba,pipe","Труба","tube"],
  ["футляр","футл,фут,ф-р,ф.,fut,futlar,case","Футляр","4028"],
  ["но","no,эс,es,кабель,каб,kab,kabel,в.каб.,v.kab.,кл,kl","Кабель НО / ЭС","491"],
  ["опора","оп,op,opora,pole","Опора","65"],
  ["тк","tk","Труба ТК","478"],
  ["об","обечайка,колодец,кол,kol","Обечайка ТК","476"],
  ["начало","нач,nach,start","Начало участка","start"],
  ["конецтрассы","end","Конец участка","end"],
  ["ккс-1","ккср-1,kks-1,kksr-1,мк,малая коробка","ККС-1","kks-1"],
  ["ккс-2","ккср-2,kks-2,kksr-2,бтк,btk,большая коробка","ККС-2","kks-2"],
  ["ккс-3","ккср-3,kks-3,kksr-3,мтк,mtk,малый тип","ККС-3","kks-3"],
  ["ккс-4","ккср-4,kks-4,kksr-4,стк,stk,средний тип","ККС-4","kks-4"],
  ["ккс-5","ккср-5,kks-5,kksr-5,большой тип","ККС-5","kks-5"]
];
const fieldKey=s=>compactCode(s).replace(/[.\-–—]/g,'');
const codeTypes={top:'Верх трубы',bottom:'Наружный низ трубы',invert:'Лоток внутри трубы',axis:'Ось трубы',tube:'Труба по контексту',
  '4028':'Труба / футляр','491':'Кабель НО / ЭС','65':'Опора','478':'Труба ТК','476':'Обечайка ТК',
  np:'Низ плиты',vp:'Верх плиты',dno:'Дно колодца',gnb:'ГНБ',start:'Начало участка',end:'Конец участка',
  path:'Точка трассы',situ:'Существующая сеть',none:'Без высоты',feature:'Отдельный объект',trench:'Траншея',note:'Примечание',
  пнд:'ПНД',пвх:'ПВХ',ст:'Сталь',чуг:'Чугун',ац:'Асбестоцемент',жб:'Железобетон'};
for(const kind of ['kks-1','kks-2','kks-3','kks-4','kks-5'])codeTypes[kind]=kind.replace('kks','ККС');

function langIndex(custom=[]) {
  const idx=new Map(),add=(k,t,name,own)=>{const key=fieldKey(k);if(key && (own||!idx.has(key)))idx.set(key,{t,name,own});};
  // Пересекающиеся в справочнике «втр» и «нтр» разбираются по контексту.
  for(const [k,aliases,name,t] of FIELD_CODES) for(const key of [k,...aliases.split(',')])add(key,t,name,false);
  for(const row of custom)if(row && Object.hasOwn(codeTypes,row.type)){
    for(const k of String(row.key||'').split(','))add(k,row.type,row.name||codeTypes[row.type],true);
  }
  return idx;
}
const materialNames={пнд:'ПНД',пвх:'ПВХ',ст:'сталь',чуг:'чугун',ац:'а/ц',жб:'ж/б'};
function explainSuffix(s,idx,base) {
  const a={parts:[],role:null,labels:[],unknown:[]}, fields=s.split(/[_;]+/).filter(Boolean);
  for(let word of fields) {
    const dep=/^(.+\d)[-–](\d{1,2}[.,]\d{1,3})м?$/.exec(word);
    if(dep && /[dдxфø]/.test(dep[1]) && composition(dep[1])) {a.depth=num(dep[2]);word=dep[1];}
    const box=/^(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)$/.exec(word);
    if(box && ((num(box[1])>=300 && num(box[2])>=300) || (num(box[1])<16 && num(box[2])<16))) {
      const size=v=>(num(v)>=50?num(v)/1000:num(v)).toFixed(3);
      a.code='476'; a.well=size(box[1])+'x'+size(box[2]); a.labels.push('камера '+word);continue;
    }
    const count=/^(\d{1,2})(?:шт|sht|тр|tr|труб[аы]?|кан)$/.exec(word);
    if(count) {a.count=+count[1];continue;}
    if(/^\d{1,2}$/.test(word) && (fields.some(v=>GNB_TOKEN.test(v)) ||
        (word===fields[0] && fields.length>1 && !base))) {a.count=+word;continue;}
    let entry=idx.get(fieldKey(word)), quantity='', diameter='';
    if(!entry) {
      const spec=composition(word);
      if(spec) {a.parts.push(spec);continue;}
      // Число труб, условное обозначение (включая точки), диаметр.
      const m=/^(\d{1,2})?([^\d]+?)(?:[.\-:=]?(?:[dдфø⌀∅]|ду|дн)?(\d{1,4}(?:[.,]\d+)?)(?:мм|mm)?)?$/.exec(word);
      if(m) {
        quantity=m[1]||'';diameter=m[3]||'';
        const prefix=word.slice(quantity.length).match(/^[^\d]+/)?.[0]||'';
        entry=idx.get(fieldKey(prefix)) || idx.get(fieldKey(m[2]));
      }
      if(!entry && /^\d+(?:кл|kl|kab|каб)(?:\d+(?:[.,]\d+)?(?:кв|kv))?$/.test(word)) {
        entry=idx.get('каб');diameter='';
      }
    }
    if(!entry){a.unknown.push(word);continue;}
    if(/^(?:нтр|ntr|дт|dt)$/.test(word) || (base==='99' && /^(?:втр|vtr)$/.test(word)))
      entry=idx.get(/^[вv]/.test(word)?'верхтр':'низтр');
    if(/^(?:\d+)?н\.т\./.test(word))entry=idx.get('низ');
    const {name,t}=entry;
    a.labels.push(name);
    if(t==='top'||t==='bottom'||t==='invert'||t==='axis') {
      if(base==='99'){a.side=true;continue;}
      if(a.role && a.role!==t)a.conflictingRoles=true;
      a.role=t;
      if(/^(?:\d+)?[внд]\.?ф/i.test(word))a.code='4028';
    }else if(t==='trench' && !base && (quantity||diameter) && /(?:нтр|ntr)/.test(fieldKey(word)))a.role='bottom';
    else if(t==='situ')a.situ=true;
    else if(t==='none')a.noHeight=true;
    else if(t==='feature'||t==='trench'||t==='note')a.side=true;
    else if(t==='start')a.start=true;
    else if(t==='end')a.end=true;
    else if(t==='gnb'){a.code='4028';a.gnb=true;}
    else if(t==='tube'||t==='path')a.pipe=true;
    else if(t==='np'||t==='vp'){a.code='47';a.plate=t;}
    else if(t==='dno')a.code='99';
    else if(t.startsWith('kks-')){a.code='476';a.well=t;}
    else if(Object.hasOwn(materialNames,t))a.material=materialNames[t];
    else if(/^\d+$/.test(t)||t.startsWith('net:'))a.code=t;
    if(quantity && t!=='491')a.count=+quantity;
    if(diameter && t!=='65' && t!=='491' && t!=='gnb'){
      const spec=composition((quantity?quantity+'d':'d')+diameter);
      if(spec)a.parts.push(spec);
    }
  }
  if(a.parts.length===1){
    const c=a.parts[0];
    a.comp=a.count?{n:a.count,d:c.d,t:a.count+'d'+c.d}:c;
  }
  return a;
}
function fixedCode(s) {
  return isSitu(s) || NETS.some(n=>[n.well,n.pipe,n.cas,n.neck,n.pole,n.chamber,'99','87'].includes(s));
}
function pointToken(p,options,idx) {
  const txt=compactCode(p.txt),found=txt.match(/\.\.[\d,]*/g)||[];
  if(!txt || found.length>1)return null;
  const link=found[0]||null, bare=link?txt.replace(link,''):txt;
  const first=bare.split('_')[0];
  const countFirst=/^\d{1,2}_/.test(bare) && !fixedCode(first) && !idx.get(first)?.own &&
    bare.split('_').slice(1).some(v=>GNB_TOKEN.test(v) || composition(v) ||
      ['top','bottom','invert','axis','tube'].includes(idx.get(fieldKey(v.replace(/\d+$/,'')))?.t));
  const base=!countFirst && /^(\d+)(?:_(.*))?$/.exec(bare);
  const reserved=base && fixedCode(base[1]);
  const mapped=base && !reserved && idx.get(base[1])?.own;
  const numeric=base && !mapped && !(options.diameters && /^\d{2,4}$/.test(bare) && !reserved);
  if(!numeric && options.mode==='numeric')return null;
  const suffix=numeric?base[2]||'':bare.replace(/^_+/,'');
  const a=explainSuffix(suffix,idx,numeric?base[1]:'');
  let code=numeric?base[1]:a.code;
  if(a.situ || (code==='99' && a.side))code='799';
  if(!code && (a.side || a.noHeight) && !(a.role || a.pipe || a.comp || a.noHeight && link))code='799';
  // Не считаем обычное дробное число глубиной/диаметром само по себе.
  const depthOnly=!numeric && /^\d{1,2}[.,]\d{1,3}$/.test(bare);
  if(depthOnly)return {prom:num(bare),extra:true,link,meters:/^0[.,]/.test(bare)?a:null};
  const known=a.pipe || a.role || a.comp || a.material || a.count || a.start || a.end || (a.noHeight && link);
  if(a.conflictingRoles || a.parts.length>1 || (!code && !known && !(link && !suffix)))return null;
  const suf=a.plate || a.well || a.comp?.t || suffix;
  return {code,link,suf,extra:!numeric,info:a};
}

// Только внутри явно обозначенного ГНБ число в TXT означает глубину до оси.
// Без обоих концов сохраняем его для ручного разбора.
function resolvePromery(tokens,raw) {
  let start=-1;
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i];
    if(start>=0 && ((raw[i].s||0)!==(raw[start].s||0) || +raw[i].num!==+raw[i-1].num+1))start=-1;
    if(t?.info?.gnb){
      if(start>=0 && i>start+1){
        for(let j=start+1;j<i;j++)tokens[j]={code:'4028',link:'..',suf:'',extra:true,info:{depth:tokens[j].prom,labels:['промер ГНБ'],unknown:[]}};
        t.link ||= '..';start=-1;
      }else start=i;
    }else if(!t?.prom)start=-1;
  }
  for(const t of tokens)if(t?.meters?.comp){t.info=t.meters;t.suf=t.info.comp.t;}
}

function resolveExtraCodes(pts,sessionCount,options) {
  const groups=Array.from({length:sessionCount},()=>[]);
  pts.forEach(p=>groups[p.ses].push(p));
  const warnings=[];
  for(const rows of groups){
    if(!rows.length)continue;
    const cfg=options[rows[0].s||0]||{};
    const tk=rows.some(p=>['476','478'].includes(p.code));
    const no=rows.some(p=>['491','65'].includes(p.code));
    const manual=cfg.mode==='no'?'491':cfg.mode==='tk'?'478':cfg.mode==='pipe'?'4028':null;
    const lineCode=manual || (tk && no?null:tk?'478':no?'491':'4028');
    const linked=rows.some(p=>p.link);
    const byId=new Map(rows.map(p=>[p.n,p]));
    let prev=null;
    for(const p of rows){
      const inOrder=prev && !p.gap && p.n0===prev.n0+1;
      if(p.unparsed?.length && (p.extra || p.code==='4028'))warnings.push('Точка '+p.n+' — не разобрано «'+p.unparsed.join(', ')+'».');
      if(!p.code){
        const from=p.link && /^\.\.\d+$/.test(p.link)?byId.get(+p.link.slice(2)):inOrder?prev:null;
        const inherit=from && (from.code?.startsWith('net:') || NETS.some(n=>n.pipe===from.code)) && !from.endLine;
        p.code=p.dep!=null?'4028':manual || (inherit && !p.startLine && (p.link || !linked) ? from.code : lineCode);
        if(!p.code) {
          p.code='?';
          warnings.push('Точка '+p.n+' с допкодом «'+p.txt+'» неоднозначна. Укажите сеть для этого файла.');
        }
      }
      if(p.extra && !p.link && inOrder && !p.startLine && !prev.endLine && cfg.links!=='explicit' &&
          (!linked || cfg.links==='number')){
        const compatible=(p.code===prev.code && (p.code.startsWith('net:') || NETS.some(n=>n.pipe===p.code))) || ['491','65','478','4028'].includes(p.code) && ['491','65','478','4028'].includes(prev.code) &&
          (p.code===prev.code || p.code==='4028' || prev.code==='4028' ||
           (['491','65'].includes(prev.code) && ['491','65'].includes(p.code)));
        if(compatible && !(prev.code==='65'&&p.code==='65')) {p.link='..';p.autoLink=true;}
      }
      prev=p;
    }
  }
  return warnings;
}

function parsePoints(raw, options=[], custom=[]) {
  const idx=langIndex(custom);
  const tokens=raw.map(p=>pointToken(p,options[p.s||0]||{},idx));
  resolvePromery(tokens,raw);
  const out=[], skipped=[], rejected=[], same=new Set();
  let dups=0, prevKey, gap=false;
  const isLine=tokens.some(t=>t?.code==='491'||t?.code==='65') || Object.values(options).some(o=>o?.mode==='no');
  raw.forEach((p,i)=>{
    const t=compactCode(p.txt), m=tokens[i], a=m?.info;
    // ГНБ: номер точки локатора с глубиной до оси — «2-1.36», «102-2,49» (бывает с пробелом: «9-2 .19»)
    const nd = /^(\d+)-(\d+[.,]\d+)$/.exec(String(p.num).replace(/\s+/g, ''));
    const validXY = Number.isFinite(p.x) && Number.isFinite(p.y);
    if (!validXY || !a || !(/^\d+$/.test(p.num) || nd)) {
      const reason=!validXY?'нет X/Y':!a?'неизвестный или неполный код':'проверьте номер';
      skipped.push(p.num+' '+p.txt+' ('+reason+')');
      rejected.push({s:p.s||0,num:p.num,txt:p.txt,reason});
      gap=true;return;
    }
    // У повторной съёмки НО первая точка может полностью совпадать с ранее снятой.
    // Оставляем её началом выезда, иначе потеряется первое ребро. Дубли рёбер удаляются после стыковки.
    const key = [p.s || 0, p.num, t, p.x, p.y, p.H].join('|');
    if (same.has(key) && (!isLine || prevKey === key || !['491', '65', '4028'].includes(m.code))) { dups++; return; }
    same.add(key); prevKey = key;
    const n0 = nd ? +nd[1] : +p.num;
    const aux=m.code==='799' && (m.extra || a.situ || a.side);
    out.push({...p,n:n0,n0,H:a.noHeight || aux?null:surveyNumber(p.H),gap,
      dep:nd ? num(nd[2]) : a.depth??null, code:m.code,link:m.link,suf:m.suf,
      extra:m.extra, heightRole:a.role, material:a.material, pipeCount:a.count,
      startLine:a.start,endLine:a.end, labels:a.labels,unparsed:a.unknown, fieldDepth:a.depth});
    gap = false;
  });
  // Выезды. Съёмок в проекте может быть несколько, и в одном файле бывает несколько выездов с одними и теми же номерами.
  // Новый выезд начинается с новой съёмки или когда номер точки уже встречался. Связи «..» и «..N» живут внутри выезда,
  // поэтому номера второго и следующих выездов сдвигаются на 1000, 2000… — на чертеже они не путаются.
  let ses = -1, lastS = null, max = 0; const sessions = [];
  out.forEach(q => {
    const sv = q.s || 0;
    if (ses < 0 || sv !== lastS || sessions[ses].nums.has(q.n0)) { ses++; lastS = sv; sessions.push({ s: sv, name: q.sname || '', off: ses ? Math.ceil((max + 1) / 1000) * 1000 : 0, count: 0, nums: new Set() }); }
    const S1 = sessions[ses]; S1.nums.add(q.n0); S1.count++; q.ses = ses; q.n = q.n0 + S1.off; if (q.n > max) max = q.n;
  });
  // связь «..N»: точка N — из своего выезда; если там такой нет — из ближайшего выезда той же съёмки
  out.forEach(q => {
    if (!q.link || !/\d/.test(q.link)) return;
    q.link = q.link.replace(/\d+/g, d => {
      let k = q.ses;
      if (!sessions[k].nums.has(+d)) { let f = -1; for (let i = k - 1; i >= 0 && f < 0; i--) if (sessions[i].s === sessions[k].s && sessions[i].nums.has(+d)) f = i; for (let i = k + 1; i < sessions.length && f < 0; i++) if (sessions[i].s === sessions[k].s && sessions[i].nums.has(+d)) f = i; if (f >= 0) k = f; }
      return String(+d + sessions[k].off);
    });
  });
  out.sort((a, b) => a.n - b.n);
  const warnings=resolveExtraCodes(out,sessions.length,options);
  return { pts: out, skipped, rejected, warnings, dups, sessions: sessions.map(x => ({ s: x.s, name: x.name, off: x.off, count: x.count })) };
}

// ---------------- модель трассы ----------------
function build(P0, startN, names, net) {
  const N = net || NETS.find(n => n.id === 'tk');
  const P = P0.map(p => Object.assign({}, p)), by = {}; P.forEach(p => by[p.n] = p);
  const warn = [];
  const wells = P.filter(p => p.code === N.well).map(p => {
    const near = code => {
      const match=P.filter(q=>q.ses===p.ses&&q.code===code&&dist(q,p)<R_WELL&&(code!==N.neck||q.suf==='np'));
      return match.length===1&&P.filter(q=>q.ses===p.ses&&NETS.some(n=>n.well===q.code||n.chamber===q.code)&&dist(q,match[0])<R_WELL).length===1?match[0]:null;
    };
    const w = { c: p, top: p.H, suf: p.suf }, q47 = near(N.neck), q99 = near('99');
    w.plate = q47 && ('_' + q47.suf).indexOf('_vp') < 0 ? q47.H : null;
    w.bottom = q99 ? q99.H : null;
    if (WELL_TYPES[w.suf]) { [w.type, w.L, w.W] = WELL_TYPES[w.suf]; warn.push('Колодец т. '+p.n+' — габарит по справочнику. Сверьте исполнение, форму и обмеры в «По линиям».'); }
    else { const m = /(\d+[.,]\d+)x(\d+[.,]\d+)/.exec(w.suf); w.type = m ? 'камера' : (w.suf || '?'); w.L = m ? num(m[1]) : null; w.W = m ? num(m[2]) : null; }
    if(!w.L||!w.W||w.plate==null||w.bottom==null)warn.push('Колодец т. '+p.n+' — неполные обмеры. Сверьте габариты, низ плиты и дно. Для развёрток откройте «По линиям».');
    return w;
  });
  if (wells.length < 2) throw new Error('В съёмке меньше двух колодцев (код ' + N.well + '). Найдено: ' + wells.length + '.');
  const pipe = P.filter(p => p.code === N.pipe || p.code === N.cas), adj = new Map(pipe.map(p => [p.n, new Set()]));
  pipe.forEach((p, i) => {
    if (!p.link) return;
    p.link.slice(2).split(',').forEach((ref, k) => {
      if (!ref && k) return;
      const q = ref ? by[+ref] : pipe[i - 1];
      if (!q || !adj.has(q.n) || q.ses !== p.ses || (!ref && p.gap)) {
        warn.push('т.' + p.n + ': связь «..' + ref + '» в пределах выезда не найдена.');
        return;
      }
      if (q.n === p.n) throw new Error('Замкнутая связь трубы с собой в т.' + p.n + '. Проверьте код.');
      adj.get(p.n).add(q.n); adj.get(q.n).add(p.n);
    });
  });
  const seen = new Set(), chains = [];
  adj.forEach((nb, n) => {
    if (nb.size > 2) throw new Error('Труба ветвится в т.' + n + '. Проверьте связи. Для разбивки откройте «По линиям».');
  });
  adj.forEach((nb, n) => {
    if (seen.has(n) || nb.size > 1) return;
    const ch = [n]; let prev = null, cur = n; seen.add(n);
    for (;;) {
      const next = [...adj.get(cur)].find(v => v !== prev);
      if (next === undefined) break;
      if (seen.has(next)) throw new Error('Замкнутый участок ТК в т.' + next + '. Проверьте связи труб.');
      prev = cur; cur = next; ch.push(cur); seen.add(cur);
    }
    chains.push(ch.map(v => by[v]));
  });
  if (seen.size !== adj.size) {
    const cycle = pipe.find(p => !seen.has(p.n));
    throw new Error('Замкнутый участок ТК в т.' + cycle.n + '. Укажите начало и конец пролёта в кодах труб.');
  }
  const spans = [];
  chains.forEach(ch => {
    const ends = [ch[0], ch[ch.length - 1]].map(e => { const w = wells.slice().sort((a, b) => dist(a.c, e) - dist(b.c, e))[0]; return dist(w.c, e) < R_WELL ? w : null; });
    if (!ends[0] || !ends[1] || ends[0] === ends[1]) { warn.push('Трубы т.' + ch[0].n + '…т.' + ch[ch.length - 1].n + ' не доходят до двух колодцев (ближе ' + R_WELL + ' м) — участок пропущен.'); return; }
    spans.push({ a: ends[0], b: ends[1], pts: ch });
  });
  const deg = new Map(wells.map(w => [w, spans.filter(s => s.a === w || s.b === w)]));
  const branch = wells.filter(w => deg.get(w).length > 2);
  if (branch.length) throw new Error('Трасса ветвится в колодце т.' + branch.map(w => w.c.n).join(', т.') + '. Для разбивки откройте «По линиям».');
  const lonely = wells.filter(w => !deg.get(w).length);
  lonely.forEach(w => warn.push('Колодец т.' + w.c.n + ' не соединён трубами — в ИЧ не попал.'));
  const endw = wells.filter(w => deg.get(w).length === 1);
  if (!endw.length) throw new Error('Не найдено начало трассы: проверьте связи труб (..) в кодах.');
  let cur = endw.find(w => startN && w.c.n === startN) || endw[0];
  const route = [], used = new Set();
  for (;;) {
    const s = deg.get(cur).find(q => !used.has(q)); if (!s) break; used.add(s);
    if (s.b === cur) { [s.a, s.b] = [s.b, s.a]; s.pts = s.pts.slice().reverse(); }
    route.push(s); cur = s.b;
  }
  if (route.length < spans.length) warn.push('Трасса разорвана: в ИЧ вошли только ' + route.length + ' из ' + spans.length + ' пролётов. Постройте части отдельно.');
  const order = [route[0].a].concat(route.map(s => s.b));
  const fitBlocked = !!names && names.length !== order.length;
  if (fitBlocked) warn.push('В проекте колодцев: ' + names.length + ', на трассе: ' + order.length + '. Подстановка имён и значений из проекта отключена. Проверьте соответствие колодцев.');
  order.forEach((w, i) => { w.name = !fitBlocked && names && names[i] ? names[i] : 'К-' + (i + 1); });
  let st = 0;
  route.forEach(s => {
    s.a.st = st;
    const poly = [s.a.c].concat(s.pts, [s.b.c]);
    s.pts = s.pts.map(p => Object.assign({}, p));
    for (let i = 1; i < poly.length; i++) { st += dist(poly[i - 1], poly[i]); if (i < poly.length - 1) s.pts[i - 1].st = st; }
    s.len = st - s.a.st; s.b.st = st;
    const m = s.pts.filter(p => p.code === N.pipe && p.suf).map(p => compOf(p.suf)).find(Boolean);
    s.n = m ? m.n : 1; s.d = m ? m.d : 110;
    if (!m) warn.push('Пролёт ' + s.a.name + ' – ' + s.b.name + ': в кодах труб нет состава (_1d110) — принято 1×d110.');
    // У футляра оба конца имеют код 4028. Каждая непрерывная группа
    // рассчитывается отдельно, в том числе поправка за диаметр.
    s.casings = [];
    const topAt=(p,d)=>{
      if(p.heightRole==='invert') throw Error('Точка '+p.n+' — внутренний лоток. Для профиля ТК укажите измеренную отметку верха, оси или наружного низа с диаметром.');
      return p.H+(p.heightRole==='bottom'?d/1000:p.heightRole==='axis'?d/2000:0);
    };
    s.pts.forEach(p => { p.top = topAt(p,p.code===N.cas?compOf(p.suf)?.d||0:compOf(p.suf)?.d||s.d); p.wall = false; });
    for (let i = 0; i < s.pts.length;) {
      if (s.pts[i].code !== N.cas) { i++; continue; }
      const start = i;
      while (i < s.pts.length && s.pts[i].code === N.cas) i++;
      const pts = s.pts.slice(start, i);
      if (pts.length < 2) { warn.push('т.' + pts[0].n + ': одиночный код 4028. Уточните границы футляра.'); continue; }
      const ds = new Set(pts.map(p => compOf(p.suf)).filter(Boolean).map(c => c.d));
      const D = ds.size === 1 ? [...ds][0] : null;
      const clearance = D ? (D - s.d) / 1000 - (CASING_WALL[D] || 0.007) : 0;
      if (!D || clearance < 0) warn.push('т.' + pts[0].n + ': проверьте диаметр футляра. Поправка за диаметр не применена.');
      const drop = s.n === 1 ? Math.max(0, clearance) : 0;
      pts.forEach(p => { p.top = topAt(p,D||0) - drop; });
      s.casings.push({ pts, D, drop, L: pts[pts.length - 1].st - pts[0].st });
    }
    // Старая форма проекта содержит одну пару D/L. Не подставляем её
    // произвольно в первый из нескольких футляров.
    s.cas = s.casings.length === 1 ? s.casings[0] : null;
    s.drop = s.cas ? s.cas.drop : 0;
    if (s.casings.length > 1) warn.push('Пролёт ' + s.a.name + ' – ' + s.b.name + ': отдельных футляров ' + s.casings.length + '. Проверьте их по проекту по отдельности.');
    s.pts[0].wall = s.pts[s.pts.length - 1].wall = true;
  });
  return { order, route, warn, fitBlocked, ends: endw.map(w => w.c.n) };
}


// ---------------- сети по кодам «Абриса» ----------------
// kind: wells — колодцы и пролёты (план, профиль, сверка), line — линия с опорами (план, ведомость), null — пока не обучена
const NETS = [
  { id: 'gnb', name: 'Закрытый переход (ГНБ)', pipe: '4028', own: ['4028'], kind: 'gnb' },
  { id: 'tk', name: 'Телефонная канализация', well: '476', pipe: '478', cas: '4028', neck: '47', pole: '65', own: ['476', '478'], kind: 'wells' },
  { id: 'kk', name: 'Кабельная канализация', well: '4026', pipe: '491', cas: '4028', neck: '46', pole: '65', own: ['4026','46'], kind: null },
  { id: 'no', name: 'Кабель НО / ЭС', pipe: '491', cas: '4028', pole: '65', own: ['491', '65'], kind: 'line' },
  { id: 'kl', name: 'Кабельная линия', pipe: '4021', cas: '4028', own: ['4021'], kind: null },
  { id: 'vod', name: 'Водопровод', well: '4044', pipe: '4041', cas: '4043', chamber: '404', neck: '44', own: ['4044', '4041', '4043', '404', '44'], kind: null },
  { id: 'tep', name: 'Теплосеть', well: '4074', pipe: '4071', cas: '4073', chamber: '407', neck: '47', own: ['4074', '4071', '4073', '407'], kind: null },
  { id: 'kan', name: 'Канализация', well: '4054', pipe: '4051', cas: '4053', chamber: '405', neck: '45', own: ['4054', '4051', '4053', '405', '45'], kind: null },
  { id: 'gaz', name: 'Газопровод', well: '4064', pipe: '4061', cas: '4063', chamber: '406', own: ['4064', '4061', '4063', '406'], kind: null },
  { id: 'vst', name: 'Водосток', well: '4094', pipe: '4091', cas: '4093', chamber: '409', neck: '49', own: ['4094', '4091', '4093', '409', '49'], kind: null },
];
// Для своих сокращений можно также выбрать код любой сети из справочника ИЧ.
for(const n of NETS)for(const [field,title] of [['pipe','трасса'],['well','обечайка'],['cas','футляр'],['neck','горловина'],['chamber','камера']]){
  const code=n[field];if(code && !codeTypes[code])codeTypes[code]=n.name+' · '+title+' ('+code+')';
}
const isSitu = c => /^7\d{2,}$/.test(c);
function directPipePoints(P) {
  const other = new Set();
  for (const p of P) {
    if (p.code === '4028' ? p.dep != null : !isSitu(p.code) && !['99','87'].includes(p.code)) other.add(p.ses ?? p.s ?? 0);
  }
  return P.filter(p => p.code === '4028' && !other.has(p.ses ?? p.s ?? 0));
}
// Исходные связи до фильтрации. Номер из другой сессии и пропуски не образуют ребро.
function surveyLinks(P){
  const by=new Map(P.map(p=>[p.n,p])), edges=[], invalid=[];
  P.forEach((p,i)=>{
    if(!p.link)return;
    for(const [k,r] of p.link.slice(2).split(',').entries()){
      if(!r && k)continue;
      const q=r?by.get(+r):P[i-1];
      if(!q||q===p||q.ses!==p.ses||(q.s||0)!==(p.s||0)||(!r&&p.gap)){
        invalid.push({p,r});continue;
      }
      edges.push([q,p]);
    }
  });
  return {edges,invalid};
}
// У 491 два назначения. Обечайка относится только к своей связной цепочке.
// Опора или явное обозначение НО/ЭС в такой цепочке требует разбора человеком.
function cableGroups(P){
  const kk=new Set(), uncertain=new Set();
  if(!P.some(p=>p.code==='4026'||p.code==='46'))return {kk,uncertain};
  const graph=new Map(P.filter(p=>['491','65','4028','4026','46'].includes(p.code)).map(p=>[p,[]]));
  for(const [a,b] of surveyLinks(P).edges)if(graph.has(a)&&graph.has(b)){
    graph.get(a).push(b);graph.get(b).push(a);
  }
  const seen=new Set();
  for(const start of graph.keys()){
    if(seen.has(start))continue;
    const chain=[start];seen.add(start);
    for(const a of chain)for(const b of graph.get(a))if(!seen.has(b)){seen.add(b);chain.push(b);}
    if(!chain.some(p=>p.code==='4026'||p.code==='46'))continue;
    const ambiguous=chain.some(p=>p.code==='65'||p.code==='491'&&/(?:^|_)(но|эс|no|es)(?:_|$)/.test(compactCode(p.txt).replace(/\.\.[\d,]*/g,'')));
    for(const p of chain){
      if(ambiguous)uncertain.add(p);
      if(!ambiguous||p.code==='4026'||p.code==='46')kk.add(p);
    }
  }
  return {kk,uncertain};
}
// какие сети есть в съёмке: по «своим» кодам; общие коды (4028, 65, 99) относятся к найденной сети
function detectNets(P) {
  const cnt = {}; P.forEach(p => { cnt[p.code] = (cnt[p.code] || 0) + 1; });
  const {kk}=cableGroups(P);
  const found = [];
  NETS.forEach(n => {
    const subset=n.id==='no'?P.filter(p=>!kk.has(p)):n.id==='kk'?[...kk]:P;
    const total=c=>subset===P?cnt[c]:subset.filter(p=>p.code===c).length;
    let own = n.own.filter(c => total(c));
    if (n.id === 'gnb' && !P.some(p => p.code === '4028' && p.dep != null)) own = [];   // ГНБ — только если у точек 4028 есть глубины локатора
    if (n.id === 'no' && !total('491')) own = [];
    if (n.id === 'tep' && !cnt['4074'] && !cnt['4071'] && !cnt['4073'] && !cnt['407']) own = [];   // 47 одна — горловина ТК
    if (!own.length) return;
    const codes = n.kind === 'gnb' ? ['4028'] : [n.well, n.pipe, n.cas, n.neck, n.pole, n.chamber, '99'].filter(Boolean);
    found.push({ net: n, points: subset.filter(p => codes.includes(p.code)).length, codes: own.map(c => c + ' ×' + total(c)).join(', ') });
  });
  // 4028 входит и в другие сети. Отдельно показываем съёмку трубы только
  // при отсутствии конкурирующих кодов сети и глубин в этом выезде.
  const direct = directPipePoints(P);
  if (direct.length) found.push({ net: { id: 'pipe', name: 'Труба / футляр', pipe: '4028', kind: 'pipe' },
    points: direct.length, codes: '4028 ×' + direct.length });
  const known = new Set([].concat(...NETS.map(n => [n.well, n.pipe, n.cas, n.neck, n.pole, n.chamber].filter(Boolean)), ['99']));
  const situ = P.filter(p => isSitu(p.code)).length, unknown = [...new Set(P.filter(p => !known.has(p.code) && !isSitu(p.code)).map(p => p.code))];
  return { found, situ, unknown, kk };
}

// ---------------- линейная сеть с опорами (НО / ЭС) ----------------
const compOf = suf => {   // _2x63, _2d63 — две трубы Ø63; _d63 или _63 — одна труба Ø63
  const m = /(\d+)[dx](\d+)/.exec(suf || ''); if (m) return { n: +m[1], d: +m[2], t: m[1] + 'd' + m[2] };
  const o = /^(?:d|lot)?(\d{2,4})(?:_|$)/.exec(suf || ''); return o ? { n: 1, d: +o[1], t: '1d' + o[1] } : null; };
// Разбираем ссылки до фильтрации сети и объединения точек. Иначе «..» может
// перепрыгнуть за границу выезда или через точку другой коммуникации.
function lineSources(all, N, warn) {
  const by = new Map(all.map(p => [p.n, p])), refs = new Map();
  const {kk,uncertain}=N.id==='no'?cableGroups(all):{kk:new Set(),uncertain:new Set()};
  if(uncertain.size)warn.push('В одной цепочке есть признаки КК и НО / ЭС. Проверьте разделение сетей у т. '+[...uncertain].map(p=>p.n).join(', ')+'.');
  const candidates = all.filter(p => !kk.has(p) && [N.pipe, N.cas, N.pole].includes(p.code));
  const links = new Map(candidates.map(p => [p, []]));
  all.forEach((p, i) => {
    if (!p.link) return;
    const dest = [];
    refs.set(p, dest);
    p.link.slice(2).split(',').forEach((r, k) => {
      if (!r && k) return;
      const q = r ? by.get(+r) : all[i - 1];
      if (!q || q.ses !== p.ses || (q.s || 0) !== (p.s || 0) || (!r && p.gap)) {
        if (links.has(p)) warn.push('т.' + p.n + ': связь «..' + r + '» пропущена. Нет однозначной точки в этом выезде. Проверьте «Связи».');
        return;
      }
      if (q === p) { if (links.has(p)) warn.push('т.' + p.n + ' ссылается на себя.'); return; }
      dest.push(q);
      if (links.has(p)) links.get(p).push(q);
      if (links.has(q)) links.get(q).push(p);
    });
  });
  // Код 4028 общий. Анализируем каждую цепочку 4028 отдельно, включая оба
  // приямка без глубины. Футляры с явной привязкой к НО остаются на плане.
  const visited = new Set(), excluded = new Set();
  let excludedGnb = 0;
  candidates.forEach(p => {
    if (p.code !== N.cas || visited.has(p)) return;
    const group = [p]; visited.add(p);
    let attached = false, foreign = false;
    for (const v of group) for (const q of links.get(v)) {
      if (q.code === N.cas) {
        if (!visited.has(q)) { visited.add(q); group.push(q); }
      } else if (q.code === N.pipe || q.code === N.pole) attached = true;
      else if (q.code === '478' || q.code === '476') foreign = true;
    }
    const gnb = group.some(q => q.dep != null);
    if (!attached && (gnb || foreign)) {
      group.forEach(q => excluded.add(q));
      if (gnb) excludedGnb += group.length;
    } else if (gnb || foreign) {
      warn.push('Цепочка 4028 от т.' + p.n + ' связана с НО и имеет признаки другой сети. Проверьте её принадлежность.');
    } else if (!attached) {
      warn.push('Футляр от т.' + p.n + ' не связан кодами с НО. Проверьте принадлежность участка.');
    }
  });
  if (excludedGnb) warn.push('Отдельный ГНБ исключён из НО. Точек 4028: ' + excludedGnb + '.');
  if (excluded.size > excludedGnb) warn.push('Исключены точки футляров ТК: ' + (excluded.size - excludedGnb) + '.');
  return { sources: candidates.filter(p => !excluded.has(p)), refs, excludedGnb };
}

// Один узел может иметь только одно измерение из каждого выезда. Не объединяем
// неоднозначные группы и цепочки A–B–C, в которых A и C дальше допуска.
function lineJoints(points, N, tol, warn, ambiguous) {
  const gone = new Map();
  if (!(tol > 0) || !points.some(p => p.ses !== points[0].ses)) return gone;
  const cells = new Map(), near = new Map(points.map(p => [p, []]));
  for (const p of points) {
    const x = Math.floor(p.x / tol), y = Math.floor(p.y / tol);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const bucket = cells.get((x + dx) + ',' + (y + dy));
      if (bucket) for (const q of bucket) if (p.ses !== q.ses && dist(p, q) <= tol + 1e-9) {
        near.get(p).push(q); near.get(q).push(p);
      }
    }
    const key = x + ',' + y;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  const seen = new Set();
  for (const p of points) {
    if (seen.has(p) || !near.get(p).length) continue;
    const group = [p]; seen.add(p);
    for (const a of group) for (const b of near.get(a)) if (!seen.has(b)) { seen.add(b); group.push(b); }
    if (group.some(a => near.get(a).length !== group.length - 1)) {
      group.forEach(a => ambiguous.add(a));
      warn.push('Неоднозначная стыковка т. ' + group.map(a => a.n).join(', ') + '. Точки оставлены раздельно. Проверьте допуск и «Связи».');
      continue;
    }
    const main = group.find(a => a.code === N.pole) || p;
    for (const a of group) if (a !== main) {
      if (main.H == null && a.H != null && a.code === main.code && dist(a, main) < 1e-6) main.H = a.H;
      gone.set(a, main);
    }
  }
  return gone;
}

// Разбиваем наложенные участки разных выездов по фактически снятым вершинам.
// Допуск стыковки пикетов здесь не является шириной коридора: две параллельные
// траншеи нельзя считать одной. EPS компенсирует только погрешность вычислений.
function splitRepeatedSpans(edges, raw, keyOf, warn, ambiguous) {
  const EPS = 1e-7, adj = new Map(), uncertain = new Set();
  const segments = [...edges.values()].filter(e => !e.manual);
  if (!segments.some(e => e.ses !== segments[0].ses)) return 0;
  // Положительное пересечение строго коллинеарных отрезков в метрах от a.
  function overlap(a, b, c, d) {
    const L = dist(a, b);
    if (L < EPS) return null;
    const dx = (b.x - a.x) / L, dy = (b.y - a.y) / L;
    const x = p => (p.x - a.x) * dx + (p.y - a.y) * dy;
    const y = p => (p.x - a.x) * dy - (p.y - a.y) * dx;
    if (Math.abs(y(c)) > EPS || Math.abs(y(d)) > EPS) return null;
    const u = x(c), v = x(d), lo = Math.max(0, Math.min(u, v)), hi = Math.min(L, Math.max(u, v));
    return hi - lo > EPS ? { lo, hi, L, u, v } : null;
  }
  function compatible(e, f) {
    if (e.ses === f.ses || !e.comp || !f.comp || e.comp.t !== f.comp.t || e.cas !== f.cas) return false;
    const [a, b] = raw.get(e), [c, d] = raw.get(f);
    if (![a, b, c, d].every(p => p.code === a.code && p.H != null && (!p.suf || compOf(p.suf)?.t === e.comp.t))) return false;
    // Проверяем исходные координаты, чтобы сближение концов при стыковке не
    // скрыло смещение параллельных трасс. Высоты сравниваем на обоих краях:
    // разность линейных интерполяций между ними максимальна на одном из краёв.
    const interval = overlap(a, b, c, d);
    if (!interval) return false;
    const { lo, hi, L, u, v } = interval;
    return [lo, hi].every(t => {
      const h1 = a.H + (b.H - a.H) * t / L;
      const h2 = c.H + (d.H - c.H) * (t - u) / (v - u);
      return Math.abs(h1 - h2) <= 0.10 + 1e-9;
    });
  }
  // Отсеиваем пары с непересекающимися габаритами ещё до расчёта проекций.
  const boxes = segments.map(e => ({ e, x0: Math.min(e.a.x,e.b.x), x1: Math.max(e.a.x,e.b.x),
    y0: Math.min(e.a.y,e.b.y), y1: Math.max(e.a.y,e.b.y) })).sort((a,b) => a.x0 - b.x0);
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i], e = a.e;
    for (let j = i + 1; j < boxes.length && boxes[j].x0 <= a.x1 + EPS; j++) {
      const b = boxes[j], f = b.e;
      if (b.y0 > a.y1 + EPS || a.y0 > b.y1 + EPS || !overlap(e.a, e.b, f.a, f.b)) continue;
      if (!adj.has(e)) adj.set(e, []);
      if (!adj.has(f)) adj.set(f, []);
      adj.get(e).push(f); adj.get(f).push(e);
      if (!compatible(e, f)) { uncertain.add(e); uncertain.add(f); }
    }
  }
  // Обрабатываем группу целиком. Если часть наложения спорна, оставляем все её
  // связи нетронутыми, чтобы не потерять один из вариантов при разбиении.
  let duplicates = 0;
  const visited = new Set();
  for (const e of segments) {
    if (visited.has(e) || !adj.has(e)) continue;
    const group = [e]; visited.add(e);
    for (const v of group) for (const q of adj.get(v)) if (!visited.has(q)) { visited.add(q); group.push(q); }
    if (group.every(f => f.ses === e.ses)) continue;
    const axis = p => ((p.x - e.a.x)*(e.b.x - e.a.x) + (p.y - e.a.y)*(e.b.y - e.a.y)) / e.len;
    const points = [...new Set(group.flatMap(f => [f.a, f.b]))].sort((a,b) => axis(a) - axis(b));
    const label = 'Наложение съёмок у т.' + e.a.n + '–' + e.b.n + '. ';
    if (group.some(f => uncertain.has(f)) || points.some((p,i) => ambiguous.has(p) || (i && axis(p) - axis(points[i-1]) <= EPS))) {
      warn.push(label + 'Участки оставлены раздельно. Проверьте коды, состав, отметки и связи.');
      continue;
    }
    const pos = new Map(points.map((p,i) => [p,i])), pieces = new Map();
    let repeated = 0;
    for (const f of group) {
      const end = pos.get(f.b), step = end > pos.get(f.a) ? 1 : -1;
      for (let i = pos.get(f.a); i !== end; i += step) {
        const a = points[i], b = points[i + step], k = keyOf(a,b);
        if (pieces.has(k)) repeated += dist(a,b);
        else pieces.set(k, { ...f, a, b, len: dist(a,b) });
      }
    }
    for (const f of group) edges.delete(keyOf(f.a,f.b));
    for (const [k,piece] of pieces) edges.set(k,piece);
    duplicates += new Set(group.map(f => f.ses)).size - 1;
    warn.push(label + 'Повторно снятые отрезки учтены один раз. Исключено из суммы ' + fnum(repeated) + ' м.');
  }
  return duplicates;
}

// Для разбивки разных сетей сначала разрешаем ссылки на полном списке выезда.
// Стыковка и учёт повторных отрезков такие же, как при оформлении НО.
function networkGraph(P0, net, opt, pairs) {
  const N = net, warn = [];
  opt = opt || {};
  const all = P0.map(p => Object.assign({ ses: p.s || 0 }, p)).sort((a, b) => a.n - b.n);
  let sources, refs, excludedGnb;
  if (pairs) {
    sources=all; refs=new Map(all.map(p=>[p,[]]));
    const by=new Map(all.map(p=>[p.n,p]));
    for(const [a,b] of pairs)refs.get(by.get(b.n)).push(by.get(a.n));
  } else ({ sources, refs, excludedGnb } = lineSources(all, N, warn));
  if (!sources.length) throw new Error('В съёмке нет точек сети ' + N.name + '.');
  // Храним исходные измерения отдельно от редактируемых точек ИЧ, включая все выезды.
  const original = sources.map(p => Object.assign({}, p));
  const join = opt.join == null ? 0.1 : +opt.join;
  const ambiguous = new Set(), gone = lineJoints(sources, N, join, warn, ambiguous);
  const root = p => gone.get(p) || p, P = sources.filter(p => !gone.has(p));
  const sourcePairs = sources.map((p, i) => ({ source: original[i], point: root(p) }));
  const noHeight = P.filter(p => p.H == null);
  if (noHeight.length) warn.push('Без отметки H: ' + noHeight.length + ' т. (' + noHeight.slice(0, 15).map(p => p.n).join(', ') + (noHeight.length > 15 ? '…' : '') + '). На плане сохранены X/Y, высоты в каталоге оставлены пустыми.');
  const sourceSet = new Set(sources), edgeMap = new Map(), rawEdges = new Map();
  const originalByN = new Map(original.map(p => [p.n, p]));
  let duplicates = 0, manAdd = 0, manCut = 0;
  const keyOf = (a, b) => Math.min(a.n, b.n) + '-' + Math.max(a.n, b.n);
  function putEdge(q, p, manual) {
    const a = root(q), b = root(p), key = keyOf(a, b), len = dist(a, b);
    if (a === b || len < 1e-9) { warn.push('Нулевая длина т.' + q.n + '–' + p.n + '. Отрезок пропущен.'); return; }
    // Признак футляра и состав берём из исходного выезда. На стыке координаты
    // могут принадлежать опоре или трубе, снятой в другой день.
    const cas = p.code === N.cas && q.code === N.cas;
    const comp = cas ? (compOf(p.suf) || compOf(q.suf)) : [p, q].filter(z => z.code === N.pipe).map(z => compOf(z.suf)).find(Boolean) || null;
    const old = edgeMap.get(key);
    if (old) {
      if (manual) return;
      duplicates++;
      if (cas !== old.cas || (old.comp && comp && old.comp.t !== comp.t))
        warn.push('Разный состав повторного отрезка ' + key + '. Сохранён первый вариант. Проверьте съёмки.');
      else if (!old.comp && comp) old.comp = comp;
      return;
    }
    const edge = { a, b, cas, comp, len, ses: p.ses, manual: !!manual };
    edgeMap.set(key, edge);
    if (!manual) rawEdges.set(edge, [originalByN.get(q.n), originalByN.get(p.n)]);
    if (manual) manAdd++;
  }
  for (const p of sources) for (const q of refs.get(p) || []) {
    if (sourceSet.has(q)) putEdge(q, p, false);
    else warn.push('т.' + p.n + ': т.' + q.n + ' не относится к НО. Связь пропущена.');
  }
  // Для сохранённых правок принимаем координаты любого измерения объединённого
  // узла. Если разные узлы имеют один ключ, не выбираем произвольно последний.
  const coord = new Map();
  for (const p of sources) {
    const k = p.x.toFixed(3) + ',' + p.y.toFixed(3), v = root(p);
    coord.set(k, coord.has(k) && coord.get(k) !== v ? null : v);
  }
  const cutPieces = new Set(), cutApplied = new Set(), additions = [];
  for (const action of ['cut', 'add']) for (const c of opt[action] || []) {
    const a = coord.get(c[0]), b = coord.get(c[1]);
    if (!a || !b || a === b) { warn.push('Не удалось однозначно восстановить ручную связь ' + c.join(' — ') + '. Проверьте «Связи».'); continue; }
    if (action === 'add') additions.push([a,b]);
    else cutPieces.add(keyOf(a,b));
  }
  // Сохранённая правка могла относиться к исходному ребру или к его части
  // после разбиения. Ручные добавления не участвуют в автостыковке.
  for (const k of cutPieces) if (edgeMap.delete(k)) cutApplied.add(k);
  if (join > 0) duplicates += splitRepeatedSpans(edgeMap, rawEdges, keyOf, warn, ambiguous);
  for (const k of cutPieces) if (edgeMap.delete(k)) cutApplied.add(k);
  manCut = cutApplied.size;
  for (const [a,b] of additions) putEdge(a, b, true);
  const edges = Array.from(edgeMap.values());
  return {P,edges,warn,sourcePairs,joined:gone.size,duplicates,excludedGnb,missingH:noHeight.length,manAdd,manCut};
}
function buildLine(P0, net, names, opt) {
  const N=net, graph=networkGraph(P0,net,opt), {P,edges,warn}=graph;
  if (!edges.length) warn.push('Точки не соединены. Проверьте коды или задайте отрезки кнопкой «Связи».');
  // труба между концом футляра и опорой: состав берём у соседней трубы (через футляр или с другой стороны)
  for (let pass = 0; pass < 3; pass++) edges.forEach(e => {
    if (e.cas || e.comp) return;
    const nb = edges.filter(f => f !== e && !f.cas && f.comp && (f.a === e.a || f.b === e.a || f.a === e.b || f.b === e.b));
    if (nb.length) { e.comp = nb[0].comp; return; }
    // за футляром: футляр → его другой конец → труба
    for (const v of [e.a, e.b]) {
      const fc = edges.find(f => f.cas && (f.a === v || f.b === v)); if (!fc) continue;
      const w = fc.a === v ? fc.b : fc.a, pe = edges.find(f => f !== fc && !f.cas && f.comp && (f.a === w || f.b === w));
      if (pe) { e.comp = pe.comp; return; }
    }
  });
  const deg = new Map(P.map(p => [p, 0])); edges.forEach(e => { deg.set(e.a, deg.get(e.a) + 1); deg.set(e.b, deg.get(e.b) + 1); });
  P.filter(p => deg.get(p) === 0).forEach(p => warn.push('т.' + p.n + ' (' + p.code + ') ни с чем не соединена.'));
  // участки: цепочки рёбер одного вида и состава через узлы степени 2 (опора — всегда граница)
  const adj = new Map(P.map(p => [p, []])); edges.forEach(e => { adj.get(e.a).push(e); adj.get(e.b).push(e); });
  const visited = new Set();
  let parts = 0;
  for (const p of P) if (!visited.has(p) && deg.get(p)) {
    const group = [p]; visited.add(p); parts++;
    for (const q of group) for (const e of adj.get(q)) {
      const v = e.a === q ? e.b : e.a;
      if (!visited.has(v)) { visited.add(v); group.push(v); }
    }
  }
  if (parts > 1) warn.push('Несвязанных частей трассы: ' + parts + '. Проверьте стыки в режиме «Связи».');
  const same = (e, f) => e.cas === f.cas && (e.comp && e.comp.t) === (f.comp && f.comp.t);
  const used = new Set(), runs = [];
  edges.forEach(e0 => {
    if (used.has(e0)) return; used.add(e0);
    let pts = [e0.a, e0.b], es = [e0];
    const grow = (end, sign) => { for (;;) {
      const v = sign > 0 ? pts[pts.length - 1] : pts[0];
      if (v.code === N.pole || deg.get(v) !== 2) return;
      const f = adj.get(v).find(x => !used.has(x)); if (!f || !same(f, e0)) return;
      used.add(f); const w = f.a === v ? f.b : f.a;
      if (sign > 0) { pts.push(w); es.push(f); } else { pts.unshift(w); es.unshift(f); }
    } };
    grow(null, 1); grow(null, -1);
    runs.push({ pts, cas: e0.cas, comp: e0.comp, len: es.reduce((t, x) => t + x.len, 0) });
  });
  // разделы ведомости: от опоры (или развилки, или конца) до следующей — независимо от футляров
  const usedS = new Set(), secs = [];
  edges.forEach(e0 => {
    if (usedS.has(e0)) return; usedS.add(e0);
    const pts = [e0.a, e0.b], es = [e0];
    for (const sign of [1, -1]) for (;;) {
      const v = sign > 0 ? pts[pts.length - 1] : pts[0];
      if (v.code === N.pole || deg.get(v) !== 2) break;
      const f = adj.get(v).find(x => !usedS.has(x)); if (!f) break;
      usedS.add(f); const w = f.a === v ? f.b : f.a;
      if (sign > 0) { pts.push(w); es.push(f); } else { pts.unshift(w); es.unshift(f); }
    }
    const pipeT = [...new Set(es.filter(x => !x.cas).map(x => x.comp ? x.comp.t : '?'))].filter((t, i, a) => t !== '?' || a.length === 1), casT = [...new Set(es.filter(x => x.cas).map(x => x.comp ? x.comp.t : '?'))];
    secs.push({ pts, len: es.reduce((t, x) => t + x.len, 0), casLen: es.filter(x => x.cas).reduce((t, x) => t + x.len, 0), pipeT, casT });
  });
  const poles = P.filter(p => p.code === N.pole);
  poles.forEach((p, i) => { p.name = names && names[i] ? names[i] : (opt && opt.pref != null && opt.pref !== '' ? opt.pref : 'оп.') + (i + 1); });
  const label = p => p.code === N.pole ? p.name : (p.pk ? 'пк ' + p.pk : 'т.' + p.n);
  secs.forEach(r => { if (r.pts[0].code !== N.pole && r.pts[r.pts.length - 1].code === N.pole) { r.pts.reverse(); } });
  const relabel = () => { runs.forEach(r => { r.from = label(r.pts[0]); r.to = label(r.pts[r.pts.length - 1]); }); secs.forEach(r => { r.from = label(r.pts[0]); r.to = label(r.pts[r.pts.length - 1]); }); }; relabel();
  const ord = p => p.code === N.pole ? poles.indexOf(p) : 1e6 + p.n;
  secs.sort((a, b) => ord(a.pts[0]) - ord(b.pts[0]) || ord(a.pts[a.pts.length - 1]) - ord(b.pts[b.pts.length - 1]));
  // итоги по составу
  const tot = {}; runs.forEach(r => { const k = (r.cas ? 'футляр ' : 'труба ') + (r.comp ? r.comp.t : '(состав не указан)'); tot[k] = (tot[k] || 0) + r.len; });
  if (runs.some(r => !r.comp)) {
    const bad = {}, empty = P.filter(p => (p.code === N.pipe || p.code === N.cas) && !p.suf).length;
    P.forEach(p => { if ((p.code === N.pipe || p.code === N.cas) && p.suf && !compOf(p.suf)) bad['_' + p.suf] = (bad['_' + p.suf] || 0) + 1; });
    const list = Object.keys(bad).slice(0, 6).map(k => k + ' ×' + bad[k]).join(', ');
    warn.push('Состав труб не найден у части участков — они подписаны «состав не указан». ' + (empty ? 'Точек труб и футляров без доп. кода: ' + empty + '. ' : '') + (list ? 'Не распознаны доп. коды: ' + list + '. ' : '') + 'Ожидается вид _1d63, _2x110 или _63.');
  }
  return { kind: 'line', net: N, points: P, poles, edges, runs, secs, tot, warn, sourcePairs:graph.sourcePairs, joined:graph.joined, duplicates:graph.duplicates, excludedGnb:graph.excludedGnb, missingH:graph.missingH, relabel, manAdd:graph.manAdd, manCut:graph.manCut };
}
function drawLine(D, m, opt) {
  // слои и подписи — как в принятых ИЧ МГГТ: номера точек, промеры между точками (1 знак), «2ПНД трубы d110», «оп.N»
  const L2 = { pipe: 'Кабель НО', cas: 'Футляры', pole: 'Опоры НО', txt: 'длины', otm: 'Отметки', num: 'Номера точек', dim: 'Промеры', vyn: 'П_НО (выноски)' };
  const seg = (a, b) => { let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180; const u = unit(a, b); return { ang, n: [-u[1], u[0]], len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; };
  m.runs.forEach(r => {
    const c = r.pts.map(p => [p.x, p.y]);
    D.poly(L2.pipe, c, r.cas ? 5 : 1);
    if (r.cas) {
      const hw = 0.25, left = [], right = [];
      c.forEach((p, i) => { const q = unit(c[Math.max(i - 1, 0)], c[Math.min(i + 1, c.length - 1)]); left.push([p[0] - q[1] * hw, p[1] + q[0] * hw]); right.push([p[0] + q[1] * hw, p[1] - q[0] * hw]); });
      D.poly(L2.cas, left.concat(right.reverse()), 5, true);
    }
    // подпись состава — на самом длинном отрезке участка, с другой стороны от промеров
    let bi = 1, bl = -1; for (let i = 1; i < c.length; i++) { const l = Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); if (l > bl) { bl = l; bi = i; } }
    const g = seg(c[bi - 1], c[bi]), mx = (c[bi - 1][0] + c[bi][0]) / 2, my = (c[bi - 1][1] + c[bi][1]) / 2;
    const comp = r.comp, t1 = comp ? (r.cas ? comp.n + 'ПНД трубы' : comp.n + 'ПНД') : '?', t2 = comp ? 'd' + comp.d : '';
    // «вниз» по тексту (с учётом поворота): вторая строка всегда под первой
    const ar = g.ang * Math.PI / 180, dn = [Math.sin(ar), -Math.cos(ar)], side = opt.dims ? 1 : -1;   // промеры сверху, состав — снизу
    const bx = mx + dn[0] * side * 0.9, by = my + dn[1] * side * 0.9;
    if (bl >= 3) {
      if (r.cas) { D.text(L2.txt, t1, bx, by, 0.8, g.ang, 1, 5); D.text(L2.txt, t2, bx + dn[0] * 1.1, by + dn[1] * 1.1, 0.8, g.ang, 1, 5); }
      else D.text(L2.txt, t1 + ' ' + t2, bx, by, 0.8, g.ang, 1, 7);
    }
  });
  if (opt.dims) m.edges.forEach(e => {   // промеры: длина каждого отрезка между соседними точками, 1 знак
    const a = [e.a.x, e.a.y], b = [e.b.x, e.b.y], g = seg(a, b); if (g.len < 0.05) return;
    const ar = g.ang * Math.PI / 180, up = [-Math.sin(ar), Math.cos(ar)], mx = (a[0] + b[0]) / 2 + up[0] * 0.45, my = (a[1] + b[1]) / 2 + up[1] * 0.45;
    D.text(L2.dim, fnum(e.len, 1), mx, my, g.len < 1.5 ? 0.5 : 0.8, g.ang, 1, 7);
  });
  if (opt.nums) m.points.forEach(p => { D.circle(L2.num, p.x, p.y, 0.15, 7); D.text(L2.num, String(p.n), p.x + 0.3, p.y + 0.35, 0.6, 0, 0, 3); });
  m.poles.forEach(p => { D.circle(L2.pole, p.x, p.y, 0.35, 1); D.line(L2.vyn, p.x, p.y, p.x + 2.2, p.y + 2.2, 2); D.text(L2.vyn, p.name, p.x + 2.4, p.y + 2.4, 1.0, 0, 0, 2); });
  if (opt.marks) m.points.forEach(p => { if (p.code !== m.net.pole && p.H != null) D.text(L2.otm, fnum(p.H), p.x + 0.3, p.y - 0.45, 0.4, 0, 0, 3); });
}
// надписи листа: КС, договор, длины — как на ваших ИЧ
function drawNotes(D, m, info, x0, y0) {
  const L3 = 'Надписи', trench = m.edges.reduce((t, e) => t + e.len, 0);
  const lines = [];
  if (info.ks) lines.push('КС N' + info.ks);
  if (info.contract) lines.push('N Договора ' + info.contract);
  lines.push('L траншеи - ' + fnum(trench, 1) + 'м');
  if (info.cableL) lines.push('L кабеля ' + info.cableL);
  lines.forEach((t, i) => D.text(L3, t, x0, y0 - i * 5, 3.0, 0, 0, 7));
  // условные обозначения
  const y = y0 - lines.length * 5 - 6, L4 = 'Условные обозначения';
  D.text(L4, 'Условные обозначения', x0, y, 3.5, 0, 0, 7);
  D.line(L4, x0, y - 6, x0 + 12, y - 6, 1); D.text(L4, '— кабель в ПНД трубе', x0 + 14, y - 6, 2.5, 0, 0, 7);
  D.poly(L4, [[x0, y - 11.5], [x0 + 12, y - 11.5], [x0 + 12, y - 12.5], [x0, y - 12.5]], 5, true); D.text(L4, '— футляр ПНД', x0 + 14, y - 12, 2.5, 0, 0, 7);
  D.circle(L4, x0 + 6, y - 18, 0.9, 1); D.text(L4, '— опора освещения', x0 + 14, y - 18, 2.5, 0, 0, 7);
  return trench;
}
function drawLineTable(D, m, x0, y0) {
  const heads = ['№', 'От', 'До', 'Труба', 'Длина, м', 'в т.ч. футляр'], wd = [8, 22, 22, 22, 18, 30], rh = 7, L3 = 'Текст и таблицы';
  D.text(L3, 'Ведомость участков — ' + m.net.name, x0, y0 + 5, 3.0, 0, 0, 7);
  const rows = [heads].concat(m.secs.map((r, i) => [String(i + 1), r.from, r.to, r.pipeT.join(', ') || '—', fnum(r.len), r.casLen ? fnum(r.casLen) + (r.casT.some(t => t !== '?') ? ' (' + r.casT.filter(t => t !== '?').join(', ') + ')' : '') : '—']));
  const xs = [x0]; wd.forEach(v => xs.push(xs[xs.length - 1] + v));
  for (let r = 0; r <= rows.length; r++) D.line(L3, xs[0], y0 - r * rh, xs[xs.length - 1], y0 - r * rh, 7);
  xs.forEach(x => D.line(L3, x, y0, x, y0 - rows.length * rh, 7));
  rows.forEach((row, r) => row.forEach((v, c) => D.text(L3, v, (xs[c] + xs[c + 1]) / 2, y0 - r * rh - rh / 2, 2.2, 0, 1, 7)));
  // итоги и опоры — колонкой справа от таблицы
  const x1 = xs[xs.length - 1] + 15; let y = y0;
  D.text(L3, 'Итого по составу', x1, y + 5, 3.0, 0, 0, 7);
  Object.keys(m.tot).sort().forEach(k => { D.text(L3, k + ' — ' + fnum(m.tot[k]) + ' м', x1, y - rh / 2, 2.5, 0, 0, 7); y -= rh; });
  D.text(L3, 'Опор: ' + m.poles.length, x1, y - rh / 2, 2.5, 0, 0, 7);
  y -= rh * 2; D.text(L3, 'Опоры', x1, y + 2, 3.0, 0, 0, 7);
  m.poles.forEach(p => { y -= rh * 0.8; D.text(L3, p.name + ' — т.' + p.n + (p.H == null ? '' : ', отм. ' + fnum(p.H)), x1, y, 2.2, 0, 0, 7); });
  // ширина колонки — по самой длинной строке (≈0,62 высоты на знак)
  const longest = Math.max(16 * 3.0, ...Object.keys(m.tot).map(k => (k.length + 12) * 2.5), ...m.poles.map(p => (p.name.length + 22) * 2.2)) * 0.62;
  return x1 + longest + 15;
}

// ---------------- сверка с проектом ----------------
function compare(order, route, proj, tol) {
  const rows = [];
  const add = (el, par, pv, fv, d, used, note, kind) => rows.push({ el, par, pv, fv, d, used, note, kind });
  const nm = (el, par, pv, fv) => {
    if (pv == null || fv == null) { add(el, par, pv == null ? '—' : fnum(pv), fv == null ? '—' : fnum(fv), '', fv == null ? '—' : fnum(fv), pv == null ? 'нет в проекте' : 'нет в съёмке', 'none'); return fv; }
    fv = rnd(fv); const d = rnd(fv - pv); let used = fv, note, kind;
    if (Math.abs(d) < 0.005) { note = 'совпадает'; kind = 'ok'; }
    else if (tol != null && Math.abs(d) <= tol + 1e-9) { used = pv; note = 'принято по проекту'; kind = 'fit'; }
    else { note = 'по факту' + (tol != null ? ', больше допуска' : ''); kind = 'diff'; }
    add(el, par, fnum(pv), fnum(fv), sgn(d), fnum(used), note, kind); return used;
  };
  const tx = (el, par, pv, fv) => add(el, par, String(pv), String(fv), '', String(fv), String(pv) === String(fv) ? 'совпадает' : 'ОТЛИЧАЕТСЯ, на ИЧ по факту', String(pv) === String(fv) ? 'ok' : 'bad');
  const PW = proj.wells || [], PS = proj.spans || [];
  rows.fitBlocked = PW.length !== order.length;
  if (rows.fitBlocked) {
    // При пропущенном колодце соответствие по порядку уже недостоверно.
    // Не меняем ни отметки, ни длины, ни промежуточный пикетаж.
    add('Трасса', 'Число колодцев', PW.length, order.length, '', order.length, 'Подстановка отключена. Сопоставьте колодцы вручную.', 'bad');
    const total = a => a.reduce((t, s) => t + rnd(s.len), 0);
    if (PS.length && PS.every(s => s.len != null)) {
      const pv = total(PS), fv = total(route);
      add('Трасса', 'Общая длина', fnum(pv), fnum(fv), sgn(fv - pv), fnum(fv), 'по факту', 'info');
    }
    return rows;
  }
  order.forEach((w, i) => {
    const pw = PW[i]; if (!pw) return; const el = pw.name || w.name;
    if (pw.type) tx(el, 'Тип колодца', pw.type, w.type);
    const fin = i > 0 ? route[i - 1].pts[route[i - 1].pts.length - 1] : null, fout = i < route.length ? route[i].pts[0] : null;
    const fneck = w.plate != null ? w.top - w.plate : null;
    const top = nm(el, 'Обечайка', pw.top, w.top), bot = nm(el, 'Дно', pw.bottom, w.bottom), neck = nm(el, 'Горловина (Нг.)', pw.neck, fneck);
    if (pw.top != null && pw.bottom != null && w.bottom != null) add(el, 'Глубина (обечайка − дно)', fnum(pw.top - pw.bottom), fnum(rnd(w.top) - rnd(w.bottom)), sgn(rnd(w.top) - rnd(w.bottom) - (pw.top - pw.bottom)), fnum(top - bot), 'производная', 'info');
    if (fin) fin.top = nm(el, 'Верх трубы, вход', pw.pipe_in, fin.top);
    if (fout) fout.top = nm(el, 'Верх трубы, выход', pw.pipe_out, fout.top);
    w.top = top; w.bottom = bot; w.plate = neck != null ? top - neck : null;
  });
  const lens = [];
  route.forEach((s, i) => {
    const ps = PS[i]; if (!ps) { lens.push(s.len); return; }
    const el = s.a.name + ' – ' + s.b.name;
    if (ps.n && ps.d) tx(el, 'Трубы', ps.n + '×d' + ps.d, s.n + '×d' + s.d);
    lens.push(nm(el, 'Длина пролёта', ps.len, s.len));
    const planned = Array.isArray(ps.casings) ? ps.casings : (ps.casing && ps.casing.D ? [ps.casing] : []);
    const actual = s.casings || (s.cas ? [s.cas] : []);
    if (planned.length !== actual.length)
      add(el, 'Число футляров', planned.length, actual.length, '', actual.length, 'Уточните соответствие. Длины взяты по съёмке.', 'bad');
    actual.forEach((fc, j) => {
      const pc = planned.length === actual.length ? planned[j] : null;
      const suffix = actual.length > 1 ? ' №' + (j + 1) : '';
      if (pc) tx(el, 'Футляр' + suffix, 'd' + pc.D, 'd' + (fc.D || '?'));
      else add(el, 'Футляр' + suffix, '—', 'd' + (fc.D || '?'), '', 'd' + (fc.D || '?'), 'без привязки к проекту', 'none');
      fc.L = nm(el, 'Длина футляра' + suffix, pc ? pc.L : null, fc.L);
    });
  });
  const ptot = PS.reduce((t, p) => t + (p.len || 0), 0), ftot = route.reduce((t, s) => t + rnd(s.len), 0);
  if (ptot) add('Трасса', 'Общая длина', fnum(ptot), fnum(ftot), sgn(ftot - ptot), fnum(lens.reduce((t, v) => t + v, 0)), 'производная', 'info');
  let cur = 0;
  route.forEach((s, i) => { const f = lens[i] / s.len, a0 = s.a.st; s.pts.forEach(p => { p.st = cur + (p.st - a0) * f; }); s.a.st = cur; cur += lens[i]; s.len = lens[i]; });
  route[route.length - 1].b.st = cur;
  return rows;
}

// ---------------- примитивы чертежа ----------------
function Dwg() { this.e = []; this.box = {}; }
Dwg.prototype.line = function (l, x1, y1, x2, y2, c) { this.e.push({ t: 'L', l, c, p: [[x1, y1], [x2, y2]] }); };
Dwg.prototype.poly = function (l, p, c, closed) { this.e.push({ t: 'P', l, c, p, closed: !!closed }); };
Dwg.prototype.circle = function (l, x, y, r, c) { this.e.push({ t: 'C', l, c, x, y, r }); };
Dwg.prototype.text = function (l, s, x, y, h, ang, al, c) { this.e.push({ t: 'T', l, c, s: String(s).replace(/[∅⌀Ø]/g, '%%c'), x, y, h: h || 2.5, ang: ang || 0, al: al == null ? 1 : al }); };
Dwg.prototype.mark = function (name, from) { // запомнить рамку части чертежа для вкладок
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;   // циклом: на большой геоподоснове Math.min(...xs) переполняет стек
  const ext = (x, y) => { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; };
  for (let i = from; i < this.e.length; i++) { const e = this.e[i]; if (e.p) e.p.forEach(q => ext(q[0], q[1])); else ext(e.x, e.y); }
  if (isFinite(a)) this.box[name] = [a, b, c, d];
};
const unit = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

function drawPlan(D, order, route) {
  const xy = p => [p.x, p.y], dirs = new Map();
  const add = (w, u) => { if (!dirs.has(w)) dirs.set(w, []); dirs.get(w).push(u); };
  route.forEach(s => {
    const poly = [xy(s.a.c)].concat(s.pts.map(xy), [xy(s.b.c)]);
    D.poly(L.route, poly, 7);
    add(s.a, poly.length > 3 ? unit(poly[1], poly[2]) : unit(poly[0], poly[poly.length - 1]));
    add(s.b, poly.length > 3 ? unit(poly[poly.length - 3], poly[poly.length - 2]) : unit(poly[0], poly[poly.length - 1]));
    let half = s.len / 2, acc = 0, mx = poly[0][0], my = poly[0][1], u = [1, 0];
    for (let i = 1; i < poly.length; i++) {
      const d = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
      if (acc + d >= half) { u = unit(poly[i - 1], poly[i]); const k = half - acc; mx = poly[i - 1][0] + u[0] * k; my = poly[i - 1][1] + u[1] * k; break; }
      acc += d;
    }
    let nx = u[1], ny = -u[0];
    if ((Math.abs(u[1]) > Math.abs(u[0]) && nx < 0) || (Math.abs(u[1]) <= Math.abs(u[0]) && ny > 0)) { nx = -nx; ny = -ny; }
    const lx = mx + nx * 4, ly = my + ny * 4, up = ly >= my;
    D.line(L.txt, mx, my, lx, ly, 7); D.line(L.txt, lx - 2.2, ly, lx + 2.2, ly, 7);
    D.text(L.txt, String(s.n), lx, ly + (up ? 2.3 : -0.8), 1.0, 0, 1, 7);
    D.text(L.txt, fnum(s.len), lx, ly + (up ? 0.8 : -2.3), 1.0, 0, 1, 7);
    (s.casings || (s.cas ? [s.cas] : [])).forEach((cas, index) => {
      const c = cas.pts.map(xy), hw = 0.4, left = [], right = [];
      c.forEach((p, i) => { const q = unit(c[Math.max(i - 1, 0)], c[Math.min(i + 1, c.length - 1)]); left.push([p[0] - q[1] * hw, p[1] + q[0] * hw]); right.push([p[0] + q[1] * hw, p[1] - q[0] * hw]); });
      D.poly(L.cas, left.concat(right.reverse()), 5, true);
      const m = c[Math.floor(c.length / 2)], q = unit(c[0], c[c.length - 1]), n = q[0] > 0 ? [-q[1], q[0]] : [q[1], -q[0]];
      const offset = index % 2 ? -7 : 5, fx = m[0] + n[0] * offset, fy = m[1] + n[1] * offset;
      D.line(L.txt, m[0], m[1], fx, fy, 5);
      D.text(L.txt, 'ф-р d=' + (cas.D || '?') + ' мм, L=' + fnum(cas.L), fx, fy + 0.9, 1.0, 0, 1, 5);
    });
  });
  order.forEach(w => {
    const dd = dirs.get(w) || [[1, 0]]; let ux = 0, uy = 0; dd.forEach(d => { ux += d[0]; uy += d[1]; });
    const u = Math.abs(ux) + Math.abs(uy) > 1e-6 ? unit([0, 0], [ux, uy]) : dd[0];
    let n = [-u[1], u[0]]; const cx = w.c.x, cy = w.c.y, a = w.L / 2, b = w.W / 2;
    if(w.L&&w.W)D.poly(L.route, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [cx + u[0] * i * a + n[0] * j * b, cy + u[1] * i * a + n[1] * j * b]), 7, true);
    D.circle(L.route, cx, cy, 0.45, 7); D.circle(L.route, cx, cy, 0.35, 7);
    if (n[1] < 0) n = [-n[0], -n[1]];
    const lx = cx + n[0] * 7, ly = cy + n[1] * 7;
    D.line(L.txt, cx, cy, lx, ly, 7); D.line(L.txt, lx - 3.5, ly, lx + 3.5, ly, 7);
    D.text(L.txt, w.name, lx, ly + 2.3, 1.0, 0, 1, 7); D.text(L.txt, w.type, lx, ly + 0.8, 1.0, 0, 1, 7);
  });
}

const ROWS = [['Отметки обечаек колодцев', 15], ['Отметки верха трубопровода', 15], ['Отметки дна колодцев', 15], ['Покрытие', 10],
  ['Сечение блока кабельной|канализации', 10], ['Обозначение трубы, материал,|диаметр', 10], ['Расстояние', 10], ['План трассы', 20]];
function drawProfile(D, order, route, X0, YB) {
  const hs = order.map(w => w.top).concat(order.filter(w => w.bottom != null).map(w => w.bottom), ...route.map(s => s.pts.map(p => p.top - s.d / 1000)));
  const H0 = Math.floor(Math.min(...hs) - 1), H1 = Math.ceil(Math.max(...hs) + 1);
  const X = st => X0 + st * KX, Y = h => YB + (h - H0) * KY;
  const Ltot = order[order.length - 1].st, xl = X0 - 75, xh = X0 - 15, xr = X(Ltot) + 15;
  D.line(L.prof, xh, YB, xh, Y(H1), 7);
  for (let h = H0; h <= H1; h++) { D.line(L.prof, xh - 2, Y(h), xh, Y(h), 7); D.text(L.prof, fnum(h), xh - 3, Y(h), 2.5, 0, 2, 7); }
  D.text(L.prof, 'М 1:500 по горизонтали', xl, Y(H0) + 12, 2.5, 0, 0, 7);
  D.text(L.prof, 'М 1:100 по вертикали', xl, Y(H0) + 7, 2.5, 0, 0, 7);
  const ys = [YB]; ROWS.forEach(r => ys.push(ys[ys.length - 1] - r[1]));
  ys.forEach(y => D.line(L.prof, xl, y, xr, y, 7));
  [xl, xh, xr].forEach(x => D.line(L.prof, x, ys[0], x, ys[ys.length - 1], 7));
  ROWS.forEach(([name], i) => { const parts = name.split('|'), ym = (ys[i] + ys[i + 1]) / 2; parts.forEach((part, k) => D.text(L.prof, part, xl + 2, ym + (parts.length - 1) * 2 - k * 4, 2.5, 0, 0, 7)); });
  const mid = i => (ys[i] + ys[i + 1]) / 2;
  const cols = [];
  order.forEach((w, i) => { cols.push({ k: 'w', st: w.st, o: w }); if (i < route.length) route[i].pts.forEach(p => { if (!p.wall) cols.push({ k: 'p', st: p.st, o: p }); }); });
  cols.forEach((c, i) => {
    const x = X(c.st);
    D.line(L.otm, x, Y(c.o.top), x, YB, c.k === 'w' ? 30 : 8);
    D.line(L.prof, x, ys[0], x, ys[3], 7); D.line(L.prof, x, ys[6], x, ys[7], 7);
    if (c.k === 'p') { const tight = (c.st - cols[i - 1].st) * KX < 7 && cols[i + 1] && (cols[i + 1].st - c.st) * KX >= 7; D.text(L.val, fnum(c.o.top), tight ? x + 1.9 : x - 1.6, mid(1), 2.5, 90, 1, 7); }
  });
  for (let i = 1; i < cols.length; i++) { const a = cols[i - 1], b = cols[i], w = (b.st - a.st) * KX; D.text(L.val, fnum(b.st - a.st), (X(a.st) + X(b.st)) / 2, mid(6), 2.0, w < 8 ? 90 : 0, 1, 7); }
  order.forEach((w, i) => {
    const x = X(w.st), a = w.L / 2 * KX, bot = w.bottom, plate = w.plate;
    if(a>0 && bot!=null && plate!=null && bot<plate && plate<w.top){
    D.poly(L.net, [[x - a, Y(bot)], [x + a, Y(bot)], [x + a, Y(plate)], [x - a, Y(plate)]], 7, true);
    D.poly(L.net, [[x - 0.7, Y(plate)], [x - 0.7, Y(w.top)], [x + 0.7, Y(w.top)], [x + 0.7, Y(plate)]], 7);
    }else D.text(L.net,'Нет обмера',x,Y(w.top)-4,1.9,0,1,1);
    D.text(L.net, w.name, x, Y(w.top) + 9, 2.5, 0, 1, 7); D.text(L.net, w.type, x, Y(w.top) + 5, 2.5, 0, 1, 7);
    D.text(L.val, fnum(w.top), x - 1.6, mid(0), 2.5, 90, 1, 7);
    if (w.bottom != null) D.text(L.val, fnum(w.bottom), x - 1.6, mid(2), 2.5, 90, 1, 7);
    if (i > 0) { const p = route[i - 1].pts; D.text(L.val, fnum(p[p.length - 1].top), x - 1.6, mid(1), 2.5, 90, 1, 7); }
    if (i < route.length) D.text(L.val, fnum(route[i].pts[0].top), x + 1.9, mid(1), 2.5, 90, 1, 7);
    if (i === 0 || i === order.length - 1) D.line(L.prof, x, ys[3], x, ys[6], 7);
    D.circle(L.prof, x, mid(7) - 3, 1.2, 7); D.text(L.prof, w.name, x, mid(7) + 4, 2.0, 0, 1, 7);
  });
  route.forEach(s => {
    const d = s.d / 1000;
    D.poly(L.otm, s.pts.map(p => [X(p.st), Y(p.top)]), 3);
    D.poly(L.otm, s.pts.map(p => [X(p.st), Y(p.top - d)]), 3);
    (s.casings || (s.cas ? [s.cas] : [])).forEach((c, index) => {
      const Dm = c.D / 1000, f = c.pts[0], l = c.pts[c.pts.length - 1];
      if (c.D) D.poly(L.cas, c.pts.map(p => [X(p.st), Y(p.H)]).concat(c.pts.slice().reverse().map(p => [X(p.st), Y(p.H - Dm)])), 5, true);
      D.text(L.cas, 'Ст. футляр D' + (c.D || '?') + ', L=' + fnum(c.L) + ' м', (X(f.st) + X(l.st)) / 2, Y(Math.max(...c.pts.map(p => p.H))) + 4 + 4 * (index % 2), 2.5, 0, 1, 5);
      D.poly(L.cas, [[X(f.st), mid(7) - 4], [X(l.st), mid(7) - 4], [X(l.st), mid(7) - 2], [X(f.st), mid(7) - 2]], 5, true);
    });
    const xa = X(s.a.st), xb = X(s.b.st);
    D.line(L.prof, xa, mid(7) - 3, xb, mid(7) - 3, 7);
    D.text(L.prof, s.n + ' / ' + fnum(s.len), (xa + xb) / 2, mid(7) - 7, 2.0, 0, 1, 7);
  });
  const groups = [];
  route.forEach(s => { const g = groups[groups.length - 1]; if (g && g.n === s.n && g.d === s.d) g.b = s.b.st; else groups.push({ n: s.n, d: s.d, a: s.a.st, b: s.b.st }); });
  groups.forEach(g => { const xm = (X(g.a) + X(g.b)) / 2; D.line(L.prof, X(g.b), ys[4], X(g.b), ys[6], 7); D.text(L.val, g.n + ' x d' + g.d, xm, mid(4), 2.5, 0, 1, 7); D.text(L.val, PIPE_MARK(g.d), xm, mid(5), 2.5, 0, 1, 7); });
  return { xl, yb: ys[ys.length - 1] };
}
function drawWells(D, order, x0, y0) {
  const heads = ['№', 'Колодец', 'Тип', 'Длина', 'Ширина', 'Обечайка', 'Низ плиты', 'Дно', 'Высота', 'Нг.', 'Глубина'];
  const wd = [8, 30, 22, 16, 16, 22, 22, 22, 18, 16, 18], rh = 8;
  D.text(L.tab, 'Ведомость колодцев (длина и ширина — по типу колодца)', x0, y0 + 5, 3.0, 0, 0, 7);
  const f = v => v != null ? fnum(v) : '—', dif = (a, b) => a != null && b != null ? fnum(a - b) : '—';
  const rows = [heads].concat(order.map((w, i) => [String(i + 1), w.name, w.type, fnum(w.L), fnum(w.W), f(w.top), f(w.plate), f(w.bottom), dif(w.plate, w.bottom), dif(w.top, w.plate), dif(w.top, w.bottom)]));
  const xs = [x0]; wd.forEach(v => xs.push(xs[xs.length - 1] + v));
  for (let r = 0; r <= rows.length; r++) D.line(L.tab, xs[0], y0 - r * rh, xs[xs.length - 1], y0 - r * rh, 7);
  xs.forEach(x => D.line(L.tab, x, y0, x, y0 - rows.length * rh, 7));
  rows.forEach((row, r) => row.forEach((v, c) => D.text(L.tab, v, (xs[c] + xs[c + 1]) / 2, y0 - r * rh - rh / 2, 2.5, 0, 1, 7)));
}

// ---------------- запись DXF (AutoCAD 2000, Windows-1251) ----------------
function cp1251(str) {
  const out = new Uint8Array(str.length * 2); let k = 0;
  for (const ch of str) { const c = ch.codePointAt(0); let b;
    if (c < 0x80) b = c; else if (c >= 0x410 && c <= 0x44F) b = c - 0x410 + 0xC0; else if (c === 0x401) b = 0xA8; else if (c === 0x451) b = 0xB8; else if (c === 0x2116) b = 0xB9;
    else if (c === 0x2030) b = 0x89; else if (c === 0xB7) b = 0xB7; else if (c === 0x2026) b = 0x85; else if (c === 0xB0) b = 0xB0; else if (c === 0xD7) b = 0x78; else if (c === 0x2014) b = 0x97; else if (c === 0x2013) b = 0x96; else if (c === 0x2212) b = 0x2D; else if (c === 0xAB) b = 0xAB; else if (c === 0xBB) b = 0xBB; else if (c === 0xA9) b = 0xA9; else b = 0x3F;
    out[k++] = b; }
  return out.subarray(0, k);
}
function toDXF(D) {
  const T = window.ICH_SKEL, SKEL_LAYERS = ['0', 'Defpoints', 'POINT', 'Name', 'ELEVATION', 'Deskription', 'HV', 'HI'];
  const E = [], n3 = v => (Math.round(v * 1000) / 1000).toFixed(3); let hs = T.handleStart;
  const hex = () => (hs++).toString(16).toUpperCase(), w = (c, v) => E.push(String(c).padStart(3, ' '), String(v));
  const LC = D.lc || {}, layers = new Map(), lay = nm => { const t = String(nm).replace(/[<>\/\\":;?*|,=`]/g, '_'); if (!layers.has(t) && !SKEL_LAYERS.includes(t)) layers.set(t, LC[nm] || 7); return t; };
  const head = (type, e) => { w(0, type); w(5, hex()); w(330, T.msOwner); w(100, 'AcDbEntity'); w(8, lay(e.l)); if (e.c != null) w(62, e.c); };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  D.e.forEach(e => {
    if (e.t === 'L') { head('LINE', e); w(100, 'AcDbLine'); w(10, n3(e.p[0][0])); w(20, n3(e.p[0][1])); w(30, '0.0'); w(11, n3(e.p[1][0])); w(21, n3(e.p[1][1])); w(31, '0.0'); e.p.forEach(q => ext(q[0], q[1])); }
    else if (e.t === 'P') { head('LWPOLYLINE', e); w(100, 'AcDbPolyline'); w(90, e.p.length); w(70, e.closed ? 1 : 0); e.p.forEach(q => { w(10, n3(q[0])); w(20, n3(q[1])); ext(q[0], q[1]); }); }
    else if (e.t === 'C') { head('CIRCLE', e); w(100, 'AcDbCircle'); w(10, n3(e.x)); w(20, n3(e.y)); w(30, '0.0'); w(40, n3(e.r)); ext(e.x, e.y); }
    else if (e.t === 'T') { head('TEXT', e); w(100, 'AcDbText'); w(10, n3(e.x)); w(20, n3(e.y)); w(30, '0.0'); w(40, n3(e.h)); w(1, e.s); if (e.ang) w(50, n3(e.ang)); w(72, e.al); w(11, n3(e.x)); w(21, n3(e.y)); w(31, '0.0'); w(100, 'AcDbText'); w(73, e.v == null ? 2 : e.v); ext(e.x, e.y); }
  });
  // Отдельные точки контроля сохраняют действительные X/Y/H. Слой не выводится на печать.
  for (const p of D.auditPoints || []) if (p.H != null) {
    head('POINT', { l:'ИЧ_Контроль_XYH' }); w(100,'AcDbPoint');
    w(10,n3(p.x)); w(20,n3(p.y)); w(30,n3(rnd(p.H,D.auditDigits??2)));
  }
  const LY = [], lw = (c, v) => LY.push(String(c).padStart(3, ' '), String(v));
  layers.forEach((col, nm) => { lw(0, 'LAYER'); lw(5, hex()); lw(330, T.layerOwner); lw(100, 'AcDbSymbolTableRecord'); lw(100, 'AcDbLayerTableRecord'); lw(2, nm); lw(70, 0); lw(62, col); lw(6, 'Continuous'); if (nm === 'ИЧ_Контроль_XYH') lw(290, 0); lw(370, -3); lw(390, '13'); });
  if (!isFinite(x0)) x0 = y0 = x1 = y1 = 0;
  const sign = '999\nПрограмма «' + APP.name + '» ' + APP.version + '. ' + APP.notice + '\n';   // комментарий DXF: AutoCAD его пропускает
  const out = sign + T.skel.replace('{{ENTITIES}}', E.join('\n') + (E.length ? '\n' : '')).replace('{{LAYERS}}', LY.join('\n') + (LY.length ? '\n' : ''))
    .replace('{{NLAYERS}}', String(SKEL_LAYERS.length + layers.size)).replace('{{HANDSEED}}', (hs + 1).toString(16).toUpperCase())
    .replace('{{PDSIZE}}', '0.5').replace('{{LTSCALE}}', '1.0').replace('{{EXMINX}}', n3(x0)).replace('{{EXMINY}}', n3(y0)).replace('{{EXMAXX}}', n3(x1)).replace('{{EXMAXY}}', n3(y1));
  return cp1251(out.replace(/\n/g, '\r\n'));
}


// ---------------- Excel (.xlsx) без библиотек: zip без сжатия ----------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {          // files: [[имя, строка или Uint8Array]]
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  files.forEach(([name, text]) => {
    const nb = enc.encode(name), data = text instanceof Uint8Array ? text : enc.encode(text), c = crc32(data);
    const head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(data.length), u32(data.length), u16(nb.length), u16(0));
    parts.push(new Uint8Array(head), nb, data);
    cen.push([[].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(data.length), u32(data.length), u16(nb.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off)), nb]);
    off += head.length + nb.length + data.length;
  });
  let csize = 0; cen.forEach(([h, nb]) => { parts.push(new Uint8Array(h), nb); csize += h.length + nb.length; });
  parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0))));
  const total = parts.reduce((t, p) => t + p.length, 0), out = new Uint8Array(total); let k = 0; parts.forEach(p => { out.set(p, k); k += p.length; });
  return out;
}
const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colL = i => String.fromCharCode(65 + i);
// каталог координат в виде, как у вас: титульный «Лист1» и лист «каталог» (№, X, Y[, Z])
function catalogXlsx(info, pts, withZ) {
  // стили: 0 обычный; 1 организация Arial 18 жирный по центру; 2 заголовок Times 22 по центру с переносом;
  // 3 КС Calibri 11 жирный; 4 Arial 14; 5 Arial 14 вправо; 6 шапка по центру с рамкой; 7 ячейка с рамкой
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0000"/></numFmts>'
    + '<fonts count="5"><font><sz val="11"/><name val="Calibri"/><family val="2"/><charset val="204"/></font><font><b/><sz val="18"/><name val="Arial"/><family val="2"/><charset val="204"/></font><font><sz val="22"/><name val="Times New Roman"/><family val="1"/><charset val="204"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/><charset val="204"/></font><font><sz val="14"/><name val="Arial"/><family val="2"/><charset val="204"/></font></fonts>'
    + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>'
    + '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1"/>'
    + '<xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1"/>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Обычный" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const cell = (ref, v, st, num) => v == null || v === '' ? (st ? '<c r="' + ref + '" s="' + st + '"/>' : '')
    : num ? '<c r="' + ref + '" s="' + (st || 0) + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" s="' + (st || 0) + '" t="inlineStr"><is><t xml:space="preserve">' + xe(v) + '</t></is></c>';
  const row = (r, cells, ht) => '<row r="' + r + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
  const title = '\nКаталог координат точек ' + (info.kind || 'кабеля наружного освещения') + ' на объекте:' + (info.object || '') + '\n';
  const s1 = head + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols><col min="1" max="1" width="36.29" customWidth="1"/><col min="2" max="2" width="76.86" customWidth="1"/></cols><sheetData>'
    + row(3, [cell('A3', info.org || '', 1)], 15) + row(11, [cell('A11', title, 2)], 175.5) + row(32, [cell('A32', 'КС №' + (info.ks || ''), 3)])
    + row(38, [cell('A38', 'Составитель ' + (info.author || ''), 4), cell('B38', info.device ? 'Прибор' : '', 5)])
    + row(39, [cell('A39', 'Геодезист  __________.', 4), cell('B39', info.device || '', 5)])
    + '</sheetData><mergeCells count="2"><mergeCell ref="A3:B3"/><mergeCell ref="A11:B11"/></mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToHeight="1"/></worksheet>';
  const nc = withZ ? 4 : 3;
  let rows = row(1, [cell('A1', 'Номер п/п', 6), cell('B1', 'Координаты', 6), cell('C1', '', 6)].concat(withZ ? [cell('D1', '', 6)] : []))
    + row(2, [cell('A2', '', 6), cell('B2', 'X, м', 6), cell('C2', 'Y, м', 6)].concat(withZ ? [cell('D2', 'Z, м', 6)] : []));
  pts.forEach((p, i) => { const r = i + 3; rows += row(r, [cell('A' + r, p.n, 7, true), cell('B' + r, p.y.toFixed(4), 8, true), cell('C' + r, p.x.toFixed(4), 8, true)].concat(withZ ? [cell('D' + r, p.H == null ? null : rnd(p.H).toFixed(2), 9, true)] : [])); });
  const s2 = head + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + '<cols><col min="1" max="1" width="10.57" customWidth="1"/><col min="2" max="3" width="30.71" customWidth="1"/>' + (withZ ? '<col min="4" max="4" width="15.57" customWidth="1"/>' : '') + '</cols><sheetData>' + rows
    + '</sheetData><mergeCells count="2"><mergeCell ref="A1:A2"/><mergeCell ref="B1:' + colL(nc - 1) + '1"/></mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToHeight="0"/></worksheet>';
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Лист1" sheetId="1" r:id="rId1"/><sheet name="каталог" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="1">каталог!$1:$2</definedName></definedNames></workbook>';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', wb],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', styles], ['xl/worksheets/sheet1.xml', s1], ['xl/worksheets/sheet2.xml', s2]]);
}

// ---------------- SVG-просмотр ----------------
const COL = { 6: '#b0188f', 7: '#1d1e20', 5: '#1f3a93', 3: '#2c7a4b', 1: '#b3261e', 30: '#c26a00', 8: '#9aa0a6' };
function toSVG(D) {
  const o = [];
  D.e.forEach(e => {
    const c = e.geo ? '#aab0b8' : COL[e.c] || COL[7];
    if (e.t === 'L' || e.t === 'P') { const pts = e.p.map(q => q[0].toFixed(3) + ',' + (-q[1]).toFixed(3)).join(' '); o.push('<' + (e.t === 'P' && e.closed ? 'polygon' : 'polyline') + ' points="' + pts + '" stroke="' + c + '"/>'); }
    else if (e.t === 'C') o.push('<circle cx="' + e.x.toFixed(3) + '" cy="' + (-e.y).toFixed(3) + '" r="' + e.r + '" stroke="' + c + '"/>');
    else if (e.t === 'T') o.push('<text x="' + e.x.toFixed(3) + '" y="' + (-e.y).toFixed(3) + '" font-size="' + (e.h * 1.4).toFixed(2) + '" fill="' + c + '" text-anchor="' + ['start', 'middle', 'end'][e.al] + '"' + (e.v === 0 || e.v === 1 ? '' : e.v === 3 ? ' dominant-baseline="hanging"' : ' dominant-baseline="central"') + (e.ang ? ' transform="rotate(' + (-e.ang) + ' ' + e.x.toFixed(3) + ' ' + (-e.y).toFixed(3) + ')"' : '') + '>' + esc(e.s.replace(/%%c/gi, '⌀').replace(/%%d/gi, '°').replace(/%%p/gi, '±')) + '</text>');
  });
  return o.join('');
}

// ---------------- пример (условные данные) ----------------
function demo() {
  const P = [], add = (n, code, H, x, y) => P.push({ num: String(n), txt: code, H, x, y });
  let n = 1;
  const well = (x, y, top, bot, type) => { add(n++, '476_' + type, top, x, y); add(n++, '47_np', top - 0.42, x + 0.1, y + 0.12); add(n++, '99', bot, x + 0.15, y - 0.1); };
  well(1000, 500, 150.20, 148.40, 'kks-2');
  add(n++, '478_1d110', 149.35, 1000.7, 500.1); add(n++, '478.._1d110', 149.10, 1020, 503); add(n++, '478.._1d110', 148.95, 1038.9, 506.2);
  well(1039.6, 506.4, 150.05, 148.25, 'kks-2');
  add(n++, '478_1d110', 149.05, 1040.3, 506.6); add(n++, '4028.._1d325', 149.15, 1046, 508.5); add(n++, '4028.._1d325', 149.05, 1060, 513); add(n++, '4028.._1d325', 148.95, 1068, 515.8); add(n++, '478.._1d110', 148.80, 1075.6, 518.3);
  well(1076.3, 518.5, 149.90, 147.95, 'kks-3');
  add(n++, '478_1d110', 148.75, 1077, 518.3); add(n++, '478.._1d110', 148.60, 1095, 512); add(n++, '478.._1d110', 148.50, 1110.4, 507.1);
  well(1111.0, 506.9, 149.70, 147.85, 'kks-2');
  return P;
}
const DEMO_PROJECT = { object: 'Пример (условные данные)', wells: [
  { name: 'НК-1', type: 'ККСр-2', top: 150.20, bottom: 148.40, neck: 0.40, pipe_in: null, pipe_out: 149.30 },
  { name: 'НК-2', type: 'ККСр-2', top: 150.00, bottom: 148.30, neck: 0.45, pipe_in: 148.90, pipe_out: 149.05 },
  { name: 'НК-3', type: 'ККС-3', top: 149.95, bottom: 147.95, neck: 0.40, pipe_in: 148.80, pipe_out: 148.70 },
  { name: 'НК-4', type: 'ККСр-2', top: 149.75, bottom: 147.85, neck: 0.42, pipe_in: 148.55, pipe_out: null }],
  spans: [{ n: 1, d: 110, len: 39.50 }, { n: 1, d: 110, len: 39.40, casing: { D: 325, L: 23.0 } }, { n: 1, d: 110, len: 37.30 }] };

// сведения об авторе: подпись и отпечаток — как в «Абрисе» и других программах автора; удалять и изменять нельзя
const APP = { name: 'ИЧ', version: '1.7.0', year: 2026, author: 'd1sco', authorMark: 'sha256:328908ed1181127a9f21b77d19d70a47e4ad0be284785c97777810ddff0d519a' };
APP.notice = '© ' + APP.author + ', ' + APP.year + '. Все права защищены. Отпечаток автора ' + APP.authorMark;
window.ICH = { APP, WELL_TYPES, rnd, zip, xe, unit, cp1251, drawNotes, catalogXlsx, NETS, detectNets, surveyLinks, cableGroups, directPipePoints, compOf, FIELD_CODES, codeModes, linkModes, codeTypes, fieldKey, fixedCode, langIndex, networkGraph, buildLine, drawLine, drawLineTable, decode, readDXF, readARE, parsePoints, build, compare, Dwg, drawPlan, drawProfile, drawWells, toDXF, toSVG, fnum, num, esc, demo, DEMO_PROJECT };
})();
