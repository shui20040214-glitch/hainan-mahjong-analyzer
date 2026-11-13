// Presentation/input adapter only. The calculation rules are built from /lib.
const core = require('./core');

const WINDS = ['east', 'south', 'west', 'north'];
const SUITS = ['万', '筒', '条', '字'].map((label, id) => ({ id, label }));
const MODES = [{ id: 'hand', label: '手牌' }, { id: 'meld', label: '副露' }, { id: 'visible', label: '可见牌' }];
const MELD_TYPES = ['chow', 'pong', 'kong-open', 'kong-concealed'].map(id => ({ id, label: core.meldLabel(id) }));
const ASSETS = ['Man', 'Pin', 'Sou'].flatMap(suit => Array.from({ length: 9 }, (_, i) => suit + (i + 1)))
  .concat(['Ton', 'Nan', 'Shaa', 'Pei', 'Chun', 'Hatsu', 'Haku']);
const EXAMPLES = {
  efficiency: [1, 1, 2, 10, 11, 11, 12, 17],
  waiting: [0, 1, 2, 12, 13, 24, 24],
  win: [0, 1, 2, 9, 10, 11, 22, 22],
};
const counts = () => Array(34).fill(0);
const total = hand => hand.reduce((sum, n) => sum + n, 0);
const validTile = tile => Number.isInteger(tile) && tile >= 0 && tile < 34;
const tileView = (id, key = String(id)) => ({ id, key, name: core.TILE_NAMES[id], src: '/assets/tiles/' + ASSETS[id] + '.png' });
const eligibility = value => value === true ? '可接炮' : value === null ? '接炮待确认' : '仅自摸';

function emptyState() {
  return { hand: counts(), context: { seatWind: 'east', roundWind: 'east', flowers: [], melds: [], visible: counts() } };
}

function exampleState(kind) {
  if (!EXAMPLES[kind]) return null;
  const state = emptyState();
  EXAMPLES[kind].forEach(tile => state.hand[tile]++);
  return state;
}

function entryView(state, mode, suit) {
  const { hand, context } = state;
  const known = core.knownCounts(hand, context);
  const start = suit * 9;
  return {
    handTotal: total(hand),
    handTiles: hand.flatMap((n, id) => Array.from({ length: n }, (_, i) => tileView(id, id + '-' + i))),
    palette: Array.from({ length: suit === 3 ? 7 : 9 }, (_, i) => {
      const id = start + i;
      return { ...tileView(id), count: mode === 'hand' ? hand[id] : mode === 'visible' ? context.visible[id] : 0, disabled: known[id] >= 4 };
    }),
    visibleTiles: context.visible.flatMap((count, id) => count ? [{ ...tileView(id), count }] : []),
    melds: context.melds.map(meld => ({ id: meld.id, label: core.meldLabel(meld.type), tiles: meld.tiles.map((id, i) => tileView(id, meld.id + '-' + i)) })),
    seatWindIndex: WINDS.indexOf(context.seatWind),
    roundWindIndex: WINDS.indexOf(context.roundWind),
    flowers: core.FLOWER_NAMES.map((name, id) => ({ id, name, active: context.flowers.includes(id) })),
  };
}

function addTile(state, mode, type, tile, meldId) {
  if (!validTile(tile)) return { error: '请选择一张有效的麻将牌。' };
  const { hand, context } = state;
  const known = core.knownCounts(hand, context);
  if (mode === 'hand' || mode === 'visible') {
    if (mode === 'hand' && total(hand) >= 14 - context.melds.length * 3) return { error: '手牌数量已达上限；副露里的牌不要重复录入手牌。' };
    if (known[tile] >= 4) return { error: core.TILE_NAMES[tile] + '已记录满 4 张。' };
    const next = (mode === 'hand' ? hand : context.visible).slice();
    next[tile]++;
    return { state: mode === 'hand' ? { hand: next, context } : { hand, context: { ...context, visible: next } } };
  }
  if (mode !== 'meld' || !MELD_TYPES.some(item => item.id === type)) return { error: '请选择录入方式。' };
  if (context.melds.length >= 4) return { error: '最多记录 4 组副露。' };
  if (total(hand) > 14 - (context.melds.length + 1) * 3) return { error: '请先从手牌撤下已吃、碰、杠的牌，避免重复录入。' };
  if (type === 'chow' && (tile >= 27 || tile % 9 > 6)) return { error: '吃牌请点顺子的第一张；只能从同花色的一至七开始。' };
  const tiles = type === 'chow' ? [tile, tile + 1, tile + 2] : Array(type === 'pong' ? 3 : 4).fill(tile);
  const needed = counts();
  tiles.forEach(id => needed[id]++);
  if (needed.some((n, id) => n + known[id] > 4)) return { error: '这组副露与已记录牌合计超过 4 张。' };
  return { state: { hand, context: { ...context, melds: context.melds.concat({ id: meldId, type, tiles }) } } };
}

function removeTile(state, mode, tile) {
  if (!validTile(tile) || !['hand', 'visible'].includes(mode)) return state;
  const target = (mode === 'hand' ? state.hand : state.context.visible).slice();
  if (!target[tile]) return state;
  target[tile]--;
  return mode === 'hand' ? { ...state, hand: target } : { ...state, context: { ...state.context, visible: target } };
}

function winView(win) {
  return {
    shape: win.shape,
    eligibility: eligibility(win.discardWin),
    fans: win.fans.length ? win.fans.join('、') : win.discardWin === null ? '副露信息不足，有番情况待确认。' : '当前已知条件无番，不能接炮。',
    groups: (win.groups || []).map((group, index) => ({ key: String(index), label: group.label, tiles: group.tiles.map((id, i) => tileView(id, index + '-' + i)) })),
  };
}

function efficiencyView(value, upper) {
  const paths = [{ key: 'standard', text: '普通牌：' + core.shantenLabel(value.shanten.standard) }];
  if (value.shanten.sevenPairs !== null) paths.push({ key: 'sevenPairs', text: '七对：' + core.shantenLabel(value.shanten.sevenPairs) });
  if (value.shanten.orphans !== null) paths.push({ key: 'orphans', text: '十三幺：' + core.shantenLabel(value.shanten.orphans) });
  const isWaiting = value.shanten.minimum === 0;
  const draws = (isWaiting ? value.waits : value.draws).map(draw => ({
    ...tileView(draw.tile), remaining: draw.remaining, remainingText: (upper ? '≤ ' : '') + draw.remaining + ' 张',
    eligibility: isWaiting ? eligibility(draw.discardWin) : '',
    fans: isWaiting ? draw.fans.join('、') || (draw.discardWin === null ? '缺少副露信息' : '无已确认的番') : '',
    disabled: draw.remaining === 0,
  }));
  return {
    label: core.shantenLabel(value.shanten.minimum), outText: (upper ? '≤ ' : '') + value.outs,
    kinds: value.liveKinds, probabilityText: core.formatProbability(value.probability),
    probabilityLabel: core.probabilityLabel(value.shanten.minimum), rough: value.probability.rough,
    formula: value.probability.percent === null ? '未记录牌总数不足，暂不能估算。' : value.outs + ' ÷ ' + value.probability.unseen + ' ' + core.formatProbability(value.probability),
    paths, draws, isWaiting, dead: value.outs === 0,
  };
}

function optionView(option, upper) {
  return { ...efficiencyView(option, upper), discard: option.discard, discardTile: tileView(option.discard) };
}

function positionView(result) {
  const upper = result.unknownMelds > 0;
  const view = { mode: result.mode, unknownMelds: result.unknownMelds, title: '', message: '', win: null, options: [], tiedText: '' };
  if (result.mode === 'invalid') {
    view.title = '选好手牌，即时看牌效'; view.message = result.error || '请检查录入牌数。';
  } else if (result.mode === 'win') {
    view.title = '已成胡牌牌型'; view.win = winView(result.win);
  } else if (result.mode === 'waiting') {
    const value = result.efficiency;
    view.title = core.shantenLabel(value.shanten.minimum);
    view.message = value.shanten.minimum === 0 ? '下方为结构听牌；接炮资格分别标注。' : '最少还需 ' + value.shanten.minimum + ' 次有效进牌并合理弃牌才能听牌，不是保证摸牌轮数。';
  } else {
    const best = result.options[0];
    const tied = result.options.filter(o => o.shanten.minimum === best.shanten.minimum && o.outs === best.outs && o.discardOuts === best.discardOuts && o.liveKinds === best.liveKinds);
    view.title = best.outs === 0 ? '最接近成牌的进张已见尽' : tied.length > 1 ? '有并列优先的弃牌方案' : '建议优先打出 ' + core.TILE_NAMES[best.discard];
    view.message = '先比较向听数，再比较有效进张；仅评估进攻牌效，不判断放炮风险。';
    if (tied.length > 1) view.tiedText = '并列：' + tied.map(o => core.TILE_NAMES[o.discard]).join('、');
    view.options = result.options.map(o => optionView(o, upper));
  }
  return view;
}

function continuationView(result, tile, upper) {
  return {
    tileName: core.TILE_NAMES[tile], empty: result === null,
    win: result && result.win ? winView(result.win) : null,
    options: result ? result.options.map(o => optionView(o, upper)) : [],
  };
}

function improvementView(items) {
  return items.map(item => ({ ...item, draw: tileView(item.tile), discard: tileView(item.discard) }));
}

module.exports = { WINDS, SUITS, MODES, MELD_TYPES, emptyState, exampleState, entryView, addTile, removeTile, positionView, efficiencyView, continuationView, improvementView };
