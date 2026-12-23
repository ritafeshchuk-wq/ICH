'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = { ICH_SKEL: require('../src/dxf-skeleton.json') };
require('../src/ich.js');
require('../src/gnb.js');
const I = window.ICH;
const source = () => [
  { code: '4028', n:1, x:0, y:0, H:99 },
  { code: '4028', n:2, x:120, y:0, H:100, dep:1.05, link:'..' },
  { code: '4028', n:3, x:240, y:0, H:99, link:'..' }
];
function dwg(m, g) {
  const D = new I.Dwg();
  I.drawGnb(D,m,g,{});
  return D;
}
// I.zip сохраняет части XLSX без сжатия. Извлекаем именно содержимое листов из выгрузки.
function worksheets(xlsx) {
  const b = Buffer.from(xlsx), xml = [];
  for (let k = 0; b.readUInt32LE(k) === 0x04034b50;) {
    assert.equal(b.readUInt16LE(k + 8), 0);
    const bytes = b.readUInt32LE(k+18), nameEnd = k + 30 + b.readUInt16LE(k+26);
    const name = b.toString('utf8', k + 30, nameEnd), start = nameEnd + b.readUInt16LE(k+28);
    if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) xml.push(b.toString('utf8', start, start + bytes));
    k = start + bytes;
  }
  return xml;
}
function numbers(xml) {
  return [...xml.matchAll(/<c r="[ADG]\d+" s="3"><v>(\d+)<\/v>/g)].map(m => +m[1]).sort((a,b) => a-b);
}

test('ГНБ 240 м. В Excel попадают все 78 расчётных штанг, без пустых номеров', () => {
  const g = {...I.GNB_DEFAULT}, m = I.buildGnb(source(),g);
  const rods = I.drillRods(m,g);
  assert.equal(rods.length,78);
  const xml = worksheets(I.protocolXlsx(m,g,rods));
  assert.equal(xml.length,2);
  assert.deepEqual(xml.flatMap(numbers),rods.map(x => x.k));
  assert.deepEqual(numbers(xml[1]),[73,74,75,76,77,78]);
  assert.match(xml[1],/Лист 2 из 2/);
  assert.match(xml[1],/шаблона ГНБ не подтверждены/);
  assert.match(xml[1],/Есть расчётные отметки/);
});

test('ГНБ, границы страниц 0, 1, 72, 73, 144, 145. В конце третьего листа уклон и глубина целы', () => {
  const g = {...I.GNB_DEFAULT,confirmed:true}, m = I.buildGnb(source(),g);
  for (const n of [0,1,72,73,144,145]) {
    const rods = Array.from({length:n}, (_,i) => ({k:i+1,slope:'+' + i,depth:200+i}));
    const xml = worksheets(I.protocolXlsx(m,g,rods));
    assert.equal(xml.length,Math.max(1,Math.ceil(n/72)));
    assert.deepEqual(xml.flatMap(numbers),rods.map(x=>x.k));
    if (n === 145) {
      assert.match(xml[2],/>\+144<\/t>/);
      assert.match(xml[2],/<v>344<\/v>/);
    }
  }
});

test('ГНБ, расчётная отметка и глубина помечены в DXF, измеренная земля без звёздочки', () => {
  const g = {...I.GNB_DEFAULT}, m = I.buildGnb(source(),g);
  assert.deepEqual(m.pts.map(p=>p.gmark),['*','','*']);
  assert.ok(m.warn.some(t => /Расчётная земля/.test(t)));
  assert.ok(m.warn.some(t => /шаблона/.test(t)));
  const D = dwg(m,g);
  const labels = layer => D.e.filter(e => e.t === 'T' && e.l === layer).map(e => e.s);
  assert.ok(labels('ГНБ_земля').includes('99.70*'));
  assert.ok(labels('ГНБ_таблица').includes('99.70*'));
  assert.ok(labels('ГНБ_таблица').includes('0.70*'));
  assert.ok(labels('ГНБ_таблица').includes('100.00'));
  const dxf = I.decode(I.toDXF(D),true);
  assert.match(dxf,/расчётная отметка земли/);
  assert.match(dxf,/Без знака — отметка земли измерена в точке/);
  assert.doesNotMatch(dxf,/Фактические отметки земли/);
  assert.match(dxf,/Параметры шаблона ГНБ не подтверждены/);
});

test('ГНБ, ввод вручную и перенос с соседней точки отмечены отдельно. Пустая высота не превращается в ноль', () => {
  const g = {...I.GNB_DEFAULT,confirmed:true,groundA:'99,88'};
  const P = source().concat([{code:'701',x:240.1,y:0,n:4,H:null},{code:'701',x:241,y:0,n:5,H:100.1}]);
  const m = I.buildGnb(P,g);
  assert.deepEqual(m.pts.map(p=>p.gmark),['В','','С']);
  assert.equal(m.templatePending,false);
  const dxf = I.decode(I.toDXF(dwg(m,g)),true);
  assert.match(dxf,/99\.88В/);
  assert.match(dxf,/100\.10С/);
  assert.doesNotMatch(dxf,/шаблона ГНБ не подтверждены/);
  P[1].H = null;
  assert.throws(() => I.buildGnb(P,g), /нет отметки H у точек 2/);
});
