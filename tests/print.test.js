'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../src/ich.js');
require('../src/no.js');
require('../src/print.js');
const I = window.ICH;
function preview(pages) {
  let html = '', calls = 0;
  const buttons = {print:{},close:{}};
  window.open = () => ({
    document: { open(){}, close(){}, write(s){html+=s;}, getElementById(id){return buttons[id];} },
    focus(){}, print(){calls++;}, close(){}, requestAnimationFrame(fn){fn();}
  });
  const before = JSON.stringify(pages);
  I.printNO(pages);
  assert.equal(calls,1);
  buttons.print.onclick();
  assert.equal(calls,2);
  assert.equal(JSON.stringify(pages),before);
  return html;
}

test('Печать в М1:500 на A2, A1 и A0. Оси, геоподоснова, размеры в миллиметрах, кириллица', () => {
  for (const fmt of ['A2','A1','A0']) {
    const m = {points:[{x:1000,y:500}],edges:[]}, lay=I.sheetNO(m,{fmt}), D = new I.Dwg();
    D.line('Ситуация',1000,501,1050,501,8); D.e[0].geo = true;
    D.line(I.NO_LAYERS.cab,1000,500,1050,500,1);
    D.text(I.NO_LAYERS.pk,'№ 3 <опора> & линия',1000,502,.4);
    D.text('Текст и таблицы','Ведомость за рамкой',lay.X0,lay.Y0-30,2);
    const html = preview([{D,lay}]);
    assert.ok(html.split('</head>')[0].includes(I.APP.authorMark));
    assert.ok(!html.split('<body>')[1].includes(I.APP.authorMark));
    assert.ok(html.includes('size:'+lay.W+'mm '+lay.H+'mm;margin:0'));
    const [x,y,w,h]=html.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
    assert.deepEqual([x,y],[lay.X0,-(lay.Y0 + lay.H/2)]);
    assert.equal(50*lay.W/w,100); assert.equal(50*lay.H/h,100);
    assert.match(html,/class="geo"[^>]*><polyline points="1000.000,-501.000 1050.000,-501.000"/);
    assert.match(html,/class="route"[^>]*><polyline points="1000.000,-500.000 1050.000,-500.000"/);
    assert.match(html,/№ 3 &lt;опора&gt; &amp; линия/);
    assert.doesNotMatch(html,/Ведомость за рамкой|На проверку|<script|<image/);
  }
});

test('В печать передаются все листы, каждый со своим окном и отметкой черновика', () => {
  const a={x:1000,y:500,n:1}, b={x:1600,y:500,n:2};
  const sheets=I.sheetsNO({points:[a,b],edges:[{a,b}]});
  const pages=sheets.map(lay=>{
    const D=new I.Dwg();
    D.text('Лист_Текст','Лист '+lay.page,lay.X0+10,lay.Y0+10,1.5);
    return {D,lay,draft:true};
  });
  const html = preview(pages);
  assert.equal((html.match(/<section /g)||[]).length,2);
  assert.equal((html.match(/На проверку/g)||[]).length,2);
  assert.match(html,/break-before:page/);
  assert.match(html,/Лист 1.*Лист 2/s);
  assert.throws(()=>I.printNO([]),/Нет листов/);
  window.open = ()=>null;
  assert.throws(()=>I.printNO(pages),/заблокировал/);
});
