import { TILE_NAMES } from "../lib/hainan-mahjong";
const assets = [
  ...Array.from({ length: 9 }, (_, i) => `Man${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `Pin${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `Sou${i + 1}`),
  "Ton", "Nan", "Shaa", "Pei", "Chun", "Hatsu", "Haku",
];
export function Tile({ id, count, muted, onClick, compact = false, action = "选择" }: {
  id: number; count?: number; muted?: boolean; onClick?: () => void; compact?: boolean; action?: string;
}) {
  const face = <><img src={`/tiles/${assets[id]}.svg`} alt="" draggable={false} width={300} height={400} />{count ? <b className="tile-count">{count}</b> : null}</>;
  const className = `tile ${compact ? "compact" : ""} ${muted ? "muted" : ""}`;
  return onClick
    ? <button type="button" className={className} onClick={onClick} disabled={muted} title={TILE_NAMES[id]} aria-label={`${action}${TILE_NAMES[id]}${count ? `，已录入${count}张` : ""}`}>{face}</button>
    : <span className={className} role="img" aria-label={TILE_NAMES[id]} title={TILE_NAMES[id]}>{face}</span>;
}
