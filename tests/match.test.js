'use strict';
// Запуск: node --test tests/match.test.js. Все контрольные DXF формируются в памяти.
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = { ICH_SKEL: require('../src/dxf-skeleton.json') };
for (const name of ['ich', 'geo', 'no', 'match']) require('../src/' + name + '.js');
const I = window.ICH, NO = I.NETS.find(n => n.id === 'no'), layer = 'НО_проект';
const near = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-7, a + ' ≠ ' + b);
const total = parts => parts.reduce((sum, p) => sum + p.len, 0);
const entity = (...entities) => [0, 'SECTION', 2, 'ENTITIES', ...entities.flat(), 0, 'ENDSEC', 0, 'EOF'];
const read = pairs => I.readDesign(I.readGeo(pairs.join('\r\n')), 'РД.dxf');
const project = (...entities) => read(entity(...entities));
const line = (x, y, x1, y1, H = 0, H1 = 0, l = layer) =>
  [0, 'LINE', 8, l, 10, x, 20, y, 30, H, 11, x1, 21, y1, 31, H1];
const pole = (x, y, n) => [0, 'CIRCLE', 8, layer, 10, x, 20, y, 40, 0.4,
  0, 'TEXT', 8, '0', 1, 'Оп.' + n, 10, x, 20, y + 2, 40, 1];
function survey(rows, state = {}, opt = {}) {
  const raw = rows.map(([x, y, H = null, code = '491', s = 0, num = null], i) => {
    const start = !i || (rows[i - 1][4] || 0) !== s;
    const txt = code + (start ? '' : '..') + (code === '491' ? '_1d110' : '');
    return { num: String(num ?? i + 1), txt, x, y, H, s };
  });
  const m = I.buildLine(I.parsePoints(raw).pts, NO, [], opt);
  I.numberStages(m, state, false);
  return m;
}
function example(dy) {
  const m = survey([[1000, 500, 150, '65'], [1010, 500, 149.1], [1030, 500, 149.2], [1040, 500, 150.1, '65']]);
  const y = 500 + dy;
  const rd = project([0, 'LWPOLYLINE', 8, layer, 90, 2, 70, 0, 10, 1000, 20, y, 10, 1040, 20, y],
    pole(1000, y, 105), pole(1040, y, 111));
  return { m, rd, report: I.compareNO(m, rd) };
}
test('Совпадающий проект 40 м. Распознаны ось, имена опор и границы участка', () => {
  const { m, report: r } = example(0);
  assert.deepEqual(r.axes, [layer]);
  assert.deepEqual(r.rows.map(x => x.d), [0, 0, 0, 0]);
  assert.ok(r.rows.every(x => x.dh === null));
  assert.deepEqual(m.poles.map(p => p.name), ['Оп.105', 'Оп.111']);
  assert.deepEqual(m.secs.map(s => [s.from, s.to]), [['Оп.105', 'Оп.111']]);
  for (const k of ['pending', 'excess', 'unseen', 'rest']) assert.deepEqual(r[k], []);
});
test('Сдвиг проекта на 2 м даёт четыре отклонения и 40 м вне допуска, КГС не сдвигается', () => {
  const { m, report: r } = example(2);
  assert.deepEqual(r.excess.map(x => x.d), [2, 2, 2, 2]);
  near(total(r.unseen), 40);
  near(total(r.rest), 40);
  assert.ok(m.points.every(p => p.y === 500));
  assert.ok(r.control.every(x => !x.badXY && !x.badH));
});
test('РД и КГС. Граница 60 см включительно проверяется отдельно в плане и по H', () => {
  assert.equal(I.designLimits.project, 0.60);
  for (const [dy, dh, badXY, badH] of [
    [0.6, -0.6, false, false], [-0.601, 0.6, true, false], [0.6, 0.601, false, true], [0.601, -0.601, true, true]
  ]) {
    const m = survey([[1000, 500 + dy, 150 + dh], [1010, 500 + dy, 150 + dh]]);
    const r = I.compareNO(m, project(line(1000, 500, 1010, 500, 150, 150)));
    for (const row of r.rows) {
      near(row.d, Math.abs(dy)); near(row.dh, dh);
      assert.equal(row.badXY, badXY); assert.equal(row.badH, badH);
    }
    assert.equal(r.excess.length, badXY || badH ? 2 : 0);
    near(total(r.unseen), badXY ? 10 : 0);
  }
  assert.equal(I.designDiff({ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, 0.6).badXY, true);
});
test('ИЧ и КГС. Допуск 10 см проверяется после округления по каждой точке каждого выезда', () => {
  assert.equal(I.designLimits.output, 0.10);
  const m = survey([[0, 0, 125], [10, 0, 125], [10.1, 0, 125.1, '491', 1, 1], [20, 0, 125, '491', 1, 2]]);
  assert.equal(m.points.length, 3);
  const a = I.compareNO(m, null).control;
  assert.equal(a.length, 4);
  near(a[2].d, 0.1); near(a[2].dh, 0.1);
  assert.ok(a.every(r => !r.badXY && !r.badH));
  m.points[1].x = 9.999; m.points[1].H = 124.99;
  const b = I.compareNO(m, null).control;
  assert.deepEqual(b.map(r => [r.badXY, r.badH]), [[false, false], [false, false], [true, true], [false, false]]);
  near(b[2].d, 0.101); near(b[2].dh, 0.11);
  near(b[1].p.x, 10); near(b[1].p.H, 125);
});
test('DXF LINE 3D. Высота интерполируется по проекции, у плоского проекта H неизвестна', () => {
  const m = survey([[5, 0.3, 121.5], [8, 0.1, null], [10, 0, 125, '65']]);
  const a = I.compareNO(m, project(line(0, 0, 10, 0, 120, 124)));
  near(a.rows[0].q.H, 122); near(a.rows[0].dh, -0.5);
  near(a.rows[1].q.H, 123.2);
  assert.equal(a.rows[1].dh, null);
  assert.equal(a.rows[2].dh, null); // Отметка оси кабеля не является отметкой опоры.
  const b = I.compareNO(m, project(line(0, 0, 10, 0)));
  assert.ok(b.rows.every(r => r.dh === null && !r.badH));
});
test('DXF POLYLINE с 3D VERTEX и LWPOLYLINE с общей отметкой', () => {
  const rd = project([0, 'POLYLINE', 8, layer, 70, 8, 66, 1,
    0, 'VERTEX', 10, 0, 20, 0, 30, 115, 70, 32, 0, 'VERTEX', 10, 6, 20, 0, 30, 118, 70, 32,
    0, 'VERTEX', 10, 6, 20, 4, 30, 119, 70, 32, 0, 'SEQEND'],
    [0, 'LWPOLYLINE', 8, layer, 90, 2, 38, 119, 10, 6, 20, 4, 10, 10, 20, 4]);
  assert.deepEqual(rd.segments.map(s => [s.a.H, s.b.H]), [[115, 118], [118, 119], [119, 119]]);
  const r = I.compareNO(survey([[3, 0, 116.5], [6, 0, 118], [6, 2, 118.5], [6, 4, 119], [10, 4, 119]]), rd);
  assert.ok(r.rows.every(x => x.dh === 0 && x.d === 0));
  near(total(r.rest), 3); near(total(r.unseen), 0);
});
test('Вставка блока проекта с поворотом, масштабом Z и наследуемым слоем', () => {
  const rd = read([0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 2, 'CABLE', 10, 5, 20, 7, 30, 0,
    ...line(5, 7, 25, 7, 0, 2, '0'), 0, 'ENDBLK', 0, 'ENDSEC',
    ...entity([0, 'INSERT', 2, 'CABLE', 8, layer, 10, 100, 20, 220, 30, 130, 43, 2, 50, 90])]);
  assert.deepEqual(rd.layers, [layer]);
  const r = I.compareNO(survey([[100, 220, 130], [100, 230, 132], [100, 240, 134]]), rd);
  assert.equal(r.excess.length, 0);
  for (const row of r.rows) { near(row.dh, 0); near(row.d, 0); }
});
test('Ось с разрывом 4 м. Между краями допусков остаётся 2,8 м, концы совпадают', () => {
  const m = survey([[0, 0], [20, 0]]);
  const r = I.compareNO(m, project(line(0, 0, 8, 0), line(12, 0, 20, 0)));
  assert.equal(r.excess.length, 0);
  assert.equal(r.unseen.length, 1);
  near(r.unseen[0].a.x, 8.6); near(r.unseen[0].b.x, 11.4); near(r.unseen[0].len, 2.8);
  assert.equal(r.unseen[0].pk, '1–2');
});
test('КГС с двумя участками. Непокрытый разрыв проекта не сокращается на допуск', () => {
  const m = survey([[0, 0], [8, 0], [12, 0, null, '491', 1, 1], [20, 0, null, '491', 1, 2]]);
  const r = I.compareNO(m, project(line(0, 0, 20, 0)));
  assert.equal(r.unseen.length, 0);
  assert.equal(r.rest.length, 1);
  near(r.rest[0].a.x, 8); near(r.rest[0].b.x, 12); near(r.rest[0].len, 4);
});
test('Перекрывающиеся участки и обратная оцифровка оси не дают ложных пропусков', () => {
  const m = survey([[0, 0], [10, 0], [20, 0]]);
  const r = I.compareNO(m, project(line(12, 0, 0, 0), line(8, 0, 30, 0)));
  near(total(r.unseen), 0); near(total(r.rest), 10);
  near(r.rest[0].a.x, 20); near(r.rest[0].b.x, 30);
  assert.ok(r.rows.every(x => !x.amb && !x.badXY));
});
test('Срезанный поворот выявляется внутри пролёта, даже когда концы совпадают', () => {
  const rd = project(line(0, 0, 10, 5), line(10, 5, 20, 0));
  const shortcut = I.compareNO(survey([[0, 0], [20, 0]]), rd);
  assert.deepEqual(shortcut.rows.map(r => r.d), [0, 0]);
  near(total(shortcut.unseen), 20 - 1.2 * Math.sqrt(5));
  const following = I.compareNO(survey([[0, 0], [10, 5], [20, 0]]), rd);
  near(total(following.unseen), 0); near(total(following.rest), 0);
});
test('На пересечении с разными H требуется выбор оси, служебный слой не участвует', () => {
  const m = survey([[0, 0, 120], [10, 0, 120], [20, 0, 120]]);
  const rd = project(line(0, 0, 20, 0, 120, 120), line(10, -10, 10, 10, 140, 140, 'ЭС'),
    line(10, -10, 10, 10, 130, 130, 'НО_текст'), [...line(10, -10, 10, 10, 130, 130, 'НО_лист'), 67, 1]);
  const r = I.compareNO(m, rd);
  assert.deepEqual(new Set(r.axes), new Set([layer, 'ЭС']));
  assert.equal(r.rows[1].amb, true);
  const chosen = I.compareNO(m, rd, { axes: [layer] });
  assert.ok(chosen.rows.every(row => !row.amb && row.dh === 0));
  assert.equal(chosen.rest.length, 0);
});
test('Две равновероятные опоры не присваивают номер автоматически. Явное имя сохраняется', () => {
  const m = survey([[0, 0, 120, '65'], [10, 0, 120, '65']], { poles: ['', 'Моя-12'] });
  const rd = project(line(0, 0, 10, 0), pole(-0.2, 0, 1), pole(0.2, 0, 2), pole(10, 0, 3));
  const r = I.compareNO(m, rd);
  assert.equal(r.rows[0].amb, true);
  assert.equal(m.poles[0].name, 'оп.1');
  assert.equal(m.poles[1].name, 'Моя-12');
  assert.equal(r.pending.length, 2);
});
test('Номера пикетов и имя опоры сохраняются после досъёмки с другого конца и повторного открытия', () => {
  const state = { poles: ['Б-13'] };
  const initial = [[10, 0, 120, '65'], [20, 0, 119]];
  const first = survey(initial, state);
  assert.deepEqual(first.pickets.map(p => p.pk), [1, 2]);
  const extra = [[0, 0, 119, '491', 1, 1], [10.04, 0, 120, '65', 1, 2]];
  const loaded = JSON.parse(JSON.stringify(state)), after = survey([...initial, ...extra], loaded);
  assert.deepEqual(after.pickets.map(p => [p.x, p.pk]), [[10, 1], [20, 2], [0, 3]]);
  assert.equal(after.poles[0].name, 'Б-13');
  const remaining = survey(extra, loaded);
  assert.equal(remaining.poles[0].pk, 1);
  assert.equal(remaining.poles[0].name, 'Б-13');
});
function sheet(m) {
  const lay = I.sheetNO(m), D = I.makeSheetNO(m, lay);
  D.auditPoints = m.points.map(p => ({ x: p.x, y: p.y, H: p.H }));
  return { lay, D };
}
test('Контрольный слой DXF хранит XYZ в натуре. Повреждение отметки и геометрии обнаруживается после записи', () => {
  const m = example(0).m, { lay, D } = sheet(m);
  const bytes = I.toDXF(D);
  assert.deepEqual(I.checkSheet(bytes, m, lay), []);
  const points = [];
  I.explode(I.readGeo(I.decode(bytes, true)), null, () => {}, { anchor: p => { if (p.l === 'ИЧ_Контроль_XYH') points.push(p); } });
  assert.deepEqual(points.map(p => [p.x, p.y, p.H]), m.points.map(p => [p.x, p.y, p.H]));
  D.auditPoints[1].H += 0.12;
  assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /ПК 2/);
  D.auditPoints[1].H -= 0.12;
  D.e = D.e.filter(e => e.l !== I.NO_LAYERS.cab);
  assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /вершина трассы/);
});
test('Выгрузка DXF без отметки на повороте. Контроль проверяет и план, и все измерения объединённых выездов', () => {
  const m = survey([[0, 0, 150], [5, 5, null], [10, 0, 151], [10.05, 0, 151.2, '491', 1, 1], [15, 0, 151, '491', 1, 2]]);
  const { lay, D } = sheet(m);
  const faults = I.checkSheet(I.toDXF(D), m, lay);
  assert.equal(faults.length, 1);
  assert.match(faults[0], /ПК 3/);
  assert.match(faults[0], /10 см/);
});
test('Вложенный DXF-блок с ненулевой базовой отметкой. Сначала вычитается Z базы, затем применяется масштаб', () => {
  const rd = read([0, 'SECTION', 2, 'BLOCKS',
    0, 'BLOCK', 2, 'CABLE', 10, 5, 20, 7, 30, 125,
    ...line(5, 7, 25, 7, 125, 127, '0'), 0, 'ENDBLK',
    0, 'BLOCK', 2, 'NETWORK', 10, 0, 20, 0, 30, 5,
    0, 'INSERT', 2, 'CABLE', 8, '0', 10, 0, 20, 0, 30, 5, 43, 2, 0, 'ENDBLK', 0, 'ENDSEC',
    ...entity([0, 'INSERT', 2, 'NETWORK', 8, layer, 10, 100, 20, 220, 30, 130, 43, 0.5, 50, 90])]);
  assert.deepEqual(rd.segments.map(s => [s.a.H, s.b.H]), [[130, 132]]);
});
test('В контрольных POINT ноль является отметкой, отсутствующий код Z остаётся пустым', () => {
  const m = survey([[0, 0, 0], [5, 5, 0.004], [10, 0, null]]);
  const { lay, D } = sheet(m);
  assert.deepEqual(I.checkSheet(I.toDXF(D), m, lay), []);
  const g = I.readGeo(entity([0, 'POINT', 8, 'ИЧ_Контроль_XYH', 10, 0, 20, 0],
    [0, 'POINT', 8, 'ИЧ_Контроль_XYH', 10, 5, 20, 5, 30, 0],
    [0, 'POINT', 8, layer, 10, 10, 20, 0, 30, 0]).join('\n'));
  const z = [];
  I.explode(g, null, () => {}, { anchor: p => z.push(p.H) });
  assert.deepEqual(z, [null, 0, null]);
});
test('Контроль излома по соседним вершинам различает обратный порядок, перестановку и повтор ребра', () => {
  const m = survey([[0, 0, 140], [10, 10, 139], [20, 0, 138]]);
  const { lay, D } = sheet(m), path = D.e.find(e => e.l === I.NO_LAYERS.cab);
  const [a, b, c] = path.p;
  path.p = [c, b, a];
  assert.deepEqual(I.checkSheet(I.toDXF(D), m, lay), []);
  path.p = [a, c, b];
  assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /отрезок трассы/);
  path.p = [a, b, c, b];
  assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /повторных отрезков/);
  path.p = [a, b, c];
  path.closed = true;
  assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /Лишних/);
});
test('Обрезанные листы с длинной наклонной прямой. Пропущенный отрезок обнаруживается даже без пикетов в окне', () => {
  const m = survey([[-12859.739, 35000.891, 134], [-12259.127, 35102.329, 125]]);
  const sheets = I.sheetsNO(m, { fmt: 'A2' });
  assert.ok(sheets.length > 2);
  let empty = 0;
  for (const lay of sheets) {
    const D = I.makeSheetNO(m, lay), [x0, y0, x1, y1] = lay.win;
    D.auditPoints = m.points.filter(p => p.x >= x0 && p.y >= y0 && p.x <= x1 && p.y <= y1);
    assert.deepEqual(I.checkSheet(I.toDXF(D), m, lay), []);
    if (!D.auditPoints.length) {
      empty++;
      D.e = D.e.filter(e => e.l !== I.NO_LAYERS.cab);
      assert.match(I.checkSheet(I.toDXF(D), m, lay).join(' '), /отрезок трассы/);
    }
  }
  assert.ok(empty > 0);
});
test('Проектные атрибуты _block2. Код 65.., номер опоры и H с запятой доступны после сохранения проекта', () => {
  const block = [0, 'INSERT', 2, '_block2', 8, layer, 10, 0, 20, 0, 30, 0, 66, 1,
    0, 'ATTRIB', 2, 'TXT', 1, '65..', 0, 'ATTRIB', 2, '№', 1, 'Б-28',
    0, 'ATTRIB', 2, 'H', 1, '149,15', 0, 'SEQEND'];
  const rd = JSON.parse(JSON.stringify(project(line(0, 0, 20, 0, 141, 141), block)));
  const m = survey([[0, 0, 149.84, '65'], [20, 0, 141]]);
  const r = I.compareNO(m, rd);
  assert.equal(m.poles[0].name, 'Б-28');
  assert.equal(r.excess.length, 1);
  near(r.excess[0].dh, 0.69);
  assert.equal(r.excess[0].badH, true);
  assert.equal(r.excess[0].badXY, false);
});
test('Замороженные и выключенные слои исключаются. При отсутствии оси проверка выдачи ИЧ действует', () => {
  const rd = read([0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER',
    0, 'LAYER', 2, 'НО_вне', 62, -7, 70, 0, 0, 'LAYER', 2, 'НО_зам', 62, 7, 70, 1, 0, 'ENDTAB', 0, 'ENDSEC',
    ...entity(line(0, 0, 15, 0, 141, 141, 'НО_вне'), line(0, 0, 15, 0, 141, 141, 'НО_зам'))]);
  assert.equal(rd.segments.length, 0);
  const m = survey([[0, 0, 140], [15, 0, 140]]);
  m.points[0].H += 0.11;
  const r = I.compareNO(m, rd);
  assert.deepEqual(r.axes, []);
  assert.ok(r.flags.length > 0);
  assert.equal(r.control[0].badH, true);
  assert.ok(r.rows.every(row => !row.q));
});
test('Суммарный остаток исключает повторяющиеся фрагменты проекта, включая обратную оцифровку', () => {
  const rd = project(line(0, 0, 12, 0), line(20, 0, 8, 0));
  const r = I.compareNO(survey([[0, 0], [5, 0]]), rd);
  near(I.uniqueLength(r.segs), 20);
  near(I.uniqueLength(r.rest), 15);
});
test('Поперечное пересечение в середине пролёта не отменяет совпадение продольной оси', () => {
  const rd = project(line(0, 0, 20, 0, 120, 120), line(10, 10, 10, -10, 150, 150));
  const r = I.compareNO(survey([[0, 0, 120], [20, 0, 120]]), rd);
  assert.deepEqual(r.unseen, []);
  near(I.uniqueLength(r.rest), 20);
  assert.ok(r.rest.every(s => s.a.x === 10 && s.b.x === 10));
});
