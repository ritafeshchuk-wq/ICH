'use strict';
// Запуск без зависимостей: node --test tests/survey.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../src/ich.js');
const I = window.ICH;
const NO = I.NETS.find(n => n.id === 'no');
const first = '491_1d63', next = '491.._1d63';
const point = (n, x, txt = next, s = 0, H = 135, y = 0) => ({ num: String(n), txt, x, y, H, s });
const line = (raw, options) => I.buildLine(I.parsePoints(raw).pts, NO, null, options);
const length = m => I.rnd(m.edges.reduce((a, e) => a + e.len, 0));
function block(n, x, y, H, code) {
  const tags = [['№', n], ['TXT', code], ['H', H], ['HV', 1.8]];
  return [0, 'INSERT', 2, '_block2', 10, x, 20, y, ...tags.flatMap(([k, v]) => [0, 'ATTRIB', 2, k, 1, v]), 0, 'SEQEND'];
}
function dxf(...blocks) { return [0, 'SECTION', 2, 'ENTITIES', ...blocks.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\r\n'); }
test('DXF без H на повороте сохраняет геометрию, пустая высота отличается от нуля', () => {
  const raw = I.readDXF(dxf(block(1, 0, 0, '135,4', first), block(2, 5, 5, '', next), block(3, 10, 0, 0, next)));
  assert.deepEqual(raw.map(p => p.H), [135.4, null, 0]);
  const m = line(raw);
  assert.equal(length(m), 14.14);
  assert.equal(m.missingH, 1);
  assert.match(m.warn.join(' '), /отметки H/);
  const D = new I.Dwg();
  I.drawLine(D, m, { marks: true });
  assert.deepEqual(D.e.filter(e => e.l === 'Отметки').map(e => e.s), ['135,40', '0,00']);
});
test('ARE, PCO и DXF используют одинаковые оси, в каталоге числовые X = север и Y = восток', () => {
  const raw = I.readARE('5=1\n4=491_1d63\n37=5200.2\n38=1000.75\n39=108.15\n5=2\n4=491.._1d63\n37=5200.2\n38=1004.75');
  const rawDXF = I.readDXF(dxf(block(1, 1000.75, 5200.2, 108.15, first), block(2, 1004.75, 5200.2, '', next)));
  assert.deepEqual(raw, rawDXF);
  const m = line(raw);
  assert.equal(length(m), 4);
  const xml = new TextDecoder().decode(I.catalogXlsx({ device: 'PrinCe i90' }, m.points, true));
  assert.match(xml, /r="B3" s="8"><v>5200.2000<\/v>/);
  assert.match(xml, /r="C3" s="8"><v>1000.7500<\/v>/);
  assert.match(xml, /r="D3" s="9"><v>108.15<\/v>/);
  assert.match(xml, /r="D4" s="9"\/>/);
  assert.match(xml, /PrinCe i90/);
  assert.doesNotMatch(xml, /тахеометр|NaN|undefined/);
});
test('Между выездами одного файла или разных файлов нет неявной связи', () => {
  for (const s of [0, 1]) {
    const m = line([point(1, 0, first), point(2, 10), point(1, 100, next, s), point(2, 110, next, s)]);
    assert.equal(length(m), 20);
    assert.deepEqual(m.edges.map(e => [e.a.n, e.b.n]), [[1, 2], [1001, 1002]]);
    assert.match(m.warn.join(' '), /выезде/);
  }
});
test('Явную ссылку ..N нельзя автоматически разрешать в другом выезде. Связи можно задать вручную', () => {
  const raw = [point(1, 0, first), point(2, 10), point(1, 100, '491..2_1d63'), point(3, 110, '491..1_1d63')];
  assert.equal(length(line(raw)), 20);
  const m = line(raw, { add: [['10.000,0.000', '100.000,0.000']] });
  assert.equal(length(m), 110);
  assert.equal(m.manAdd, 1);
  assert.equal(line(raw.slice(0, 1)).edges.length, 0);
});
test('Локальные ссылки ..,N и ..N используют номера текущего выезда, повторы рёбер удаляются', () => {
  const m = line([point(1, 0, first), point(2, 10), point(1, 100, first), point(2, 110), point(3, 120, '491..,1_1d63'), point(4, 125, '491..3,3_1d63')]);
  assert.equal(length(m), 55);
  assert.equal(m.duplicates, 1);
  assert.equal(m.edges.filter(e => e.a.ses !== e.b.ses).length, 0);
});
test('Повторный выезд с совпадающим началом, досъёмка, контроль исходных H всех выездов', () => {
  const m = line([point(1, 0, first), point(2, 10), point(1, 0, first), point(2, 10.04, next, 0, 134.75), point(3, 20)]);
  assert.equal(length(m), 20);
  assert.equal(m.joined, 2);
  assert.equal(m.duplicates, 1);
  assert.equal(m.sourcePairs.length, 5);
  assert.deepEqual(m.sourcePairs.map(({ source, point: p }) => [source.x, p.x]), [[0, 0], [10, 10], [0, 0], [10.04, 10], [20, 20]]);
  assert.equal(m.sourcePairs[3].source.H, 134.75);
  assert.equal(m.sourcePairs[3].point.H, 135);
  m.points[1].x = 10.05;
  assert.equal(m.sourcePairs[1].source.x, 10);
});
test('Две близкие точки одного выезда не стягиваются в одну точку другого выезда', () => {
  const m = line([point(1, 0, first), point(2, 10), point(1, 9.95, first, 1), point(2, 10.05, next, 1), point(3, 20, next, 1)]);
  assert.equal(m.joined, 0);
  assert.equal(m.edges.length, 3);
  assert.match(m.warn.join(' '), /Неоднозначная стыковка/);
});
test('Независимый ГНБ не входит в НО, собственный футляр сохраняется', () => {
  const m = line([point(1, 0, first), point(2, 3, '4028.._1d110'), point(3, 7, '4028.._1d110'), point(4, 10),
    point(5, 100, '4028_1d110'), point('6-1.30', 115, '4028.._1d110'), point(7, 130, '4028.._1d110')]);
  assert.equal(length(m), 10);
  assert.equal(m.tot['футляр 1d110'], 4);
  assert.equal(m.excludedGnb, 3);
  assert.equal(m.sourcePairs.length, 4);
});
test('Стыковка с опорой сохраняет исходный состав футляра, правку и имя в ведомости', () => {
  const raw = [point(1, 0, first), point(2, 3, '4028.._1d110'), point(3, 7, '4028.._1d110'), point(1, 7.01, '65', 1), point(2, 10, next, 1)];
  const m = line(raw);
  assert.equal(m.poles.length, 1);
  assert.equal(m.tot['футляр 1d110'], 4.01);
  m.poles[0].name = 'НО-72';
  m.relabel();
  assert.ok(m.secs.some(s => s.from === 'НО-72'));
  const cut = line(raw, { cut: [['3.000,0.000', '7.000,0.000']] });
  assert.equal(cut.manCut, 1);
  assert.equal(cut.edges.length, 2);
});
test('Пропуски X/Y и посторонние коды не создают ложную связь', () => {
  for (const other of [point(2, null), point(2, 10, '701'), point(2, 10, '?')]) {
    const m = line([point(1, 0, first), other, point(3, 20)]);
    assert.equal(m.edges.length, 0);
    assert.ok(m.warn.length);
  }
});
test('ZIP хранит бинарные файлы DXF без перекодирования', () => {
  const data = Uint8Array.of(0, 127, 128, 192, 255), name = 'Чертёж.dxf';
  const zip = I.zip([[name, data]]);
  const from = 30 + new TextEncoder().encode(name).length;
  assert.deepEqual(zip.slice(from, from + data.length), data);
});
test('Встроенный пример телефонной канализации по-прежнему строится', () => {
  const m = I.build(I.parsePoints(I.demo()).pts, null, null, I.NETS.find(n => n.id === 'tk'));
  assert.equal(m.route.length, 3);
  assert.equal(m.order.length, 4);
});
test('Досъёмка прямого участка с дополнительным пикетом не удваивает длину', () => {
  const raw = [point(1, 0, first), point(2, 10), point(1, 0, first, 1), point(2, 5, next, 1), point(3, 10, next, 1)];
  const m = line(raw);
  assert.equal(length(m), 10);
  assert.equal(m.duplicates, 1);
  assert.deepEqual(m.edges.map(e => e.len), [5, 5]);
  raw[3].y = 1;
  assert.equal(line(raw).edges.length, 3);
  raw[3].y = 0;
  raw[3].txt = '491.._2d110';
  assert.equal(line(raw).edges.length, 3);
});
test('ТК считает два отдельных футляра с разными диаметрами, рисует оба на плане и профиле', () => {
  const raw = [point(1, 0, '476_kks-2'), point(2, 0.7, '478_1d110'), point(3, 3, '4028.._1d325'), point(4, 5, '4028.._1d325'),
    point(5, 10, '478.._1d110'), point(6, 15, '4028.._1d273'), point(7, 17, '4028.._1d273'), point(8, 19.3, '478.._1d110'), point(9, 20, '476_kks-2')];
  const m = I.build(I.parsePoints(raw).pts);
  const s = m.route[0];
  assert.equal(s.cas, null);
  assert.deepEqual(s.casings.map(c => [c.D, c.L, I.rnd(c.drop, 3)]), [[325, 2, 0.208], [273, 2, 0.156]]);
  const rows = I.compare(m.order, m.route, { wells: [{}, {}], spans: [{ casing: { D: 325, L: 2.2 } }] }, 0.6);
  assert.deepEqual(s.casings.map(c => c.L), [2, 2]);
  assert.ok(rows.some(x => x.par === 'Число футляров' && x.kind === 'bad'));
  const D = new I.Dwg();
  I.drawPlan(D, m.order, m.route);
  I.drawProfile(D, m.order, m.route, 0, 0);
  assert.equal(D.e.filter(e => e.s && e.s.includes('ф-р d=') && e.s.includes('L=2,00')).length, 2);
  assert.equal(D.e.filter(e => e.s && e.s.includes('футляр D') && e.s.includes('L=2,00')).length, 2);
});
test('ТК останавливает расчёт на замкнутой или ветвящейся цепочке труб', () => {
  const raw = [point(1, 0, '476_kks-2'), point(2, 1, '478_1d110'), point(3, 8, '478.._1d110'),
    point(4, 19, '478..,2_1d110'), point(5, 20, '476_kks-2')];
  assert.throws(() => I.build(I.parsePoints(raw).pts), /Замкнутый участок/);
  raw.push(point(6, 18, '478..4_1d110'));
  assert.throws(() => I.build(I.parsePoints(raw).pts), /ветвится/);
});
test('При разном числе колодцев ИЧ ТК сохраняет имена, длины и отметки по съёмке', () => {
  const proj = { wells: I.DEMO_PROJECT.wells.slice(1), spans: I.DEMO_PROJECT.spans };
  const m = I.build(I.parsePoints(I.demo()).pts, null, proj.wells.map(w => w.name));
  const before = JSON.stringify(m);
  const rows = I.compare(m.order, m.route, proj, 0.6);
  assert.equal(m.fitBlocked, true);
  assert.equal(rows.fitBlocked, true);
  assert.equal(m.order[0].name, 'К-1');
  assert.match(m.warn.join(' '), /отключена/);
  assert.ok(rows.some(r => r.kind === 'bad'));
  assert.equal(JSON.stringify(m), before);
});
test('Частичное наложение 0–20 и 10–30 м. Три отрезка, 30 м по ведомости и все измерения', () => {
  const raw = [point(1, 0, first), point(2, 20), point(1, 10, first, 1), point(2, 30, next, 1)];
  const before = JSON.stringify(raw), m = line(raw);
  assert.equal(length(m), 30);
  assert.equal(m.secs.length, 1);
  assert.equal(m.secs[0].len, 30);
  assert.equal(m.tot['труба 1d63'], 30);
  assert.deepEqual(m.edges.map(e => [e.a.x, e.b.x]), [[0, 10], [10, 20], [20, 30]]);
  assert.equal(m.sourcePairs.length, 4);
  assert.match(m.warn.join(' '), /Наложение.*10,00 м/);
  assert.equal(JSON.stringify(raw), before);
  assert.equal(length(line(raw, { join: 0 })), 40);
  const cut = line(raw, { cut: [['20.000,0.000', '10.000,0.000']] });
  assert.equal(cut.manCut, 1);
  assert.equal(length(cut), 20);
  const old = line(raw, { cut: [['0.000,0.000', '20.000,0.000']] });
  assert.equal(old.manCut, 1);
  assert.equal(length(old), 20);
  assert.equal(old.edges[0].a.x, 10);
});
test('Разнонаправленные участки на уклоне. Сверка интерполированных H на обоих краях наложения', () => {
  const raw = [point(1, 0, first, 0, 100, 0), point(2, 12, next, 0, 102, 16),
    point(1, 18, first, 1, 103.1, 24), point(2, 6, next, 1, 101.1, 8)];
  assert.equal(length(line(raw)), 30);
  raw[2].H = 103.11;
  assert.equal(length(line(raw)), 40);
  raw[2].H = 103.1; raw[3].H = null;
  assert.equal(length(line(raw)), 40);
});
test('Параллельные участки, разные коды и неизвестный состав не объединяются', () => {
  const base = [point(1, 0, first), point(2, 20)];
  for (const [a,b,y] of [[first,next,0.001], ['491_2d63','491.._2d63',0],
    ['4028_1d63','4028.._1d63',0], ['491','491..',0], ['65','491.._1d63',0]]) {
    const m = line([...base, point(1, 10, a, 1, 135, y), point(2, 30, b, 1, 135, y)]);
    assert.equal(length(m), 40);
    assert.equal(m.duplicates, 0);
  }
  const unknown = line([point(1, 0, '491'), point(2, 20, '491..'), point(1, 10, '491', 1), point(2, 30, '491..', 1)]);
  assert.equal(length(unknown), 40);
});
test('Три выезда и вложенные участки. Ручная связь остаётся доступной', () => {
  const raw = [point(1, 0, first), point(2, 25), point(1, 5, first, 1), point(2, 15, next, 1),
    point(1, 10, first, 2), point(2, 30, next, 2), point(3, 32, first, 2)];
  const m = line(raw, { add: [['30.000,0.000', '32.000,0.000']] });
  assert.equal(length(m), 32);
  assert.equal(m.manAdd, 1);
  assert.equal(m.edges.filter(e => e.manual).length, 1);
  assert.equal(m.edges.length, 6);
});

test('Справочник. Все полевые сокращения и варианты читаются без кода МГГТ',()=>{
  for (const [key,aliases] of I.FIELD_CODES) for (const txt of [key,...aliases.split(',')]) {
    const {pts,skipped} = I.parsePoints([point(1,0,txt)]);
    assert.equal(skipped.length,0,txt);
    assert.ok(pts[0].extra,txt);
    assert.deepEqual(pts[0].unparsed,[],txt);
    assert.ok(pts[0].labels.length,txt);
  }
  for(const txt of ['1в.т.200','1 В.Т. 200 мм','1_втр_200','4028.._1в.т.200','.._1в.тр.200','1втр200..1']){
    const p=I.parsePoints([point(5,0,txt)]).pts[0];
    assert.deepEqual([p.txt,p.code,p.heightRole,p.suf],[txt,'4028','top','1d200']);
  }
  for(const txt of ['2х110','2×110','2d110','2д110','2_д110','2тр110','110х2','.._2х110']){
    assert.equal(I.parsePoints([point(5,0,txt)]).pts[0].suf,'2d110',txt);
  }
});
test('Связи по номерам только для допкодов без разрывов внутри одного выезда',()=>{
  const fields=['нач','1в.т.200','кон','низ','сущ','низ','?','верх'];
  const raw=fields.map((txt,i)=>point(i+1,i,txt)).concat(point(10,9,'ось'),point(11,10,'верх',1));
  const parsed=I.parsePoints(raw);
  assert.deepEqual(parsed.pts.filter(p=>p.autoLink).map(p=>p.n0),[2,3]);
  assert.equal(parsed.rejected[0].num,'7');
  assert.equal(I.parsePoints(raw,[{links:'explicit'}]).pts.some(p=>p.link),false);
  assert.equal(I.parsePoints(raw,[{mode:'numeric'},{mode:'numeric'}]).pts.length,0);
  const partly=['4028','.._1н.т.200','1в.т.200','4028'].map((txt,i)=>point(i+1,i,txt));
  assert.deepEqual(I.parsePoints(partly).pts.map(p=>p.link),[null,'..',null,null]);
  assert.deepEqual(I.parsePoints(partly,[{links:'number'}]).pts.map(p=>p.link),[null,'..','..',null]);
  assert.equal(I.parsePoints([point(1,0,'4028_сущ')]).pts[0].code,'799');
  assert.equal(I.parsePoints([point(1,0,'99_земля')]).pts[0].code,'799');
});
test('Сеть по соседним кодам, ручной выбор и приоритет кодов МГГТ',()=>{
  const raw=['оп','1д63','пов','оп'].map((txt,i)=>point(i+1,i,txt));
  assert.equal(length(line(raw)),3);
  assert.deepEqual(I.parsePoints(raw).pts.map(p=>p.code),['65','491','491','65']);
  const mixed=[point(1,0,'200'),point(2,1,'478'),point(3,2,'4028')];
  assert.deepEqual(I.parsePoints(mixed).pts.map(p=>p.code),['200','478','4028']);
  assert.deepEqual(I.parsePoints(mixed,[{diameters:true,mode:'no'}]).pts.map(p=>p.code),['491','478','4028']);
  const tk=[point(1,0,'ККСр-3'),point(2,1,'2н.т.110'),point(3,8,'2в.т.110'),point(4,9,'ККС-4')];
  const result=I.build(I.parsePoints(tk).pts);
  assert.deepEqual(result.order.map(w=>w.type),['ККС-3','ККС-4']);
  const span=result.route[0];
  assert.deepEqual([span.n,span.d],[2,110]);
  assert.deepEqual(span.pts.map(p=>p.top),[135.11,135]);
});
test('Числа-промеры только между явными концами ГНБ. Неоднозначные высоты отклоняются',()=>{
  const raw=['2_втр_гнб','1,25','1.45','2_vtr_gnb'].map((txt,i)=>point(i+1,i,txt));
  assert.deepEqual(I.parsePoints(raw).pts.map(p=>[p.code,p.dep]),[['4028',null],['4028',1.25],['4028',1.45],['4028',null]]);
  assert.equal(I.parsePoints(raw.slice(0,3)).rejected.length,2);
  assert.equal(I.parsePoints([point(1,0,'верх_низ')]).rejected.length,1);
  assert.equal(I.parsePoints([point(1,0,'491.._бо')]).pts[0].H,null);
});
