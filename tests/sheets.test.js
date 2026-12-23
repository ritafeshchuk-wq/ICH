'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = { ICH_SKEL: require('../src/dxf-skeleton.json') };
require('../src/ich.js');
require('../src/geo.js');
require('../src/no.js');
const I = window.ICH, net = I.NETS.find(n => n.id === 'no'), layers = I.NO_LAYERS;
const model = (pairs, reverse = false) => {
  const pts = pairs.map(([x, y, code = '491', suf = '2d110', H = null], i) =>
    ({ n: i + 1, code, suf, H, x, y, link: i ? '..' : '' }));
  const m = I.buildLine(pts, net, [], {});
  I.numberPickets(m, reverse);
  return m;
};
const lines = D => D.e.filter(e => e.t === 'T').map(e => e.s).join('\n');
function geo(lines) {
  const T = new I.Dwg();
  lines.forEach(p => T.line('Подоснова', ...p, 8));
  return { G: I.readGeo(I.decode(I.toDXF(T), true)) };
}

test('НО/ЭС, трасса 600 м. Два листа A0 с общей нумерацией и координатами', () => {
  const m = model(Array.from({length: 11}, (_, i) => [12000 + i * 60, 35500]));
  const sheets = I.sheetsNO(m), before = JSON.stringify(m);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].core[2], sheets[1].core[0]);
  assert.equal(sheets[0].win[2] - sheets[1].win[0], 24);
  const base = geo([[11500,35505,13200,35505],[11500,35490,13200,35490],
    [11950,35000,11950,36000],[12650,35000,12650,36000]]);
  const pk = new Set(), dims = new Set();
  for (const lay of sheets) {
    const D = I.makeSheetNO(m, lay, { kind:'кабеля наружного электроснабжения', object:'Тест', ncab:2, sheet:7, sheets:11 }, base);
    assert.ok(D.geoN > 0 && D.situation);
    assert.match(lines(D), /Исполнительный чертёж кабеля наружного электроснабжения/);
    assert.match(lines(D), /Весь объект +Lтр = 600\.00 м/);
    assert.match(lines(D), /Листов 2/);
    assert.ok(lines(D).includes('См. лист ' + (3 - lay.page)));
    assert.ok(D.box.plan && D.box.table && D.box.sheet && D.box.all);
    for (const e of D.e) {
      if (e.l === layers.pk && e.t === 'T') pk.add(+e.s);
      if (e.l === layers.len && e.t === 'T') dims.add(e.x);
      if (e.l !== layers.cab && !e.geo) continue;
      for (const [x, y] of e.p) {
        assert.ok(x >= lay.win[0] && x <= lay.win[2] && y >= lay.win[1] && y <= lay.win[3]);
        if (e.l === layers.cab) assert.equal(y, 35500);
      }
    }
    const raw = I.decode(I.toDXF(D), true);
    assert.ok(raw.includes('Листов 2'));
    assert.doesNotMatch(raw, /NaN|Infinity|undefined/);
  }
  assert.deepEqual([...pk].sort((a,b) => a-b), m.points.map(p=>p.pk));
  assert.equal(dims.size, 10);
  assert.equal(JSON.stringify(m), before);
});

test('Длинный пролёт проходит через листы без промежуточных вершин. Направление задаёт первый пикет', () => {
  const m = model([[0,0],[600,0]], true), sheets = I.sheetsNO(m,{fmt:'A2'});
  assert.equal(sheets.length, 4);
  assert.ok(sheets[0].win[2] > 600);
  for (const lay of sheets) {
    const D = I.makeSheetNO(m, lay);
    assert.ok(D.e.some(e => e.l === layers.cab));
    assert.ok(!D.situation);
    assert.match(lines(D), /Схема трассы/);
  }
});

test('Без H, прибора и размеров нет нулевых отметок, типового разреза и выдуманных характеристик', () => {
  const m = model([[0,0],[60,0]]), lay = I.sheetNO(m);
  const D = I.makeSheetNO(m,lay,{marks:true});
  assert.ok(!D.e.some(e => e.l === layers.otm || e.l === layers.sec));
  assert.doesNotMatch(lines(D), /ПНД|тахеометр|Nikon|0,7 м|63мм|Песок|проезжей|1 шт\./);
  assert.match(D.warnings.join(' '), /Разрез траншеи не построен/);
  assert.match(D.warnings.join(' '), /Нет высотной отметки/);
  const ok = I.makeSheetNO(m,lay,{depth:'0,8',trenchW:'0.3',pipe:'Труба ПЭ 100 SDR 13,6 d63', device:'PrinCe i90'});
  assert.match(lines(ok), /Труба 2×d110 мм/);
  assert.match(lines(ok), /PrinCe i90/);
  assert.doesNotMatch(lines(ok), /d63|тахеометр/);
  assert.match(ok.warnings.join(' '), /не совпадает/);
  assert.equal(ok.e.filter(e => e.l === layers.sec && e.t === 'C').length, 2);
});

test('Несоединённые точки доступны для ручной правки без фиктивной длины', () => {
  const m = model([[10,10]]);
  const D = I.makeSheetNO(m, I.sheetNO(m), {depth:1, trenchW:0.4});
  assert.equal(m.edges.length, 0);
  assert.ok(!D.e.some(e => e.l === layers.sec || e.l === layers.cab));
  assert.doesNotMatch(lines(D), /Lтр =/);
  assert.ok(D.box.plan);
});

test('На поле и штамп не переходят надписи и окружности за рамкой плана', () => {
  const D = new I.Dwg();
  D.line('Сеть',-5,5,11,5); D.circle('Опора',9.8,5,1);
  D.text('Опора','Вне окна',9,4,1,0,0); D.text('Опора','Внутри',5,4,1,90,1);
  const clipped = I.clipPrims(D.e,[0,0,10,10]);
  assert.equal(clipped.length, 2);
  assert.deepEqual(clipped[0].p,[[0,5],[10,5]]);
  assert.equal(clipped[1].s,'Внутри');
});
