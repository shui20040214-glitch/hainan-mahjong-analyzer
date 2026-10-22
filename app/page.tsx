"use client";

import { useMemo, useState } from "react";
import {
  FLOWER_NAMES, TILE_NAMES, analyzeWin, analyzeDiscards, findWaits, knownCounts,
  resolveHandState, meldLabel, windName,
  type HainanContext, type Meld, type MeldType, type WaitResult, type Wind,
} from "../lib/hainan-mahjong";

const groups = [
  { label: "万", ids: Array.from({ length: 9 }, (_, i) => i) },
  { label: "筒", ids: Array.from({ length: 9 }, (_, i) => i + 9) },
  { label: "条", ids: Array.from({ length: 9 }, (_, i) => i + 18) },
  { label: "字", ids: Array.from({ length: 7 }, (_, i) => i + 27) },
];
const winds: Wind[] = ["east", "south", "west", "north"];
const meldTypes: MeldType[] = ["chow", "pong", "kong-open", "kong-concealed"];
const emptyCounts = () => Array(34).fill(0) as number[];
const tileAssets = [
  ...Array.from({ length: 9 }, (_, i) => `Man${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `Pin${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `Sou${i + 1}`),
  "Ton", "Nan", "Shaa", "Pei", "Chun", "Hatsu", "Haku",
];
const eligibility = (value: boolean | null) => value === true ? "可接炮" : value === null ? "接炮待确认" : "仅自摸";
const eligibilityClass = (value: boolean | null) => value === true ? "can-discard" : value === null ? "pending" : "self-only";

function Tile({ id, count, muted, onClick, compact = false, action = "选择" }: {
  id: number; count?: number; muted?: boolean; onClick?: () => void; compact?: boolean; action?: string;
}) {
  const face = <><img src={`/tiles/${tileAssets[id]}.svg`} alt="" draggable={false} width={300} height={400} />{count ? <b className="tile-count">{count}</b> : null}</>;
  const className = `tile ${compact ? "compact" : ""} ${muted ? "muted" : ""}`;
  return onClick
    ? <button type="button" className={className} onClick={onClick} disabled={muted} title={TILE_NAMES[id]} aria-label={`${action}${TILE_NAMES[id]}${count ? `，已录入${count}张` : ""}`}>{face}</button>
    : <span className={className} role="img" aria-label={TILE_NAMES[id]} title={TILE_NAMES[id]}>{face}</span>;
}

function WaitTiles({ waits }: { waits: WaitResult[] }) {
  return <div className="wait-list">{waits.map((wait) => <div className={`wait-tile ${wait.remaining === 0 ? "exhausted" : ""}`} key={wait.tile}>
    <Tile id={wait.tile} compact />
    <span>{wait.unknownMelds ? "≤ " : ""}{wait.remaining} 张{wait.remaining === 0 ? " · 已见尽" : ""}</span>
    <i className={eligibilityClass(wait.discardWin)}>{eligibility(wait.discardWin)}</i>
  </div>)}</div>;
}

function WaitReasons({ waits }: { waits: WaitResult[] }) {
  return <div className="fan-explain">{waits.map((wait) => <div key={wait.tile}><b>{TILE_NAMES[wait.tile]}</b><span>{eligibility(wait.discardWin)}</span><p>{wait.fans.length ? wait.fans.join(" · ") : wait.discardWin === null ? "尚有未录入副露，暂不能确认有番。" : "信息完整，但未满足接炮所需的番；可自摸。"}</p></div>)}</div>;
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
  const state = resolveHandState(handTotal, melds.length);
  const maxHand = 14 - melds.length * 3;
  const known = useMemo(() => knownCounts(hand, context), [hand, context]);
  const waits = useMemo(() => findWaits(hand, context), [hand, context]);
  const rows = useMemo(() => analyzeDiscards(hand, context), [hand, context]);
  const currentWin = useMemo(() => analyzeWin(hand, context, false), [hand, context]);
  const totalOuts = waits.reduce((sum, wait) => sum + wait.remaining, 0);
  const structuralRows = rows.filter((row) => row.waits.length > 0);
  const best = structuralRows[0];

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
  }
  function loadExample(short: boolean) {
    const example = emptyCounts();
    (short ? [0,1,2,12,13,24,24] : [0,1,2,3,4,5,6,7,8,10,11,22,22]).forEach((tile) => example[tile]++);
    setHand(example); setVisible(emptyCounts()); setMelds([]); setFlowers([]); setSeatWind("east"); setRoundWind("east"); setInputMode("hand");
    setNotice(short ? "7 张示例：无需录入副露，直接听三筒、六筒。" : "13 张示例：听一筒、四筒，二五八作将可接炮。");
  }

  return <main className="app-shell">
    <header className="masthead">
      <div className="brand-seal">琼</div><div><p>HAINAN MAHJONG ANALYZER</p><h1>海南麻将听牌分析器</h1><span className="tagline">选好手牌，听什么一眼就知道。</span></div>
      <div className="header-actions"><button type="button" onClick={() => loadExample(true)}>7 张示例</button><button type="button" onClick={() => loadExample(false)}>13 张示例</button><button type="button" onClick={reset}>全部重置</button></div>
    </header>

    <section className="entry-panel" aria-labelledby="entry-title">
      <div className="entry-head"><div className="panel-title"><span>01</span><div><h2 id="entry-title">选择你的手牌</h2><p>副露可以不填 · 点牌加入，点手牌撤回</p></div></div>
        <div className="mode-tabs" role="group" aria-label="录入目标">
          <button type="button" aria-pressed={inputMode === "hand"} className={inputMode === "hand" ? "active" : ""} onClick={() => setInputMode("hand")}>手牌 <b>{handTotal} 张</b></button>
          <button type="button" aria-pressed={inputMode === "meld"} className={inputMode === "meld" ? "active" : ""} onClick={() => setInputMode("meld")}>副露 <b>选填</b></button>
          <button type="button" aria-pressed={inputMode === "visible"} className={inputMode === "visible" ? "active" : ""} onClick={() => setInputMode("visible")}>可见牌 <b>选填</b></button>
        </div>
      </div>
      {inputMode === "meld" && <div className="meld-types">{meldTypes.map((type) => <button type="button" aria-pressed={meldType === type} className={meldType === type ? "active" : ""} onClick={() => setMeldType(type)} key={type}>{meldLabel(type)}</button>)}<span>{meldType === "chow" ? "点顺子的第一张" : `点要${meldLabel(meldType)}的牌`}；不用填满也可分析</span></div>}
      {inputMode === "visible" && <p className="input-hint">录入牌河和他人已亮出的牌；不要重复计入自己的手牌、副露，或已被吃碰拿走的牌。</p>}
      <div className="tile-picker">{groups.map((group) => <div className="tile-group" key={group.label}><span className="group-label">{group.label}</span><div>{group.ids.map((tile) => <Tile id={tile} count={inputMode === "hand" ? hand[tile] : inputMode === "visible" ? visible[tile] : undefined} muted={known[tile] >= 4} onClick={() => addTile(tile)} key={tile} />)}</div></div>)}</div>
      <p className="entry-help">1、4、7、10、13 张：看听牌 <span>／</span> 2、5、8、11、14 张：比较弃牌</p>
      {notice && <div className="notice" role="status">{notice}</div>}
    </section>

    <section className="table-state" aria-label="已录入牌面">
      <div className="state-block hand-state"><div className="state-label"><span>我的手牌</span><b>{handTotal} 张 · 点击撤回</b></div>
        <div className="state-tiles">{handTotal ? hand.flatMap((count, tile) => Array.from({ length: count }, (_, index) => <Tile id={tile} compact action="移除" onClick={() => setHand((current) => current.map((n, id) => id === tile ? Math.max(0, n - 1) : n))} key={`${tile}-${index}`} />)) : <em>从上方选牌，或载入示例开始</em>}</div>
      </div>
      {(melds.length > 0 || visible.some(Boolean)) && <div className="recorded-extras">
        {melds.length > 0 && <div className="state-block"><div className="state-label"><span>已录副露</span><b>{melds.length} 组</b></div><div className="meld-list">{melds.map((meld) => <div className="meld-chip" key={meld.id}><small>{meldLabel(meld.type)}</small><div className="mini-meld">{meld.tiles.map((tile, index) => <Tile id={tile} compact key={index} />)}</div><button type="button" aria-label={`移除${meldLabel(meld.type)}${TILE_NAMES[meld.tiles[0]]}`} onClick={() => setMelds((current) => current.filter((item) => item.id !== meld.id))}>×</button></div>)}</div></div>}
        {visible.some(Boolean) && <div className="state-block"><div className="state-label"><span>场上可见牌</span><b>点击减一张</b></div><div className="visible-list">{visible.map((count, tile) => count ? <Tile id={tile} compact count={count} action="移除可见牌" onClick={() => setVisible((current) => current.map((n, id) => id === tile ? Math.max(0, n - 1) : n))} key={tile} /> : null)}</div></div>}
      </div>}
    </section>

    <section className="results-panel" aria-labelledby="results-title" aria-live="polite">
      <div className="panel-title"><span>02</span><div><h2 id="results-title">听牌与弃牌建议</h2><p>先看手牌结构，再确认海南麻将的接炮资格</p></div></div>
      {state.mode !== "invalid" && state.unknownMelds > 0 && <div className="assumption-note">按手牌张数，另有 {state.unknownMelds} 组已完成面子未录入。听牌照常显示；接炮资格可能待确认，剩余数为上限。</div>}
      {state.mode === "invalid" && <div className="empty-result"><div className="empty-ring">{handTotal}</div><div><h3>{handTotal === 0 ? "选好手牌，即时看结果" : "请调整手牌或副露数量"}</h3><p>{state.error}</p></div></div>}
      {state.mode === "waiting" && <>
        <div className={`result-summary ${waits.length ? "success" : "warning"}`}><div><small>听牌结论</small><h3>{waits.length ? `已听 ${waits.length} 种牌` : "当前未听牌"}</h3><p>{waits.length ? totalOuts === 0 ? "手牌结构已听，但所听牌均已见尽，已知剩余 0 张。" : `合计${state.unknownMelds ? "最多" : ""} ${totalOuts} 张理论进张；下方逐牌显示接炮资格。` : "按当前手牌结构，摸入一张还不能成牌。"}</p></div>{waits.length > 0 && <div className="big-number">{state.unknownMelds > 0 && <small>≤</small>}{totalOuts}<span>张</span></div>}</div>
        {waits.length > 0 && <div className="direct-waits"><WaitTiles waits={waits} /><WaitReasons waits={waits} /></div>}
      </>}
      {state.mode === "discard" && <>
        {currentWin.structuralWin && <div className="win-note">当前手牌已成牌 · {eligibility(currentWin.discardWin)}{currentWin.fans.length ? `（${currentWin.fans.join("、")}）` : ""}。以下为继续出牌的比较。</div>}
        <div className={`result-summary ${best ? "success" : "warning"}`}><div><small>按摸牌进张排序 · 同数时优先已确认可接炮</small><h3>{best ? best.selfOuts === 0 ? "有听牌结构，但已无已知剩余进张" : `建议优先打出 ${TILE_NAMES[best.discard]}` : "当前没有一打即听的选择"}</h3><p>{best ? `摸牌进张${state.unknownMelds ? "最多" : ""} ${best.selfOuts} 张；其中 ${best.discardOuts} 张已确认接炮资格${best.unknownOuts ? `，${best.unknownOuts} 张待确认` : ""}。` : "本次比较的是打出一张后能直接听牌的选择。"}</p></div>{best && <Tile id={best.discard} />}</div>
        <div className="discard-list">{structuralRows.map((row, index) => <article className={index === 0 ? "best" : ""} key={row.discard}>
          <div className="recommend-rank">{index === 0 ? "优先" : `#${index + 1}`}</div><div className="discard-tile"><small>打出</small><Tile id={row.discard} compact /></div><div className="result-arrow">→</div>
          <div className="row-waits"><small>听 {row.waits.length} 种牌</small><WaitTiles waits={row.waits} /><details className="row-reasons"><summary>查看有番依据</summary><WaitReasons waits={row.waits} /></details></div>
          <div className="outs"><b>{state.unknownMelds > 0 ? "≤ " : ""}{row.selfOuts}</b><span>总进张</span><em>{state.unknownMelds > 0 ? "≤ " : ""}{row.discardOuts} 张可接炮</em>{row.unknownOuts > 0 && <em>≤ {row.unknownOuts} 张待确认</em>}</div>
        </article>)}</div>
      </>}
      {state.mode !== "invalid" && <p className="remaining-note">剩余数 = 4 − 手牌 − 已录副露 − 已录可见牌。未扣除未录入的副露、其他可见牌和对手暗手；不等于牌墙实际张数。</p>}
    </section>

    <details className="optional-panel">
      <summary><span>03</span> 补充牌局条件 <small>选填 · 用来确认有番</small></summary>
      <div className="settings-panel">
        <label>我的座位风<select value={seatWind} onChange={(event) => setSeatWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风</option>)}</select></label>
        <label>当前圈风<select value={roundWind} onChange={(event) => setRoundWind(event.target.value as Wind)}>{winds.map((wind) => <option value={wind} key={wind}>{windName(wind)}风圈</option>)}</select></label>
        <div className="flower-field"><span>已摸花牌</span><div>{FLOWER_NAMES.map((flower, id) => <button type="button" aria-pressed={flowers.includes(id)} className={flowers.includes(id) ? "active" : ""} onClick={() => setFlowers((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} key={flower}>{flower}</button>)}</div></div>
      </div>
      <p className="optional-help">当前：{windName(seatWind)}位 · {windName(roundWind)}风圈 · {flowers.length ? flowers.map((id) => FLOWER_NAMES[id]).join("、") : "未录花牌"}。副露和可见牌在上方切换录入。</p>
    </details>
    <details className="rule-note"><summary>计算规则与“待确认”的含义</summary><p>支持四面子一将、完整七对和十三幺。手牌不足 13 / 14 张时，将缺少的部分视为已完成面子，不要求补录副露。缺失副露不会被自动当作门清，也不能据此确认全顺子、碰碰胡、清一色或混一色。</p><p>已知二五八作将、箭刻、门风刻、圈风刻或本位花可以确认有番。资料不足且没有已知番时显示“接炮待确认”；仅在资料完整且无番时显示“仅自摸”。暗杠按不破门清处理。抢杠等牌局事件不纳入本工具的静态听牌计算。</p></details>
    <footer>海南有番麻将 · 牌面素材 <a href="https://github.com/FluffyStuff/riichi-mahjong-tiles" target="_blank" rel="noreferrer">FluffyStuff（CC0）</a></footer>
  </main>;
}
