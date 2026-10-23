"use client";
import { useEffect, useState } from "react";
import { knownCounts, TILE_NAMES, type HainanContext, type WaitResult, type WinAnalysis } from "../lib/hainan-mahjong";
import { shantenLabel, type PositionAnalysis, type Efficiency, type DiscardOption, type Continuation, type Improvement } from "../lib/mahjong-efficiency";
import type { AnalysisRequest } from "../lib/analysis-request";
import { startCalculation } from "../lib/calculation-runner";
import { Tile } from "./tile";
import { ProbabilityLine, ProbabilityExplanation } from "./probability";
import { formatProbability, probabilityLabel } from "../lib/draw-probability";

const eligibility = (value: boolean | null) => value === true ? "可接炮" : value === null ? "接炮待确认" : "仅自摸";
const eligibilityClass = (value: boolean | null) => value === true ? "can-discard" : value === null ? "pending" : "self-only";
function useCalculation<T>(request: AnalysisRequest | null) {
  const key = JSON.stringify(request);
  const [reply, setReply] = useState<{ key: string; result?: T; error?: string }>();
  useEffect(() => {
    if (key === "null") return;
    return startCalculation(JSON.parse(key), () => {
      if (typeof Worker === "undefined") return null;
      return new Worker(new URL("../lib/efficiency.worker.ts", import.meta.url), { type: "module" });
    }, response => setReply({ key, result: response.result as T | undefined, error: response.error }));
  }, [key]);
  return { result: reply?.key === key ? reply.result : undefined, error: reply?.key === key ? reply.error : undefined, loading: key !== "null" && reply?.key !== key };
}

function WaitTiles({ waits, upper }: { waits: WaitResult[]; upper: boolean }) {
  return <div className="wait-list">{waits.map(wait => <div className={`wait-tile ${wait.remaining === 0 ? "exhausted" : ""}`} key={wait.tile}>
    <Tile id={wait.tile} compact /><span>{upper ? "≤ " : ""}{wait.remaining} 张{wait.remaining === 0 ? " · 已见尽" : ""}</span>
    <i className={eligibilityClass(wait.discardWin)}>{eligibility(wait.discardWin)}</i>
  </div>)}</div>;
}

function WinCard({ win }: { win: WinAnalysis }) {
  return <div className="complete-card" role="status"><span className="complete-seal">胡</span><div><small>成牌结果优先</small><h3>已成胡牌牌型</h3><p>{win.shape} · 自摸可胡 · {eligibility(win.discardWin)}</p>
    <p>{win.fans.length ? `已知有番依据：${win.fans.join("、")}` : win.discardWin === null ? "未录副露可能影响有番，接炮资格暂待确认。" : "当前已知条件无番，不能接炮。"}</p>
    <div className="winning-groups" aria-label="一种合法成牌拆解">{win.groups?.map((group,index) => <div key={index}><small>{group.label}</small><div>{group.tiles.map((tile,i) => <Tile key={i} id={tile} compact />)}</div></div>)}</div>
    <p className="complete-caveat">按当前录入的牌面判断；实际能否胡牌，还取决于最后一张是自摸还是他人弃牌。无需继续打牌来“凑成听牌”。</p></div></div>;
}

function Breakdown({ value }: { value: Efficiency }) {
  return <div className="path-list"><span>普通牌：{shantenLabel(value.shanten.standard)}</span>{value.shanten.sevenPairs !== null && <span>七对：{shantenLabel(value.shanten.sevenPairs)}</span>}{value.shanten.orphans !== null && <span>十三幺：{shantenLabel(value.shanten.orphans)}</span>}</div>;
}

function ContinuationCard({ hand, context, known, tile, upper }: { hand: number[]; context: HainanContext; known: number[]; tile: number; upper: boolean }) {
  const { result, loading, error } = useCalculation<Continuation | null>({ action: "draw", hand, context, known, tile });
  return <div className="continuation" aria-live="polite"><h4>如果摸入 {TILE_NAMES[tile]}</h4>{loading && <p>正在比较后续打法…</p>}{error && <p role="alert">{error}</p>}
    {result?.win && <WinCard win={result.win} />}
    {result && !result.win && <><p>下面已扣除本次摸牌及先前弃牌；概率针对再下一张非花摸牌，不是连续两次进张的概率。</p><div className="continuation-options">{result.options.map((option, index) => <div className={index === 0 ? "preferred" : ""} key={option.discard}><div className="continuation-head"><span>{index === 0 ? "优先比较" : "备选"}</span><span>打</span><Tile id={option.discard} compact /><b>{shantenLabel(option.shanten.minimum)}</b><span>{upper ? "≤ " : ""}{option.outs} 张{option.shanten.minimum === 0 ? "胡牌进张" : "有效进张"}<ProbabilityLine value={option} /></span></div>{option.shanten.minimum === 0 ? <WaitTiles waits={option.waits} upper={upper} /> : <div className="followup-tiles">{option.draws.map(draw => <span key={draw.tile} title={`${TILE_NAMES[draw.tile]}：${draw.remaining}张`}><Tile id={draw.tile} compact /><small>{upper ? "≤" : ""}{draw.remaining}</small></span>)}</div>}{option.outs === 0 && <p className="dead-note">当前降低向听数的进张均无已知剩余，需先改良牌型。</p>}</div>)}</div></>}
    {result === null && <p>这张牌已无已知剩余，不能作为可摸入分支。</p>}
  </div>;
}

function Improvements({ hand, context, known, upper }: { hand: number[]; context: HainanContext; known: number[]; upper: boolean }) {
  const [open, setOpen] = useState(false);
  const { result, loading, error } = useCalculation<Improvement[]>(open ? { action: "improvements", hand, context, known } : null);
  return <div className="improvements"><button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "收起改良牌" : "查看不降向听的改良牌"}</button>{open && <div><p>这类摸牌不降低向听数，但换打一张后，下一步有效进张更多；不计入上方有效进张总数。</p>{loading && <p>正在枚举改良打法…</p>}{error && <p role="alert">{error}</p>}{result?.length === 0 && <p>未找到能增加下一步进张数的同向听改良牌。</p>}<div className="improvement-list">{result?.map(item => <div key={item.tile}><span>摸</span><Tile id={item.tile} compact /><span>打</span><Tile id={item.discard} compact /><span>改良后 {upper ? "≤ " : ""}{item.outs} 张进张<br /><small>增加 {item.gain} 张；该摸牌剩 {upper ? "≤ " : ""}{item.remaining} 张</small></span></div>)}</div></div>}</div>;
}

function EfficiencyDetails({ value, hand, context, known, upper }: { value: Efficiency; hand: number[]; context: HainanContext; known: number[]; upper: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  return <div className="efficiency-details">
    <Breakdown value={value} />
    <ProbabilityExplanation value={value} />
    {value.shanten.minimum === 0 ? <><WaitTiles waits={value.waits} upper={upper} /><details className="row-reasons"><summary>查看各牌有番依据</summary><div className="fan-explain">{value.waits.map(w => <div key={w.tile}><b>{TILE_NAMES[w.tile]}</b><span>{eligibility(w.discardWin)}</span><p>{w.fans.join(" · ") || (w.discardWin === null ? "缺少副露信息，尚不能确认有番。" : "没有已确认的番，可自摸。")}</p></div>)}</div></details></> : <>
      <p className="draw-help">有效进张：摸入并合理弃牌后可变为{shantenLabel(value.shanten.minimum - 1)}。点牌查看后续打法。</p>
      <div className="wait-list effective-draws">{value.draws.map(draw => <div className={`wait-tile ${selected === draw.tile ? "selected-draw" : ""} ${draw.remaining === 0 ? "exhausted" : ""}`} key={draw.tile}><Tile id={draw.tile} compact muted={draw.remaining === 0} action="查看摸入" onClick={() => setSelected(selected === draw.tile ? null : draw.tile)} /><span>{upper ? "≤ " : ""}{draw.remaining} 张</span>{draw.remaining === 0 && <i className="pending">已见尽</i>}</div>)}</div>
      {selected !== null && <ContinuationCard key={selected} hand={hand} context={context} known={known} tile={selected} upper={upper} />}
    </>}
    {value.outs === 0 && <p className="dead-note">结构距离不变，但当前有效进张的已知剩余为 0；不代表存在可实际摸到的进张。</p>}
    <Improvements hand={hand} context={context} known={known} upper={upper} />
  </div>;
}

function DiscardResults({ options, hand, context, upper }: { options: DiscardOption[]; hand: number[]; context: HainanContext; upper: boolean }) {
  const best = options[0];
  const [selected, setSelected] = useState(best?.discard);
  if (!best) return null;
  const active = options.find(o => o.discard === selected) ?? best;
  const afterDiscard = [...hand]; afterDiscard[active.discard]--;
  const tied = options.filter(o => o.shanten.minimum === best.shanten.minimum && o.outs === best.outs && o.discardOuts === best.discardOuts && o.liveKinds === best.liveKinds);
  return <>
    <div className="result-summary"><div><small>先比较向听数，再比较有效进张 · 进攻牌效</small><h3>{best.outs === 0 ? "结构最接近，但直接进张已见尽" : tied.length > 1 ? "有并列优先的弃牌方案" : `建议优先打出 ${TILE_NAMES[best.discard]}`}</h3><p>打出后{shantenLabel(best.shanten.minimum)}，{best.liveKinds} 种有剩余的{best.shanten.minimum === 0 ? "胡牌进张" : best.shanten.minimum === 1 ? "进听牌" : "降向听进张"}，合计{upper ? "最多 " : ""}{best.outs} 张。</p>{best.outs === 0 && <p>这不是可直接推进的推荐，请查看改良牌及其他弃牌方案。</p>}{tied.length > 1 && <p>并列：{tied.map(o => TILE_NAMES[o.discard]).join("、")}。可展开比较后续听口；不把牌序当作优劣。</p>}</div><Tile id={best.discard} /></div>
    <div className="discard-choices" role="group" aria-label="比较所有弃牌"><div className="choice-heading"><span>打出</span><span>打后状态</span><span>有效进张 / 概率</span><span>详情</span></div>{options.map(option => <button type="button" className={`discard-choice ${option.discard === active.discard ? "active" : ""}`} aria-pressed={option.discard === active.discard} onClick={() => setSelected(option.discard)} key={option.discard} aria-label={`比较打${TILE_NAMES[option.discard]}，${shantenLabel(option.shanten.minimum)}，${option.outs}张进张，${probabilityLabel(option.shanten.minimum)}${formatProbability(option.probability)}，${option.probability.rough ? "粗略估算" : "估算"}`}><Tile id={option.discard} compact /><b className="choice-state">{shantenLabel(option.shanten.minimum)}</b><span className="choice-efficiency"><strong>{upper ? "≤ " : ""}{option.outs}</strong> 张 <small>／{option.liveKinds} 种</small><ProbabilityLine value={option} /></span><span className="choice-action">{option.discard === active.discard ? "展开中" : "查看"}</span></button>)}</div>
    <div className="selected-analysis"><h3>打出 {TILE_NAMES[active.discard]} 之后</h3><EfficiencyDetails key={active.discard} value={active} hand={afterDiscard} context={context} known={knownCounts(hand, context)} upper={upper} /></div>
  </>;
}

function ContinueAfterWin({ hand, context, upper }: { hand: number[]; context: HainanContext; upper: boolean }) {
  const [open, setOpen] = useState(false);
  const { result, loading, error } = useCalculation<PositionAnalysis>(open ? { action: "position", hand, context, continueAfterWin: true } : null);
  return <div className="continue-after-win"><button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "收起弃牌研究" : "仅作研究：继续比较弃牌"}</button>{open && <><p>以下是主动放弃当前成牌后的比较，不是要求你继续出牌。</p>{loading && <p>正在比较…</p>}{error && <p role="alert">{error}</p>}{result?.options && <DiscardResults options={result.options} hand={hand} context={context} upper={upper} />}</>}</div>;
}

export default function AnalysisPanel({ hand, context }: { hand: number[]; context: HainanContext }) {
  const { result, loading, error } = useCalculation<PositionAnalysis>({ action: "position", hand, context });
  const upper = (result?.unknownMelds ?? 0) > 0;
  return <section className="results-panel" id="analysis-results" tabIndex={-1} aria-labelledby="results-title" aria-busy={loading}>
    <div className="panel-title"><span>02</span><div><h2 id="results-title">胡牌、听牌与通用牌效</h2><p>普通牌 · 七对 · 十三幺 / 所有合法手牌组合</p></div></div>
    {loading && <p className="calculation-status" role="status">正在分析所有弃牌与成牌方向…</p>}{error && <p role="alert">{error}</p>}
    {result && <>
      {upper && <div className="assumption-note">按手牌张数，另有 {result.unknownMelds} 组已完成面子未录入。结构分析照常进行；接炮资格可能待确认，剩余数为上限。</div>}
      {result.mode === "invalid" && <div className="empty-result"><div className="empty-ring">?</div><div><h3>{hand.some(Boolean) ? "请调整牌数" : "选好手牌，即时看牌效"}</h3><p>{result.error}</p></div></div>}
      {result.mode === "win" && result.win && <><WinCard win={result.win} /><ContinueAfterWin hand={hand} context={context} upper={upper} /></>}
      {result.mode === "waiting" && result.efficiency && <><div className="result-summary"><div><small>当前手牌状态</small><h3>{shantenLabel(result.efficiency.shanten.minimum)}</h3><p>{result.efficiency.shanten.minimum === 0 ? "下方为可组成胡牌牌型的牌，接炮资格分别标注。" : `最少还需 ${result.efficiency.shanten.minimum} 次有效进牌并合理弃牌才能听牌；不是保证再摸这些轮数就能听。`}</p></div><div className="big-number">{upper && <small>≤</small>}{result.efficiency.outs}<span>张</span></div></div><EfficiencyDetails value={result.efficiency} hand={hand} context={context} known={knownCounts(hand, context)} upper={upper} /></>}
      {result.mode === "discard" && result.options && <DiscardResults options={result.options} hand={hand} context={context} upper={upper} />}
      {result.mode !== "invalid" && <p className="remaining-note">有效进张 = 能降低结构向听数的摸牌；按每种牌最多四张扣除手牌、已录副露、可见牌和分析中打出的牌，同种进张只计一次。概率按“有效进张 ÷ 未明确记录的非花牌”估算，假设未记录牌均匀分布；副露未填全时为粗略估算。数值不是牌墙实测概率或最终胡牌胜率。排序仍先比较向听数，再比较进张；不预测他人出牌、吃碰机会或放炮风险。</p>}
    </>}
  </section>;
}
