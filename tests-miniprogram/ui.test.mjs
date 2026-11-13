// Source-contract checks, not a substitute for the native WXML compiler or
// WeChat DevTools/real-device visual testing.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
import * as rules from '../lib/hainan-mahjong.ts';
import * as efficiency from '../lib/mahjong-efficiency.ts';
import * as probability from '../lib/draw-probability.ts';
import { executeAnalysis } from '../lib/analysis-request.ts';

const root = new URL('../miniprogram/', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const core = { ...rules, ...efficiency, ...probability, executeAnalysis };

async function sourceModules() {
  const module = { exports: {} };
  vm.runInNewContext(await read('utils/model.js'), {
    module, exports: module.exports,
    require: name => { assert.equal(name, './core'); return core; },
  });
  const model = module.exports;
  let page;
  vm.runInNewContext(await read('pages/index/index.js'), {
    Page: value => { page = value; },
    require: name => {
      if (name === '../../utils/model') return model;
      if (name === '../../utils/core') return core;
      if (name === '../../utils/calculation') return { startCalculation() { throw new Error('No calculations during page definition'); } };
      throw new Error('Unexpected native dependency: ' + name);
    },
  });
  return { model, page };
}

test('every native template event has a corresponding Page method', async () => {
  const { page } = await sourceModules();
  const source = await read('pages/index/index.wxml');
  const handlers = [...new Set(Array.from(source.matchAll(/bind(?:tap|change)="([^"]+)"/g), match => match[1]))];
  assert.ok(handlers.length >= 18);
  for (const name of handlers) assert.equal(typeof page[name], 'function', 'Missing Page handler: ' + name);
});

test('top-level UI bindings are initialized by the Page data contract', async () => {
  const { page } = await sourceModules();
  const source = await read('pages/index/index.wxml');
  const local = new Set(['item', 'index', 'tile', 'value', 'win', 'true', 'false', 'null', 'undefined']);
  for (const match of source.matchAll(/wx:for-(?:item|index)="([^"]+)"/g)) local.add(match[1]);
  const roots = new Set();
  for (const match of source.matchAll(/{{([\s\S]*?)}}/g)) {
    const expression = match[1].replace(/'[^']*'|"[^"]*"/g, '');
    for (const token of expression.matchAll(/\b[A-Za-z_$][\w$]*\b/g)) {
      const name = token[0];
      // Ignore member names and keys in template data object literals.
      if (expression[token.index - 1] === '.' || /^\s*:/.test(expression.slice(token.index + name.length))) continue;
      if (!local.has(name)) roots.add(name);
    }
  }
  for (const name of roots) assert.ok(Object.hasOwn(page.data, name), 'Uninitialized UI binding: ' + name);
  assert.ok(roots.has('improvementsLoading'));
  assert.ok(roots.has('selectedDraw'));
  assert.ok(roots.has('seatWindIndex'));
});

test('native markup is balanced and uses only bundled UI/resources', async () => {
  const source = await read('pages/index/index.wxml');
  const stack = [];
  const allowedTags = new Set(['template', 'image', 'view', 'text', 'button', 'block', 'picker']);
  for (const match of source.matchAll(/<\/?([a-zA-Z][\w-]*)(?:[^>"']|"[^"]*"|'[^']*')*>/g)) {
    assert.ok(allowedTags.has(match[1]), 'Unexpected tag: ' + match[1]);
    if (match[0].startsWith('</')) assert.equal(stack.pop(), match[1], 'Unbalanced native markup');
    else if (!match[0].endsWith('/>')) stack.push(match[1]);
  }
  assert.deepEqual(stack, []);
  assert.doesNotMatch(source, /<(?:web-view|iframe|script)\b|https?:\/\//i);
  assert.doesNotMatch(await read('pages/index/index.wxss'), /@import|url\(|https?:\/\//i);
  const app = JSON.parse(await read('app.json'));
  for (const page of app.pages) {
    for (const extension of ['js', 'wxml', 'wxss', 'json']) assert.ok((await read(page + '.' + extension)).length);
    const config = JSON.parse(await read(page + '.json'));
    assert.equal(config.navigationBarTitleText, '琼麻牌效助手');
  }
});

test('view-model remaining-count text has one unit and UI does not append another', async () => {
  const { model } = await sourceModules();
  const state = model.exampleState('waiting');
  const position = executeAnalysis({ action: 'position', hand: state.hand, context: state.context });
  const value = model.efficiencyView(position.efficiency, true);
  for (const draw of value.draws) {
    assert.match(draw.remainingText, /^≤ \d 张$/);
    assert.equal(draw.remainingText.match(/张/g).length, 1);
  }
  const source = await read('pages/index/index.wxml');
  assert.doesNotMatch(source, /{{\s*(?:item|draw)\.remainingText\s*}}\s*张/);
});

test('win, wait, and discard templates receive complete representative view models', async () => {
  const { model } = await sourceModules();
  for (const kind of ['efficiency', 'waiting', 'win']) {
    const state = model.exampleState(kind);
    const raw = executeAnalysis({ action: 'position', hand: state.hand, context: state.context });
    const view = model.positionView(raw);
    assert.ok(['discard', 'waiting', 'win'].includes(view.mode));
    assert.equal(typeof view.message, 'string');
    assert.equal(typeof view.tiedText, 'string');
    if (kind === 'win') {
      assert.equal(view.mode, 'win');
      assert.equal(view.options.length, 0);
      assert.ok(view.win.groups.length > 0);
      for (const group of view.win.groups) {
        assert.equal(typeof group.key, 'string');
        for (const tile of group.tiles) assert.match(tile.src, /^\/assets\/tiles\/[\w]+\.png$/);
      }
    } else {
      const active = kind === 'waiting' ? model.efficiencyView(raw.efficiency, true) : view.options[0];
      for (const field of ['label', 'outText', 'probabilityText', 'probabilityLabel', 'formula']) assert.equal(typeof active[field], 'string');
      assert.ok(active.paths.every(path => typeof path.key === 'string' && typeof path.text === 'string'));
      for (const tile of active.draws) {
        assert.match(tile.src, /^\/assets\/tiles\/[\w]+\.png$/);
        for (const field of ['eligibility', 'fans', 'remainingText']) assert.equal(typeof tile[field], 'string');
      }
    }
  }
});
