/** 會閃光的大獎章：慢慢變大變小，上面四顆星星輪流亮一下。手機設定「減少動態效果」就靜靜的。杜杜龍定稿的樣子，手機版是 shiny-badge.tsx。 */
import type { CSSProperties } from "react";
import { RankBadge } from "./rank-badge.tsx";
import { STARS, STAR_COLOR, type ShinyBadgeProps } from "./shiny-badge-stars.ts";

const CSS =
  ".hgsb{position:relative;display:block;animation:hgsb-b 2.6s ease-in-out infinite}" +
  "@keyframes hgsb-b{50%{transform:scale(1.1)}}" +
  ".hgsb i{position:absolute;opacity:0;clip-path:polygon(50% 0,58% 42%,100% 50%,58% 58%,50% 100%,42% 58%,0 50%,42% 42%);animation:hgsb-s infinite}" +
  "@keyframes hgsb-s{0%{opacity:0;transform:scale(.2) rotate(0)}9%{opacity:1;transform:scale(1) rotate(18deg)}24%,100%{opacity:0;transform:scale(.2) rotate(36deg)}}" +
  "@media (prefers-reduced-motion:reduce){.hgsb,.hgsb i{animation:none}}";

export function ShinyBadge({ badge, width = 56, label }: ShinyBadgeProps) {
  if (!badge) return null;
  return (
    <span className="hgsb">
      <style>{CSS}</style>
      <RankBadge badge={badge} width={width} label={label} />
      {STARS.map((s, i) => (
        <i key={i} style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: s.size, height: s.size, margin: -s.size / 2, background: STAR_COLOR, animationDuration: `${s.period}ms`, animationDelay: `${s.delay}ms` } satisfies CSSProperties} />
      ))}
    </span>
  );
}
