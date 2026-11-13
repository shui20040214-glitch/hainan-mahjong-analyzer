import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { miniRuntime, mountPage, plain, event, output } from './helpers.mjs';

const exampleEvent = kind => ({ currentTarget: { dataset: { kind } } });

test('native model keeps 34 image mappings and selected-suit palette', () => {
  const { load } = miniRuntime(); const model = load('utils/model');
  const state = model.emptyState();
  const ids = [];
  for (let suit = 0; suit < 4; suit++) {
    const view = model.entryView(state, 'hand', suit);
    assert.equal(view.palette.length, suit === 3 ? 7 : 9);
    for (const tile of view.palette) {
      ids.push(tile.id); assert.ok(fs.existsSync(path.join(output, tile.src)));
      assert.equal(tile.disabled, false);
    }
  }
  assert.equal(new Set(ids).size, 34);
});

test('input validates all known copies, meld boundaries, kongs, and hand size', () => {
  const model = miniRuntime().load('utils/model'); let state = model.emptyState();
  state = model.addTile(state, 'meld', 'kong-concealed', 31, 'kong').state;
  assert.equal(state.context.melds[0].tiles.length, 4);
  assert.ok(model.addTile(state, 'visible', 'chow', 31, '').error);
  assert.ok(model.addTile(state, 'hand', 'chow', 31, '').error);
  assert.ok(model.addTile(state, 'meld', 'chow', 8, 'bad').error);
  assert.ok(model.addTile(state, 'meld', 'chow', 27, 'bad').error);
  assert.ok(model.addTile(state, 'hand', 'chow', 100, '').error);
  const next = model.addTile(state, 'meld', 'chow', 6, 'chow').state;
  assert.deepEqual(plain(next.context.melds[1].tiles), [6, 7, 8]);
  assert.equal(state.context.melds.length, 1, 'input updates must not mutate prior snapshots');
  state = model.exampleState('efficiency');
  state.context.melds = [{ id: 'a', type: 'pong', tiles: [27, 27, 27] }, { id: 'b', type: 'pong', tiles: [28, 28, 28] }];
  assert.ok(model.addTile(state, 'hand', 'chow', 4, '').error, 'two melds cap hand at eight');
  assert.ok(model.addTile(state, 'meld', 'pong', 29, 'c').error, 'no duplicate hand/meld recording');
});

test('native view preserves recommendation and upper-count vs rough-probability distinction', () => {
  const { load } = miniRuntime(), model = load('utils/model'), core = load('utils/core');
  const state = model.exampleState('efficiency');
  const result = core.executeAnalysis({ action: 'position', ...state });
  const view = model.positionView(result);
  assert.equal(view.mode, 'discard'); assert.equal(view.unknownMelds, 2);
  assert.equal(view.options[0].discard, 17);
  assert.equal(view.options[0].outText, '≤ 33'); assert.equal(view.options[0].probabilityText, '≈ 25.8%');
  assert.equal(view.options[0].rough, true); assert.match(view.options[0].formula, /33 ÷ 128/);
  assert.equal(view.options[0].probabilityLabel, '下次进听');
});

test('native Page prioritizes win, detects waits without melds, supports removal and reset confirmation', () => {
  const mounted = mountPage(), { page } = mounted;
  page.loadExample(exampleEvent('win')); mounted.flush();
  assert.equal(page.data.result.mode, 'win'); assert.equal(page.data.active, null);
  assert.deepEqual(page.data.result.options, []); assert.ok(page.data.result.win.groups.length);
  page.loadExample(exampleEvent('waiting')); mounted.flush();
  assert.equal(page.data.result.mode, 'waiting'); assert.equal(page.data.active.isWaiting, true);
  assert.deepEqual(page.data.active.draws.map(tile => tile.id), [11, 14]);
  assert.equal(page.data.melds.length, 0);
  page.removeHand(event(24)); mounted.flush(); assert.equal(page.data.handTotal, 6);
  assert.equal(page.data.result.mode, 'invalid');
  page.reset(); mounted.modal.success({ confirm: false }); assert.equal(page.data.handTotal, 6);
  page.reset(); mounted.modal.success({ confirm: true }); mounted.flush();
  assert.equal(page.data.handTotal, 0); assert.equal(page.data.active, null);
  page.onUnload();
});

test('native continuation deducts original discard and draw, and hides all old details on new entry', () => {
  const mounted = mountPage(), { page } = mounted;
  page.loadExample(exampleEvent('efficiency')); mounted.flush();
  assert.equal(page.data.selectedDiscard, 17);
  page.selectDraw(event(9));
  assert.equal(page.data.continuation.tileName, '1筒');
  assert.equal(page.data.continuation.empty, false);
  assert.ok(page.data.continuation.options.length);
  assert.match(page.data.continuation.options[0].formula, /÷ 127 /);
  page.selectDiscard(event(2));
  assert.equal(page.data.continuation, null); assert.equal(page.data.selectedDraw, -1);
  page.toggleImprovements();
  assert.equal(page.data.improvementsOpen, true); assert.equal(page.data.improvementsLoading, false);
  page.addTile(event(0));
  assert.equal(page.data.result, null); assert.equal(page.data.active, null);
  assert.equal(page.data.improvementsOpen, false);
  mounted.flush(); assert.equal(page.data.result.mode, 'invalid');
  page.onUnload();
});

test('Page rejects stale results, coalesces rapid entry, cancels hidden/unloaded work', () => {
  const mounted = mountPage({ deferred: true }), { page, jobs } = mounted;
  const first = jobs[0];
  page.loadExample(exampleEvent('waiting'));
  page.loadExample(exampleEvent('efficiency'));
  assert.equal(jobs.length, 1, 'entry is debounced');
  mounted.flush(); assert.equal(jobs.length, 2);
  mounted.reply(first, true); assert.equal(page.data.result, null);
  mounted.reply(jobs[1]); assert.equal(page.data.result.mode, 'discard');
  page.selectDraw(event(9)); const detailJob = jobs.at(-1);
  page.selectDiscard(event(2)); mounted.reply(detailJob, true);
  assert.equal(page.data.continuation, null);
  page.onHide(); assert.equal(detailJob.cancelled, true);
  page.onShow(); const resumed = jobs.at(-1);
  page.onUnload(); assert.equal(resumed.cancelled, true);
  mounted.reply(resumed, true); assert.equal(page.data.result, null);
});

test('Page contexts update seat/round/flower and block fifth known copy without losing hand', () => {
  const mounted = mountPage(), { page } = mounted;
  page.changeSeat({ detail: { value: '1' } });
  page.changeRound({ detail: { value: '3' } });
  page.toggleFlower(event(1));
  assert.equal(page.data.seatWindIndex, 1); assert.equal(page.data.roundWindIndex, 3);
  assert.equal(page.data.flowers[1].active, true);
  for (let i = 0; i < 4; i++) page.addTile(event(0));
  page.setInputMode(event('visible')); page.addTile(event(0));
  assert.match(page.data.notice, /4 张/); assert.equal(page.data.handTotal, 4);
  assert.equal(page.data.visibleTiles.length, 0);
  mounted.flush(); page.onUnload();
});

test('view keeps structural waits with zero live outs and marks no drawable branch', () => {
  const { load } = miniRuntime(), model = load('utils/model'), core = load('utils/core');
  const state = model.exampleState('waiting');
  state.context.visible[11] = 4; state.context.visible[14] = 4;
  const result = core.executeAnalysis({ action: 'position', ...state });
  const view = model.efficiencyView(result.efficiency, true);
  assert.equal(view.isWaiting, true); assert.equal(view.dead, true);
  assert.equal(view.draws.length, 2); assert.ok(view.draws.every(tile => tile.disabled));
  assert.equal(view.probabilityText, '≈ 0.0%');
});
