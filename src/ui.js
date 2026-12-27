/* ИЧ — интерфейс: меню, настройки, просмотр, скачивание. */
(function () {
'use strict';
const I = window.ICH, $ = s => document.querySelector(s), esc = I.esc, fnum = I.fnum, num = I.num;
const KEY = 'ich.v1';
const newSettings = () => ({ splitRoutes:false,fullRouteSheets:false, mode:'fact', tol:10, profile:true, start:'auto', marks:true, dims:true, nums:true, join:10 });
const newObj = () => ({ org:'', kind:'кабеля наружного освещения', object:'', ks:'', contract:'', cableL:'', author:'', device:'', z:true });
const newTables = () => ({ object:'', wells:[], spans:[] });
const S = {file:null,raw:null,parsed:null,res:null,err:null,tab:'plan',view:null,set:newSettings(),obj:newObj(),proj:newTables(),page:0,filter:'all'};
S.gnb = Object.assign({}, I.GNB_DEFAULT);
S.geo = null; S.pdf = null; S.spec = { text: '', src: '' }; S.pickFor = null;
S.job = null; S.jobs = []; S.demo = false; S.link = { on: false, a: null };   // проект ИЧ: имя, съёмки, настройки — хранится в браузере (IndexedDB)
try { const st = JSON.parse(localStorage.getItem(KEY) || 'null'); if (st) { Object.assign(S.set, st.set || {}); if (st.proj) S.proj = st.proj; if (st.obj) Object.assign(S.obj, st.obj); if (st.gnb) Object.assign(S.gnb, st.gnb); if (st.spec) S.spec = st.spec; } } catch (e) { /* хранилище недоступно — работаем без него */ }
const save = () => {
  // Данные и геометрия хранятся отдельно для каждого объекта в IndexedDB.
  if (!S.demo && S.job) saveJobSoon();
};
function resetSession() {
  clearTimeout(deb);
  S.set=newSettings(); S.proj=newTables(); S.obj=newObj(); S.spec={text:'',src:''};
  S.gnb={...I.GNB_DEFAULT}; S.page=0; S.filter='all'; S.link={on:false,a:null}; S.pickFor=null;
  S.routeId=0; S.routePart=0; S.routeD=null; S.exampleSheetGeo=null; S.demoProj=false; S.demo=false; S.lineDemo=null; S.replaceId=null; S.view=null; S.tab='plan'; S.focus=null;
}

// ---------- проекты ИЧ: несколько съёмок в одном проекте, всё хранится в браузере ----------
const DB = { p: null,
  open() { return this.p || (this.p = new Promise((res, rej) => { const r = indexedDB.open('ich', 1); r.onupgradeneeded = () => { r.result.createObjectStore('jobs', { keyPath: 'id' }); r.result.createObjectStore('files'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
  tx(store, mode, fn) { return this.open().then(db => new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); })); },
  all() { return this.tx('jobs', 'readonly', st => st.getAll()); }, get(id) { return this.tx('jobs', 'readonly', st => st.get(id)); },
  put(rec) { return this.tx('jobs', 'readwrite', st => st.put(rec)); }, del(id) { return this.tx('jobs', 'readwrite', st => st.delete(id)).then(() => this.tx('files', 'readwrite', st => { st.delete(id + ':geo'); st.delete(id + ':pdf'); })); },
  fput(key, val) { return this.tx('files', 'readwrite', st => st.put(val, key)); }, fget(key) { return this.tx('files', 'readonly', st => st.get(key)); } };
let dbWarned = false; const dbFail = e => { if (!dbWarned) { dbWarned = true; toast('Браузер не даёт сохранить проект (' + (e && e.message || 'хранилище недоступно') + '). Сохраните проект в файл.'); } };
const jobRec = () => ({ id: S.job.id, name: S.job.name, created: S.job.created, updated: S.job.updated, surveys: S.job.surveys, set: S.set, proj: S.proj, obj: S.obj, gnb: S.gnb, spec: S.spec });
function saveJobNow() { clearTimeout(jobT); if (!S.job || S.demo) return Promise.resolve(); S.job.updated = Date.now(); return DB.put(JSON.parse(JSON.stringify(jobRec()))).catch(dbFail); }
let jobT; function saveJobSoon() { if (!S.job || S.demo) return; clearTimeout(jobT); jobT = setTimeout(saveJobNow, 400); }
function refreshJobs() { return DB.all().then(a => { S.jobs = (a || []).sort((x, y) => (y.updated || 0) - (x.updated || 0)).map(j => ({ id: j.id, name: j.name, updated: j.updated, ns: (j.surveys || []).length, np: (j.surveys || []).reduce((t, v) => t + (v.raw ? v.raw.length : 0), 0) })); }).catch(() => { S.jobs = []; }); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dmy = t => t ? new Date(t).toLocaleDateString('ru-RU') : '';
// точки всех включённых съёмок проекта — в один список; у каждой точки пометка, из какой она съёмки
function rebuild() {
  S.routeId=0;S.routePart=0;
  const j = S.job, raw = [];
  j.surveys.forEach((sv, i) => { if (sv.on !== false) sv.raw.forEach(p => raw.push(Object.assign({}, p, { s: i, sname: sv.name }))); });
  S.set.fieldCodes ||= savedCodes;
  S.file = j.name; S.raw = raw; S.parsed = I.parsePoints(raw,j.surveys.map(s=>s.codeOptions||{}),currentCodes());
}
function storeFiles() {   // геоподоснова и PDF проекта хранятся вместе с проектом ИЧ
  if (!S.job || S.demo) return;
  if (S.geo && S.geo.blob && !S.geo.kept) { S.geo.kept = true; DB.fput(S.job.id + ':geo', { name: S.geo.name, blob: S.geo.blob }).catch(dbFail); }
  if (S.pdf && S.pdf.blob && !S.pdf.kept) { S.pdf.kept = true; DB.fput(S.job.id + ':pdf', { name: S.pdf.name, blob: S.pdf.blob }).catch(dbFail); }
}
function newJob(name) {
  let first=false;
  try {first=!localStorage.getItem('ich.jobs'); localStorage.setItem('ich.jobs','1');}catch(e){}
  const pending=S.pendingRD, spec=S.spec;
  if(!first || S.demo || S.demoProj)resetSession();
  else {S.set.mode='fact'; S.set.net=null; S.set.start='auto';}
  if(pending){S.proj.rd=pending;S.pendingRD=null;}
  if(pending || S.pendingSpec){S.spec=spec;S.pendingSpec=false;}
  S.job = { id: uid(), name: name || 'Новый проект', created: Date.now(), updated: Date.now(), surveys: [] };
  try { localStorage.setItem('ich.job', S.job.id); } catch (e) { /* без хранилища */ }
  if (S.geo) S.geo.kept = false; if (S.pdf) S.pdf.kept = false; storeFiles();
}
function addSurvey(name, raw) {
  if (S.demo || !S.job) { if (S.demo) { if(!S.geo?.blob)S.geo = null; } newJob(name.replace(/\.[^.]+$/, '')); }
  const j = S.job, replacing=S.replaceId && j.surveys.find(v=>v.id===S.replaceId);
  S.replaceId=null; S.gnb.confirmed=false;
  const fingerprint=JSON.stringify(raw);
  const same=j.surveys.find(v=>JSON.stringify(v.raw)===fingerprint);
  if(same && same!==replacing) { toast('Такая съёмка уже есть в объекте — '+same.name+'. Повторно не добавлена.'); return; }
  let old=replacing;
  const file=name;let n=2;
  while(j.surveys.some(v=>v!==old&&v.name===name)) name=file.replace(/(\.[^.]+)?$/, ' ('+(n++)+')$1');
  if(old){old.raw=raw;old.added=Date.now();old.on=true;old.name=name;}
  else {
    j.surveys.push({id:uid(),name,added:Date.now(),raw,on:true});
  }
  S.page=0; S.focus=null;
  S.view = null; S.tab = 'plan'; rebuild(); compute(); render(); save();
  const all = S.parsed.pts.length;
  toast((old ? 'Съёмка обновлена: ' : j.surveys.length > 1 ? 'Съёмка добавлена в проект: ' : 'Открыто: ') + name + ' — ' + raw.length + ' точек' + (j.surveys.length > 1 ? '. Всего в проекте: ' + all : '') + (S.parsed.dups ? '. Повторов точек убрано: ' + S.parsed.dups : ''));
}
function openJob(id) {
  return saveJobNow().then(() => DB.get(id)).then(rec => {
    if (!rec) { toast('Проект не найден — возможно, браузер очистил данные.'); return refreshJobs().then(render); }
    resetSession(); S.pendingRD=null; S.pendingSpec=false; S.job = { id: rec.id, name: rec.name, created: rec.created, updated: rec.updated, surveys: rec.surveys || [] };
    if (rec.set) Object.assign(S.set, rec.set); if (rec.proj) S.proj = Object.assign(newTables(),rec.proj); if (rec.obj) Object.assign(S.obj, rec.obj); if (rec.gnb) Object.assign(S.gnb, rec.gnb); S.spec = rec.spec || { text: '', src: '' };
    if (S.pdf) URL.revokeObjectURL(S.pdf.url); S.geo = null; S.pdf = null; S.view = null; S.tab = 'plan';
    try { localStorage.setItem('ich.job', id); } catch (e) { /* без хранилища */ }
    rebuild(); compute(); render();
    DB.fget(id + ':pdf').then(f => { if (f && S.job && S.job.id === id) { S.pdf = { name: f.name, url: URL.createObjectURL(f.blob), blob: f.blob, kept: true }; render(); } }).catch(() => {});
    DB.fget(id + ':geo').then(f => { if (!f || !S.job || S.job.id !== id) return; toast('Читаю геоподоснову ' + f.name + '…');
      return f.blob.arrayBuffer().then(b => { if (!S.job || S.job.id !== id) return; S.geo = { name: f.name, G: I.readGeo(I.decode(new Uint8Array(b), true)), blob: f.blob, kept: true }; if(S.res?.kind==='pipe')S.view=null; compute(); render(); toast('Проект открыт: ' + rec.name + '. Геоподоснова на месте.'); }); }).catch(() => {});
  }).catch(dbFail);
}
function closeJob() { return saveJobNow().then(() => { if (S.pdf) URL.revokeObjectURL(S.pdf.url); S.job = null; resetSession(); S.pendingRD=null; S.pendingSpec=false; S.file = null; S.raw = null; S.parsed = null; S.res = null; S.err = null; S.geo = null; S.pdf = null; try { localStorage.removeItem('ich.job'); } catch (e) { /* без хранилища */ } return refreshJobs(); }).then(render); }
function exportJob() { const r = jobRec(); download(new TextEncoder().encode(JSON.stringify(Object.assign({ ich: 1, app: 'ИЧ ' + I.APP.version, notice: I.APP.notice }, r))), r.name + '.ich.json', 'application/json'); toast('Проект сохранён в файл: выезды, оси проекта, привязки и реквизиты. Геоподоснову и PDF откройте заново на другом компьютере.'); }
function importJob(p) {
  if (!Array.isArray(p.surveys)) { toast('В файле проекта нет съёмок.'); return; }
  saveJobNow().then(refreshJobs).then(() => {
    let name = p.name || 'Проект', k = 2; const base = name; while (S.jobs.some(j => j.name === name)) name = base + ' (' + (k++) + ')';
    const rec = { id: uid(), name, created: p.created || Date.now(), updated: Date.now(), surveys: p.surveys, set: p.set, proj: p.proj, obj: p.obj, gnb: p.gnb, spec: p.spec };
    try { localStorage.setItem('ich.jobs', '1'); } catch (e) { /* без хранилища */ }
    return DB.put(rec).then(() => openJob(rec.id)).then(() => toast('Проект открыт из файла: ' + name));
  }).catch(dbFail);
}
let armed = ['', 0]; const twice = (key, msg) => { if (armed[0] === key && Date.now() - armed[1] < 4000) { armed = ['', 0]; return true; } armed = [key, Date.now()]; toast(msg); return false; };
// Справочник на устройстве служит шаблоном, в проекте хранится его собственная копия.
const dictionaryKey='ich.codes.1';
let savedCodes=[];
try {
  const list=JSON.parse(localStorage.getItem(dictionaryKey)||'[]');
  if(Array.isArray(list)) savedCodes=list;
} catch(e) { /* приватное окно */ }
const currentCodes=()=>Array.isArray(S.set.fieldCodes)?S.set.fieldCodes:savedCodes;
const choices=(labels,value)=>Object.entries(labels).map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('');
function meaning(p) {
  const c=I.compOf(p.suf);
  const title={'4028':'Труба / футляр','491':'Трасса НО / ЭС','65':'Опора','478':'Труба ТК','476':'Обечайка ТК','47':'Плита','99':'Дно или вспомогательная точка','799':'Отдельно от трассы','?':'Нужна сеть'};
  const description=[p.code==='491' && S.det?.kk?.has(p)?'Кабельная канализация':title[p.code] || I.NETS.find(n=>n.own.includes(p.code))?.name || 'Неизвестный код'];
  if(c && ['4028','491','478'].includes(p.code))description.push(c.n+' × Ø'+c.d+' мм');
  else if(p.pipeCount)description.push(p.pipeCount+' тр.');
  description.push(...(p.labels||[]));
  if(p.dep!=null)description.push('глубина локатора '+fnum(p.dep)+' м');
  if(p.link)description.push(p.autoLink?'связь по номеру':p.link==='..'?'с предыдущей':'связь '+p.link);
  if(p.unparsed?.length)description.push('не разобрано «'+p.unparsed.join(', ')+'»');
  return [...new Set(description)].join(' · ');
}
function fieldSettings(){
  const data=S.parsed;
  if(!data || !S.job)return '';
  const count=data.pts.filter(p=>p.extra).length, auto=data.pts.filter(p=>p.autoLink).length;
  const summary=(count?'Без кода МГГТ — '+count+'. ':'')+(auto?'Соединено по номерам — '+auto+'. Проверьте связи. ':'')+
    (data.skipped.length?'Пропущено — '+data.skipped.length+'. ':'');
  const group=S.job.surveys.map((file,i)=>{
    if(file.on===false)return '';
    const opt=file.codeOptions||{}, rows=data.pts.filter(p=>(p.s||0)===i), misses=data.rejected.filter(p=>p.s===i);
    return '<div class="codeFile"><b>'+esc(file.name)+'</b>'+
      '<label class="fld">Сеть для допкодов<select data-filecode="'+i+'" data-option="mode">'+choices(I.codeModes,opt.mode||'auto')+'</select></label>'+
      '<label class="fld">Связи<select data-filecode="'+i+'" data-option="links">'+choices(I.linkModes,opt.links||'auto')+'</select></label>'+
      '<label class="chk"><input type="checkbox" data-filecode="'+i+'" data-option="diameters"'+(opt.diameters?' checked':'')+'> Числа без кода — Ø, мм</label>'+
      '<p class="fine">Известные коды МГГТ имеют приоритет. В режиме «Авто» соседние номера с допкодами соединяются, только если в выезде нет явных связей.</p>'+
      '<details><summary>Как прочитаны точки ('+rows.length+')</summary><div class="codeRows">'+
      misses.map(p=>'<p class="issue">№'+esc(p.num)+' · '+esc(p.txt)+' — '+esc(p.reason)+'</p>').join('')+
      rows.map(p=>'<p><b>№'+p.n+' · '+esc(p.txt)+'</b><br>'+esc(meaning(p))+'</p>').join('')+'</div></details></div>';
  }).join('');
  return '<div class="fieldRead">'+(summary?'<p class="'+(auto||data.skipped.length?'issue':'fine')+'">'+summary+'</p>':'')+
    data.warnings.map(x=>'<p class="issue">'+esc(x)+'</p>').join('')+
    '<details id="fieldSettings"><summary>Коды и связи</summary>'+group+
    '<button id="manageCodes" class="btn small">Открыть справочник кодов</button></details></div>';
}
function changeFieldSettings(){
  clearTimeout(deb);S.set.net=null;S.view=null;S.tab='plan';S.gnb.confirmed=false;
  rebuild();compute();render();save();
  const panel=$('#fieldSettings');if(panel)panel.open=true;
}
function bindFieldSettings(){
  const button=$('#manageCodes');if(button)button.onclick=showCodes;
  document.querySelectorAll('[data-filecode]').forEach(el=>el.onchange=()=>{
    const file=S.job.surveys[+el.dataset.filecode];
    const cfg=file.codeOptions ||= {};
    cfg[el.dataset.option]=el.type==='checkbox'?el.checked:el.value;
    changeFieldSettings();
  });
}
function validateCodes(rows) {
  if(!Array.isArray(rows))throw Error('Нужен файл справочника ИЧ или «Абриса».');
  const seen=new Set(), base=I.langIndex();
  return rows.map(row=>{
    if(!row || typeof row.key!=='string' || !Object.hasOwn(I.codeTypes,row.type))throw Error('Проверьте назначение кода.');
    const key=row.key.trim(), name=String(row.name||'').trim();
    if(!key)throw Error('Введите код или удалите пустую строку.');
    for (const word of key.split(',')){
      const k=I.fieldKey(word);
      if(!k || /\.\.|[_;]/.test(word))throw Error('Введите сокращение без связей и знака подчёркивания.');
      if(I.fixedCode(k) || base.has(k))throw Error('«'+word+'» уже есть в основном справочнике. Используйте другое сокращение.');
      if(seen.has(k))throw Error('Сокращение «'+word+'» повторяется.');
      seen.add(k);
    }
    return {key,type:row.type,name};
  });
}
// Повторная загрузка справочника не создаёт дубликаты. При разных
// назначениях одной записи оставляем редактор как был до импорта.
function mergeCodes(current, incoming){
  const rows=validateCodes(current), types=new Map();
  for(const row of rows)for(const word of row.key.split(','))types.set(I.fieldKey(word),row.type);
  for(const row of incoming){
    const keys=row.key.split(',').filter(word=>{
      const old=types.get(I.fieldKey(word));
      if(old && old!==row.type)throw Error('Для «'+word.trim()+'» уже выбрано другое назначение. Проверьте строку в «Моих кодах».');
      return !old;
    });
    if(keys.length)rows.push({...row,key:keys.join(',').trim()});
  }
  return validateCodes(rows);
}
function readCodeFile(source){
  if(source?.ichCodes===1)return validateCodes(source.rows);
  if(!Array.isArray(source?.suffixes))throw Error('Нужен JSON справочника ИЧ или «Абриса».');
  const base=I.langIndex(),seen=new Set(), rows=[];
  const add=(words,type,name)=>{
    const keys=[];
    for(const word of words){
      const k=I.fieldKey(word);
      if(!k || base.has(k)||seen.has(k)||I.fixedCode(k)||/\.\.|[_;]/.test(word))continue;
      keys.push(word.trim());seen.add(k);
    }
    if(keys.length)rows.push({key:keys.join(', '),type,name});
  };
  for (const entry of source.suffixes){
    if(typeof entry?.key!=='string') continue;
    const type=base.get(I.fieldKey(entry.key))?.t || (entry.noH==='1'?'none':entry.cross==='1'?'situ':entry.trench?'trench':'note');
    add([entry.key,...String(entry.aliases||'').split(',')],type,entry.name||entry.label||entry.key);
  }
  for(const entry of source.wells||[]){
    const type=base.get(I.fieldKey(entry.key))?.t;
    if(type?.startsWith('kks-'))add([entry.key,...String(entry.aliases||'').split(',')],type,entry.key);
  }
  return validateCodes(rows);
}
function showCodes(){
  const dlg=$('#codesDialog');
  const original=currentCodes().filter(e=>e && typeof e.key==='string');
  let draft=original.map(e=>({...e}));
  dlg.innerHTML='<div class="modal-head"><h2>Коды</h2><button class="btn small" id="codesClose">Закрыть</button></div>'+
    '<div class="modal-body"><label class="fld">Проверить запись из прибора<input id="codeProbe" autocomplete="off" placeholder="Например, 1в.т.200" value="1в.т.200"></label>'+
    '<div id="codeAnswer" role="status"></div><h3>Мои коды</h3>'+
    '<p class="hint">Добавьте сокращение и выберите, как его учитывать. Для нескольких вариантов используйте запятую. Укажите только буквы, если количество и диаметр меняются.</p>'+
    '<div id="codeDraft"></div><div class="row"><button id="codeAdd" class="btn">+ Добавить код</button>'+
    '<button class="btn small" id="codeOut">В файл</button><button class="btn small" id="codeIn">Из файла…</button>'+
    '<input type="file" id="codeFile" accept=".json,application/json" hidden></div>'+
    '<p class="fine">Можно загрузить справочник ИЧ или дополнительные сокращения из kodirovka.json «Абриса». У новых обозначений проверьте назначение.</p>'+
    '<h3>Основной справочник</h3><input class="codeSearch" id="codeFilter" placeholder="Найти по коду или значению" aria-label="Поиск по справочнику"><div id="codeBase"></div></div>'+
    '<div class="codeFoot"><div><p id="codeMsg" role="status"></p><span class="fine">Сохранение действует для текущего и новых проектов на этом устройстве.</span></div>'+
    '<button class="btn primary" id="codesSave">Сохранить</button></div>';
  const msg=t=>$('#codeMsg').textContent=t;
  const probe=()=>{
    const txt=$('#codeProbe').value;
    const p=I.parsePoints([{x:0,y:0,H:null,num:'1',txt}],[],draft).pts[0];
    $('#codeAnswer').textContent=!txt?'Введите код для проверки.':p?meaning(p):'Запись не распознана. Проверьте сокращение или добавьте его ниже.';
  };
  const editor=()=>{
    const box=$('#codeDraft');
    box.innerHTML=draft.map((e,i)=>'<div class="codeEdit"><label class="fld">Код или варианты<input data-key="key" value="'+esc(e.key)+'" placeholder="Например, мв"></label>'+
      '<label class="fld">Что снято<select data-key="type">'+choices(I.codeTypes,e.type)+'</select></label>'+
      '<label class="fld">Пояснение<input data-key="name" value="'+esc(e.name)+'"></label>'+
      '<button class="btn small danger" aria-label="Убрать код '+esc(e.key)+'" data-remove="'+i+'">×</button></div>').join('');
    box.querySelectorAll('.codeEdit').forEach((el,i)=>{
      el.querySelectorAll('[data-key]').forEach(inp=>inp.oninput=inp.onchange=()=>{draft[i][inp.dataset.key]=inp.value;msg('');probe();});
      el.querySelector('[data-remove]').onclick=()=>{draft.splice(i,1);editor();};
    });
    probe();
  };
  const basic=()=>{
    const q=I.fieldKey($('#codeFilter').value);
    const all=[...I.FIELD_CODES.map(([k,a,n])=>[k,a,n]),...I.NETS.map(n=>[n.name,n.own.join(', '),'Основные коды сети']),
      ['Трубы','1в.т.200, 1н.т.200, 2д110, 2x110, 2х110, d110, ф110, Ø110, 2тр110, 110х2','Количество и наружный диаметр'],
      ['Связи','..  ..5  ..,5','Связь с предыдущей точкой, с №5 либо с обеими']];
    $('#codeBase').innerHTML=all.filter(row=>!q || I.fieldKey(row.join(' ')).includes(q)).map(([k,a,n])=>
      '<div class="codeEntry"><b>'+esc(k)+'</b><div>'+esc(n)+'<div class="fine">'+esc(a.replace(/,\s*/g,', '))+'</div></div></div>').join('')||'<p class="fine">Совпадений нет.</p>';
  };
  $('#codeFilter').oninput=basic;$('#codeProbe').oninput=probe;
  $('#codeAdd').onclick=()=>{draft.push({key:'',type:'tube',name:''});editor();$('#codeDraft').lastElementChild.querySelector('input').focus();};
  $('#codeOut').onclick=()=>{
    try {
      const rows=validateCodes(draft);
      download(new TextEncoder().encode(JSON.stringify({ichCodes:1,rows},null,2)),'ICH-codes.json','application/json');
      msg('В файл записаны персональные коды.');
    }catch(e){msg(e.message);}
  };
  $('#codeIn').onclick=()=>$('#codeFile').click();
  $('#codeFile').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try {
      const rows=readCodeFile(JSON.parse(await f.text()));
      const next=mergeCodes(draft,rows), added=next.length-draft.length;
      draft=next;editor();msg(added?'Добавлено строк — '+added+'. Проверьте назначения и сохраните.':'Все коды уже есть в справочнике.');
    }catch(err){msg(err.message);}finally{e.target.value='';}
  };
  $('#codesClose').onclick=()=>dlg.close();
  $('#codesSave').onclick=()=>{
    let codes,device;
    try {
      codes=validateCodes(draft);
      // В старом проекте может не быть сокращений, добавленных на устройстве позже.
      const visible=new Set(original.flatMap(row=>row.key.split(',').map(I.fieldKey)));
      const newer=savedCodes.map(row=>({...row,key:row.key.split(',').filter(k=>!visible.has(I.fieldKey(k))).join(',').trim()})).filter(row=>row.key);
      device=mergeCodes(codes,newer);
    }catch(e){msg(e.message);return;}
    let stored=true;
    try{localStorage.setItem(dictionaryKey,JSON.stringify(device));}catch(e){stored=false;}
    savedCodes=device;dlg.close();
    if(S.job && JSON.stringify(original)!==JSON.stringify(codes)){S.set.fieldCodes=codes;changeFieldSettings();}
    toast(stored?'Справочник сохранён. Личных кодов — '+codes.length+'.':'Браузер ограничил хранение. Сохраните коды в файл.');
  };
  editor();basic();dlg.showModal();
}

function jobBlock() {
  const j = S.job;
  if(S.lineDemo) return '<div class="jobbox"><b>Пример НО · '+(S.lineDemo.second?'2 этапа':'1-й этап')+'</b><p class="fine">Условные данные. Ось 40 м, два выезда по 20 м с общей точкой. Изменения примера не сохраняются.</p><div class="row"><button id="demoStage" class="btn small primary">'+(S.lineDemo.second?'Оставить 1-й этап':'Добавить 2-й этап')+'</button><button id="demoShift" class="btn small">'+(S.lineDemo.shift?'Вернуть проект':'Сместить проект на 2 м')+'</button></div></div>';
  if (!j) return S.demo ? '<div class="jobbox"><b>Пример</b><p class="fine">Условные данные, не сохраняются. Откройте свою съёмку — создастся проект.</p></div>' : '';
  const ses = S.parsed ? S.parsed.sessions : [];
  const li = j.surveys.map((v, i) => { const mine = ses.filter(x => x.s === i), offs = mine.filter(x => x.off).map(x => '+' + x.off);
    return '<li><label class="chk"><input type="checkbox" data-son="' + i + '"' + (v.on !== false ? ' checked' : '') + '><span><b>' + esc(v.name) + '</b><em>' + dmy(v.added) + ' · ' + v.raw.length + ' т.' + (mine.length > 1 ? ' · выездов: ' + mine.length : '') + (offs.length ? ' · номера на ИЧ: ' + offs.join(', ') : '') + '</em></span></label><button class="btn small" data-replace="' + i + '" title="Заменить эту съёмку исправленным файлом">↻</button><button class="btn small danger" data-sdel="' + i + '" title="Убрать съёмку из проекта">✕</button></li>'; }).join('');
  return '<div class="jobbox"><label class="fld">Проект ИЧ<input id="jobname" value="' + esc(j.name) + '"></label>'
    + '<h3 class="sh">Съёмки проекта</h3>' + (li ? '<ul class="survs">' + li + '</ul>' : '<p class="fine">Съёмок пока нет.</p>')
    + '<div class="row"><button class="btn small primary" id="sadd">Добавить съёмку…</button><button class="btn small" id="jsave" title="Файл проекта: для переноса на другой компьютер и про запас">В файл</button></div>'
    + fieldSettings()
    + (ses.length > 1 ? '<label class="fld">Стыковка в плане, до включительно, см<input id="jjoin" inputmode="decimal" value="' + esc(String(S.set.join == null ? 10 : S.set.join)) + '"></label>' : '')
    + '<p class="fine">Проект сохраняется в браузере сам. Одноимённый файл добавляется отдельным этапом. Кнопка ↻ заменяет выбранный выезд.</p></div>';
}
function bindJob() {
  const nm = $('#jobname'); if (!nm) return;
  bindFieldSettings();
  nm.onchange = () => { const v = nm.value.trim(); if (!v) { nm.value = S.job.name; return; } S.job.name = v; S.file = v; save(); render(); };
  document.querySelectorAll('[data-replace]').forEach(b=>b.onclick=()=>{
    const v=S.job.surveys[+b.dataset.replace];
    if(!twice('replace'+v.id,'Чтобы заменить выезд «'+v.name+'», нажмите ↻ ещё раз.'))return;
    S.pickFor='replace:'+v.id;pick('.dxf,.are,.pco');
  });
  $('#sadd').onclick = () => { S.pickFor = null; pick('.dxf,.are,.pco'); };
  $('#jsave').onclick = exportJob;
  const jj = $('#jjoin'); if (jj) jj.onchange = () => { const v = num(jj.value); S.set.join = v == null || v < 0 ? 10 : v; save(); compute(); render(); };
  document.querySelectorAll('[data-son]').forEach(c => c.onchange = () => { S.job.surveys[+c.dataset.son].on = c.checked; S.gnb.confirmed=false; S.view = null; rebuild(); compute(); render(); save(); });
  document.querySelectorAll('[data-sdel]').forEach(b => b.onclick = () => { const i = +b.dataset.sdel, v = S.job.surveys[i]; if (!twice('s' + v.id, 'Нажмите ✕ ещё раз, чтобы убрать съёмку «' + v.name + '» из проекта.')) return; S.job.surveys.splice(i, 1); S.gnb.confirmed=false; S.view = null; rebuild(); compute(); render(); save(); });
}
function jobsList() {
  return '<div class="jobs"><h2>Проекты ИЧ</h2>' + (S.jobs.length ? '<ul class="joblist">' + S.jobs.map(j => '<li><button class="job" data-job="' + j.id + '"><b>' + esc(j.name) + '</b><span>съёмок: ' + j.ns + ' · точек: ' + j.np + ' · изменён ' + dmy(j.updated) + '</span></button><button class="btn small danger" data-jdel="' + j.id + '">Удалить</button></li>').join('') + '</ul>'
    : '<p class="fine">Пока нет. Проект создаётся сам, когда вы открываете съёмку. Потом в него догружают новые съёмки — ИЧ дополняется.</p>')
    + '<div class="row"><input id="newjob" placeholder="Название нового проекта"><button class="btn" id="newjobb">Создать</button><button class="btn ghost" id="jobfile" title="Файл проекта .ich.json">Из файла…</button></div></div>';
}
function bindJobs() {
  document.querySelectorAll('[data-job]').forEach(b => b.onclick = () => openJob(b.dataset.job));
  document.querySelectorAll('[data-jdel]').forEach(b => b.onclick = () => { const j = S.jobs.find(x => x.id === b.dataset.jdel); if (!twice('j' + j.id, 'Нажмите «Удалить» ещё раз: проект «' + j.name + '» со съёмками будет удалён из браузера.')) return; DB.del(j.id).then(refreshJobs).then(render).catch(dbFail); });
  const mk = () => { const v = $('#newjob').value.trim(); if (!v) { toast('Впишите название проекта.'); $('#newjob').focus(); return; } newJob(v); rebuild(); compute(); render(); save(); };
  $('#newjobb').onclick = mk; $('#newjob').onkeydown = e => { if (e.key === 'Enter') mk(); };
  $('#jobfile').onclick = () => pick('.json');
}

// ---------- уведомления ----------
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3200); }
function download(bytes, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
const baseName = () => (S.file || 'ИЧ').replace(/\.[^.]+$/, '');

// ---------- геоподоснова: обязательна для ИЧ, окно вокруг сети ложится на чертёж ----------
function geoDwg(pts) {
  const D = new I.Dwg(); D.geoN = 0;
  if (S.geo && pts.length) {
    const pad = num(S.set.geoPad) || 40;
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const {x,y} of pts){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
    D.geoN = I.addGeo(D, S.geo.G, [x0-pad,y0-pad,x1+pad,y1+pad]);
  }
  return D;
}
function geoBlock() { return jobBlock() + geoBlock0(); }
function geoBlock0() {
  if (!S.geo) return reqList(true) +  '<div class="geo-need"><b>Нужна геоподоснова.</b> ИЧ строится на геоподоснове МГГТ — откройте её DXF. Без неё чертёж только для просмотра, DXF не выдаётся.<div class="row"><button class="btn primary small" id="geoopen">Открыть геоподоснову…</button></div></div>';
  return reqList(true) + '<h3 class="sh">Геоподоснова</h3><ul class="files"><li class="gen">' + esc(S.geo.name) + '</li><li>на ИЧ: ' + (S.res && S.res.D ? S.res.D.geoN : 0) + ' элементов' + (S.res && S.res.kind === 'line' ? ' в окне плана листа' : ' в окне ±' + esc(String(S.set.geoPad || 40)) + ' м') + '</li></ul>'
    + '<div class="row"><label class="fld" style="flex:1">Окно вокруг сети, м<input id="geopad" inputmode="decimal" value="' + esc(String(S.set.geoPad || 40)) + '"></label></div><div class="row"><button class="btn small" id="geoopen">Другая геоподоснова…</button></div>';
}
function projBlock() {
  return '<h3 class="sh">Проект</h3><ul class="files">' + (S.pdf ? '<li class="gen">' + esc(S.pdf.name) + ' — вкладка «Проект»</li>' : '<li>PDF проекта не открыт</li>')
    + (S.spec.src ? '<li>спецификация: ' + esc(S.spec.src) + '</li>' : '') + '</ul><div class="row"><button class="btn small" id="projopen">Открыть проект (PDF / DXF)…</button></div>';
}
function pdfDesk() {
  if (!S.pdf) return '<div class="desk-scroll"><p class="fine pad">PDF проекта не открыт.</p></div>';
  return '<div class="desk-scroll" style="display:flex;flex-direction:column"><div class="row" style="padding:6px 10px"><label class="fld" style="max-width:160px">Лист PDF<input id="pdfpage" inputmode="numeric" value="' + esc(String(S.set.pdfPage || 1)) + '"></label></div>'
    + '<embed src="' + S.pdf.url + '#page=' + (parseInt(S.set.pdfPage, 10) || 1) + '" type="application/pdf" style="flex:1;width:100%;min-height:600px"></div>';
}
function bindProj() {
  const go = $('#geoopen'); if (go) go.onclick = () => { S.pickFor = 'geo'; pick('.dxf'); };
  const po = $('#projopen'); if (po) po.onclick = () => { S.pickFor = 'proj'; pick('.pdf,.dxf'); };
  const gp = $('#geopad'); if (gp) gp.oninput = () => { S.set.geoPad = num(gp.value) || 40; later(); };
  const pp = $('#pdfpage'); if (pp) pp.onchange = () => { S.set.pdfPage = parseInt(pp.value, 10) || 1; save(); render(); };
}

// ---------- расчёт ----------
function hasProject() { return S.proj.wells.some(w => w.name || w.top != null) || S.proj.spans.some(s => s.len != null); }
function compute() {
  S.res = null; S.err = null; S.det = null; S.netSel = null;
  if (!S.parsed) return;
  try {
    let P = S.parsed.pts;
    if (S.job && !S.job.surveys.length) throw new Error('В проекте пока нет съёмок. Нажмите «Добавить съёмку…» слева или перетащите файл в окно.');
    const det = S.det = I.detectNets(P);
    const f = det.found.find(x => x.net.id === S.set.net) || det.found.find(x => x.net.kind) || det.found[0];
    if (!f) throw new Error('Нет однозначной трассы. Откройте «Коды и связи», проверьте пропуски и выберите сеть для допкодов.');
    const net = S.netSel = f.net;
    if (!net.kind) throw new Error('Сеть «' + net.name + '» распознана, доступна предпроверка точек и характеристик через «Авточекер». Для схемы и каталога нажмите «По линиям».');
    if (net.kind === 'pipe') { computePipe(P); return; }
    if (net.kind === 'line') {
      // После следующего выезда с точками другой сети остаёмся на прежней ИЧ.
      if(!S.set.net)S.set.net=net.id;
      computeLine(P, net); return;
    }
    const withoutH=P.filter(p=>p.H==null&&[net.well,net.pipe,net.neck,net.cas,'99'].includes(p.code));
    if(withoutH.length)throw Error('Для профиля нужны отметки H. Проверьте т. '+withoutH.map(p=>p.n).join(', ')+'.');
    P=P.filter(p=>p.H!=null);
    if (net.kind === 'gnb') { computeGnb(P); return; }
    const proj = hasProject() ? S.proj : null;
    const names = proj ? proj.wells.map(w => w.name) : null;
    const startN = S.set.start === 'auto' ? null : +S.set.start;
    let m = I.build(P, startN, names, net);
    if (proj && !startN && m.order.length === proj.wells.length) {     // направление — по лучшему совпадению с проектом
      const sc = seq => seq.reduce((t, w, i) => t + (proj.wells[i].top != null ? Math.abs(w.top - proj.wells[i].top) : 0), 0);
      if (sc(m.order.slice().reverse()) < sc(m.order)) m = I.build(P, m.order[m.order.length - 1].c.n, names, net);
    }
    const fit = proj && proj.wells.length===m.order.length && S.set.mode === 'fit', tol = fit ? (num(S.set.tol) || 0) / 100 : null;
    let mode = fit ? 'подогнано под проект, допуск ' + (num(S.set.tol) || 0) + ' см' : 'по фактической съёмке';
    const rows = proj ? I.compare(m.order, m.route, proj, tol) : null;
    const D = geoDwg(P);
    let k = D.e.length; I.drawPlan(D, m.order, m.route); D.mark('plan', k);
    const xs = P.map(p => p.x), ys = P.map(p => p.y);
    let xl, yb;
    if (S.set.profile) {
      const H1 = Math.ceil(Math.max(...m.order.map(w => w.top)) + 1), H0 = Math.floor(Math.min(...m.order.map(w => w.bottom != null ? w.bottom : w.top - 2)) - 1);
      k = D.e.length; ({ xl, yb } = I.drawProfile(D, m.order, m.route, Math.min(...xs) + 75, Math.min(...ys) - 40 - (H1 - H0) * 10)); D.mark('profile', k);
    } else { xl = Math.min(...xs); yb = Math.min(...ys) - 20; }
    mode += S.set.profile ? ', с профилем' : ', без профиля';
    k = D.e.length;
    I.drawWells(D, m.order, xl, yb - 20);
    D.text('Текст и таблицы', 'ИЧ построена: ' + mode, xl, yb - 8, 3.0, 0, 0, fit ? 1 : 7);
    D.mark('table', k); D.mark('all', 0);
    S.res = { kind: 'wells', D, order: m.order, route: m.route, warn: m.warn, ends: m.ends, rows, mode, fit };
  } catch (e) { S.err = e.message || String(e); }
}

function computeLine(P, net) {
  const proj=S.proj, o=S.obj;
  const m=I.buildLine(P, net, null, {join:(S.set.join??10)/100,pref:o.polePref,add:proj.links?.add,cut:proj.links?.cut});
  I.numberStages(m,proj,!!S.set.rev);
  const check=I.compareNO(m,proj.rd,proj.selection||{});
  const sheets=I.sheetsNO(m,{fmt:S.set.fmt});
  S.page=Math.min(sheets.length-1,Math.max(0,S.page||0));
  const lay=sheets[S.page];
  const options={...o,marks:!!S.set.marks,dims:S.set.dims!==false,nums:S.set.nums!==false,dimStyle:S.set.dimStyle,bySurvey:!!S.set.bySurvey};
  const D=I.makeSheetNO(m,lay,options,S.geo);
  m.trench=m.edges.reduce((v,e)=>v+e.len,0); m.sheet=lay;
  const warn=I.reviewNotes(m,check,D,options,S.parsed);
  const records=I.reviewRows(check);
  const spec=I.parseSpec(S.spec.text);
  if(S.job?.surveys.some(s=>s.on===false))warn.push('Не все выезды включены. В комплект попадут только отмеченные съёмки.');
  if(S.demo)warn.push('Учебный пример. Для подачи загрузите фактическую съёмку, геоподоснову и РД.');
  const diameters=[...new Set(m.runs.map(r=>r.comp?.d).filter(Boolean))];
  if(spec.pipes.length) for(const d of diameters) if(!spec.pipes.some(p=>p.d===d))warn.push('В спецификации проекта нет трубы Ø'+d+' мм. Проверьте состав участка.');
  if(o.cable && spec.cables.length){
    const c=I.parseSpec('Кабель '+o.cable).cables[0];
    if(!c||!spec.cables.some(s=>s.mark.toLowerCase()===c.mark.toLowerCase() && s.cores===c.cores && s.sec===c.sec))
      warn.push('Введённый кабель не найден в спецификации проекта. Проверьте марку и сечение.');
  }
  S.res={kind:'line',m,D,check,sheets,options,records,spec,warn,mode:net.name+' · по фактической съёмке'};
}
function downloadLine(all,print=false) {
  const r=S.res, m=r.m, state=I.reviewState(r.check);
  if(!m.edges.length) {toast('Сначала соедините точки трассы.');return;}
  if(state.control.length) {
    S.tab='review'; S.filter='ИЧ / КГС';render();
    toast('ИЧ расходится с КГС более чем на 10 см. Проверьте стыковку и исходные точки.');return;
  }
  const sheetIssues=[];
  const pages=all?r.sheets:[m.sheet],base=baseName().replace(/[\\/:*?"<>|]/g,'_'),output=[],printPages=[],geo=S.geo?{G:S.geo.G}:null;
  let draft=!!(r.warn.length||state.need||r.check.pending.length||r.check.rest?.length);
  try {
    for(const lay of pages) {
      const D=I.makeSheetNO(m,lay,{...r.options,bySurvey:false},geo);
      if(!D.geoN)throw Error('Лист '+lay.page+' без геоподосновы. Проверьте охват и координаты.');
      if(D.warnings.length){
        draft=true;
        for(const issue of D.warnings)sheetIssues.push('Лист '+lay.page+' · '+issue);
      }
      const [x0,y0,x1,y1]=lay.win;
      D.auditPoints=m.points.filter(p=>p.x>=x0 && p.y>=y0 && p.x<=x1 && p.y<=y1);
      const bytes=I.toDXF(D), issues=I.checkSheet(bytes,m,lay);
      if(issues.length)throw Error('Контроль выгрузки · лист '+lay.page+' · '+issues.slice(0,4).join(', '));
      if(print){printPages.push({D,lay});continue;}
      output.push([base+' — ИЧ'+(lay.count>1?' — лист '+lay.page:'')+'.dxf',bytes]);
    }
    if(print){I.printNO(printPages.map(p=>({...p,draft})));return;}
    const prefix=draft?'На проверку — ':'';
    if(all) {
      output.push(['Сверка.csv',I.reviewCSV({...r,warn:[...new Set([...r.warn,...sheetIssues])]})],[base+' — каталог.xlsx',I.catalogXlsx(S.obj,catalogPoints(),true)]);
      download(I.zip(output),prefix+base+' — комплект.zip','application/zip');
    } else download(output[0][1],prefix+output[0][0],'application/dxf');
    toast((draft?'Проверьте замечания и охват этапа в «Контроле». ':'')+'Сохранено листов — '+pages.length+'. Координаты DXF проверены.');
  }catch(e){toast(e.message);}
}
function bindReview(r) {
  const proj=S.proj, c=r.check;
  const on=(id,fn,ev='onclick')=>{const el=$('#'+id);if(el)el[ev]=fn;};
  const rebuildLine=()=>{S.view=null;compute();save();render();};
  on('demoStage',()=>{S.lineDemo.second=!S.lineDemo.second;refreshDemo();});
  on('demoShift',()=>{S.lineDemo.shift=!S.lineDemo.shift;refreshDemo();});
  on('rdOpen',()=>{S.pickFor='proj';pick('.dxf');});
  on('rdshow',e=>{proj.hideRD=!e.target.checked;save();render();},'onchange');
  on('applyLayers',()=>{
    const chosen=(key,list)=>[...document.querySelectorAll('[data-lset="'+key+'"]:checked')].map(e=>list[Number(e.value)]);
    proj.selection={axes:chosen('axes',c.rd.layers),nodes:chosen('nodes',c.rd.nodeLayers)};
    rebuildLine();
  });
  on('autoLayers',()=>{proj.selection={};rebuildLine();});
  on('sheetChoice',e=>{S.page=+e.target.value;S.focus=null;S.tab='sheet';rebuildLine();},'onchange');
  on('rfilter',e=>{S.filter=e.target.value;render();},'onchange');
  on('printNO',()=>{clearTimeout(deb);compute();save();if(S.res?.kind==='line')downloadLine(true,true);});
  on('allSheets',()=>{clearTimeout(deb);compute();save();if(S.res?.kind==='line')downloadLine(true);});
  const csv=()=>{compute();if(S.res?.kind==='line')download(I.reviewCSV(S.res),baseName()+' — сверка.csv','text/csv;charset=utf-8');};
  on('rdcsv',csv);on('rdcsv2',csv);
  on('useSpec',()=>{
    const cables=r.spec.cables,pipes=r.spec.pipes;
    if(!S.obj.cable && cables.length===1){const a=cables[0];S.obj.cable=a.mark+' '+a.cores+'x'+String(a.sec).replace('.',',')+(a.volt?'–'+a.volt:'');}
    const diam=[...new Set(r.m.runs.filter(t=>!t.cas).map(t=>t.comp?.d).filter(Boolean))], rows=pipes.filter(p=>p.d===diam[0]);
    if(!S.obj.pipe && diam.length===1 && rows.length===1) {
      const a=rows[0]; S.obj.pipe=['Труба',a.mat,'Ø'+a.d+'мм',a.sdr?'SDR '+a.sdr:'',a.gost].filter(Boolean).join(' ');
    }
    rebuildLine();toast('Заполнены только пустые поля с однозначным выбором. Проверьте материалы по факту.');
  });
  document.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>focusPoint(r.records[+b.dataset.focus].p));
}
function focusPoint(p) {
  const i=S.res.sheets.findIndex(s=>p.x>=s.win[0]&&p.y>=s.win[1]&&p.x<=s.win[2]&&p.y<=s.win[3]);
  if(i>=0)S.page=i;
  S.tab='plan';S.focus={x:p.x,y:p.y};S.proj.hideRD=false;
  S.view=[p.x-12,-p.y-8,24,16];compute();render();
}

// ---------- ручная правка связей НО ----------
const PKEY = p => p.x.toFixed(3) + ',' + p.y.toFixed(3), samePair = (c, a, b) => (c[0] === a && c[1] === b) || (c[0] === b && c[1] === a);
function toggleLink(m, a, b) {
  const L = S.proj.links = S.proj.links || { add: [], cut: [] }; L.add = L.add || []; L.cut = L.cut || [];
  const has = m.edges.some(e => samePair([PKEY(e.a), PKEY(e.b)], a, b));
  if (has) { const i = L.add.findIndex(c => samePair(c, a, b)); if (i >= 0) L.add.splice(i, 1); else L.cut.push([a, b]); toast('Отрезок убран.'); }
  else { const i = L.cut.findIndex(c => samePair(c, a, b)); if (i >= 0) L.cut.splice(i, 1); else L.add.push([a, b]); toast('Отрезок добавлен.'); }
}
function linkLayer(m) {
  if (!S.link.on || S.tab !== 'plan') return '';
  const xy = k => k.split(',').map(Number), o = [];
  ((S.proj.links || {}).cut || []).forEach(c => { const a = xy(c[0]), b = xy(c[1]); o.push('<polyline points="' + a[0] + ',' + (-a[1]) + ' ' + b[0] + ',' + (-b[1]) + '" stroke="#8a8f96" stroke-dasharray="4 3"/>'); });
  m.edges.filter(e => e.manual).forEach(e => o.push('<polyline points="' + e.a.x + ',' + (-e.a.y) + ' ' + e.b.x + ',' + (-e.b.y) + '" stroke="#e67e00" style="stroke-width:3"/>'));
  m.points.forEach(p => o.push('<circle cx="' + p.x.toFixed(3) + '" cy="' + (-p.y).toFixed(3) + '" r="0.3" stroke="#e67e00"' + (S.link.a === PKEY(p) ? ' fill="#e67e00" fill-opacity="0.6" style="stroke-width:3"' : '') + '/>'));
  return '<g fill="none" id="lk">' + o.join('') + '</g>';
}
// геоподоснова на экране — один готовый узел SVG: при каждой перерисовке он переставляется, а не строится заново
function geoNode() { const c = S.geo && S.geo.cache; if (!c) return null; if (!c.node) { const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.innerHTML = '<g fill="none">' + I.toSVG({ e: c.e }) + '</g>'; c.node = t.firstChild; } return c.node; }
function computeGnb(P) {
  const g=S.gnb, runs=I.gnbChains(P);
  const chain=runs[Math.min(+g.chain||0,runs.length-1)]||[];
  const specs=chain.map(p=>I.compOf(p.suf)).filter(Boolean);
  const counts=[...new Set(chain.map(p=>p.pipeCount).filter(Boolean).concat(specs.map(c=>c.n)))];
  const diameters=[...new Set(specs.map(c=>c.d))];
  if(chain.some(p=>p.extra || p.fieldDepth!=null) && !g.confirmed) {
    if(!g.editedCount && counts.length===1)g.n=counts[0];
    if(!g.editedDiameter && diameters.length===1)g.d=diameters[0];
  }
  const m=I.buildGnb(P,g), D=geoDwg(m.pts);
  if(counts.length>1 || diameters.length>1)m.warn.push('В кодах перехода разный состав труб. Проверьте число труб и диаметр.');
  I.drawGnb(D, m, g, { marks: g.marks !== false });
  const rods = I.drillRods(m, g), rows = [];
  const cmp = (par, pv, fv) => { pv = num(pv); if (pv == null) return; const d = fv - pv; rows.push({ par, pv: fnum(pv), fv: fnum(fv), d: (d >= 0 ? '+' : '−') + fnum(Math.abs(d)), bad: Math.abs(d) > 0.5 }); };
  cmp('Длина в плане, м', g.projPlan, m.Lplan); cmp('Длина по дуге (профилю), м', g.projArc, m.Lprof);
  const spec = I.parseSpec(S.spec.text), srows = I.checkSpec(spec, g, m.cables);
  S.res = { kind: 'gnb', D, m, rods, rows, spec, srows, warn: m.warn, mode: 'ГНБ: профиль, план, сечения, штамп' };
}

// точки для каталога координат: все точки выбранной сети по порядку номеров
function catalogPoints() {
  const n = S.netSel; if (!n || !S.parsed) return [];
  const codes = [n.well, n.pipe, n.cas, n.neck, n.pole, n.chamber, '99'].filter(Boolean);
  if (S.res && S.res.kind === 'line' && S.res.m.pickets) return S.res.m.pickets.map(p => Object.assign({}, p, { n: p.pk }));   // НО: номера как на листе
  return S.parsed.pts.filter(p => codes.includes(p.code)).sort((a, b) => a.n - b.n);
}
function objForm() {
  const o = S.obj, f = (id, lab, ph) => '<label class="fld">' + lab + '<input data-obj="' + id + '" value="' + esc(o[id] || '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '></label>';
  const kinds = ['кабеля наружного освещения', 'кабеля наружного освещения ожидания', 'кабеля наружного электроснабжения', 'кабельной канализации','телефонной канализации'];
  return '<h3>Объект и каталог координат</h3><p class="hint">Для титула каталога и надписей на ИЧ. Сохраняется в браузере.</p>'
    + f('org', 'Организация', 'ООО «…»')
    + '<label class="fld">Вид сети в штампе и каталоге<select data-obj="kind">' + kinds.map(k => '<option' + (o.kind === k ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label>'
    + '<label class="fld">Объект<textarea data-obj="object" rows="3" placeholder="Комплексное благоустройство …">' + esc(o.object || '') + '</textarea></label>'
    + '<div class="two">' + f('ks', 'КС №', 'Номер КС') + f('contract', 'N договора', 'Номер договора') + '</div>'
    + '<div class="two">' + f('author', 'Составитель') + f('device', 'Прибор') + '</div>'
    + (S.res && S.res.kind === 'line' ? '<details class="grp" open><summary>Лист НО / ЭС · штамп</summary>'
      + f('designer', 'Проектная организация', 'ООО «…»') + '<div class="two">' + f('projNo', '№ проекта', '01-02-…-ЛО') + f('ops', 'Согласование с ОПС №', 'Номер согласования') + '</div>'
      + '<div class="two">' + f('insp', 'Инспекция', 'Административная инспекция СЗАО') + f('order', 'Ордер №') + '</div>'
      + '<div class="two">' + f('yStart', 'Стр-во начато', '2026') + f('yEnd', 'Стр-во окончено', '2026') + '</div>'
      + '<div class="two">' + f('post1', 'Должность 1', 'Зам. ген. директора') + f('name1', 'Фамилия') + '</div><div class="two">' + f('post2', 'Должность 2', 'Нач. ПТО') + f('name2', 'Фамилия') + '</div><div class="two">' + f('post3', 'Должность 3', 'Геодезист') + f('name3', 'Фамилия') + '</div>'
      + '<div class="two">' + f('sheet', 'Лист', '1') + f('sheets', 'Листов', '1') + '</div></details>'
      + '<details class="grp" open><summary>Лист НО / ЭС · кабель, траншея, спецификация</summary>'
      + '<div class="two">' + f('ncab', 'Кабелей в траншее', '1') + f('cable', 'Марка кабеля', 'ВБШв 5х16') + '</div>'
      + '<div class="two">' + f('pipe', 'Труба', 'Труба ПЭ ∅63мм') + f('depth', 'Глубина до оси, м', 'по измерениям') + '</div>'
      + '<div class="two">' + f('trenchW', 'Ширина траншеи, м', '0,3') + f('polePref', 'Опоры по умолчанию', 'оп.') + '</div>'
      + '<label class="fld">Спецификация оборудования: строка — «№ опор; тип опоры, светильник; цоколь; кол.»<textarea data-obj="spec" rows="3" placeholder="№Б1 – Б96; Осветительная система …; ; 96">' + esc(o.spec || '') + '</textarea></label>'
      + '<label class="fld">Примечания — добавятся к стандартным, по строке<textarea data-obj="notes" rows="2" placeholder="Пересекаемые коммуникации находятся ниже проложенной трассы.">' + esc(o.notes || '') + '</textarea></label></details>' : f('cableL', 'L кабеля (для надписи, необязательно)', 'ВБШв 4х16 - 454м'))
    + '<label class="chk"><input type="checkbox" data-obj="z"' + (o.z ? ' checked' : '') + '> Отметки Z в каталоге</label>'
    + '<div class="row"><button class="btn" id="cat">Каталог координат (Excel)</button></div>'
    + '<p class="fine">В каталог идут все точки сети — по номерам на чертеже: ' + catalogPoints().length + ' шт. X — север, Y — восток, как в ваших каталогах.</p>';
}
function bindObj() {
  document.querySelectorAll('[data-obj]').forEach(el => {
    const k = el.dataset.obj;
    el.oninput = el.onchange = () => { S.obj[k] = el.type === 'checkbox' ? el.checked : el.value; save(); if (k !== 'z') later(); };
  });
  const b = $('#cat'); if (b) b.onclick = () => {
    const pts = catalogPoints(); if (!pts.length) { toast('Нет точек сети для каталога.'); return; }
    download(I.catalogXlsx(S.res?.kind==='wells'?{...S.obj,kind:'телефонной канализации'}:S.obj, pts, !!S.obj.z), baseName() + ' — каталог координат.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Каталог: ' + pts.length + ' точек.');
  };
}

// ---------- открытие файлов ----------
async function openFile(f, purpose=null) {
  try {
    const bytes = new Uint8Array(await f.arrayBuffer()), ext = (f.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    let raw;
    if (purpose?.startsWith('replace:') && !['.are','.pco','.dxf'].includes(ext))throw Error('Для замены нужен файл съёмки.');
    if (ext === '.json') { const pj = JSON.parse(new TextDecoder().decode(bytes)); if (pj && pj.ich) importJob(pj); else loadProject(pj); return; }

    if (ext === '.pdf') { if (S.pdf) URL.revokeObjectURL(S.pdf.url); S.pdf = { name: f.name, url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), blob: f }; storeFiles(); S.tab = 'pdf'; render(); toast('Проект открыт: ' + f.name + '. Сверяйте на вкладке «Проект»; спецификацию вставьте справа или откройте DXF проекта.'); return; }
    if (ext === '.dxf' && purpose === 'proj') { loadProjDXF(f.name, I.decode(bytes, true)); return; }
    if (ext === '.dxf' && purpose === 'geo') { loadGeo(f.name, I.decode(bytes, true), f); return; }
    if (ext === '.dxf') { const txt = I.decode(bytes, true); raw = I.readDXF(txt);
      if(!raw.length && purpose?.startsWith('replace:'))throw Error('Нет точек для замены выезда.');
      if (!raw.length) { if (/проект|иот|спец|ИОТ/i.test(f.name)) loadProjDXF(f.name, txt); else if(S.geo) { toast('DXF без точек. Выберите «Геоподоснова» или «РД (проект)», чтобы не заменить файл по ошибке.'); }
      else loadGeo(f.name, txt, f); return; } }
    else if (ext === '.are' || ext === '.pco') raw = I.readARE(I.decode(bytes, false));
    else { toast('Не знаю такой формат: ' + f.name + '. Нужен DXF, .are, .pco или проект .json.'); return; }
    if (!raw.length) { toast(ext === '.dxf' ? 'В файле нет точек-блоков _block2 с отметкой.' : 'В файле не нашлось точек.'); return; }
    if (purpose?.startsWith('replace:')) {
      const id=purpose.slice(8);
      if(!S.job?.surveys.some(v=>v.id===id))throw Error('Проект изменился. Выберите выезд заново.');
      S.replaceId=id;
    }
    addSurvey(f.name, raw);
  } catch (e) { toast('Не удалось прочитать ' + f.name + ': ' + e.message); }
}
function loadGeo(name, txt, blob) {
  toast('Читаю геоподоснову ' + name + '…');
  {
    try { const G = I.readGeo(txt); if(!G.model.length)throw Error('В файле нет геометрии модели.'); S.geo = { name, G, blob };
      if(S.res?.kind==='pipe'){
        S.view=null;
        for(const cfg of Object.values(S.proj.pipeOptions||{}))if(cfg.terrainGnb)cfg.confirmed=false;
        save();
      }
      storeFiles(); compute(); render(); toast('Геоподоснова: ' + name + ' — ' + G.layers.size + ' слоёв. На ИЧ ложится окно вокруг сети.'); }
    catch (e) { toast('Не удалось прочитать геоподоснову: ' + e.message); }
  }
}
function loadProjDXF(name, txt) {
  try {
    const G = I.readGeo(txt), rows = I.textRows(G), sp = I.parseSpec(rows.join('\n'));
    const keep = [...sp.pipes, ...sp.cables].map(x => x.src);
    const rd=I.readDesign(G,name);
    if(!keep.length && !rd.segments.length && !rd.nodes.length)throw Error('Нет осей, опор или спецификации в модели DXF.');
    if(rd.segments.length || rd.nodes.length) {
      S.proj.rd=rd; S.proj.selection={}; S.proj.hideRD=false; S.focus=null; S.filter='all';
      if(!S.job)S.pendingRD=rd;
      S.set.mode='fact';S.tab='plan';S.view=null;
    }
    if(!S.job)S.pendingSpec=true;
    S.spec={text:[...new Set(keep)].join('\n'),src:name+' ('+keep.length+' строк)'};
    S.gnb.confirmed=false;save();compute();render();
    toast('Прочитано из '+name+' — отрезков '+rd.segments.length+', объектов '+rd.nodes.length+', строк спецификации '+keep.length+'.'+(!rd.segments.length&&!rd.nodes.length?' Загружена только спецификация.':''));
  } catch (e) { toast('Не удалось прочитать проект: ' + e.message); }
}
function loadProject(p) {
  if (!p || !Array.isArray(p.wells)) { toast('Это не файл проекта ИЧ (нет списка колодцев).'); return; }
  S.demoProj = false;
  S.proj = { ...S.proj, object: p.object || '', wells: p.wells.map(w => Object.assign({ name: '', type: '', top: null, bottom: null, neck: null, pipe_in: null, pipe_out: null }, w)),
    spans: (p.spans || []).map(s => Object.assign({ n: null, d: null, len: null, casing: null }, s)) };
  if (S.set.mode === 'fact' && S.parsed) toast('Проект загружен. Чтобы подогнать ИЧ, выберите «Под проект».'); else toast('Проект загружен.');
  save(); compute(); render();
}
function fillRows() {
  if (S.res && S.res.kind === 'line') { const p = S.res.m.poles; S.proj.editNames=true; save(); compute(); render(); toast('Опор: ' + p.length + '. Впишите имена из проекта или вставьте столбец из Excel.'); return; }
  if (!S.res) { toast('Сначала откройте съёмку.'); return; }
  const o = S.res.order, r = S.res.route, W = S.proj.wells, P = S.proj.spans;
  S.proj.wells = o.map((w, i) => W[i] || { name: 'К-' + (i + 1), type: w.type, top: null, bottom: null, neck: null, pipe_in: null, pipe_out: null });
  S.proj.spans = r.map((s, i) => P[i] || { n: s.n, d: s.d, len: null, casing: s.cas ? { D: s.cas.D, L: null } : null });
  save(); compute(); render(); toast('Строки проекта: ' + o.length + ' колодцев, ' + r.length + ' пролётов. Впишите или вставьте из Excel проектные значения.');
}

// ---------- отрисовка ----------
const COLS_W = [['name', 'Имя', 't'], ['type', 'Тип', 't'], ['top', 'Обеч.'], ['bottom', 'Дно'], ['neck', 'Нг.'], ['pipe_in', 'Тр. вх.'], ['pipe_out', 'Тр. вых.']];
const COLS_S = [['n', 'Труб'], ['d', 'd, мм'], ['len', 'Длина'], ['cD', 'Ф-р D'], ['cL', 'Ф-р L']];
function cellVal(v) { return v == null ? '' : String(v).replace('.', ','); }
function projTables() {
  const W = S.proj.wells, P = S.proj.spans, names = S.res ? S.res.order.map(w => w.name) : [];
  let h = '<table class="ptab"><thead><tr><th>№</th>' + COLS_W.map(c => '<th>' + c[1] + '</th>').join('') + '</tr></thead><tbody>';
  W.forEach((w, i) => { h += '<tr><td class="rn">' + (i + 1) + '</td>' + COLS_W.map((c, j) => '<td><input data-t="w" data-r="' + i + '" data-c="' + j + '" value="' + esc(cellVal(w[c[0]])) + '"' + (c[2] ? '' : ' inputmode="decimal"') + '></td>').join('') + '</tr>'; });
  h += '</tbody></table>';
  h += '<table class="ptab"><thead><tr><th>Пролёт</th>' + COLS_S.map(c => '<th>' + c[1] + '</th>').join('') + '</tr></thead><tbody>';
  P.forEach((s, i) => {
    const v = { n: s.n, d: s.d, len: s.len, cD: s.casing ? s.casing.D : null, cL: s.casing ? s.casing.L : null };
    const lab = (W[i] && W[i].name || names[i] || i + 1) + '–' + (W[i + 1] && W[i + 1].name || names[i + 1] || i + 2);
    h += '<tr><td class="rn" title="' + esc(lab) + '">' + esc(lab) + '</td>' + COLS_S.map((c, j) => '<td><input data-t="s" data-r="' + i + '" data-c="' + j + '" value="' + esc(cellVal(v[c[0]])) + '" inputmode="decimal"></td>').join('') + '</tr>';
  });
  return h + '</tbody></table>';
}
function setCell(t, r, c, val) {
  if (t === 'w') { const row = S.proj.wells[r]; if (!row) return; const k = COLS_W[c][0]; row[k] = COLS_W[c][2] ? val.trim() : num(val); }
  else { const row = S.proj.spans[r]; if (!row) return; const k = COLS_S[c][0], v = num(val);
    if (k === 'cD' || k === 'cL') { row.casing = row.casing || { D: null, L: null }; row.casing[k === 'cD' ? 'D' : 'L'] = v; if (row.casing.D == null && row.casing.L == null) row.casing = null; }
    else row[k] = k === 'len' ? v : (v == null ? null : Math.round(v)); }
}
function wellFlags(name) { if (!S.res || !S.res.rows) return null; const r = S.res.rows.filter(x => x.el === name); return { diff: r.filter(x => x.kind === 'diff' || x.kind === 'bad').length, fit: r.filter(x => x.kind === 'fit').length }; }

function netsBlock() {
  const d = S.det; if (!d) return '';
  let h = '<h3 class="sh">Сети в съёмке</h3>';
  if (!d.found.length) h += '<p class="fine">Для построения нужна трасса. Проверьте TXT в разделе «Коды и связи» или добавьте сокращения кнопкой «Коды».</p>';
  h += '<div class="nets">' + d.found.map(f => '<button class="net' + (S.netSel === f.net ? ' on' : '') + '" data-net="' + f.net.id + '"><b>' + esc(f.net.name) + '</b><span>' + esc(f.codes) + '</span><em class="' + (f.net.kind ? 'yes' : 'no') + '">' + (f.net.kind === 'wells' ? 'ИЧ: план, профиль, сверка' : f.net.kind === 'line' ? 'ИЧ: план и ведомость' : f.net.kind === 'pipe' ? 'План, профиль и отметки' : f.net.kind === 'gnb' ? 'ИЧ: профиль, сечения, протокол' : 'Схема по линиям и предпроверка') + '</em></button>').join('') + '</div>';
  if (d.situ) h += '<p class="fine">Ситуация (7…): ' + d.situ + ' т. — в ИЧ не входит.</p>';
  if (d.unknown.length) h += '<p class="issue">Неизвестные коды: ' + esc(d.unknown.join(', ')) + '</p>';
  return h;
}
function renamePole(m,p,value) {
  const names=S.proj.poleNames;
  for(const [key,pk] of Object.entries(S.proj.pickets))if(pk===p.pk)delete names[key];
  if(value) for(const {source,point} of m.sourcePairs)if(point===p)names[PKEY(source)]=value;
}
function renderLine() {
  const r = S.res, m = r.m;
  let side = geoBlock() + '<h2>Съёмка</h2><ul class="files"><li class="gen">' + esc(S.file) + '</li><li>точек сети: ' + m.points.length + ', опор: ' + m.poles.length + ', участков: ' + m.runs.length + '</li>' + (m.joined ? '<li>съёмки состыкованы в ' + m.joined + ' т.</li>' : '') + (m.manAdd || m.manCut ? '<li>связи вручную: добавлено ' + m.manAdd + ', убрано ' + m.manCut + ' <button class="btn small danger" id="lkreset">Сбросить</button></li>' : '') + '</ul>' + netsBlock();
  side += '<h3 class="sh">Итого по составу</h3><ul class="files">' + Object.keys(m.tot).sort().map(k => '<li>' + esc(k) + ' — <b>' + fnum(m.tot[k]) + ' м</b></li>').join('') + '<li>Lтр — <b>' + fnum(m.trench, 2) + ' м</b></li></ul>';
  if (r.warn.length) side += '<h3 class="sh">Замечания</h3><div class="issues">' + r.warn.map(t => '<p class="issue">' + esc(t) + '</p>').join('') + '</div>';
  side += '<h3 class="sh">Опоры</h3><div class="objs">' + m.poles.map((p, i) => '<button class="obj" data-pole="' + i + '"><span class="obj-no">' + esc(p.name) + '</span><span class="obj-net">пикет ' + p.pk + ' · отм. ' + fnum(p.H) + '</span></button>').join('') + '</div>';
  const status=I.reviewState(r.check);
  const ltabs = [['plan', 'План'],['review','Контроль'+(status.need?' !':'')], ['sheet', 'Лист'], ['table', 'Ведомость']].concat(S.pdf ? [['pdf', 'Проект']] : []);
  if (!ltabs.some(t => t[0] === S.tab)) S.tab = 'plan';
  let desk = '<div class="tabs">' + ltabs.map(t => '<button class="tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('')
    + zoomBar(S.tab === 'plan' ? '<button class="btn small' + (S.link.on ? ' primary' : '') + '" id="lkb" title="Добавить или убрать отрезок трассы: щёлкните две точки">Связи</button>' : '') + '</div>'
    + (S.tab==='review'?I.reviewTable(r,S.filter):S.tab === 'pdf' ? pdfDesk() : '<div class="desk-scroll" id="vp"><svg id="svg" class="draw" xmlns="http://www.w3.org/2000/svg"><g fill="none">' + I.toSVG({ e: r.D.e.slice(r.D.geoN || 0) }) + '</g>' + (S.tab==='plan'&&!S.proj.hideRD?I.reviewSVG(r.check,S.focus?[S.focus.x-20,S.focus.y-20,S.focus.x+20,S.focus.y+20]:m.sheet.win):'') + (S.tab==='plan'&&S.focus?'<circle cx="'+S.focus.x+'" cy="'+(-S.focus.y)+'" r="1.45" fill="none" stroke="#009c81" style="stroke-width:3"/>':'') + linkLayer(m) + '</svg></div><p class="desk-hint">' + (S.link.on && S.tab === 'plan' ? '<b>Правка связей:</b> щёлкните одну точку, потом другую — отрезок между ними появится, а если он уже есть — исчезнет. Сдвиг и приближение работают как обычно.' : viewHint) + '</p>');
  const P = S.proj.editNames ? m.poles.map(p=>S.proj.poleNames[PKEY(p)]||'') : [];
  const pageSelect=r.sheets.length>1?'<label class="fld">Лист для просмотра<select id="sheetChoice">'+r.sheets.map((l,i)=>'<option value="'+i+'"'+(i===S.page?' selected':'')+'>'+l.page+' из '+l.count+' · '+l.fmt+'</option>').join('')+'</select></label>':'';
  const material=S.spec.text ? '<details class="grp"><summary>Спецификация · '+esc(S.spec.src)+'</summary><p class="fine specTxt">'+esc(S.spec.text)+'</p><button class="btn small" id="useSpec">Заполнить пустые поля по спецификации</button></details>' : '';
  if(S.tab==='plan' && r.check.rd && !S.proj.hideRD)desk+='<div class="legendrd"><b>┅ Проект</b> <strong>● За допуском</strong> <span>○ Уточнить</span> <em>○ ИЧ / КГС</em></div>';
  let card = '<div class="card-head"><h2>НО и ЭС</h2></div>' + I.reviewBox(r,S.proj)+pageSelect+material+'<p class="fine">' + esc(m.net.name) + ': лист ' + m.sheet.fmt + ' — план 1:500 с пикетами, длинами и опорами, разрез траншеи, спецификация, итоги, штамп. Для ЭС выберите вид сети «кабеля наружного электроснабжения» в реквизитах.</p>'
    + '<label class="chk"><input type="checkbox" id="nums"' + (S.set.nums !== false ? ' checked' : '') + '> Номера пикетов (подряд вдоль трассы)</label>'
    + '<label class="chk"><input type="checkbox" id="dims"' + (S.set.dims !== false ? ' checked' : '') + '> Длины отрезков между пикетами</label>'
    + '<label class="chk"><input type="checkbox" id="dimfull"' + (S.set.dimStyle === 'full' ? ' checked' : '') + '> Писать «1к.L=2.73» вместо «2.73»</label>'
    + '<label class="chk"><input type="checkbox" id="rev"' + (S.set.rev ? ' checked' : '') + '> Пикеты — с другого конца трассы</label>'
    + '<label class="chk"><input type="checkbox" id="bysurv"' + (S.set.bySurvey ? ' checked' : '') + '> Раскрасить трассу по съёмкам (для работы)</label>'
    + '<label class="fld">Формат листа<select id="fmt">' + [['', 'по размеру трассы'], ['A2', 'A2'], ['A1', 'A1'], ['A0', 'A0']].map(v => '<option value="' + v[0] + '"' + ((S.set.fmt || '') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select></label>'
    + '<label class="chk"><input type="checkbox" id="marks"' + (S.set.marks ? ' checked' : '') + '> Отметки труб на плане</label>'
    + '<div class="row"><button class="btn primary" id="dxf">DXF · лист '+m.sheet.page+'</button><button class="btn" id="allSheets"'+(!S.geo?' disabled':'')+'>Рабочий ZIP</button><button class="btn" id="printNO"'+(!S.geo?' disabled':'')+'>Печать / PDF</button><button class="btn" id="csvl">Ведомость (CSV)</button></div>'
    + '<button class="btn issue-launch" id="issueLaunch">Сдача МГГТ · PDF и ZIP</button>'
    + '<h3>Имена опор</h3><p class="hint">Однозначные номера берутся с плана РД. Исправленные вручную привязаны к координатам. Для возврата к автоматике очистите поле.</p>'
    + '<div class="row"><button class="btn small" id="fill">' + (P.length ? 'Обновить список' : 'Заполнить по съёмке') + '</button><button class="btn small danger" id="pclear"' + (P.length ? '' : ' disabled') + '>Очистить</button></div>'
    + (P.length ? '<table class="ptab"><thead><tr><th>№</th><th>Пикет</th><th>Имя опоры</th></tr></thead><tbody>' + m.poles.map((p, i) => '<tr><td class="rn">' + (i + 1) + '</td><td class="rn">пк ' + p.pk + '</td><td><input data-t="pole" data-r="' + i + '" placeholder="' + esc(p.name) + '" value="' + esc(P[i] || '') + '"></td></tr>').join('') + '</tbody></table>' : '') + objForm();
  $('#app').innerHTML = topBar() + '<div class="work"><aside class="side">' + side + '</aside><main class="desk">' + desk + '</main><aside class="card">' + card + '</aside></div>';
  { const sv = $('#svg'), gn = sv && geoNode(); if (gn) sv.insertBefore(gn, sv.firstChild); }
  bindTop(); bindCommon(); bindReview(r);
  $('#issueLaunch').onclick=()=>{
    clearTimeout(deb);save();compute();
    try { I.submissionDialog(S,{save,download,base:baseName()}); }
    catch(e){toast(e.message);}
  };
  ['marks', 'dims', 'nums'].forEach(id => { $('#' + id).onchange = e => { S.set[id] = e.target.checked; save(); compute(); render(); }; });
  $('#dimfull').onchange = e => { S.set.dimStyle = e.target.checked ? 'full' : ''; save(); compute(); render(); };
  $('#rev').onchange = e => { S.set.rev = e.target.checked; S.page=0; save(); compute(); render(); };
  $('#bysurv').onchange = e => { S.set.bySurvey = e.target.checked; save(); compute(); render(); };
  $('#fmt').onchange = e => { S.set.fmt = e.target.value; S.page=0; S.view = null; save(); compute(); render(); };
  bindObj();
  $('#csvl').onclick = () => {
    const q = v => { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const lines = [['Сеть', m.net.name], ['№', 'От', 'До', 'Труба', 'Длина, м', 'в т.ч. футляр, м', 'Футляр', 'Точки']].concat(m.secs.map((x, i) => [i + 1, x.from, x.to, x.pipeT.join(', '), fnum(x.len), x.casLen ? fnum(x.casLen) : '', x.casT.join(', '), x.pts.map(p => p.n).join(' ')]), [[]], [['Итого по составу']], Object.keys(m.tot).sort().map(k => [k, fnum(m.tot[k])]));
    download(new TextEncoder().encode('\ufeff' + lines.map(l => l.map(q).join(';')).join('\r\n')), baseName() + ' — ведомость.csv', 'text/csv');
  };
  $('#fill').onclick = fillRows;
  $('#pclear').onclick = () => { if (!confirmClear()) return; S.proj.poleNames = {}; S.proj.editNames=false; save(); compute(); render(); };
  document.querySelectorAll('[data-pole]').forEach(b => b.onclick = () => { focusPoint(m.poles[+b.dataset.pole]); });
  document.querySelectorAll('.ptab input[data-t=pole]').forEach(inp => {
    inp.oninput = () => { renamePole(m,m.poles[+inp.dataset.r],inp.value.trim()); later(); };
    inp.onpaste = e => { const txt = (e.clipboardData || window.clipboardData).getData('text'); if (!/\n/.test(txt.trim())) return; e.preventDefault();
      txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((v, i) => { const r = +inp.dataset.r + i; if (r < m.poles.length) renamePole(m,m.poles[r],v.split('\t')[0].trim()); }); save(); compute(); render(); toast('Вставлено из буфера.'); };
  });
  bindView(S.link.on && S.tab === 'plan' ? e => selectLinkPoint(m, e) : null);
  const lb = $('#lkb'); if (lb) lb.onclick = () => { S.link.on = !S.link.on; S.link.a = null; render(); };
  const lr = $('#lkreset'); if (lr) lr.onclick = () => { if (!twice('lk', 'Нажмите «Сбросить» ещё раз: все ручные связи будут убраны, трасса вернётся к кодам съёмки.')) return; S.proj.links = { add: [], cut: [] }; save(); compute(); render(); };
}
function selectLinkPoint(m, e) {
  const r = e.currentTarget.getBoundingClientRect(), v = S.view, sc = Math.max(v[2] / r.width, v[3] / r.height);
  const wx = v[0] + v[2] / 2 + (e.clientX - r.left - r.width / 2) * sc;
  const wy = -(v[1] + v[3] / 2 + (e.clientY - r.top - r.height / 2) * sc);
  let best = null, bd = 16 * sc;
  m.points.forEach(p => { const d = Math.hypot(p.x - wx, p.y - wy); if (d < bd) { bd = d; best = p; } });
  if (!best) { if (S.link.a) { S.link.a = null; render(); } return; }
  const k = PKEY(best);
  if (!S.link.a) { S.link.a = k; render(); return; }
  if (S.link.a === k) { S.link.a = null; render(); return; }
  toggleLink(m, S.link.a, k); S.link.a = null; save(); compute(); render();
}
// ---------- Отдельная труба 4028 по абсолютным H ----------
function computePipe(P) {
  const {runs,issues} = I.pipeRuns(P);
  if (!runs.length) throw Error('Нет самостоятельных участков трубы 4028.');
  const keys = runs.map(run => I.pipeKey(run,S.job?.surveys[run[0].s || 0]?.id ?? run[0].s));
  const ci = Math.max(0,keys.indexOf(S.set.pipeRun)), key=keys[ci], run=runs[ci];
  const options = S.proj.pipeOptions ||= {};
  const defaults=I.pipeDefaults(run);
  const cfg=options[key] ||= {...defaults,manual:{}};
  // После правки словаря тот же TXT может содержать новый диаметр или тип H.
  // Введённые вручную значения, в том числе из прошлой версии ИЧ, оставляем.
  const inferred=[defaults.count,defaults.diameter,defaults.material,defaults.pattern,defaults.conflict,...run.map(p=>p.heightRole||'')].join('|');
  if(cfg.inferred!==inferred){
    if(cfg.inferred)cfg.confirmed=false;
    if(cfg.manual){
      for(const field of ['count','diameter','material','pattern','conflict'])
        if(!cfg.manual[field])cfg[field]=defaults[field];
    }
    cfg.inferred=inferred;
  }
  if(cfg.terrainGnb){
    cfg.rod??=3.05;cfg.terrainRadius??=30;
  }
  const m=I.buildPipe(run,cfg,S.geo?.G), D=geoDwg(m.pts);
  if (D.geoN) {
    const pad=num(S.set.geoPad)||40, xs=run.map(p=>p.x), ys=run.map(p=>p.y);
    D.e=I.clipPrims(D.e,[Math.min(...xs)-pad,Math.min(...ys)-pad,Math.max(...xs)+pad,Math.max(...ys)+pad]);
    D.geoN=D.e.length;
  }
  if(issues.length || S.parsed.skipped.length) m.draft=true;
  I.drawPipe(D,m);
  const warn = [...m.errors,...issues,...m.warn];
  if(S.parsed.skipped.length) warn.push('Пропущено точек при чтении файла — '+S.parsed.skipped.length+'. Проверьте номера и коды.');
  S.res = {kind:'pipe',m,D,cfg,keys,ci,runs,warn,mode:m.terrain?'ГНБ по трубе и подоснове':'Труба по отметкам съёмки'};
}
function terrainPanel(m,cfg,input){
  const t=m.terrain;
  if(!t)return '';
  const count=m.pts.filter(p=>p.gmark==='Р').length, manual=m.pts.filter(p=>p.gmark==='В').length;
  const layers=['',...new Set([...t.layers,...(cfg.terrainLayer?[cfg.terrainLayer]:[])])];
  const options=layers.map(l=>'<option value="'+esc(l)+'"'+(l===(cfg.terrainLayer||'')?' selected':'')+'>'+esc(l||'Авто · слои рельефа')+'</option>').join('');
  return '<div class="terrainPanel"><h3>Земля по геоподоснове</h3>'+
    '<p class="groundCounts">Авто <b>'+count+'</b> · Вручную <b>'+manual+'</b> · Нет <b>'+m.missing+'</b></p>'+
    '<label class="fld">Слой отметок земли<select id="pipe-terrainLayer" data-pipe="terrainLayer">'+options+'</select></label>'+
    (t.names.length?'<p class="fine">'+esc(t.names.join(', '))+' · опорных точек '+t.count+'</p>':'')+
    '<div class="two">'+input('terrainRadius','Радиус поиска, м',true)+input('rod','Длина штанги, м',true)+'</div>'+
    '<p class="fine">Земля интерполируется между пикетами. Вне их контура или радиуса введите отметку вручную. Выбирайте только слои рельефа.</p>'+
    '<p class="fine">Вход ГНБ — т. '+m.pts[0].n+'. Для смены направления разверните профиль. Сверьте штанги с журналом бурения.</p>'+
    '<button id="boreExcel" class="btn primary"'+(m.bore.message?' disabled':'')+'>Расчётный протокол ГНБ · Excel</button>'+
    (m.bore.message?'<p class="issue">'+esc(m.bore.message)+'</p>':'')+'</div>';
}
function boreTable(m){
  const b=m.bore;
  const f=(v,d=3)=>'<td>'+fnum(v,d)+'</td>';
  return '<div class="desk-scroll rvwrap"><div class="pad"><h3>Расчётный протокол ГНБ</h3>'+
    (b.message?'<p class="issue">'+esc(b.message)+'</p>':
    '<p class="hint">Вход — т. '+m.pts[0].n+'. Штанга '+fnum(b.rod,3)+' м. Глубина до оси на конце каждого интервала. Это расчёт по профилю, сверьте его с журналом бурения.</p>'+
    '<table class="sum"><thead><tr><th>№</th><th>Интервал, м</th><th>По оси, м</th><th>В плане, м</th><th>Земля, м</th><th>Ось, м</th><th>Уклон, %</th><th>До оси, см</th></tr></thead><tbody>'+
    b.rows.map(r=>'<tr><td>'+r.k+(r.partial?' · остаток':'')+'</td>'+f(r.length)+f(r.s)+f(r.st)+f(r.ground)+f(r.axis)+f(r.slope,2)+f(r.depth*100,1)+'</tr>').join('')+'</tbody></table>')+'</div></div>';
}
function terrainCell(p){
  const a=p.autoGround;
  const description=esc(I.groundSource(p));
  const detail=a?.anchors?.map((q,i)=>'<div>'+esc(q.block?.split(/[|$]/).at(-1)||q.l)+' · '+fnum(q.H,3)+' м · расстояние '+fnum(Math.hypot(p.x-q.x,p.y-q.y),1)+' м · вес '+fnum(a.weights[i],3)+'</div>').join('');
  return '<td>'+(detail?'<details><summary>'+description+'</summary>Авто '+fnum(a.H,3)+' м'+detail+'</details>':description)+'</td>';
}

function renderPipe() {
  const {m,D,cfg,runs,ci,keys,warn}=S.res, first=m.pts[0], last=m.pts.at(-1), bad=m.errors.length>0;
  const opts=(dict,v)=>Object.entries(dict).map(([k,t])=>'<option value="'+k+'"'+(v===k?' selected':'')+'>'+esc(t)+'</option>').join('');
  const input=(key,label,numeric=false)=>'<label class="fld">'+label+'<input id="pipe-'+key+'" data-pipe="'+key+'" '+
    (numeric?'inputmode="decimal"':'maxlength="52"')+' value="'+esc(cfg[key])+'"></label>';
  const checkbox=(key,label)=>'<label class="chk"><input type="checkbox" id="pipe-'+key+'" data-pipe="'+key+'"'+(cfg[key]?' checked':'')+'> '+label+'</label>';
  const segment=(run,i)=>'<button class="net'+(i===ci?' on':'')+'" data-run="'+i+'"><b>т. '+run[0].n+' – '+run.at(-1).n+'</b><span>'+esc(run[0].sname)+' · '+run.length+' т.</span></button>';
  const summary='<h2>'+(m.terrain?'ГНБ по трубе':'Труба / футляр')+'</h2><ul class="files"><li>Точки '+first.n+' → '+last.n+' · всего '+m.pts.length+'</li>'+
    (bad?'':'<li>В плане <b>'+fnum(m.Lplan)+' м</b></li><li>По профилю <b>'+fnum(m.Lprof)+' м</b></li><li>'+esc(m.mark)+'</li>')+'</ul>';
  const depth=m.pts.map(p=>p.depth).filter(Number.isFinite);
  const switcher='<button id="boreMode" class="btn boreMode'+(m.terrain?'':' primary')+'">'+
    (m.terrain?'Вернуться к обычной трубе':'ГНБ по трубе и подоснове')+'</button>'+
    (m.terrain && depth.length?'<p class="fine">До верха трубы <b>'+fnum(Math.min(...depth))+' – '+fnum(Math.max(...depth))+' м</b>. Земля есть в '+depth.length+' из '+m.pts.length+' точек.</p>':'');
  const side=summary+switcher+'<button class="btn small pipeJump" id="pipeJump">К характеристикам и выгрузке ↓</button>'+(runs.length>1?'<h3 class="sh">Участки съёмки</h3><div class="nets">'+runs.map(segment).join('')+'</div>':'')+
    netsBlock()+geoBlock()+projBlock();
  const tabs=[['plan','План'],['profile','Профиль'],['table','Ведомость'],['all','Весь чертёж']].filter(([id])=>id!=='profile'||!bad);
  if(m.terrain)tabs.splice(3,0,['bore','Протокол']);
  if(S.pdf) tabs.push(['pdf','Проект']);
  if(!tabs.some(t=>t[0]===S.tab)) {S.tab='plan';S.view=null;}
  const tabBar='<div class="tabs">'+tabs.map(([id,t])=>'<button class="tab'+(id===S.tab?' on':'')+'" data-tab="'+id+'">'+t+'</button>').join('')+
    (['table','bore'].includes(S.tab)?'':zoomBar())+'</div>';
  const table='<div class="desk-scroll rvwrap"><div class="pad"><h3>Отметки трубы, м</h3><p class="hint">H из файла сохранена. Изменения отмечены звёздочкой.</p>'+
    '<table class="sum"><thead><tr><th>Точка</th><th>От начала</th><th>H из файла</th><th>Принято H</th><th>Снято</th><th>Верх</th><th>Низ</th><th>Земля</th><th>До верха</th>'+(m.terrain?'<th>До оси</th><th>До низа</th><th>Источник земли</th>':'')+'</tr></thead><tbody>'+
    m.pts.map(p=>'<tr><td>'+p.n+'</td><td>'+fnum(p.st)+'</td><td>'+fnum(p.H,3)+'</td><td>'+fnum(p.h,3)+(p.h!==p.H?' *':'')+'</td><td>'+esc(I.pipeRoles[p.role])+'</td>'+
      [p.top,p.bottom,p.ground,p.depth,...(m.terrain?[p.axisDepth,p.bottomDepth]:[])].map(h=>'<td>'+fnum(h,3)+'</td>').join('')+(m.terrain?terrainCell(p):'')+'</tr>').join('')+'</tbody></table></div></div>';
  const drawing=()=>{
    const svg=(a,b)=>I.toSVG({e:D.e.slice(a,b)});
    const plan=S.tab==='profile'?'':'<g opacity=".76">'+svg(0,D.geoN)+'</g><g class="pipePlan">'+svg(D.geoN,D.planEnd)+'</g>';
    return plan+(S.tab==='plan'?'':svg(D.planEnd));
  };
  const desk=tabBar+(S.tab==='pdf'?pdfDesk():S.tab==='table'?table:S.tab==='bore'?boreTable(m):
    '<div class="desk-scroll" id="vp"><svg id="svg" class="draw" xmlns="http://www.w3.org/2000/svg"><g fill="none">'+
    drawing()+'</g></svg></div><p class="desk-hint">'+viewHint+'</p>');
  const rows=m.pts.map(p=>{
    const ed=cfg.edits[p.key]||{}, id='pipe-'+p.key;
    const field=(k,a,label,ph)=>'<input aria-label="'+label+' т. '+p.n+'" id="'+id+'-'+k+'" data-point="'+p.key+'" data-value="'+k+
      '" inputmode="decimal" placeholder="'+ph+'" value="'+esc(a)+'">';
    return '<tr><td><b>'+p.n+'</b></td><td>'+field('h',ed.h,'H',fnum(p.H,3))+'</td>'+
      '<td><select id="'+id+'-role" data-point="'+p.key+'" data-value="role" aria-label="Что снято в т. '+p.n+'">'+opts(I.pipeRoles,p.role)+'</select></td>'+
      '<td>'+fnum(p.top,3)+'</td><td>'+field('ground',ed.ground,'Земля',fnum(p.autoGround?.H,3))+(m.terrain?'<small class="gSource">'+(p.manualGround?'Вручную':p.ground==null?'Введите':'Авто')+'</small>':'')+'</td>'+
      '<td><button class="btn small" data-undo="'+p.key+'" aria-label="Вернуть исходные значения т. '+p.n+'" title="Сбросить правки точки"'+
      (Object.keys(ed).length?'':' disabled')+'>↶</button></td></tr>';
  }).join('');
  const card='<div class="card-head"><h2>Характеристики трубы</h2></div>'+
    '<div class="row"><button id="dxf" class="btn primary"'+(bad?' disabled':'')+'>'+(m.draft?'Черновик DXF':'Скачать DXF')+'</button>'+
    '<button id="pipeExcel" class="btn"'+(bad?' disabled':'')+'>Ведомость Excel</button></div>'+
    terrainPanel(m,cfg,input)+
    '<div class="two">'+input('label','Название')+input('material','Материал, марка')+'</div>'+
    '<div class="two">'+input('count','Труб, шт.',true)+input('diameter','Наружный Ø, мм',true)+'</div>'+
    '<label class="fld">Что снято (для всего участка)<select id="pipe-pattern" data-pipe="pattern">'+opts(I.pipePatterns,cfg.pattern)+'</select></label>'+
    (m.pts.some(p=>p.role==='invert') ? input('wall','Толщина стенки, мм',true)+'<p class="hint">Лоток измерен внутри. Верх равен отметке лотка плюс наружный диаметр минус толщина стенки.</p>':'')+
    '<p class="hint">Смена схемы заменит типы H по всему участку. Для низа прибавляется наружный диаметр, для оси — половина диаметра.</p>'+
    checkbox('marks','Подписать верх на плане')+checkbox('reverse','Развернуть профиль')+
    checkbox('confirmed','Проверены характеристики и типы отметок')+
    (warn.length?'<div class="issues">'+warn.map(t=>'<p class="issue">'+esc(t)+'</p>').join('')+'</div>':'')+
    '<h3>Отметки по точкам, м</h3>'+(m.terrain?'<p class="hint">Для поправки введите высоту в столбец «Земля». Очистите поле, чтобы вернуть расчёт. Источники показаны в ведомости.</p>':'')+'<p class="hint">Серым показана исходная H. Введите поправленную отметку целиком или очистите поле, чтобы вернуть исходную. Кнопка ↶ сбрасывает правки одной строки.</p>'+
    '<div class="ptwrap"><table class="ptab pipeEdit"><thead><tr><th>№</th><th>H</th><th>Снято</th><th>Верх</th><th>Земля</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<button class="btn small" id="pipeReset">Сбросить правки участка</button>';
  $('#app').innerHTML=topBar()+'<div class="work"><aside class="side">'+side+'</aside><main class="desk">'+desk+
    '</main><aside class="card pipeCard">'+card+'</aside></div>';
  bindTop(); bindCommon(); bindView();
  $('#pipeJump').onclick=()=>$('.pipeCard').scrollIntoView({block:'start'});
  const refresh=(fit=false)=>{
    clearTimeout(deb);
    if(fit) S.view=null;
    save(); compute(); render();
  };
  $('#boreMode').onclick=()=>{
    cfg.terrainGnb=!cfg.terrainGnb;cfg.confirmed=false;
    S.tab=cfg.terrainGnb?'profile':'plan';refresh(true);
  };
  if($('#boreExcel'))$('#boreExcel').onclick=()=>{
    clearTimeout(deb);save();compute();
    const now=S.res?.m;
    if(now?.bore && !now.bore.message){
      download(I.terrainWorkbook(now),baseName()+' — ГНБ '+first.n+'-'+last.n+' — расчёт.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }
    render();
  };
  document.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>{S.set.pipeRun=keys[+b.dataset.run];refresh(true);});
  function change(el) {
    const {pipe,point,value}=el.dataset;
    const v=el.type==='checkbox'?el.checked:el.value;
    if(pipe) {
      if(pipe==='pattern') for(const ed of Object.values(cfg.edits)) delete ed.role;
      if(cfg.manual)cfg.manual[pipe]=true;
      cfg[pipe]=v;
    } else {
      const row=cfg.edits[point] ||= {};
      if(v==='') delete row[value]; else row[value]=v;
    }
    if(!['confirmed','marks','reverse'].includes(pipe) || (pipe==='reverse' && cfg.terrainGnb)) cfg.confirmed=false;
    save();
    if(el.type==='checkbox'||el.tagName==='SELECT') refresh(true);
    else { if(S.tab==='profile') S.view=null; later(); }
  }
  document.querySelectorAll('[data-pipe],[data-point]').forEach(el=>{
    if(el.type==='checkbox'||el.tagName==='SELECT')el.onchange=()=>change(el);
    else el.oninput=()=>change(el);
  });
  document.querySelectorAll('[data-undo]').forEach(b=>b.onclick=()=>{delete cfg.edits[b.dataset.undo];cfg.confirmed=false;refresh(true);});
  $('#pipeReset').onclick=()=>{
    if(!twice('reset'+keys[ci],'Нажмите ещё раз, чтобы вернуть исходные характеристики и отметки участка.'))return;
    delete S.proj.pipeOptions[keys[ci]];refresh(true);
  };
  $('#pipeExcel').onclick=()=>{
    clearTimeout(deb);save();compute();
    if(S.res?.kind!=='pipe'||S.res.m.errors.length){render();return;}
    download(S.res.m.terrain?I.terrainWorkbook(S.res.m,false):I.catalogGnbXlsx(S.res.m),baseName()+' — труба '+first.n+'-'+last.n+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    render();
  };
}

// ---------- ГНБ ----------
function gnbField(id, lab, ph, wide) {
  const v = S.gnb[id] == null ? '' : String(S.gnb[id]);
  if (wide) return '<label class="fld">' + lab + '<textarea data-g="' + id + '" rows="' + wide + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v) + '</textarea></label>';
  return '<label class="fld">' + lab + '<input data-g="' + id + '" value="' + esc(v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '></label>';
}
const gchk = (id, lab) => '<label class="chk"><input type="checkbox" data-g="' + id + '"' + (S.gnb[id] === true || (id === 'marks' && S.gnb[id] !== false) ? ' checked' : '') + '> ' + lab + '</label>';
function renderGnb() {
  const r = S.res, m = r.m, g = S.gnb, f2 = v => fnum(v, 2);
  let side = '<h2>Съёмка</h2><ul class="files"><li class="gen">' + esc(S.file) + '</li><li>точек перехода: ' + m.pts.length + ' (т.' + m.pts[0].n + ' → т.' + m.pts[m.pts.length - 1].n + ')</li>'
    + '<li>L в плане — <b>' + f2(m.Lplan) + ' м</b>, по профилю — <b>' + f2(m.Lprof) + ' м</b></li><li>глубина трубы ' + f2(m.minDepth) + '…' + f2(m.maxDepth) + ' м</li><li>штанг ' + (num(g.rod) || 3.05) + ' м: ' + r.rods.length + '</li></ul>' + netsBlock();
  if (m.chains.length > 1) side += '<h3 class="sh">Переходы в съёмке</h3><div class="nets">' + m.chains.map((c, i) => '<button class="net' + (i === m.ci ? ' on' : '') + '" data-chain="' + i + '"><b>т.' + c[0].n + '…т.' + c[c.length - 1].n + '</b><span>' + c.length + ' точек</span></button>').join('') + '</div>';
  side = geoBlock() + side + projBlock();
  side += '<h3 class="sh">Точки</h3><table class="sum" style="font-size:11.5px;width:100%;table-layout:fixed"><tr><th>№</th><th>т.</th><th>верх</th><th>земля</th><th>глуб.</th></tr>' + m.pts.map(p => '<tr><td>' + p.k + '</td><td>' + p.n + '</td><td>' + f2(p.top) + '</td><td title="' + esc(p.gsrc) + '">' + f2(p.ground) + (p.gsrc !== 'съёмка' ? '*' : '') + '</td><td>' + f2(p.depth) + '</td></tr>').join('') + '</table>'
    + '<p class="fine">* земля у приямка: ' + esc(m.pts[0].gsrc) + ' / ' + esc(m.pts[m.pts.length - 1].gsrc) + '. Верх трубы = земля − глубина локатора + ' + fnum(m.dcorr) + '.</p>';
  if (r.srows.length) side += '<h3 class="sh">Сверка со спецификацией</h3><table class="sum" style="font-size:11.5px"><tr><th></th><th>проект</th><th>ИЧ</th></tr>' + r.srows.map(x => '<tr class="' + (x.ok === false ? 'k-diff' : x.ok ? 'k-ok' : 'k-none') + '" title="' + esc(x.note || '') + '"><td>' + esc(x.el) + '</td><td>' + esc(x.pv) + '</td><td>' + esc(x.fv) + (x.ok === false ? ' ✗' : x.ok ? ' ✓' : '') + '</td></tr>').join('') + '</table>';
  if (r.rows.length) side += '<h3 class="sh">Сверка с проектом</h3><table class="sum"><tr><th></th><th>проект</th><th>факт</th><th>разн.</th></tr>' + r.rows.map(x => '<tr' + (x.bad ? ' class="k-diff"' : '') + '><td>' + esc(x.par) + '</td><td>' + x.pv + '</td><td>' + x.fv + '</td><td>' + x.d + '</td></tr>').join('') + '</table>';
  if (r.warn.length) side += '<h3 class="sh">Замечания</h3><div class="issues">' + r.warn.map(t => '<p class="issue">' + esc(t) + '</p>').join('') + '</div>';
  const tabs = [['all', 'Лист'], ['plan', 'План'], ['profile', 'Профиль'], ['stamp', 'Штамп']].concat(S.pdf ? [['pdf', 'Проект']] : []);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'all';
  const desk = '<div class="tabs">' + tabs.map(t => '<button class="tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('')
    + zoomBar() + '</div>'
    + (S.tab === 'pdf' ? pdfDesk() : '<div class="desk-scroll" id="vp"><svg id="svg" class="draw" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke-width="1" vector-effect="non-scaling-stroke">' + I.toSVG(r.D) + '</g></svg></div><p class="desk-hint">' + viewHint + '</p>');
  const dists = m.pts.map(p => 'т.' + p.k + ' — ' + fnum(p.st, 1)).join(', ');
  const card = '<div class="card-head"><h2>Закрытый переход</h2></div>'
    + '<div class="row"><button class="btn primary" id="dxf">Скачать ИЧ (DXF)</button><button class="btn" id="gcat">Каталог (Excel)</button><button class="btn" id="gprot">Протокол бурения</button></div>'
    + '<div class="two">' + gnbField('no', 'ГНБ №', '6') + gnbField('n', 'Труб, шт') + '</div>'
    + '<div class="two">' + gnbField('d', 'Труба d, мм') + gnbField('dskv', 'Скважина Дскв, мм') + '</div>'
    + '<div class="two">' + gnbField('mat', 'Материал') + gnbField('sdr', 'SDR') + '</div>' + gnbField('gost', 'ГОСТ')
    + gchk('confirmed','Проверены трубы, скважина, бурение и данные штампа') + gchk('reverse', 'Нумерация с другого конца') + gchk('marks', 'Отметки верха трубы на плане')
    + '<details open><summary>Земля у приямков и глубины</summary><p class="hint">Пусто — берётся ближайшая точка ситуации (7…) в 6 м, если труба под ней не мельче приямка; иначе верх трубы + глубина приямка.</p>'
    + '<div class="two">' + gnbField('groundA', 'Земля у т.1', f2(m.pts[0].ground)) + gnbField('groundB', 'Земля у т.' + m.pts.length, f2(m.pts[m.pts.length - 1].ground)) + '</div>'
    + '<div class="two">' + gnbField('pit', 'Глубина в приямке, м') + gnbField('dcorr', 'Поправка к глубине локатора, м', fnum(m.dcorr)) + '</div></details>'
    + '<details open><summary>Кабели, покрытие, пересечения</summary>'
    + gnbField('cables', 'Кабели в трубах (строка — группа; цвет по -ЭС, -НО, ВОЛС, -ОДН)', '9к ВБвШВ 3x16-ЭС', 4)
    + gnbField('cover', 'Покрытие: «название; до, м от т.1» (последнее — до конца)', 'ПЛИТ; 4.5\nАСФАЛЬТ; 36\nГАЗОН', 3)
    + gnbField('cross', 'Пересечения: «м от т.1; подпись; отметка»', '0.9; Водопровод d400 170,49в.тр.; 170.49', 4)
    + '<p class="fine">Расстояния точек от т.1 по плану: ' + esc(dists) + '. Из Excel можно вставлять столбцы через Tab.</p></details>'
    + '<details open><summary>Проект: спецификация и длины</summary><p class="hint">Строки спецификации (трубы и кабели) — вставьте из таблицы проекта или откройте DXF проекта. Из них берутся материал, SDR и ГОСТ трубы и марки кабелей.</p>'
    + '<label class="fld">Спецификация<textarea id="spec" rows="5" placeholder="Труба ПНД⌀110 SDR13,6, ГОСТ Р МЭК 61386.24&#10;Кабель силовой … ВБбШв 3х16-1, ГОСТ 31996-2012">' + esc(S.spec.text) + '</textarea></label>'
    + '<div class="row"><button class="btn small" id="specapply"' + (r.spec.pipes.length || r.spec.cables.length ? '' : ' disabled') + '>Взять данные из спецификации</button><span class="fine">труб: ' + r.spec.pipes.length + ', кабелей: ' + r.spec.cables.length + '</span></div>'
    + '<div class="two">' + gnbField('projPlan', 'Длина в плане, м', '46.7') + gnbField('projArc', 'Длина по дуге, м', '48.1') + '</div></details>'
    + '<details><summary>Протокол бурения</summary><div class="two">' + gnbField('protDate', 'Дата протокола', '«25» 05  2025г.') + gnbField('rod', 'Длина штанги, м') + '</div>'
    + '<div class="two">' + gnbField('dStart', 'Начало работ', '«23» мая 2025г.') + gnbField('dEnd', 'Окончание работ', '«10» июня 2025г.') + '</div>'
    + '<div class="two">' + gnbField('pilot', 'Пилотная скважина ∅, мм') + gnbField('reams', 'Расширения ∅, мм', '200, 400') + '</div>'
    + '<div class="two">' + gnbField('reamer', 'Расширитель') + gnbField('locator', 'Локационная система') + '</div>' + gnbField('sonde', 'Зонд')
    + '<p class="fine">Протяжка — с расширителем ∅ скважины. Штанги считаются по плану от т.1: уклон — на длине штанги, глубина — до оси трубы на её конце.</p></details>'
    + '<details><summary>Штамп</summary>' + gnbField('org', 'Организация', 'ООО «…»') + gnbField('object', 'Объект', '', 3)
    + '<div class="two">' + gnbField('customer', 'Заказчик') + gnbField('order', 'Заказ (шифр)') + '</div>'
    + '<div class="two">' + gnbField('designer', 'Проектная мастерская') + gnbField('ops', 'Согл. с ОПС №') + '</div>'
    + '<div class="two">' + gnbField('yStart', 'Стр-во начато') + gnbField('yEnd', 'Стр-во закончено') + '</div>' + gnbField('insp', 'Инспекция')
    + '<div class="two">' + gnbField('chiefPost', 'Должность 1') + gnbField('chief', 'Ф.И.О.') + '</div>'
    + '<div class="two">' + gnbField('pmPost', 'Должность 2') + gnbField('pm', 'Ф.И.О.') + '</div>'
    + '<div class="two">' + gnbField('geodPost', 'Должность 3') + gnbField('geod', 'Ф.И.О.') + '</div></details>';
  $('#app').innerHTML = topBar() + '<div class="work"><aside class="side">' + side + '</aside><main class="desk">' + desk + '</main><aside class="card">' + card + '</aside></div>';
  bindTop(); bindCommon(); bindProj();
  document.querySelectorAll('[data-g]').forEach(el => {
    const k = el.dataset.g;
    if (el.type === 'checkbox') el.onchange = () => { S.gnb[k] = el.checked; if(k!=='confirmed')S.gnb.confirmed=false; S.view = null; save(); compute(); render(); };
    else el.oninput = () => { S.gnb[k] = el.value; if(k==='n') S.gnb.editedCount=true; if(k==='d') S.gnb.editedDiameter=true; S.gnb.confirmed=false; later(); };
  });
  const sp = $('#spec'); if (sp) sp.oninput = () => { S.spec.text = sp.value; S.spec.src = S.spec.src || 'вставлено вручную'; later(); };
  const sa = $('#specapply'); if (sa) sa.onclick = () => { S.gnb.confirmed=false; const ch = I.applySpec(r.spec, S.gnb); if(ch.length){S.gnb.editedCount=true;S.gnb.editedDiameter=true;} save(); compute(); render(); toast(ch.length ? 'Из спецификации: ' + ch.join('; ') : 'ИЧ уже совпадает со спецификацией.'); };
  document.querySelectorAll('[data-chain]').forEach(b => b.onclick = () => { S.gnb.chain = +b.dataset.chain; S.gnb.confirmed=false; S.view = null; save(); compute(); render(); });
  const nm = () => baseName() + (g.no ? ' — ГНБ ' + g.no : '');
  $('#gcat').onclick = () => { download(I.catalogGnbXlsx(m), nm() + ' — каталог.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Каталог: ' + m.pts.length + ' точек.'); };
  $('#gprot').onclick = () => { download(I.protocolXlsx(m, g, r.rods), nm() + ' — протокол бурения.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Протокол: ' + r.rods.length + ' штанг.'); };
  bindView();
}
function bindCommon() {
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; S.focus=null; S.view = null; render(); });
  document.querySelectorAll('[data-net]').forEach(b => b.onclick = () => { S.set.net = b.dataset.net; S.view = null; S.tab = 'plan'; save(); compute(); render(); });
  const d = $('#dxf'); if(d && S.res?.fit){d.disabled=true;d.textContent='Выдача только по факту';} if (d && !S.geo) { d.textContent = 'ИЧ (DXF) — нужна геоподоснова'; d.classList.remove('primary'); }
  if (d) d.onclick = () => { clearTimeout(deb);save();compute(); if (!S.res) {render();return;} if (!S.geo) { toast('Сначала откройте геоподоснову (DXF МГГТ): ИЧ выдаётся только на ней.'); S.pickFor = 'geo'; pick('.dxf'); return; } if(S.res.kind==='pipe' && S.res.m.errors.length){render();toast(S.res.m.errors[0]);return;} if(S.res.kind==='line'){downloadLine(false);return;} if(!S.res.D.geoN){toast('Геоподоснова не попадает в окно ИЧ. Проверьте систему координат.');return;} if(S.res.fit){toast('Режим «Под проект» только для сравнения. Для выдачи выберите «По факту».');return;} download(I.toDXF(S.res.D), baseName() + (S.res.kind === 'gnb' && S.gnb.no ? ' — ГНБ ' + S.gnb.no : '') + (S.res.kind==='pipe' && S.res.m.draft ? ' — черновик.dxf' : ' — ИЧ.dxf'), 'application/dxf'); toast('ИЧ сохранена: AutoCAD 2000 DXF.'); };
}
// Независимый режим для всех включённых сетей. Обычная модель S.res
// остаётся доступной для проверки, редактирования и возврата к профилю.
function switchRoutes(){
  clearTimeout(deb);
  S.set.splitRoutes=!S.set.splitRoutes;
  S.focus=null;S.view=null;S.routeId=0;S.routePart=0;
  save();compute();render();
}
function openRouteDemo(){
  saveJobNow(); S.job=null; resetSession(); if(S.pdf)URL.revokeObjectURL(S.pdf.url);
  S.pdf=null; S.pendingRD=null; S.geo=null; S.demo=true;
  try {localStorage.removeItem('ich.job');}catch(e){}
  S.file='Пример с ответвлениями';
  S.raw=[
    [0,0,'491'],[16,0,'491..'],[32,0,'491..'],[48,0,'491..'],[64,4,'491..'],[80,4,'491..'],
    [32,12,'491..3'],[39,19,'491..'],[46,19,'491..'],
    [16,-9,'491..2'],[16,-14,'65..'],[54,-6,'491..4'],[58,-10,'65..'],
    [25,16,'491..7'],[22,19,'65..']
  ].map(([x,y,txt],i)=>({x:x+1000,y:y+500,H:149+i*.04,txt,num:String(i+1)}));
  // Подоснова только для учебных полных листов. К рабочим съёмкам не переносится.
  const base=[];
  for(const y of [489,490,505,506])base.push(0,'LINE',8,'Борт',10,948,20,y,11,1120,21,y);
  for(const p of S.raw)base.push(0,'POINT',8,'Рельеф',10,p.x,20,p.y,30,150.5+(p.x-1000)/200+(p.y-500)/100);
  base.push(0,'TEXT',8,'Обозначения',10,1014,20,494,40,1.6,1,'Учебный проезд');
  S.exampleSheetGeo=I.readGeo(demoDXF(base));
  S.parsed=I.parsePoints(S.raw);switchRoutes();
}
// Настройки полного листа отделены от исходной КГС и расчёта протокола ГНБ.
function sheetControls(pack,sheet,page){
  const stamp=sheet?.stamp||S.obj;
  const fields=[['object','Объект'],['org','Организация'],['author','Составил'],['sheetDate','Дата'],['projNo','Шифр РД'],['ks','КС №'],['contract','Договор'],['device','Прибор']];
  const input=(key,title)=>'<label class="fld">'+title+'<input id="fs-'+key+'" data-stamp="'+key+'" value="'+esc(S.obj[key]||'')+'" placeholder="'+esc(stamp[key]||'')+'"></label>';
  const apply='<button class="btn small" id="fsRefresh">Обновить лист</button>';
  const notes=page?.issues||[];
  const notice=sheet?'<div class="fsStatus'+(notes.length?' warn':'')+'"><b>'+(notes.length?'Черновик':'По съёмке')+' · '+esc(page.lay.format)+' · план 1:'+page.lay.scale+'</b>'+
    notes.map(w=>'<div>'+esc(w)+'</div>').join('')+(sheet.gaps?'<div>Разрывы профиля ('+sheet.gaps+') у отдельных элементов, пропусков или смены типа отметки.</div>':'')+'</div>':'';
  const layers=pack.surface.layers;
  const terrain=layers.length?'<label class="fld">Земля по подоснове · радиус 30 м<select id="fsLayer"><option value="">Автовыбор слоя</option>'+
    layers.map(l=>'<option value="'+esc(l)+'"'+(S.set.sheetLayer===l?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>':'';
  const stampPanel='<details class="rtSettings" id="fsStamp"><summary>Штамп всех листов</summary>'+
    fields.slice(0,2).map(([k,t])=>input(k,t)).join('')+'<div class="rtEnds">'+fields.slice(2).map(([k,t])=>input(k,t)).join('')+'</div>'+
    '<p class="fine">Общие реквизиты объекта используются и в обычном режиме.</p>'+apply+'</details>';
  const rooms=I.heat.controls(sheet)+I.roomControls(pack,sheet);
  if(!sheet)return rooms+stampPanel+'<p class="fine">Выберите линию, чтобы проверить полный лист и поправить отметки.</p>';
  const lowField=!sheet.ducts.length&&(sheet.nodes.length>0||['tk','kk'].includes(sheet.l.net));
  const rowField=(r,k,ph)=>'<input data-elev="'+r.no+'" data-col="'+k+'" inputmode="decimal" aria-label="'+
    (k==='z'?'Z профиля':k==='blockLow'?'Низ блока':'Земля')+' т. '+r.no+'" value="'+esc(r.edit[k])+'" placeholder="'+fmtValue(ph)+'">';
  function fmtValue(v){return v==null?'—':fnum(v,3);}
  const rows=sheet.rows.map(r=>'<tr><td>'+r.no+'</td><td>'+fnum(r.srcH,3)+'</td><td><select aria-label="Тип Z т. '+r.no+'" data-elev="'+r.no+'" data-col="role">'+
    '<option value="">'+esc(I.sheetRoles[r.autoRole])+' · авто</option>'+
    Object.entries(I.sheetRoles).map(([k,v])=>'<option value="'+k+'"'+(r.edit.role===k?' selected':'')+'>'+v+'</option>').join('')+'</select></td>'+
    '<td>'+rowField(r,'z',r.autoZ)+'</td><td>'+rowField(r,'ground',r.autoGround)+'</td>'+(lowField?'<td>'+rowField(r,'blockLow',null)+'</td>':'')+'</tr>').join('');
  return notice+rooms+stampPanel+'<details class="rtSettings" id="fsHeights"><summary>Отметки профиля и земли · Л'+sheet.l.id+'</summary>'+
    terrain+(sheet.ducts.length?'<p class="fine">При включённом канале его верх задаётся в «Каналах теплосети» вместо Z промежуточных точек. Земля берётся из этой таблицы.</p>':'')+'<p class="fine">H — исходная съёмка. Z — отметка выбранной поверхности для листов. При смене типа укажите соответствующую Z. Пустое поле возвращает расчёт. Стыки общие для всех линий. Правки на листе не меняют протокол ГНБ.'+(lowField?' Низ блока вводите по обмеру в точках типа «верх». У люка задайте данные каждого ввода отдельно.':'')+'</p>'+
    '<div class="rtTable fsEdit"><table class="sum"><thead><tr><th>№</th><th>H</th><th>Тип Z</th><th>Z</th><th>Земля</th>'+(lowField?'<th>Низ блока</th>':'')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<div class="row"><button id="fsApply" class="btn small primary">Обновить профиль</button></div></details>';
}

function bindSheets(pack,sheet,page,show,out,base){
  const refresh=()=>{
    const stamp=$('#fsStamp')?.open, heights=$('#fsHeights')?.open;
    const table=$('.fsEdit')?.scrollTop||0,card=$('.rtWork .card')?.scrollTop||0;
    show(sheet?.l.id||0);
    if($('#fsStamp'))$('#fsStamp').open=stamp;
    if($('#fsHeights'))$('#fsHeights').open=heights;
    if($('.fsEdit'))$('.fsEdit').scrollTop=table;
    if($('.rtWork .card'))$('.rtWork .card').scrollTop=card;
  };
  let dirty=false;
  const update=()=>{dirty=true;save();if($('#fsPending'))$('#fsPending').hidden=false;};
  document.querySelectorAll('[data-stamp]').forEach(el=>el.oninput=()=>{S.obj[el.dataset.stamp]=el.value;update();});
  document.querySelectorAll('[data-elev]').forEach(el=>el.oninput=()=>{
    const r=sheet.rows[+el.dataset.elev-1],d=S.proj.sheetPoints||={};
    const edit=d[r.key]||={};
    if(r.node&&S.proj.rooms?.[r.key])S.proj.rooms[r.key].confirmed=false;
    if(el.value.trim())edit[el.dataset.col]=el.value;
    else delete edit[el.dataset.col];
    if(!Object.keys(edit).length)delete d[r.key];
    update();
  });
  if($('#fsLayer'))$('#fsLayer').onchange=e=>{S.set.sheetLayer=e.target.value;update();refresh();};
  $('#fsRefresh').onclick=refresh;
  if($('#fsApply'))$('#fsApply').onclick=refresh;
  const restore=()=>{
    if(!sheet||S.routeD!==page.D)show(sheet?.l.id||0);
  };
  if(page)for(const id of ['map','profile','table'])$('#fs-'+id).onclick=()=>{restore();fitView(id);};
  I.heat.bind(S,sheet,update,refresh,(d,j=0)=>{
    const current=I.fullRoutes(S,pack.model).ducts.find(t=>t.key===d.key);
    if(!current)return refresh();
    S.routeD=I.heat.draw(current,j).D;
    $('#svg').innerHTML='<g fill="none">'+I.routeSheetSVG(S.routeD)+'</g>';
    fitView('plan');
    const heading=$('.rtLabel');if(heading)heading.textContent='Канал К'+current.id;
    const help=$('.rtLegend');if(help)help.textContent='Чтобы вернуться, выберите линию слева.';
  });
  I.bindRooms(S,pack,update,refresh,(n,kit=false)=>{
    const current=dirty?I.fullRoutes(S,pack.model).nodes.find(t=>t.key===n.key):n;
    if(!current)return refresh();
    const d=(kit?I.equipment.draw(current):I.drawRoom(current)).D;
    S.routeD=d;
    $('#svg').innerHTML='<g fill="none">'+I.routeSheetSVG(d)+'</g>';
    fitView('plan');
    const heading=$('.rtLabel');if(heading)heading.textContent='Узел У'+current.id;
    const help=$('.rtLegend');if(help)help.textContent='Чтобы вернуться, выберите линию слева.';
  });
  // При выгрузке пересчитываем введённые значения даже до перерисовки экрана.
  function compile(only,fn){
    const data=dirty?I.fullRoutes(S,pack.model):pack;
    const selected=only?[data.sheets[sheet.l.id-1]]:data.sheets;
    const pages=selected.map(s=>!dirty&&s===sheet?page:I.buildRouteSheet(s));
    const nodes=data.detail?(only?selected[0].nodes:data.nodes):[];
    const drafts=pages.filter(p=>p.draft).length;
    if(drafts)toast('Листов с пометкой «Черновик» — '+drafts+'. Проверьте замечания.');
    return fn(data,selected,pages,nodes,selected.flatMap(s=>s.ducts));
  }
  const book=d=>I.fullRouteBook(d,base);
  const pdf=pages=>I.fullRoutePDF(pages);
  const single='Л'+(sheet?.l.id||1);
  const withRooms=(_d,_s,p,nodes,ducts)=>pdf([...p,...nodes.flatMap(n=>[I.drawRoom(n),...(n.hasKit?[I.equipment.draw(n)]:[])]),...ducts.flatMap(I.heat.pages)]);
  const archive=all=>compile(false,(data,sheets,pages,nodes,ducts)=>{
    const files=all?[['Ведомости.xlsx',book(data)]]:[];
    for(const [i,p] of pages.entries()){
      const layer=I.routeLayer(sheets[i].l)+(p.draft?'_Черновик':'');
      files.push([layer+'.dxf',I.toDXF(p.D)]);
      if(all)files.push([layer+'.pdf',pdf([p])]);
    }
    for(const n of nodes){
      const detail=I.drawRoom(n), stem='Узел_У'+n.id+(detail.draft?'_Черновик':'');
      files.push([stem+'.dxf',I.toDXF(detail.D)]);
      if(all)files.push([stem+'.pdf',pdf([detail])]);
      if(n.hasKit){
        const kit=I.equipment.draw(n),item='Оборудование_У'+n.id+(kit.draft?'_Черновик':'');
        files.push([item+'.dxf',I.toDXF(kit.D)]);
        if(all)files.push([item+'.pdf',pdf([kit])]);
      }
    }
    for(const d of ducts)for(const [i,detail] of I.heat.pages(d).entries()){
      const stem='Канал_Л'+d.sheet+'_К'+d.id+(d.complex?'.'+(i+1):'')+(detail.draft?'_Черновик':'');
      files.push([stem+'.dxf',I.toDXF(detail.D)]);
      if(all)files.push([stem+'.pdf',pdf([detail])]);
    }
    return I.zip(files);
  });
  out('#rtExcel',()=>compile(false,d=>book(d)),'ведомости ИЧ.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  out('#rtPDF',()=>compile(false,withRooms),'листы ИЧ.pdf','application/pdf');
  out('#rtDXF',()=>archive(false),'DXF по линиям.zip','application/zip');
  out('#rtZip',()=>archive(true),'комплект по линиям.zip','application/zip');
  if(sheet){
    out('#rtSingleDXF',()=>compile(true,(_d,_s,p)=>I.toDXF(p[0].D)),single+' — ИЧ.dxf','application/dxf');
    out('#rtSinglePDF',()=>compile(true,withRooms),single+' — ИЧ.pdf','application/pdf');
  }
}


function renderRoutes(){
  const full=S.set.fullRouteSheets===true;
  let m,pack,page,sheet;
  try {
    m=I.splitRoutes(S);
    if(full&&m.lines.length){
      pack=I.fullRoutes(S,m);
      sheet=pack.sheets[S.routeId-1];
      if(sheet)page=I.buildRouteSheet(sheet);
    }
  }
  catch(e){
    $('#app').innerHTML=topBar()+'<div class="pad"><p class="issue">'+esc(e.message)+'</p><button class="btn" id="routeBack">Обычный режим</button></div>';
    bindTop();$('#routeBack').onclick=switchRoutes;return;
  }
  const lines=m.lines, selected=lines[S.routeId-1], shown=selected?[selected]:lines;
  const c=m.parts[selected?.component??S.routePart]||m.parts[0];
  const points=shown.flatMap(l=>l.rows.map(r=>r.p));
  const drawing=page?.D||I.routeDrawing(shown,geoDwg(points));
  S.routeD=drawing;
  const ref=I.routeLink;
  const name=l=>esc(I.routeTitle(l));
  const note=l=>l.from?'от '+ref(l.from)+(l.to?' до '+ref(l.to):''):'';
  const option=(p,q)=>'<option value="'+p.n+'"'+(p===q?' selected':'')+'>'+esc(I.routeSource(p))+(p.code==='65'?' · опора':'')+'</option>';
  const list=lines.map(l=>'<button id="route-'+l.id+'" class="net rtLine '+(l.to?'close':!l.from?'trunk':l.role==='К опоре'?'pole':'branch')+
    (l===selected?' on':'')+'" aria-pressed="'+(l===selected)+'"><b>'+name(l)+'</b>'+
    '<span>'+esc(l.network)+'</span><span>'+(l.from?note(l)+' · ':'')+l.rows.length+' т. · '+fnum(l.length)+' м</span></button>').join('');
  const mode='<label class="rtOption"><input type="checkbox" id="rtFull"'+(full?' checked':'')+'><span>Полный лист ИЧ для каждой линии<small>'+(full?'План, профиль и ведомость':'Сейчас только схемы и каталог')+'</small></span></label>';
  const side='<h2>Разбивка трассы</h2>'+mode+'<p class="fine">Магистралей '+m.parts.length+' · линий '+lines.length+' · '+fnum(m.length)+' м</p>'+
    (lines.length?'<div class="nets rtList"><button id="routeAll" class="net'+(!selected?' on':'')+'"><b>Все линии</b><span>Общий план · '+m.edgeCount+' отр.</span></button>'+list+'</div>':'')+
    '<div class="row"><button id="routeBack" class="btn small">Обычный режим</button></div>'+
    (S.job?'<details class="rtJob"><summary>Выезды и коды</summary>'+jobBlock()+'</details>':jobBlock());
  const sheetTabs=page?'<button class="btn small" id="fs-map">План</button><button class="btn small" id="fs-profile">Профиль</button><button class="btn small" id="fs-table">Ведомость</button>':'';
  const desk=lines.length?'<div class="tabs"><span class="rtLabel">'+(page?'Лист '+selected.id+' / '+lines.length:selected?name(selected):'Все линии')+'</span>'+sheetTabs+zoomBar()+'</div>'+
    '<div class="desk-scroll" id="vp"><svg id="svg" class="draw'+(page?' fsPage':'')+'" xmlns="http://www.w3.org/2000/svg"><g fill="none">'+(page?I.routeSheetSVG(drawing):I.toSVG(drawing))+'</g></svg></div>'+
    '<div class="rtLegend">'+(selected?'Точка 1 · '+(selected.from?note(selected):'начало магистрали'):'Л2.1 — линия 2, точка 1. Выберите линию на плане или в списке.')+'</div>'+
    '<p class="desk-hint">'+viewHint+'</p>':
    '<div class="rtEmpty"><h2>Нет связанных точек</h2><p>Для линии нужны хотя бы две точки одной сети со связью. В поле кода «..» означает предыдущую точку, «..3» — точку № 3 в том же выезде.</p><p>Проверьте «Коды и связи» или выберите вид сети в «Авточекере».</p></div>';
  const summary=selected?'<h2>'+name(selected)+'</h2><b>'+esc(selected.network)+'</b><p class="fine">'+(selected.from?'Точка 1 '+note(selected)+' · ':'')+
    selected.rows.length+' т. · '+fnum(selected.length,3)+' м</p>':'<h2>Все линии</h2><p class="fine">Каждая линия начинается с 1. Узел присоединения повторяется в обоих каталогах. Каждый отрезок учтён один раз.</p>';
  const settings=!c?'':'<details class="rtSettings"'+(c.manual?' open':'')+'><summary>Выбрать магистраль · Л'+c.main.id+(c.manual?' вручную':' автоматически')+'</summary>'+
    '<p class="fine">Автоматически выбирается самый длинный путь по плану. При двух обычных концах отводы к опорам остаются отдельными. Можно указать другие концы или поменять направление.</p>'+
    (m.parts.length>1&&!selected?'<label class="fld">Участок<select id="rtPart">'+m.parts.map(p=>'<option value="'+p.index+'"'+(p===c?' selected':'')+'>Л'+p.main.id+' · '+esc(p.network)+'</option>').join('')+'</select></label>':'')+
    '<div class="rtEnds"><label class="fld">Начало · выезд / №<select id="rtFrom">'+c.ends.map(p=>option(p,c.from)).join('')+'</select></label>'+
    '<label class="fld">Конец · выезд / №<select id="rtTo">'+c.ends.map(p=>option(p,c.to)).join('')+'</select></label></div>'+
    '<div class="row"><button class="btn small primary" id="rtApply">Применить</button><button class="btn small" id="rtFlip">Развернуть</button><button class="btn small" id="rtReset">Автовыбор</button></div></details>';
  const warnings=(S.demo?'<p class="fine">Учебные данные. Изменения примера не сохраняются.</p>':'')+
    (m.joined||m.duplicates?'<p class="fine">Совмещено точек — '+m.joined+'. Повторных отрезков — '+m.duplicates+'.</p>':'')+
    (S.geo&&!drawing.geoN&&lines.length?'<p class="issue">Подоснова вне окна плана. Проверьте координаты.</p>':'')+
    (m.warn.length?'<details class="rtWarn" '+(m.warn.length<4||!lines.length?'open':'')+'><summary>Проверить ('+m.warn.length+')</summary>'+
    m.warn.map(w=>'<p class="issue">'+esc(w)+'</p>').join('')+'</details>':'');
  const outputs=full&&pack?'<div class="rtExports">'+
    '<button class="btn primary" id="rtPDF">PDF · все листы</button><button class="btn" id="rtExcel">Excel · ведомости</button>'+
    '<button class="btn" id="rtDXF">DXF · все листы ZIP</button><button class="btn" id="rtZip">ZIP · весь комплект</button>'+
    (selected?'<button class="btn" id="rtSingleDXF">DXF · Л'+selected.id+'</button><button class="btn" id="rtSinglePDF">PDF · Л'+selected.id+'</button>':'')+'</div>'+
    '<p class="fine">Для каждой линии свой лист. В комплекте отдельные PDF и DXF, общая книга Excel. Подоснова включается при наличии. Узлы добавляются к PDF и ZIP по одному разу. DXF одной линии содержит только её лист.</p>'+
    '<p class="issue" id="fsPending" hidden>Обновите просмотр. Выгрузка учтёт введённые правки.</p>':lines.length?'<div class="rtExports">'+
    '<button class="btn primary" id="rtExcel">Excel · все линии</button><button class="btn" id="rtPDF">PDF · все листы</button>'+
    '<button class="btn" id="rtDXF">Общий DXF</button><button class="btn" id="rtZip">ZIP · по линиям</button>'+
    (selected?'<button class="btn" id="rtSingleDXF">DXF · Л'+selected.id+'</button><button class="btn" id="rtSinglePDF">PDF · Л'+selected.id+'</button>':'')+'</div>'+
    (S.geo?'<label class="chk"><input type="checkbox" id="rtGeo"'+(S.set.routeGeo?' checked':'')+'>Включить подоснову в DXF</label>':'')+
    '<p class="fine">Рабочие схемы по съёмке. В ZIP отдельные DXF, каталог Excel и PDF по листам. Для профиля и выпуска ИЧ вернитесь в обычный режим.</p>':'';
  const catalog=selected?'<h3>Каталог · Л'+selected.id+'</h3><div class="rtTable"><table class="sum"><thead><tr><th>№</th><th>Выезд / №</th><th>X</th><th>Y</th><th>H</th><th>S, м</th></tr></thead><tbody>'+
    selected.rows.map(({no,p,st})=>'<tr><td>'+no+'</td><td>'+esc(p.sources.map(I.routeSource).join(', '))+'</td><td>'+fnum(p.y,3)+'</td><td>'+fnum(p.x,3)+'</td><td>'+fnum(p.H,3)+'</td><td>'+fnum(st,3)+'</td></tr>').join('')+
    '</tbody></table></div><p class="fine">H по съёмке. S от точки 1 в плане. В «Авточекере» используйте номер прибора.</p>':'';
  $('#app').innerHTML=topBar()+'<div class="work rtWork"><aside class="side">'+side+'</aside><main class="desk">'+desk+
    '</main><aside class="card">'+summary+settings+outputs+(pack?sheetControls(pack,sheet,page):'')+warnings+catalog+'</aside></div>';
  bindTop();$('#routeBack').onclick=switchRoutes;
  function show(id,keep=false){
    const y=$('.rtWork .side')?.scrollTop||0, x=$('.rtList')?.scrollLeft||0;
    S.routeId=id;S.view=null;render();
    const el=$('.rtWork .side');if(el)el.scrollTop=y;
    if($('.rtList'))$('.rtList').scrollLeft=x;
    if(keep&&$('.rtSettings'))$('.rtSettings').open=true;
  }
  $('#rtFull').onchange=e=>{
    S.set.fullRouteSheets=e.target.checked;save();
    show(selected?.id||(S.set.fullRouteSheets&&lines.length?1:0));
  };
  if(!lines.length)return;
  $('#routeAll').onclick=()=>show(0);
  for(const l of lines)$('#route-'+l.id).onclick=()=>show(l.id);
  if($('#rtPart'))$('#rtPart').onchange=e=>{S.routePart=+e.target.value;show(0,true);};
  function apply(reset){
    const find=k=>c.ends.find(p=>p.n===+$(k).value);
    const a=find('#rtFrom'),b=find('#rtTo');
    if(!reset&&(!a||!b||a===b)){toast('Укажите два разных конца магистрали.');return;}
    I.chooseTrunk(S,c,reset?null:a,reset?null:b);save();S.routePart=c.index;show(0,true);
  }
  $('#rtApply').onclick=()=>apply(false);$('#rtReset').onclick=()=>apply(true);
  $('#rtFlip').onclick=()=>{const a=$('#rtFrom'),b=$('#rtTo');[a.value,b.value]=[b.value,a.value];apply(false);};
  if($('#rtGeo'))$('#rtGeo').onchange=e=>{S.set.routeGeo=e.target.checked;save();};
  function dxf(seq){
    const bg=S.set.routeGeo&&S.geo?geoDwg(seq.flatMap(l=>l.rows.map(r=>r.p))):undefined;
    if(bg&&!bg.geoN)throw Error('Для Л'+seq[0].id+' нет подосновы в окне. Проверьте координаты или отключите её в DXF.');
    return I.toDXF(I.routeDrawing(seq,bg));
  }
  const base=baseName(), book=()=>I.routeBook(m,base), pdf=()=>I.routePdf(lines,base);
  const out=(key,fn,ext,mime)=>{$(key).onclick=()=>{
    try{download(fn(),base+' — '+ext,mime);}catch(e){toast(e.message||String(e));}
  };};
  if(pack)bindSheets(pack,sheet,page,show,out,base);
  else {
  out('#rtExcel',book,'линии.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  out('#rtPDF',pdf,'схемы.pdf','application/pdf');
  out('#rtDXF',()=>dxf(lines),'линии.dxf','application/dxf');
  out('#rtZip',()=>I.zip([['Линии.xlsx',book()],['Схемы.pdf',pdf()],...lines.map(l=>[I.routeLayer(l)+'.dxf',dxf([l])])]),'по линиям.zip','application/zip');
  if(selected){
    out('#rtSingleDXF',()=>dxf(shown),'Л'+selected.id+'.dxf','application/dxf');
    out('#rtSinglePDF',()=>I.routePdf(shown,base),'Л'+selected.id+'.pdf','application/pdf');
  }
  }
  bindView(selected?null:e=>{
    if(S.routeD!==drawing)return;
    const r=$('#svg').getBoundingClientRect(),[x,y,w,h]=S.view, k=Math.max(w/r.width,h/r.height);
    const px=x+w/2+(e.clientX-r.left-r.width/2)*k,py=-y-h/2-(e.clientY-r.top-r.height/2)*k;
    let best=10*k,which=0;
    for(const l of lines)for(let i=1;i<l.rows.length;i++){
      const a=l.rows[i-1].p,b=l.rows[i].p,dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((px-a.x)*dx+(py-a.y)*dy)/(dx*dx+dy*dy)));
      const d=Math.hypot(px-a.x-t*dx,py-a.y-t*dy);
      if(d<best){best=d;which=l.id;}
    }
    if(which)show(which);
  });
}

function render() {
  if(S.parsed && S.set.splitRoutes){renderRoutes();return;}
  S.routeD=null;
  const oldCard=$('.pipeCard'), oldSide=oldCard && $('.side');
  const top=oldCard?.scrollTop||0, sideTop=oldSide?.scrollTop||0;
  if (S.parsed && S.res?.kind==='pipe') {
    renderPipe();
    if(oldCard) { $('.pipeCard').scrollTop=top; $('.side').scrollTop=sideTop; }
    return;
  }
  const app = $('#app');
  if (!S.parsed) { app.innerHTML = topBar() + emptyView(); bindTop(); bindEmpty(); return; }
  if (S.res && S.res.kind === 'line') { renderLine(); return; }
  if (S.res && S.res.kind === 'gnb') { renderGnb(); return; }
  const r = S.res, proj = hasProject();
  const fit = !!r?.fit;
  let side = geoBlock() + '<h2>Съёмка</h2><ul class="files"><li class="gen">' + esc(S.file) + '</li><li>точек с кодами: ' + S.parsed.pts.length + (S.parsed.skipped.length ? ', без кода или с буквенным номером: ' + S.parsed.skipped.length : '') + '</li>';
  if (r) side += '<li>колодцев по ходу: ' + r.order.length + ', пролётов: ' + r.route.length + '</li><li>длина трассы: ' + fnum(r.order[r.order.length - 1].st) + ' м</li>';
  side += '</ul>' + netsBlock();
  if (r) {
    side += '<h3 class="sh">Колодцы по ходу</h3><div class="objs">' + r.order.map((w, i) => {
      const f = wellFlags(w.name);
      return '<button class="obj" data-well="' + i + '"><span class="obj-no">' + esc(w.name) + '</span><span class="obj-net">' + esc(w.type) + ' · т.' + w.c.n + '</span><span class="obj-meta"><i>об.</i> ' + fnum(w.top) + ' <i>дно</i> ' + (w.bottom != null ? fnum(w.bottom) : '—') + '</span>'
        + (f ? (f.diff ? '<span class="flag" title="расхождений больше допуска">' + f.diff + '</span>' : '<span class="ok" title="сходится с проектом">✓</span>') : '') + '</button>';
    }).join('') + '</div>';
  }
  const issues = (S.err ? ['<b>ИЧ не построена.</b> ' + esc(S.err)] : []).concat(r ? r.warn.map(esc) : []);
  if (issues.length) side += '<h3 class="sh">Замечания</h3><div class="issues">' + issues.map(t => '<p class="issue">' + t + '</p>').join('') + '</div>';
  if (S.parsed.skipped.length) side += '<details class="pts"><summary>Не вошли в расчёт (' + S.parsed.skipped.length + ')</summary><p class="fine">' + S.parsed.skipped.map(esc).join('<br>') + '</p></details>';

  const tabs = [['plan', 'План'], ['profile', 'Профиль'], ['table', 'Ведомость'], ['check', 'Сверка с проектом']].filter(t => t[0] !== 'profile' || S.set.profile).concat(S.pdf ? [['pdf', 'Проект']] : []);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'plan';
  let desk = '<div class="tabs">' + tabs.map(t => '<button class="tab' + (S.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + (t[0] === 'check' && r && r.rows ? ' <span class="cnt">' + r.rows.filter(x => x.kind === 'diff' || x.kind === 'bad').length + '</span>' : '') + '</button>').join('')
    + zoomBar() + '</div>';
  if (S.tab === 'pdf') desk += pdfDesk();
  else if (S.tab === 'check') desk += '<div class="desk-scroll"><div class="sheet pad">' + checkTable() + '</div></div>';
  else desk += '<div class="desk-scroll" id="vp">' + (r ? '<svg id="svg" class="draw" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke-width="1" vector-effect="non-scaling-stroke">' + I.toSVG(r.D) + '</g></svg>' : '<div class="auditEmpty pad"><h2>Проверка съёмки</h2><p>'+esc(S.err||'Уточните коды и характеристики сети.')+'</p><button class="btn auditLaunch" id="auditHere">Открыть авточекер</button></div>') + '</div><p class="desk-hint">' + viewHint + '</p>';

  const startOpts = '<option value="auto">автоматически' + (proj ? ' (по проекту)' : '') + '</option>' + (r ? r.ends.map(n => '<option value="' + n + '"' + (String(S.set.start) === String(n) ? ' selected' : '') + '>от колодца т.' + n + '</option>').join('') : '');
  let card = '<div class="card-head"><h2>Построение</h2></div>'
    + '<div class="segs"><span>ИЧ</span><button class="seg' + (!fit ? ' on' : '') + '" data-mode="fact">по факту</button><button class="seg' + (fit ? ' on' : '') + '" data-mode="fit"' + (proj ? '' : ' disabled title="Сначала заполните проект ниже"') + '>под проект</button></div>'
    + '<div class="tolrow' + (fit ? '' : ' off') + '"><label class="fld">Подгонять, если расхождение не больше, см<input id="tol" inputmode="decimal" value="' + esc(String(S.set.tol).replace('.', ',')) + '"' + (fit ? '' : ' disabled') + '></label><div class="chips">' + [5, 10, 30, 60].map(v => '<button class="chip' + (+S.set.tol === v ? ' on' : '') + '" data-tol="' + v + '"' + (fit ? '' : ' disabled') + '>' + v + '</button>').join('') + '</div></div>'
    + '<label class="chk"><input type="checkbox" id="prof"' + (S.set.profile ? ' checked' : '') + '> Строить профиль</label>'
    + '<label class="fld">Начало хода<select id="start">' + startOpts + '</select></label>'
    + '<div class="row"><button class="btn primary" id="dxf"' + (r ? '' : ' disabled') + '>Скачать ИЧ (DXF)</button><button class="btn" id="csv"' + (r && r.rows ? '' : ' disabled title="Нужен проект"') + '>Расхождения (CSV)</button></div>'
    + (r ? '<p class="fine">Режим: ' + esc(r.mode) + '.' + (r.rows ? ' ' + summary(r.rows) : '') + '</p>' : '')
    + '<h3>Проект</h3><p class="hint">Имена, типы и проектные значения колодцев и пролётов. Можно вставить столбцы из Excel: встаньте в ячейку и нажмите Ctrl+V.</p>'
    + '<div class="row"><button class="btn small" id="fill">Заполнить строки по съёмке</button><button class="btn small" id="pload">Открыть проект…</button><button class="btn small" id="psave"' + (proj ? '' : ' disabled') + '>Сохранить проект</button><button class="btn small danger" id="pclear"' + (S.proj.wells.length || S.proj.spans.length ? '' : ' disabled') + '>Очистить</button></div>'
    + (S.proj.wells.length || S.proj.spans.length ? '<div class="ptwrap">' + projTables() + '</div>' : '<p class="fine">Проекта нет — ИЧ строится по съёмке, колодцы называются К-1, К-2…</p>') + objForm();

  app.innerHTML = topBar() + '<div class="work"><aside class="side">' + side + '</aside><main class="desk">' + desk + '</main><aside class="card">' + card + '</aside></div>';
  bindTop(); bindWork();
}
function summary(rows) { const c = k => rows.filter(x => x.kind === k).length; return 'Сверка: совпадает ' + c('ok') + ', принято по проекту ' + c('fit') + ', по факту ' + c('diff') + ', отличий состава ' + c('bad') + '.'; }
function checkTable() {
  const r = S.res;
  if (!r) return '<p class="fine">ИЧ не построена.</p>';
  if (!r.rows) return '<div class="cheat"><p><b>Проекта нет.</b> Справа нажмите «Заполнить строки по съёмке», впишите или вставьте проектные значения — здесь появится сверка: что совпало, что расходится и на сколько.</p><p>Список расхождений строится в обоих режимах — и по факту, и под проект.</p></div>';
  return '<p class="fine">Режим: ' + esc(r.mode) + '. ' + summary(r.rows) + '</p><table class="sum ctab"><thead><tr><th>Элемент</th><th>Параметр</th><th class="num">Проект</th><th class="num">Съёмка</th><th class="num">Разница, м</th><th class="num">На ИЧ</th><th>Примечание</th></tr></thead><tbody>'
    + r.rows.map(x => '<tr class="k-' + x.kind + '"><td>' + esc(x.el) + '</td><td>' + esc(x.par) + '</td><td class="num">' + esc(x.pv) + '</td><td class="num">' + esc(x.fv) + '</td><td class="num">' + esc(x.d) + '</td><td class="num"><b>' + esc(x.used) + '</b></td><td>' + esc(x.note) + '</td></tr>').join('') + '</tbody></table>';
}
function authorFooter() {
  const a = I.APP;
  return '<footer class="copy"><span>' + a.name + ' ' + a.version + ' · © ' + a.author + ', ' + a.year
    + '<span class="rights">. Все права защищены.</span></span>'
    + '<button id="authorMark" aria-haspopup="dialog" aria-controls="authorInfo">Отпечаток автора'
    + '<code>' + a.authorMark + '</code></button></footer>'
    + '<dialog id="authorInfo" aria-labelledby="authorTitle"><h2 id="authorTitle">Отпечаток автора</h2>'
    + '<p>ИЧ ' + a.version + ' · © ' + a.author + ', ' + a.year + '. Все права защищены.</p>'
    + '<p>Отпечаток SHA-256 относится к автору программы. Для подписания чертежей нужна отдельная электронная подпись.</p>'
    + '<textarea id="authorValue" aria-label="Отпечаток SHA-256" rows="3" readonly spellcheck="false">' + a.authorMark + '</textarea>'
    + '<div class="row"><button id="copyMark" class="btn primary">Скопировать</button>'
    + '<button id="closeMark" class="btn">Закрыть</button></div><div role="status" id="markStatus"></div></dialog>';
}
function bindAuthorMark() {
  const dialog = $('#authorInfo'), status = $('#markStatus');
  $('#authorMark').onclick = () => { status.textContent = ''; dialog.showModal(); };
  $('#closeMark').onclick = () => dialog.close();
  $('#copyMark').onclick = async () => {
    try {
      await navigator.clipboard.writeText(I.APP.authorMark);
      status.textContent = 'Отпечаток скопирован.';
    } catch {
      const field = $('#authorValue');
      field.focus(); field.select();
      status.textContent = 'Выделенный отпечаток можно скопировать вручную.';
    }
  };
}
function topBar() {
  const routes=S.parsed?'<button class="btn rtOpen" id="routesOpen" title="Магистрали и ответвления с нумерацией от 1">'+
    (S.set.splitRoutes?'Обычный режим':'По линиям')+'</button>':'<button class="btn rtOpen" id="routeDemo">Пример с ветками</button>';
  return '<header class="top"><div class="brand"><span class="mark">ИЧ</span><span class="sep"></span><span class="sub">исполнительный чертёж<br>по съёмке</span></div>'
    + '<div class="top-info">' + (S.file ? esc(S.file) : 'съёмка → план, профиль, ведомость и сверка с проектом') + '</div>'
    + '<div class="top-actions"><button class="btn ghost" id="jobs" title="Список сохранённых проектов ИЧ">Проекты</button><button class="btn" id="open">' + (S.job ? 'Добавить съёмку…' : 'Открыть съёмку…') + '</button><button class="btn' + (S.geo ? ' ghost' : '') + '" id="geotop" title="Геоподоснова МГГТ в DXF — обязательна для ИЧ">' + (S.geo ? 'Геоподоснова ✓' : 'Геоподоснова…') + '</button><button class="btn ghost" id="projtop" title="Рабочая документация: PDF для просмотра, DXF для сопоставления трассы, опор и спецификации">РД (проект)…</button>'+routes+'<button class="btn auditLaunch" id="auditOpen" aria-haspopup="dialog">Авточекер</button><button class="btn" id="codesOpen" aria-haspopup="dialog">Коды</button><button class="btn ghost" id="lineDemo">Пример НО</button><button class="btn ghost" id="demo">Пример ТК</button><button class="btn ghost" id="roomDemo">ТК с развёртками</button><button class="btn ghost" id="utilityDemo">Камеры и канал</button><button class="btn ghost" id="complexDemo">Люки, арматура и каналы</button><button class="btn ghost" id="help">Справка</button></div></header>'
    + '<dialog id="auditDialog" aria-label="Авточекер ИЧ"></dialog><dialog id="codesDialog" aria-label="Справочник кодов"></dialog>'+authorFooter();
}
// ---------- что нужно для корректной ИЧ: подсказка на старте и в работе ----------
function reqItems() {
  const kind = S.res ? S.res.kind : null, o = S.obj, g = S.gnb, has = v => v != null && String(v).trim() !== '';
  const it = [
    { k:'want',ok:!!S.proj.rd,t:'Проект НО / ЭС в DXF',d:'Сверка трассы и опор в тех же координатах. Для контроля высот укажите реальные Z. Данные в метрах.',act:'projtop' },
    { k: 'need', ok: !!S.parsed, t: 'Съёмка с кодами или сокращениями', d: 'DXF с блоками _block2 (атрибуты №, H, TXT) или .are / .pco. Допкоды без цифр МГГТ — 1в.т.200, низ, 2d110. ТК — 476, 478, 47, 99, 4028; НО / ЭС — 491, 65, 4028 с составом труб (_2d110); Отдельная труба — 4028 и 4028.. с отметками H. ГНБ — 4028, глубина локатора в номере («2-1.36»), приямки без глубины.', act: 'open' },
    { k: 'need', ok: !!S.geo, t: 'Геоподоснова МГГТ (DXF)', d: 'Обязательна: её слои ложатся на ИЧ, без неё DXF не выдаётся. DWG сохраните в AutoCAD как DXF.', act: 'geotop' },
    { k: 'want', ok: !!S.pdf, t: 'Проект в PDF', d: 'Для сверки ИЧ с проектом — лист плана или профиля открывается рядом с чертежом.', act: 'projtop' },
    { k: 'want', ok: !!(S.spec && S.spec.text.trim()), t: 'Спецификация проекта', d: 'Строки с трубами и кабелями (вставить или DXF проекта): из неё берутся материал, SDR, ГОСТ трубы и марки кабелей.', act: 'projtop' }
  ];
  if (!kind || kind === 'line') it.push({ k: 'want', ok: has(o.object) && has(o.ks), t: 'НО / ЭС: объект, КС №, договор, организация', d: 'Для надписей ИЧ и титула каталога координат.' });
  if (!kind || kind === 'wells') it.push({ k: 'want', ok: hasProject(), t: 'ТК: проектные отметки колодцев', d: 'Обечайка, дно, горловина, верх трубы, длины пролётов — для сверки и режима «под проект».' });
  if (!kind || kind === 'gnb') {
    it.push({ k: 'want', ok: has(g.no) && has(g.cables), t: 'ГНБ: номер, трубы, кабели по трубам', d: 'Число и d труб, Дскв, список кабелей; покрытие и пересечения с коммуникациями — для профиля.' });
    it.push({ k: 'want', ok: has(g.dStart) && has(g.dEnd) && has(g.protDate), t: 'ГНБ: данные бурения', d: 'Даты протокола и работ, пилотная скважина и расширения, локатор, зонд.' });
    it.push({ k: 'want', ok: has(g.org) && has(g.object) && has(g.chief), t: 'ГНБ: штамп', d: 'Организация, объект, заказчик, шифр, ОПС, годы, ФИО гл. инженера, руководителя проекта, геодезиста.' });
  }
  return it;
}
function reqList(compact) {
  const it = reqItems(), miss = it.filter(x => x.k === 'need' && !x.ok).length;
  const li = it.map(x => '<li class="req ' + (x.ok ? 'ok' : x.k) + '"><span class="rq-m">' + (x.ok ? '✓' : x.k === 'need' ? '!' : '○') + '</span><div><b>' + esc(x.t) + '</b> <em>' + (x.ok ? 'есть' : x.k === 'need' ? 'обязательно' : 'желательно') + '</em>'
    + (compact && x.ok ? '' : '<p>' + esc(x.d) + '</p>') + (!x.ok && x.act ? '<button class="btn small" data-req="' + x.act + '">Открыть…</button>' : '') + '</div></li>').join('');
  if (compact) return '<details class="reqbox"' + (miss ? ' open' : '') + '><summary>Что нужно для корректной ИЧ' + (miss ? ' — не хватает ' + miss : ' ✓') + '</summary><ul class="reqs">' + li + '</ul></details>';
  return '<div class="reqcol"><h2>Что нужно для корректной ИЧ</h2><ul class="reqs">' + li + '</ul><p class="fine">Файлы обрабатываются в браузере и никуда не отправляются. Данные объекта и проекта сохраняются в браузере.</p></div>';
}
function bindReq() { document.querySelectorAll('[data-req]').forEach(b => b.onclick = () => { const a = b.dataset.req; if (a === 'open') { S.pickFor = null; pick('.dxf,.are,.pco'); } else if (a === 'geotop') { S.pickFor = 'geo'; pick('.dxf'); } else { S.pickFor = 'proj'; pick('.pdf,.dxf'); } }); }
function emptyView() {
  return '<div class="empty"><div class="startcol">' + jobsList() + '<div class="drop" id="drop"><h1>Перетащите сюда съёмку</h1><p>DXF с блоками точек <b>_block2</b> (из «Абриса» или после расстановки блоков) или полевой файл <b>.are / .pco</b>. Геоподоснову и проект можно перетащить сюда же или открыть кнопками вверху.</p><div class="row"><button class="btn primary" id="open2">Выбрать съёмку…</button><button class="btn" id="demo2">Пример НО · два этапа</button><a class="btn ghost" href="https://github.com/ritafeshchuk-wq/ICH/blob/main/docs/examples.md" target="_blank" rel="noopener noreferrer">Образцы ИЧ ↗</a></div></div></div>'
    + reqList(false) + '</div>';
}

// ---------- просмотр: масштаб и сдвиг ----------
const viewHint = window.matchMedia?.('(pointer: coarse)').matches
  ? 'Два пальца — масштаб · один палец — сдвиг'
  : 'Колёсико — масштаб · тянуть левой кнопкой или зажатым колёсиком — сдвиг · двойной щелчок — ближе · 0 — целиком';
function zoomBar(extra = '') {
  if (!S.routeD && (!S.res || ['review', 'check', 'pdf'].includes(S.tab))) return '';
  return '<div class="zoombar">' + extra
    + '<button class="btn small" id="zout" title="Отдалить (−)">−</button>'
    + '<button class="btn small" id="zin" title="Приблизить (+)">+</button>'
    + '<button class="btn small" id="zfit" title="Показать целиком (0)">Целиком</button></div>';
}
function fitView(name) {
  const b = S.routeD ? (S.routeD.box[name]||S.routeD.box.plan) : S.res && (S.res.D.box[name] || S.res.D.box.all); if (!b) return;
  const full=S.routeD&&S.set.fullRouteSheets&&S.routeId;
  const pad = Math.max(b[2]-b[0],b[3]-b[1])*(full ? .012 : S.routeD ? .075 : .04)+(full ? 0 : S.routeD ? .45 : 2);
  S.view = [b[0] - pad, -b[3] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad]; applyView();
}
function applyView() { const s = $('#svg'); if (s && S.view) s.setAttribute('viewBox', S.view.map(v => v.toFixed(3)).join(' ')); }
// Точка чертежа под исходным центром жеста остаётся под пальцами и при сдвиге.
function zoomAt(f, from, to = from) {
  const s = $('#svg'), v = S.view;
  if (!s || !v || !(f > 0) || !Number.isFinite(f)) return;
  const r = s.getBoundingClientRect(), w = v[2] / f, h = v[3] / f;
  if (!r.width || !r.height || Math.min(w, h) < 0.001 || !Number.isFinite(w + h)) return;
  const sc = Math.max(v[2] / r.width, v[3] / r.height);
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const dx = from ? (from.clientX - cx) - (to.clientX - cx) / f : 0;
  const dy = from ? (from.clientY - cy) - (to.clientY - cy) / f : 0;
  S.view = [v[0] + (v[2] - w) / 2 + dx * sc, v[1] + (v[3] - h) / 2 + dy * sc, w, h];
  applyView();
}
function bindView(onTap) {
  const s = $('#svg'); if (!s) return;
  if (!S.view) fitView(S.routeD?'plan':S.tab); else applyView();
  let tap = null;
  s.addEventListener('wheel', e => {
    if (!e.deltaY) return;
    e.preventDefault();
    tap = null;
    zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e);
  }, { passive: false });
  // Зажатое колёсико перемещает чертёж без автопрокрутки браузера.
  s.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  s.addEventListener('dblclick', e => zoomAt(2, e));
  // Перехватываем системный жест Safari только внутри чертежа.
  for (const type of ['gesturestart', 'gesturechange']) s.addEventListener(type, e => e.preventDefault(), { passive: false });
  const pointers = new Map();
  const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return a;
    return { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2,
      span: Math.max(8, distance(a, b)) };
  }
  s.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    pointers.set(e.pointerId, e);
    tap = onTap && pointers.size === 1 && e.button === 0 ? e : null;
    s.setPointerCapture(e.pointerId);
    s.classList.add('grab');
  });
  s.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    if (tap && distance(tap, e) > 5) tap = null;
    const from = gesture();
    pointers.set(e.pointerId, e);
    if (pointers.size > 2) return;
    const to = gesture();
    zoomAt(pointers.size === 2 ? to.span / from.span : 1, from, to);
  });
  function finish(e) {
    if (e.type === 'lostpointercapture' && e.target !== s) return;
    if (!pointers.delete(e.pointerId)) return;
    if (!pointers.size) s.classList.remove('grab');
    const choose = e.type === 'pointerup' && tap && distance(tap, e) <= 5;
    tap = null;
    if (choose) onTap(e);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) s.addEventListener(type, finish);
  $('#zin').onclick = () => zoomAt(1.5); $('#zout').onclick = () => zoomAt(1 / 1.5);
  $('#zfit').onclick = () => {if(S.focus){S.focus=null;S.view=null;render();}else fitView(S.routeD?'plan':S.tab);};
}

// ---------- события ----------
function pick(accept) { const p = $('#picker'); p.multiple=!S.pickFor && !accept.includes('json'); p.accept = accept; p.value = ''; p.click(); }
$('#picker').onchange = async () => {
  const purpose=S.pickFor, files=[...$('#picker').files]; S.pickFor=null;
  if (purpose && files.length>1) { toast('Выберите один файл для этой операции.');return; }
  for(const file of files)await openFile(file,purpose);
};
$('#picker').oncancel=()=>{S.pickFor=null;};
function bindTop() {
  bindAuthorMark();
  const audit=()=>{
    clearTimeout(deb);save();compute();
    I.openPrecheck(S,{save,download,base:baseName,close:()=>{if(S.set.splitRoutes){S.routeId=0;S.view=null;}save();render();}});
  };
  if($('#routesOpen'))$('#routesOpen').onclick=switchRoutes;
  if($('#routeDemo'))$('#routeDemo').onclick=openRouteDemo;
  for(const name of ['roomDemo','utilityDemo','complexDemo'])$('#'+name).onclick=()=>{
    saveJobNow();S.job=null;resetSession();
    if(S.pdf)URL.revokeObjectURL(S.pdf.url);
    S.geo=S.pdf=S.pendingRD=null;
    try{localStorage.removeItem('ich.job');}catch(e){}
    I[name](S);compute();render();
  };
  $('#auditOpen').onclick=audit;
  if($('#auditHere'))$('#auditHere').onclick=audit;
  $('#codesOpen').onclick=showCodes;
  $('#open').onclick = () => { S.pickFor = null; pick('.dxf,.are,.pco'); };
  $('#geotop').onclick = () => { S.pickFor = 'geo'; pick('.dxf'); };
  $('#projtop').onclick = () => { S.pickFor = 'proj'; pick('.pdf,.dxf'); };
  $('#jobs').onclick = () => { if (!S.job && !S.parsed) { toast('Список проектов — на этом экране слева.'); return; } closeJob(); };
  $('#lineDemo').onclick=openLineDemo; $('#demo').onclick = openDemo; $('#help').onclick = showHelp; bindProj(); bindReq(); bindJob();
}
function bindEmpty() {
  $('#open2').onclick = () => pick('.dxf,.are,.pco'); $('#demo2').onclick = openLineDemo; bindJobs();
  $('#drop').onclick = e => { if (e.target.id === 'drop' || e.target.tagName === 'H1' || e.target.tagName === 'P') pick('.dxf,.are,.pco'); };
}
// Условная трасса. Проект и подоснова проходят обычное чтение DXF.
const demoDXF = pairs=>[0,'SECTION',2,'ENTITIES',...pairs,0,'ENDSEC',0,'EOF'].join('\n');
function openLineDemo() {
  saveJobNow(); S.job=null; resetSession(); if(S.pdf)URL.revokeObjectURL(S.pdf.url);
  S.pdf=null; S.pendingRD=null; S.demo=true; S.lineDemo={second:false,shift:false};
  try {localStorage.removeItem('ich.job');}catch(e){}
  S.file='Пример НО'; S.obj.object='Условный пример НО. Для проверки программы';
  S.obj.ncab='1'; S.obj.cable='ВБШв 4х16'; S.obj.pipe='ПЭ Ø110';
  const base=[];
  for(const yy of [485,486,495,496,506,507])
    base.push(0,'LINE',8,'Борт',10,953,20,yy,11,1087,21,yy);
  base.push(0,'TEXT',8,'Надписи',1,'Условный проезд',10,1006,20,490,40,1.8);
  S.geo={name:'Учебный план.dxf',G:I.readGeo(demoDXF(base))};
  refreshDemo();
}
function refreshDemo() {
  const {second,shift}=S.lineDemo, y=shift?502:500;
  const rd=[0,'LINE',8,'НО_проект',10,1000,20,y,30,149,11,1040,21,y,31,149.4];
  for(const [x,n,h] of [[1000,105,150],[1040,111,150.4]])rd.push(
    0,'CIRCLE',8,'НО_опоры',10,x,20,y,30,h,40,0.3,
    0,'TEXT',8,'НО_подписи',10,x,20,y+2,1,'Оп.'+n,40,1.1);
  S.proj.rd=I.readDesign(I.readGeo(demoDXF(rd)),shift?'НО со сдвигом.dxf':'НО.dxf');
  S.raw=[];
  for(let s=0;s<=(second?1:0);s++)for(let i=0;i<3;i++){
    const j=i+s*2,pole=j===0||j===4;
    S.raw.push({num:String(i+1),s,sname:'Этап '+(s+1)+'.dxf',
      x:1000+10*j,y:500,H:(pole?150:149)+j*.1+(i===0 && s ? 0.03 : 0),
      txt:(pole?'65':'491')+(i?'..':'')+(pole?'':'_1d110')});
  }
  S.parsed=I.parsePoints(S.raw); S.tab='plan';S.focus=null;S.view=null;
  compute();render();
}
function openDemo() {
  saveJobNow(); S.job = null; resetSession(); if(S.pdf)URL.revokeObjectURL(S.pdf.url); S.geo=null; S.pdf=null; S.pendingRD=null; S.demo = true; try { localStorage.removeItem('ich.job'); } catch (e) { /* без хранилища */ }
  const raw = I.demo(); S.file = 'Пример (условные данные).dxf'; S.raw = raw; S.parsed = I.parsePoints(raw); S.set.start = 'auto'; S.set.net = null; S.view = null; S.tab = 'plan';
  if (!hasProject() || S.demoProj) { S.proj = JSON.parse(JSON.stringify(I.DEMO_PROJECT)); S.demoProj = true; }
  compute(); render(); toast('Открыт пример с условными данными и проектом к нему.');
}
let deb; const later = () => { clearTimeout(deb); deb = setTimeout(() => {
  const a = document.activeElement, key = a && a.dataset && a.dataset.g ? ['[data-g="' + a.dataset.g + '"]', 'sel', null, a.selectionStart] : a && a.dataset && a.dataset.obj ? ['[data-obj="' + a.dataset.obj + '"]', 'sel', null, a.selectionStart] : a && a.dataset && a.dataset.t ? [a.dataset.t, a.dataset.r, a.dataset.c, a.selectionStart] : a && a.id ? [a.id, null, null, a.selectionStart] : null;
  save(); compute(); render();
  if (key) { const el = key[1] === 'sel' ? document.querySelector(key[0]) : key[1] == null ? document.getElementById(key[0]) : document.querySelector('.ptab input[data-t="' + key[0] + '"][data-r="' + key[1] + '"][data-c="' + key[2] + '"]'); if (el) { el.focus(); try { el.setSelectionRange(key[3], key[3]); } catch (e) { /* поле без курсора */ } } }
}, 500); };
function bindWork() {
  bindCommon(); bindObj();
  document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { if (b.disabled) return; S.set.mode = b.dataset.mode; save(); compute(); render(); });
  document.querySelectorAll('[data-tol]').forEach(b => b.onclick = () => { S.set.tol = +b.dataset.tol; save(); compute(); render(); });
  document.querySelectorAll('[data-well]').forEach(b => b.onclick = () => {
    const w = S.res.order[+b.dataset.well]; S.tab = 'plan'; S.view = null; render();
    S.view = [w.c.x - 15, -w.c.y - 10, 30, 20]; applyView();
  });
  const tol = $('#tol'); if (tol) tol.oninput = () => { S.set.tol = num(tol.value) || 0; later(); };
  $('#prof').onchange = e => { S.set.profile = e.target.checked; S.view = null; save(); compute(); render(); };
  $('#start').onchange = e => { S.set.start = e.target.value; save(); compute(); render(); };
  $('#csv').onclick = () => {
    if (!S.res || !S.res.rows) return;
    const q = v => { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const lines = [['Режим построения', S.res.mode], ['Элемент', 'Параметр', 'Проект', 'Съёмка', 'Расхождение, м', 'На ИЧ', 'Примечание']].concat(S.res.rows.map(x => [x.el, x.par, x.pv, x.fv, x.d.replace('−', '-'), x.used, x.note]));
    download(new TextEncoder().encode('﻿' + lines.map(l => l.map(q).join(';')).join('\r\n')), baseName() + ' — расхождения.csv', 'text/csv');
  };
  $('#fill').onclick = fillRows;
  $('#pload').onclick = () => pick('.json');
  $('#psave').onclick = () => { const p = { object: S.proj.object || baseName(), wells: S.proj.wells, spans: S.proj.spans }; download(new TextEncoder().encode(JSON.stringify(p, null, 1)), baseName() + ' — проект.json', 'application/json'); };
  $('#pclear').onclick = () => { if (!confirmClear()) return; S.proj = {...S.proj,...newTables()}; S.set.mode = 'fact'; save(); compute(); render(); };
  document.querySelectorAll('.ptab input').forEach(inp => {
    inp.oninput = () => { S.demoProj = false; setCell(inp.dataset.t, +inp.dataset.r, +inp.dataset.c, inp.value); later(); };
    inp.onpaste = e => {
      const txt = (e.clipboardData || window.clipboardData).getData('text'); if (!/[\t\n]/.test(txt.trim())) return;
      e.preventDefault(); const t = inp.dataset.t, r0 = +inp.dataset.r, c0 = +inp.dataset.c, ncol = t === 'w' ? COLS_W.length : COLS_S.length;
      txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => line.split('\t').forEach((v, j) => { if (c0 + j < ncol) setCell(t, r0 + i, c0 + j, v); }));
      save(); compute(); render(); toast('Вставлено из буфера.');
    };
  });
  bindView();
}
let clearArmed = 0; function confirmClear() { if (Date.now() - clearArmed < 4000) return true; clearArmed = Date.now(); toast('Нажмите «Очистить» ещё раз, чтобы удалить проект.'); return false; }

function showHelp() {
  const v = document.createElement('div'); v.className = 'veil';
  v.innerHTML = '<div class="modal wide"><div class="modal-head"><h2>Справка</h2><button class="btn small" id="hx">Закрыть</button></div><div class="modal-body help">'
    + '<h3>Что делает программа</h3><p>Строит ИЧ по фактической съёмке. <a href="https://github.com/ritafeshchuk-wq/ICH/blob/main/docs/examples.md" target="_blank" rel="noopener noreferrer">Образцы чертежей по видам сетей ↗</a>. Сверяет съёмку с проектом и показывает, что расходится. Всё считается в браузере, файлы никуда не уходят.</p>'
    + '<h3>Магистрали и ответвления</h3><p>Откройте съёмку и нажмите «По линиям». В каждой связной части сети появятся магистраль и ветви. На общей схеме Л2.1 означает точку 1 линии 2. Нажмите на линию, чтобы открыть её план и каталог с номерами от 1. Ветвь начинается в точке присоединения. Для смены направления или концов выберите «Выбрать магистраль». Сверьте замыкания и автоматически найденные вводы по проекту.</p><p>Excel содержит отдельный лист каждой линии, PDF — схемы и каталоги. В общем DXF каждая линия идёт своей полилинией на своём слое. ZIP содержит отдельные DXF. Переключатель «Обычный режим» возвращает стандартную нумерацию и специализированные чертежи. Выбор сохраняется в проекте.</p>'
    + '<h3>Полный лист ИЧ для каждой линии</h3><p>В режиме «По линиям» включите одноимённую галочку. Выберите линию слева и проверьте план, профиль и ведомость. В разделе «Штамп всех листов» внесите реквизиты. В «Отметках профиля и земли» можно уточнить высоты. Z относится к указанной поверхности, h равно разности земли и Z. Стыковые точки общие. Снятие галочки возвращает схемы. Исправления хранятся в проекте отдельно от КГС и протокола бурения.</p><p>Сверьте разрывы, устройство сети и масштаб листа. Если данных не хватает, лист помечается как черновик. В ZIP у каждой линии свои PDF и DXF. Сводные ведомости включены в Excel.</p>'
    + '<h3>Авточекер ИЧ</h3><p>Откройте съёмку и нажмите «Авточекер». Сначала видны замечания по всем включённым выездам. Нажмите название участка у замечания, чтобы открыть его параметры. Проверьте вид сети, способ прокладки и характеристики. Для самотёка укажите направление стока. Кнопка «Отчёт Excel» выгружает все замечания, независимо от фильтра.</p><p>Для сверки по номерам вставьте каталоги ИЧ и РД в разделе «Сверить координаты и высоты». В каждой строке нужны исходный номер точки, X (север), Y (восток), H на той же поверхности. Раздел «Комплект и ZIP» проверяет список файлов архива. Подписи и содержание документов проверьте отдельно. Результат предварительный. Авточекер не отправляет документы на портал.</p>'
    + '<h3>Сверка НО и ЭС</h3><p>Откройте съёмку, геоподоснову и через «РД (проект)» DXF в тех же координатах, в метрах. Проверьте слои осей и опор. Вкладка «Контроль» показывает отклонения съёмки от проекта и ИЧ от исходных выездов. В плане считается расстояние, по высоте — абсолютная разность для проверки и знаковая для отчёта. Рабочие допуски 60 и 10 см применяются отдельно по каждой величине. Нулевую Z плоского проекта не считаем высотной отметкой. Проверьте, что сравниваете одноимённые поверхности. Вкладка не заменяет проверку МГГТ.</p><p>Без пары — часть проекта ещё не снята или требуется уточнить привязку. Для нового этапа добавляйте съёмку в тот же объект. Старые номера пикетов сохраняются, при смене направления выполняется перенумерация. Рабочий ZIP содержит DXF каждого листа, каталог с высотами и CSV сверки.</p><h3>Сдача МГГТ</h3><p>Кнопка «Сдача МГГТ · PDF и ZIP» проверяет все листы и создаёт векторный PDF с каталогом и ведомостью. Перед сборкой архива укажите дату подачи, границы участка и документы. ЭП проверяйте отдельно. Отправки на портал нет.</p>'
    + '<h3>Коды и сокращения</h3><p>Откройте «Коды», чтобы проверить, как программа прочитает TXT, или добавить свои варианты. В «Кодах и связях» под списком съёмок можно выбрать сеть и способ соединения отдельно для каждого файла. Если связей нет, в режиме «Авто» программа предлагает соединить допкоды с последовательными номерами. Проверьте длину и разрывы. Для работы только с указанными связями выберите «Только связи ..».</p>'
    + '<h3>ГНБ по трубе и подоснове</h3><p>Для отдельной трубы с абсолютными H нажмите «ГНБ по трубе и подоснове». Проверьте диаметр, тип съёмки, направление от точки входа и длину штанги. Загрузите DXF геоподосновы. ИЧ ищет пикеты и числовые подписи на слоях рельефа. Проверьте слой и источники в ведомости. При необходимости введите землю вручную. Протокол доступен, когда по всей трассе есть корректные отметки. Уклон и глубина до оси на конце каждого интервала рассчитаны по профилю. Перед использованием сверьте результат с журналом бурения.</p>'
    + '<h3>Труба без глубин в номерах</h3><p>Для отдельного участка начните с 4028 и продолжайте кодом 4028.. В «Характеристиках трубы» проверьте наружный диаметр и типы H. «Низ» означает наружный низ трубы, «Лоток» — внутренний. Для пересчёта лотка в верх укажите толщину стенки. Верх и низ вычисляются заново по исходным отметкам. Высоты земли можно ввести по точкам. Съёмки с глубинами локатора обрабатываются в режиме ГНБ.</p>'
    + '<h3>Какие сети</h3><p>Сеть определяется по кодам «Абриса». Сейчас ИЧ строится для <b>телефонной канализации</b> (план, профиль, ведомость колодцев, сверка с проектом) и для <b>кабеля НО / ЭС</b> (план с опорами, трубами и футлярами, ведомость участков). Для <b>закрытого перехода ГНБ</b> — профиль с таблицей, план с длинами, сечения 1-1 и 2-2 с кабелями, штамп, каталог (№, X, Y, H) и протокол бурения. Остальные сети — кабельная канализация, кабельная линия, водопровод, теплосеть, канализация, газопровод, водосток — доступны для предпроверки точек и характеристик. Для схем и каталогов нажмите «По линиям». Если в съёмке несколько сетей, выберите нужную слева.</p>'
    + '<h3>Какая нужна съёмка</h3><p>DXF с блоками точек <b>_block2</b> (атрибуты №, H, TXT) или полевой файл .are / .pco. Коды — по «Абрису»:</p>'
    + '<table class="sum"><tr><th>Код</th><th>Доп. код</th><th>Что это</th></tr><tr><td>476</td><td>_kks-2, _kks-3, _2,99x1,60</td><td>обечайка, центр колодца; тип или размер камеры</td></tr><tr><td>47</td><td>_np / _vp</td><td>низ / верх плиты</td></tr><tr><td>99</td><td></td><td>дно колодца</td></tr><tr><td>478</td><td>_1d110, _24d125</td><td>верх трубы; число и диаметр труб</td></tr><tr><td>4028</td><td>_1d325</td><td>верх футляра; участок — футляр, если оба конца 4028</td></tr><tr><td>4028 / 4028..</td><td>номер «2-1.36»</td><td>ГНБ: земля над трубой и глубина локатора до оси; без глубины — верх трубы в приямке</td></tr></table>'
    + '<p>Связи: <b>..</b> — с предыдущей точкой, <b>..N</b> — с точкой N, <b>..,N</b> — с предыдущей и с N. В ТК трубы должны начинаться и заканчиваться у колодцев (ближе 2 м от обечайки).</p>'
    + '<h3>Телефонная канализация · проект и предварительный просмотр</h3><p>Колодцы проекта сопоставляются со съёмкой по порядку вдоль трассы; направление хода выбирается по лучшему совпадению отметок (или задайте «Начало хода»). В режиме «под проект» значения, отличающиеся не больше допуска, берутся из проекта, остальные — по съёмке. Подгоняются обечайки, дно, горловина, верх трубы на входе и выходе, длины пролётов и футляров. План и промежуточные точки трубы остаются по съёмке. Выгрузка DXF выполняется в режиме «По факту».</p>'
    + '<p>Таблицы проектных значений сохраняются вместе с проектом ИЧ.</p>'
    + '<h3>Проекты ИЧ и несколько съёмок</h3><p>Когда вы открываете съёмку, создаётся <b>проект ИЧ</b> — он сохраняется в браузере сам вместе с геоподосновой, PDF, таблицами и данными объекта. Кнопка «Проекты» вверху показывает список сохранённых проектов.</p><p>Объект снят не весь — откройте проект позже и нажмите <b>«Добавить съёмку…»</b>: новые точки дополнят ИЧ. Номера в новой съёмке могут повторяться — на ИЧ они сдвигаются на 1000, 2000… Точки разных съёмок ближе 10 см (допуск меняется) считаются одной: трасса продолжается от переснятой точки. Одноимённая съёмка добавляется отдельным этапом, точные повторы пропускаются. Для замены выезда используйте ↻. Галочка временно выключает съёмку.</p><p>Кнопка «В файл» сохраняет проект файлом .ich.json — про запас и для другого компьютера (оси РД сохранятся, геоподоснову и PDF там откройте заново). Браузер может очистить данные сайта, поэтому важные проекты держите и в файле.</p>'
    + '<h3>О программе</h3><p>«' + I.APP.name + '», версия ' + I.APP.version + '. Программа для ЭВМ: исполнительные чертежи по геодезической съёмке.</p><p>Автор и правообладатель: <b>' + I.APP.author + '</b> (псевдоним). © ' + I.APP.year + '. Все права защищены.</p><p class="fine">Отпечаток автора: <code style="word-break:break-all">' + I.APP.authorMark + '</code>. Это контрольная сумма от настоящего имени автора и секретной фразы: по ней имя не узнать, но автор может подтвердить своё авторство, назвав их.</p><p>Программа охраняется авторским правом как программа для ЭВМ (часть четвёртая Гражданского кодекса РФ). Использование, копирование, изменение и распространение программы и её частей допускаются только с разрешения автора. Сведения об авторе и отпечаток автора удалять и изменять запрещено.</p><p class="fine">Бланки, штампы и образцы оформления организаций принадлежат их правообладателям и в состав авторских прав на программу не входят. Сторонних библиотек в программе нет.</p>'
    + '<h3>Что пока не умеет</h3><p>Для ТК в обычном режиме пока нет профиля ответвлений, развёрток колодцев, рамки и штампа. Проект в PDF доступен для ручной сверки.</p>'
    + '</div></div>';
  document.body.appendChild(v); v.onclick = e => { if (e.target === v || e.target.id === 'hx') v.remove(); };
}

// ---------- перетаскивание файлов ----------
document.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
document.addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drag'); if($('#submission') || $('#codesDialog')?.open)return; S.pickFor=null;for(const f of [...e.dataTransfer.files]) await openFile(f); });
document.addEventListener('keydown', e => {
  if ($('#submission') || $('#authorInfo')?.open || $('#codesDialog')?.open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || !$('#svg')) return;
  if (e.key === '+' || e.key === '=') zoomAt(1.5); else if (e.key === '-') zoomAt(1 / 1.5); else if (e.key === '0') fitView(S.routeD?'plan':S.tab);
});
render();
refreshJobs().then(() => { let id = null; try { id = localStorage.getItem('ich.job'); } catch (e) { /* без хранилища */ } if (id && S.jobs.some(j => j.id === id)) openJob(id); else render(); });
window.addEventListener('pagehide', () => { saveJobNow(); });
})();
