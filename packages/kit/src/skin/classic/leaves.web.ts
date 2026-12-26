/** 經典校園的慶祝（網頁版）：葉子灑出來；整門課看完還有小瓢蟲飛過去。 */
import { HEART, LEAF, SPROUT, STAR } from "../bits.ts";
import { burst, cross, rain, type Spot } from "../burst";
import type { CheerKind } from "../types.ts";

const BUG = '<svg viewBox="0 0 64 64" width="100%" height="100%"><g transform="rotate(90 32 32)"><ellipse cx="14" cy="38" rx="15" ry="6.500" transform="rotate(-18 14 38)" fill="#C3D3E2"/><ellipse cx="50" cy="38" rx="15" ry="6.500" transform="rotate(18 50 38)" fill="#C3D3E2"/><ellipse cx="32" cy="37" rx="9" ry="15" fill="#1D2A22"/><circle cx="32" cy="19" r="6.500" fill="#1D2A22"/><circle cx="29.600" cy="17.500" r="1.500" fill="#fff"/><circle cx="34.400" cy="17.500" r="1.500" fill="#fff"/><path d="M32 23C20 23 15 32 16 43c1 10 9 14 16 14z" fill="#D6342A" transform="rotate(30 32 24)"/><path d="M32 23c12 0 17 9 16 20-1 10-9 14-16 14z" fill="#D6342A" transform="rotate(-30 32 24)"/></g></svg>';
const leaves = [{ svg: LEAF, size: 20 }, { svg: SPROUT, size: 22 }];

export function play(kind: CheerKind, at?: Spot): void {
  if (kind === "like") return burst({ at, bits: [{ svg: HEART, size: 18 }, ...leaves], n: 10 });
  if (kind === "water") return burst({ at, bits: leaves, n: 14, reach: 130 });
  if (kind === "badge") return burst({ bits: [{ svg: STAR, size: 24 }, ...leaves], n: 22, reach: 190, ms: 1500 });
  rain({ bits: leaves, n: kind === "course" ? 36 : 18 });
  if (kind === "course") cross({ svg: BUG, w: 64, h: 64, top: 0.3 });
}
