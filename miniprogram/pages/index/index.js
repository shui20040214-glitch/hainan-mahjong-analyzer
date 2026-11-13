const model = require('../../utils/model');
const core = require('../../utils/core');
const { startCalculation } = require('../../utils/calculation');

const clearedDetails = () => ({ selectedDraw: -1, detailLoading: false, detailError: '', continuation: null, improvementsOpen: false, improvementsLoading: false, improvementsError: '', improvements: [] });
const eventId = event => Number(event.currentTarget.dataset.id);

Page({
  data: {
    suits: model.SUITS, modes: model.MODES, meldTypes: model.MELD_TYPES,
    activeSuit: 0, inputMode: 'hand', meldType: 'chow', windNames: ['东', '南', '西', '北'],
    ...model.entryView(model.emptyState(), 'hand', 0),
    notice: '', settingsOpen: false, rulesOpen: false,
    loading: false, error: '', result: null, active: null, activeTitle: '', selectedDiscard: -1,
    ...clearedDetails(),
  },

  onLoad() {
    this._state = model.emptyState(); this._ticket = 0; this._meldSequence = 0;
    this._disposed = false; this._resume = false;
    this._analyze();
  },
  onShow() {
    if (this._resume && !this._disposed) { this._resume = false; this._analyze(); }
  },
  onHide() {
    this._stop(); this._resume = true;
    this.setData({ loading: false, ...clearedDetails() });
  },
  onUnload() { this._disposed = true; this._stop(); },

  _stop() {
    clearTimeout(this._debounce); this._debounce = null;
    this._ticket++;
    if (this._cancel) { this._cancel(); this._cancel = null; }
  },
  _run(request, done) {
    this._stop();
    const ticket = this._ticket;
    this._cancel = startCalculation(request, reply => {
      if (!this._disposed && ticket === this._ticket) done(reply);
    });
  },
  _refreshEntry() {
    this.setData(model.entryView(this._state, this.data.inputMode, this.data.activeSuit));
  },
  _changed(state, notice = '') {
    if (this._disposed) return;
    this._state = state; this._position = null; this._stop();
    this.setData({ ...model.entryView(state, this.data.inputMode, this.data.activeSuit), notice, result: null, active: null, activeTitle: '', selectedDiscard: -1, error: '', loading: true, ...clearedDetails() });
    // Avoid starting a costly calculation for every tap in a fast tile entry.
    this._debounce = setTimeout(() => this._analyze(), 120);
  },
  _analyze() {
    this._position = null;
    this.setData({ loading: true, error: '', result: null, active: null, activeTitle: '', selectedDiscard: -1, ...clearedDetails() });
    this._run({ action: 'position', hand: this._state.hand, context: this._state.context }, reply => {
      if (reply.error) { this.setData({ loading: false, error: reply.error }); return; }
      this._position = reply.result;
      this.setData({ loading: false, result: model.positionView(reply.result) });
      if (reply.result.mode === 'waiting') this._activate(reply.result.efficiency, null);
      else if (reply.result.mode === 'discard') this._activate(reply.result.options[0], reply.result.options[0].discard);
    });
  },
  _activate(value, discard) {
    this._activeHand = this._state.hand.slice();
    if (discard !== null) this._activeHand[discard]--;
    // Keep the simulated discard known; never return it to the drawable pool.
    this._known = core.knownCounts(this._state.hand, this._state.context);
    this.setData({ active: model.efficiencyView(value, this._position.unknownMelds > 0), activeTitle: discard === null ? '当前手牌的进张' : '打出 ' + core.TILE_NAMES[discard] + ' 之后', selectedDiscard: discard === null ? -1 : discard, ...clearedDetails() });
  },

  selectSuit(event) {
    const id = eventId(event);
    if (!Number.isInteger(id) || id < 0 || id > 3) return;
    this.setData({ activeSuit: id }); this._refreshEntry();
  },
  setInputMode(event) {
    const id = event.currentTarget.dataset.id;
    if (!model.MODES.some(mode => mode.id === id)) return;
    this.setData({ inputMode: id, notice: '' }); this._refreshEntry();
  },
  setMeldType(event) {
    const id = event.currentTarget.dataset.id;
    if (model.MELD_TYPES.some(type => type.id === id)) this.setData({ meldType: id, notice: '' });
  },
  addTile(event) {
    const next = model.addTile(this._state, this.data.inputMode, this.data.meldType, eventId(event), 'meld-' + (++this._meldSequence));
    if (next.error) this.setData({ notice: next.error });
    else this._changed(next.state);
  },
  removeHand(event) { this._changed(model.removeTile(this._state, 'hand', eventId(event))); },
  removeVisible(event) { this._changed(model.removeTile(this._state, 'visible', eventId(event))); },
  removeMeld(event) {
    const id = event.currentTarget.dataset.id;
    this._changed({ ...this._state, context: { ...this._state.context, melds: this._state.context.melds.filter(meld => meld.id !== id) } });
  },
  _changeWind(key, event) {
    const wind = model.WINDS[Number(event.detail.value)];
    if (wind) this._changed({ ...this._state, context: { ...this._state.context, [key]: wind } });
  },
  changeSeat(event) { this._changeWind('seatWind', event); },
  changeRound(event) { this._changeWind('roundWind', event); },
  toggleFlower(event) {
    const id = eventId(event);
    if (!Number.isInteger(id) || id < 0 || id > 7) return;
    const flowers = this._state.context.flowers;
    this._changed({ ...this._state, context: { ...this._state.context, flowers: flowers.includes(id) ? flowers.filter(value => value !== id) : flowers.concat(id) } });
  },
  toggleSettings() { this.setData({ settingsOpen: !this.data.settingsOpen }); },
  toggleRules() { this.setData({ rulesOpen: !this.data.rulesOpen }); },
  loadExample(event) {
    const kind = event.currentTarget.dataset.kind;
    const state = model.exampleState(kind);
    if (!state) return;
    this.setData({ inputMode: 'hand' });
    this._changed(state, kind === 'efficiency' ? '未成型示例：比较打九筒与其他弃牌，再点进张查看后续。' : kind === 'waiting' ? '短手牌示例：不填副露也可显示听三筒、六筒。' : '已成牌示例：优先提示成牌，不要求继续弃牌。');
  },
  reset() {
    wx.showModal({ title: '清空本局？', content: '将清除手牌、副露、可见牌和风位、花牌条件。', confirmText: '清空', confirmColor: '#123D31', success: result => {
      if (!result.confirm || this._disposed) return;
      this.setData({ inputMode: 'hand' }); this._changed(model.emptyState());
    } });
  },
  retryAnalysis() { this._analyze(); },
  selectDiscard(event) {
    if (!this._position || this._position.mode !== 'discard') return;
    const option = this._position.options.find(item => item.discard === eventId(event));
    if (!option) return;
    this._stop(); this._activate(option, option.discard);
  },
  selectDraw(event) {
    if (!this.data.active || !this._activeHand) return;
    const tile = eventId(event);
    const draw = this.data.active.draws.find(item => item.id === tile);
    if (!draw || draw.disabled) return;
    const closing = tile === this.data.selectedDraw;
    this._stop(); this.setData({ ...clearedDetails(), selectedDraw: closing ? -1 : tile, detailLoading: !closing });
    if (closing) return;
    this._run({ action: 'draw', hand: this._activeHand, context: this._state.context, known: this._known, tile }, reply => {
      this.setData({ detailLoading: false, detailError: reply.error || '', continuation: reply.error ? null : model.continuationView(reply.result, tile, this._position.unknownMelds > 0) });
    });
  },
  toggleImprovements() {
    if (!this.data.active || !this._activeHand) return;
    const open = !this.data.improvementsOpen;
    this._stop(); this.setData({ ...clearedDetails(), improvementsOpen: open, improvementsLoading: open });
    if (!open) return;
    this._run({ action: 'improvements', hand: this._activeHand, context: this._state.context, known: this._known }, reply => {
      this.setData({ improvementsLoading: false, improvementsError: reply.error || '', improvements: reply.error ? [] : model.improvementView(reply.result) });
    });
  },
});
