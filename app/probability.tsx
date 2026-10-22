import type { Efficiency } from "../lib/mahjong-efficiency";
import { formatProbability, probabilityLabel } from "../lib/draw-probability";

export function ProbabilityLine({ value }: { value: Efficiency }) {
  const estimate = value.probability;
  const detail = estimate.percent === null ? "未记录牌总数为零或信息不足，无法估算。" : `${value.outs} ÷ ${estimate.unseen} ${formatProbability(estimate)}。按未记录非花牌均匀分布估算；不是牌墙实测概率或最终胡牌胜率。`;
  return <span className="draw-probability" title={detail}>
    <span>{probabilityLabel(value.shanten.minimum)} <b>{formatProbability(estimate)}</b></span>
    <small>{estimate.rough ? "粗略估算 · 副露未填全" : "估算"}</small>
  </span>;
}

export function ProbabilityExplanation({ value }: { value: Efficiency }) {
  const estimate = value.probability;
  return <div className="probability-panel"><ProbabilityLine value={value} /><details className="probability-explanation"><summary>概率怎么算？</summary>
    {estimate.percent === null ? <p>没有可用于计算的未记录牌总数，暂不显示百分比。</p> : <p>本方案：{value.outs} 张有效进张 ÷ {estimate.unseen} 张未明确记录的非花牌 {formatProbability(estimate)}。</p>}
    <p>分母 = 136 − 手牌 − 已录副露 − 已录可见牌 − 分析中打出的牌；各张只扣一次，摸入的牌也会转为已知。花牌不计入这 136 张，估算对象是下一张非花摸牌。</p>
    {estimate.rough && <p>副露未填全：暂不利用未录副露的信息，不按缺少的面子组数额外扣分母。因此是粗略估算，不是概率上限。</p>}
    <p>假设未记录的牌均匀分布；没有推测对手暗手和牌墙实际组成。已听时表示摸牌成牌概率，一向听表示进听概率，更远时表示降向听概率；不包含吃碰机会、多轮听牌率或最终胡牌胜率。</p>
  </details></div>;
}
