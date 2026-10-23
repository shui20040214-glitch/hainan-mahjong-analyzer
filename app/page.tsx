"use client";

import { useMemo, useState } from "react";
import {
  FLOWER_NAMES, TILE_NAMES, knownCounts, meldLabel, windName,
  type HainanContext, type Meld, type MeldType, type Wind,
} from "../lib/hainan-mahjong";
import { Tile } from "./tile";
import AnalysisPanel from "./analysis-panel";

const groups = [
  { label: "万", ids: Array.from({ length: 9 }, (_, i) => i) },
  { label: "筒", ids: Array.from({ length: 9 }, (_, i) => i + 9) },
  { label: "条", ids: Array.from({ length: 9 }, (_, i) => i + 18) },
  { label: "字", ids: Array.from({ length: 7 }, (_, i) => i + 27) },
];
const winds: Wind[] = ["east", "south", "west", "north"];
const meldTypes: MeldType[] = ["chow", "pong", "kong-open", "kong-concealed"];
const emptyCounts = () => Array(34).fill(0) as number[];

export default function Home() {
  const [hand, setHand] = useState(emptyCounts);
  const [visible, setVisible] = useState(emptyCounts);
  const [melds, setMelds] = useState<Meld[]>([]);
  const [seatWind, setSeatWind] = useState<Wind>("east");
  const [roundWind, setRoundWind] = useState<Wind>("east");
  const [flowers, setFlowers] = useState<number[]>([]);
  const [inputMode, setInputMode] = useState<"hand" | "visible" | "meld">("hand");
  const [meldType, setMeldType] = useState<MeldType>("chow");
  const [notice, setNotice] = useState("");
  const [activeSuit, setActiveSuit] = useState("万");
  const [confirmReset, setConfirmReset] = useState(false);

  const context: HainanContext = useMemo(() => ({ seatWind, roundWind, flowers, melds, visible }), [seatWind, roundWind, flowers, melds, visible]);
  const handTotal = hand.reduce((sum, count) => sum + count, 0);
  const maxHand = 14 - melds.length * 3;
  const known = useMemo(() => knownCounts(hand, context), [hand, context]);

  function addTile(tile: number) {
    setNotice("");
    if (inputMode !== "meld") {
      if (inputMode === "hand" && handTotal >= maxHand) return setNotice(`已录 ${melds.length} 组副露，手牌最多 ${maxHand} 张。`);
      if (known[tile] >= 4) return setNotice(`${TILE_NAMES[tile]} 已记录满 4 张。`);
      (inputMode === "hand" ? setHand : setVisible)((current) => current.map((count, id) => id === tile ? count + 1 : count));
      return;
    }
    if (melds.length >= 4) return setNotice("最多只能记录 4 组副露。");
    if (handTotal > 14 - (melds.length + 1) * 3) return setNotice("手牌与副露不能重复录入；请先从手牌撤下已吃、碰、杠的牌。");
    if (meldType === "chow" && (tile >= 27 || tile % 9 > 6)) return setNotice("吃牌请点击顺子的第一张，例如三万代表三、四、五万。");
    const tiles: number[] = meldType === "chow" ? [tile, tile + 1, tile + 2] : Array(meldType.startsWith("kong") ? 4 : 3).fill(tile);
    const needed = tiles.reduce<Record<number, number>>((map, id) => ({ ...map, [id]: (map[id] ?? 0) + 1 }), {});
    if (Object.entries(needed).some(([id, amount]) => known[Number(id)] + amount > 4)) return setNotice("这组副露与已记录牌合计超过 4 张。");
    setMelds((current) => [...current, { id: `${Date.now()}-${tile}`, type: meldType, tiles }]);
  }

  function reset() {
    setHand(emptyCounts()); setVisible(emptyCounts()); setMelds([]); setFlowers([]);
    setSeatWind("east"); setRoundWind("east"); setInputMode("hand"); setNotice("");
    setConfirmReset(false);
  }
  async function shareWebsite() {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      if (navigator.share) await navigator.share({ title: "海南麻将听牌分析器", url });
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNotice("网站链接已复制，可以发给朋友打开使用。");
      } else setNotice(`请复制网站地址分享：${url}`);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setNotice(`可复制网站地址分享：${url}`);
    }
  }
  function loadExample(kind: "efficiency" | "waiting" | "win") {
    const example = emptyCounts();
    const examples = { efficiency: [1,1,2,10,11,11,12,17], waiting: [0,1,2,12,13,24,24], win: [0,1,2,9,10,11,22,22] };
    examples[kind].forEach((tile) => example[tile]++);
    setHand(example); setVisible(emptyCounts()); setMelds([]); setFlowers([]); setSeatWind("east"); setRoundWind("east"); setInputMode("hand");
    setConfirmReset(false);
    setNotice({ efficiency: "8 张牌效示例：比较所有弃牌，点有效进张查看后续打法。", waiting: "7 张听牌示例：无需录入副露，直接听三筒、六筒。", win: "8 张成牌示例：成牌结果优先，不再默认提醒弃牌。" }[kind]);
  }

  return <main className="app-shell">
    <a className="skip-link" href="#tile-entry">跳到选牌</a>
    <header className="masthead">
      <div className="brand-seal" aria-hidden="true">琼</div><div className="brand-copy"><p>HAINAN MAHJONG ANALYZER</p><h1>海南麻将听牌分析器</h1><span className="tagline">选好手牌，听什么一眼就知道。</span></div>
      <div className="header-actions"><details className="example-menu"><summary>试试示例</summary><div><button type="button" onClick={() => loadExample("efficiency")}>未成型牌效</button><button type="button" onClick={() => loadExample("waiting")}>听牌示例</button><button type="button" onClick={() => loadExample("win")}>成牌示例</button></div></details><button type="button" onClick={shareWebsite}>分享网站</button><button type="button" onClick={() => { if (handTotal || melds.length || visible.some(Boolean) || flowers.length || seatWind !== "east" || roundWind !== "east") setConfirmReset(true); else reset(); }}>清空本局</button></div>
    </header>
    <div className="quick-guide"><span>① 点牌录入</span><span>② 自动分析</span><span>③ 查看进张</span><small>副露选填 · 本机计算</small></div>
    {confirmReset && <div className="reset-confirmation" role="group" aria-label="确认清空本局"><p>清空当前手牌、副露和牌局条件？</p><div><button type="button" onClick={() => setConfirmReset(false)}>保留本局</button><button type="button" onClick={reset}>确认清空</button></div></div>}

    <section className="entry-panel" id="tile-entry" aria-labelledby="entry-title" tabIndex={-1}>
      <div className="entry-head"><div className="panel-title"><span>01</span><div><h2 id="entry-title">选择你的手牌</h2><p>副露可以不填 · 点牌加入，点手牌撤回</p></div></div>
        <div className="mode-tabs" role="group" aria-label="录入目标">
          <button type="button" aria-pressed={inputMode === "hand"} className={inputMode === "hand" ? "active" : ""} onClick={() => setInputMode("hand")}>手牌 <b>{handTotal} 张</b></button>
          <button type="button" aria-pressed={inputMode === "meld"} className={inputMode === "meld" ? "active" : ""} onClick={() => setInputMode("meld")}>副露 <b>选填</b></button>
          <button type="button" aria-pressed={inputMode === "visible"} className={inputMode === "visible" ? "active" : ""} onClick={() => setInputMode("visible")}>可见牌 <b>选填</b></button>
        </div>
      </div>
      {inputMode === "meld" && <div className="meld-types">{meldTypes.map((type) => <button type="button" aria-pressed={meldType === type} className={meldType === type ? "active" : ""} onClick={() => setMeldType(type)} key={type}>{meldLabel(type)}</button>)}<span>{meldType === "chow" ? "点顺子的第一张" : `点要${meldLabel(meldType)}的牌`}；不用填满也可分析</span></div>}
      {inputMode === "visible" && <p className="input-hint">录入牌河和他人已亮出的牌；不要重复计入自己的手牌、副露，或已被吃碰拿走的牌。</p>}
      <div className="suit-picker" role="group" aria-label="选择牌的花色">{groups.map(group => <button type="button" aria-pressed={activeSuit === group.label} className={activeSuit === group.label ? "active" : ""} onClick={() => setActiveSuit(group.label)} key={group.label}>{group.label}<small>{group.label === "字" ? "东南西北中发白" : "一至九"}</small></button>)}</div>
      <div className="tile-picker">{groups.map((group) => <div className={`tile-group ${activeSuit === group.label ? "selected-suit" : ""}`} key={group.label}><span className="group-label">{group.label}</span><div>{group.ids.map((tile) => <Tile id={tile} count={inputMode === "hand" ? hand[tile] : inputMode === "visible" ? visible[tile] : undefined} muted={known[tile] >= 4} onClick={() => addTile(tile)} key={tile} />)}</div></div>)}</div>
      <p className="entry-help">1、4、7、10、13 张：看向听与进张 <span>／</span> 2、5、8、11、14 张：先判胡，再比较弃牌</p>
      {notice && <div className="notice" role="status">{notice}</div>}
    </section>

    <section className="table-state" id="my-hand" aria-label="已录入牌面" tabIndex={-1}>
      <div className="state-block hand-state"><div className="state-label"><span>我的手牌</span><b>{handTotal} 张 · 点击撤回</b></div>
        <div className="state-tiles">{handTotal ? hand.flatMap((count, tile) => Array.from({ length: count }, (_, index) => <Tile id={tile} compact action="移除" onClick={() => setHand((current) => current.map((n, id) => id === tile ? Math.max(0, n - 1) : n))} key={`${tile}-${index}`} />)) : <em>从上方选牌，或载入示例开始</em>}</div>
      </div>
      {(melds.length > 0 || visible.some(Boolean)) && <div className="recorded-extras">
        {melds.length > 0 && <div className="state-block"><div className="state-label"><span>已录副露</span><b>{melds.length} 组</b></div><div className="meld-list">{melds.map((meld) => <div className="meld-chip" key={meld.id}><small>{meldLabel(meld.type)}</small><div className="mini-meld">{meld.tiles.map((tile, index) => <Tile id={tile} compact key={index} />)}</div><button type="button" aria-label={`移除${meldLabel(meld.type)}${TILE_NAMES[meld.tiles[0]]}`} onClick={() => setMelds((current) => current.filter((item) => item.id !== meld.id))}>×</button></div>)}</div></div>}
        {visible.some(Boolean) && <div className="state-block"><div className="state-label"><span>场上可见牌</span><b>点击减一张</b></div><div className="visible-list">{visible.map((count, tile) => count ? <Tile id={tile} compact count={count} action="移除可见牌" onClick={() => setVisible((current) => current.map((n, id) => id === tile ? Math.max(0, n - 1) : n))} key={tile} /> : null)}</div></div>}
      </div>}
    </section>

    <AnalysisPanel key={JSON.stringify([hand, context])} hand={hand} context={context} />

    <details className="optional-panel">
      <summary><span>03</span> 补充牌局条件 <small>选填 · 用来确认有番</small></summary>
      <div className="settings-panel">
        <label>我的座位风<select value={seatWind} onChange={(event) => setSeatWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风</option>)}</select></label>
        <label>当前圈风<select value={roundWind} onChange={(event) => setRoundWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风圈</option>)}</select></label>
        <div className="flower-field"><span>已摸花牌</span><div>{FLOWER_NAMES.map((flower, id) => <button type="button" aria-pressed={flowers.includes(id)} className={flowers.includes(id) ? "active" : ""} onClick={() => setFlowers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} key={flower}>{flower}</button>)}</div></div>
      </div>
      <p className="optional-help">当前：{windName(seatWind)}位 · {windName(roundWind)}风圈 · {flowers.length ? flowers.map((id) => FLOWER_NAMES[id]).join("、") : "未录花牌"}。副露和可见牌在上方切换录入。</p>
    </details>
    <details className="rule-note"><summary>计算规则、向听数与“待确认”</summary><p>普通牌枚举所有合法面子与将牌组合；完整暗手同时比较七对、十三幺。沿用本工具规则：四张同牌可计作七对中的两对。短手牌缺少的部分视为已完成面子，不要求补录副露，也不套用七对或十三幺。未知副露不会自动当作门清，不能据此确认全顺子、碰碰胡、清一色或混一色。</p><p>已听为零向听；一向听表示最少还需一次有效摸牌并合理弃牌才能听牌，以此类推。向听数是结构距离，不是轮数预测。可见牌影响剩余数，不会抹去已经形成但进张已见尽的结构听牌。</p><p>已知二五八作将、箭刻、门风刻、圈风刻或本位花可以确认有番。资料不足且没有已知番时显示“接炮待确认”；仅在资料完整且无番时显示“仅自摸”。暗杠按不破门清处理。抢杠等牌局事件不纳入静态牌效计算。</p></details>
    <footer><p>海南有番麻将 · 学习与复盘工具</p><p>手牌在当前页面内计算；刷新后需重新录入。概率为估算，具体玩法以同桌约定为准。</p><p>牌面素材 <a href="https://github.com/FluffyStuff/riichi-mahjong-tiles" target="_blank" rel="noreferrer">FluffyStuff（CC0）</a></p></footer>
    <nav className="mobile-navigation" aria-label="页面快捷导航"><a href="#tile-entry"><span>选牌</span><small>万 · 筒 · 条 · 字</small></a><a href="#my-hand"><span>我的手牌 <b>{handTotal}</b></span><small>点击牌面撤回</small></a><a href="#analysis-results"><span>查看分析</span><small>听牌 · 牌效 · 概率</small></a></nav>
  </main>;
}
