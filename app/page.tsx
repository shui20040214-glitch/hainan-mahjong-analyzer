"use client";

import { useMemo, useState } from "react";
import { FLOWER_NAMES, TILE_NAMES, analyzeWin, findWaits, knownCounts, meldLabel, windName, type HainanContext, type Meld, type MeldType, type WaitResult, type Wind } from "../lib/hainan-mahjong";

const groups = [
  { label: "万子", ids: Array.from({ length: 9 }, (_, i) => i) },
  { label: "筒子", ids: Array.from({ length: 9 }, (_, i) => i + 9) },
  { label: "条子", ids: Array.from({ length: 9 }, (_, i) => i + 18) },
  { label: "字牌", ids: Array.from({ length: 7 }, (_, i) => i + 27) },
];
const winds: Wind[] = ["east", "south", "west", "north"];
const meldTypes: MeldType[] = ["chow", "pong", "kong-open", "kong-concealed"];
const emptyCounts = () => Array(34).fill(0) as number[];

function Tile({ id, count, muted, onClick, compact = false }: { id: number; count?: number; muted?: boolean; onClick?: () => void; compact?: boolean }) {
  const honor = id >= 27;
  return <button type="button" className={`tile ${honor ? "honor" : ""} ${compact ? "compact" : ""} ${muted ? "muted" : ""}`} onClick={onClick} disabled={!onClick || muted} aria-label={TILE_NAMES[id]}>
    {honor ? <span className="honor-char">{TILE_NAMES[id]}</span> : <><span className="rank">{(id % 9) + 1}</span><span className="suit-char">{id < 9 ? "萬" : id < 18 ? "筒" : "索"}</span></>}
    {count ? <b className="tile-count">{count}</b> : null}
  </button>;
}

function WaitTiles({ waits }: { waits: WaitResult[] }) {
  return <div className="wait-list">{waits.map((wait) => <div className="wait-tile" key={wait.tile}>
    <Tile id={wait.tile} compact />
    <span>{wait.remaining} 张</span>
    <i className={wait.discardWin ? "can-discard" : "self-only"}>{wait.discardWin ? "可接炮" : "仅自摸"}</i>
  </div>)}</div>;
}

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

  const context: HainanContext = useMemo(() => ({ seatWind, roundWind, flowers, melds, visible }), [seatWind, roundWind, flowers, melds, visible]);
  const handTotal = hand.reduce((sum, count) => sum + count, 0);
  const beforeDraw = 13 - melds.length * 3;
  const afterDraw = 14 - melds.length * 3;
  const known = useMemo(() => knownCounts(hand, context), [hand, context]);

  const analysis = useMemo(() => {
    if (handTotal === beforeDraw) return { mode: "waiting" as const, waits: findWaits(hand, context, known), rows: [] };
    if (handTotal === afterDraw) {
      const currentSelf = analyzeWin(hand, context, true);
      const rows = hand.map((count, tile) => {
        if (!count) return null;
        const next = [...hand]; next[tile]--;
        const waits = findWaits(next, context, known);
        return { discard: tile, waits, selfOuts: waits.reduce((sum, wait) => sum + wait.remaining, 0), discardOuts: waits.filter((wait) => wait.discardWin).reduce((sum, wait) => sum + wait.remaining, 0) };
      }).filter(Boolean).sort((a, b) => (b!.selfOuts - a!.selfOuts) || (b!.discardOuts - a!.discardOuts) || (b!.waits.length - a!.waits.length)) as { discard: number; waits: WaitResult[]; selfOuts: number; discardOuts: number }[];
      return { mode: "discard" as const, waits: [], rows, currentSelf };
    }
    return { mode: "incomplete" as const, waits: [], rows: [] };
  }, [hand, handTotal, beforeDraw, afterDraw, context, known]);

  function canUse(tile: number, amount: number) { return known[tile] + amount <= 4; }
  function addTile(tile: number) {
    setNotice("");
    if (inputMode === "hand") {
      if (handTotal >= afterDraw) return setNotice(`当前有 ${melds.length} 组副露，手牌最多输入 ${afterDraw} 张。`);
      if (!canUse(tile, 1)) return setNotice(`${TILE_NAMES[tile]} 已记录满 4 张。`);
      setHand((current) => current.map((count, id) => id === tile ? count + 1 : count)); return;
    }
    if (inputMode === "visible") {
      if (!canUse(tile, 1)) return setNotice(`${TILE_NAMES[tile]} 已记录满 4 张。`);
      setVisible((current) => current.map((count, id) => id === tile ? count + 1 : count)); return;
    }
    if (melds.length >= 4) return setNotice("最多只能记录 4 组副露。");
    const tiles = meldType === "chow" ? [tile, tile + 1, tile + 2] : Array(meldType.startsWith("kong") ? 4 : 3).fill(tile);
    if (meldType === "chow" && (tile >= 27 || tile % 9 > 6)) return setNotice("吃牌请点击顺子的第一张，例如点击 3 万添加 3、4、5 万。");
    const needed = tiles.reduce<Record<number, number>>((map, id) => ({ ...map, [id]: (map[id] ?? 0) + 1 }), {});
    if (Object.entries(needed).some(([id, amount]) => !canUse(Number(id), amount))) return setNotice("这组牌与已记录牌合计超过 4 张。");
    setMelds((current) => [...current, { id: `${Date.now()}-${tile}`, type: meldType, tiles }]);
  }

  const removeHand = (tile: number) => setHand((current) => current.map((count, id) => id === tile ? Math.max(0, count - 1) : count));
  const removeVisible = (tile: number) => setVisible((current) => current.map((count, id) => id === tile ? Math.max(0, count - 1) : count));
  function reset() { setHand(emptyCounts()); setVisible(emptyCounts()); setMelds([]); setFlowers([]); setNotice(""); setInputMode("hand"); }
  function loadExample() {
    const example = emptyCounts();
    [0,1,2,3,4,5,6,7,8,10,11,22,22].forEach((tile) => example[tile]++);
    setHand(example); setVisible(emptyCounts()); setMelds([]); setFlowers([]); setInputMode("hand"); setNotice("已载入示例牌：听 1 筒、4 筒。");
  }

  const best = analysis.mode === "discard" ? analysis.rows.find((row) => row.waits.length) : undefined;
  const structuralRows = analysis.mode === "discard" ? analysis.rows.filter((row) => row.waits.length) : [];

  return <main className="app-shell">
    <header className="masthead"><div className="brand-seal">琼</div><div><p>HAINAN MAHJONG ANALYZER</p><h1>海南麻将听牌分析器</h1></div><div className="header-actions"><span>有番才能接炮</span><button type="button" onClick={loadExample}>载入示例</button><button type="button" onClick={reset}>全部重置</button></div></header>

    <section className="settings-panel" aria-labelledby="settings-title">
      <div className="panel-title"><span>01</span><div><h2 id="settings-title">牌局条件</h2><p>风位与花牌会直接影响“有番”判定</p></div></div>
      <label>我的座位风<select value={seatWind} onChange={(event) => setSeatWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风</option>)}</select></label>
      <label>当前圈风<select value={roundWind} onChange={(event) => setRoundWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风圈</option>)}</select></label>
      <div className="flower-field"><span>已摸花牌</span><div>{FLOWER_NAMES.map((flower, id) => <button type="button" className={flowers.includes(id) ? "active" : ""} onClick={() => setFlowers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} key={flower}>{flower}</button>)}</div></div>
    </section>

    <section className="entry-panel">
      <div className="entry-head"><div className="panel-title"><span>02</span><div><h2>录入牌面</h2><p>选择录入目标，再点击下方牌面</p></div></div><div className="mode-tabs" role="tablist" aria-label="录入目标"><button type="button" className={inputMode === "hand" ? "active" : ""} onClick={() => setInputMode("hand")}>手牌 <b>{handTotal}/{afterDraw}</b></button><button type="button" className={inputMode === "meld" ? "active" : ""} onClick={() => setInputMode("meld")}>副露 <b>{melds.length}/4</b></button><button type="button" className={inputMode === "visible" ? "active" : ""} onClick={() => setInputMode("visible")}>场上可见牌</button></div></div>
      {inputMode === "meld" && <div className="meld-types">{meldTypes.map((type) => <button type="button" className={meldType === type ? "active" : ""} onClick={() => setMeldType(type)} key={type}>{meldLabel(type)}</button>)}<span>{meldType === "chow" ? "点击顺子的第一张" : `点击要${meldLabel(meldType)}的牌`}</span></div>}
      <div className="tile-picker">{groups.map((group) => <div className="tile-group" key={group.label}><label>{group.label}</label><div>{group.ids.map((tile) => <Tile id={tile} count={inputMode === "hand" ? hand[tile] : inputMode === "visible" ? visible[tile] : undefined} muted={known[tile] >= 4} onClick={() => addTile(tile)} key={tile} />)}</div></div>)}</div>
      {notice && <div className="notice" role="status">{notice}</div>}
    </section>

    <section className="table-state">
      <div className="state-block hand-state"><div className="state-label"><span>手牌</span><b>{handTotal} 张</b></div><div className="state-tiles">{handTotal ? hand.flatMap((count, tile) => Array.from({ length: count }, (_, index) => <Tile id={tile} compact onClick={() => removeHand(tile)} key={`${tile}-${index}`} />)) : <em>尚未录入手牌</em>}</div></div>
      <div className="state-block"><div className="state-label"><span>副露</span><b>{melds.length} 组</b></div><div className="meld-list">{melds.length ? melds.map((meld) => <button type="button" className="meld-chip" onClick={() => setMelds((current) => current.filter((item) => item.id !== meld.id))} key={meld.id}><small>{meldLabel(meld.type)}</small>{meld.tiles.map((tile, index) => <span key={index}>{TILE_NAMES[tile]}</span>)}<i>×</i></button>) : <em>门清</em>}</div></div>
      <div className="state-block visible-state"><div className="state-label"><span>场上可见</span><b>{visible.reduce((sum, count) => sum + count, 0)} 张</b></div><div className="visible-list">{visible.some(Boolean) ? visible.map((count, tile) => count ? <button type="button" onClick={() => removeVisible(tile)} key={tile}>{TILE_NAMES[tile]} × {count}</button> : null) : <em>未记录，不影响胡牌结构</em>}</div></div>
    </section>

    <section className="results-panel" aria-live="polite">
      <div className="panel-title"><span>03</span><div><h2>海南牌效分析</h2><p>剩余张数已扣除手牌、副露和场上可见牌</p></div></div>
      {analysis.mode === "incomplete" && <div className="empty-result"><div className="empty-ring">{handTotal}</div><div><h3>{handTotal < beforeDraw ? `还需录入 ${beforeDraw - handTotal} 张手牌` : `请调整到 ${beforeDraw} 或 ${afterDraw} 张手牌`}</h3><p>当前 {melds.length} 组副露：输入 {beforeDraw} 张查看听牌，输入 {afterDraw} 张比较弃牌效率。</p></div></div>}
      {analysis.mode === "waiting" && <><div className={`result-summary ${analysis.waits.length ? "success" : "warning"}`}><div><small>听牌结论</small><h3>{analysis.waits.length ? `已听 ${analysis.waits.length} 种牌` : "当前没有听牌"}</h3><p>{analysis.waits.length ? `合计 ${analysis.waits.reduce((sum, wait) => sum + wait.remaining, 0)} 张理论进张，其中标明了可接炮与仅自摸。` : "这副牌还不能通过摸入一张直接成牌。"}</p></div>{analysis.waits.length ? <div className="big-number">{analysis.waits.reduce((sum, wait) => sum + wait.remaining, 0)}<span>张</span></div> : null}</div>{analysis.waits.length ? <div className="direct-waits"><WaitTiles waits={analysis.waits} /><div className="fan-explain">{analysis.waits.map((wait) => <p key={wait.tile}><b>{TILE_NAMES[wait.tile]}</b><span>{wait.shape}</span>{wait.fans.map((fan) => <i key={fan}>{fan}</i>)}</p>)}</div></div> : null}</>}
      {analysis.mode === "discard" && <><div className={`result-summary ${best ? "success" : "warning"}`}><div><small>{analysis.currentSelf.structuralWin ? "当前已成牌 · 同时给出弃牌选择" : "最佳弃牌建议"}</small><h3>{best ? `建议优先打出 ${TILE_NAMES[best.discard]}` : "没有一打即听的选择"}</h3><p>{best ? `摸牌进张 ${best.selfOuts} 张；其中可接炮的有效进张 ${best.discardOuts} 张。` : "当前每种弃牌都无法形成听牌。"}</p></div>{best ? <div className="big-number">{best.selfOuts}<span>张</span></div> : null}</div><div className="discard-list">{structuralRows.map((row, index) => <article className={index === 0 ? "best" : ""} key={row.discard}><div className="recommend-rank">{index === 0 ? "最优" : `#${index + 1}`}</div><div className="discard-tile"><small>打出</small><Tile id={row.discard} compact /></div><div className="result-arrow">→</div><div className="row-waits"><small>进张 {row.waits.length} 种</small><WaitTiles waits={row.waits} /></div><div className="outs"><b>{row.selfOuts}</b><span>摸牌进张</span><em>{row.discardOuts} 张可接炮</em></div></article>)}</div></>}
      <details className="rule-note"><summary>本工具采用的海南规则口径</summary><p>支持四面子一将、七对、十三幺。自摸成牌即可胡；接炮须具备二五八作将、门清、全顺子、箭刻、门风刻、圈风刻、碰碰胡、清一色、混一色、七对、十三幺或本位花之一。暗杠按不破门清处理；抢杠、海底与杠上开花属于牌局事件，不纳入静态听牌效率。</p></details>
    </section>
    <footer>海南有番麻将 · 剩余牌为理论值，实战还需结合未录入的对手牌与牌墙</footer>
  </main>;
}
