/** 找課的動作（手機 App 版）：不流動、不反光，直接到位。說明看 glide-types.ts，網頁版是 glide.web.ts。 */
import type { ScrollViewInstance } from "react-native";
import type { Glide, Source } from "./glide-types.ts";

export function createGlide(): Glide {
  const fans = new Set<(y: number, at: number | null, from: number | null) => void>();
  let main: ScrollViewInstance | null = null;
  let src: Source | null = null;
  let y = 0;
  let held: number | null = null;
  const tell = () => {
    const at = held ?? src?.spot(y) ?? null;
    fans.forEach((fn) => fn(y, at === null ? null : Math.round(at), null));
  };
  return {
    paint: () => undefined,
    rail: () => undefined,
    blob: () => undefined,
    follow(s) {
      src = s;
      tell();
    },
    base(box) {
      main = box;
      return () => void (main = null);
    },
    jump: (to) => main?.scrollTo({ y: to, animated: false }),
    shift: (to) => main?.scrollTo({ y: to(y), animated: false }),
    spot: () => y,
    hold(at) {
      held = at;
      tell();
    },
    listen(fn) {
      fans.add(fn);
      return () => void fans.delete(fn);
    },
    shine: () => () => undefined,
    tell(to) {
      y = to;
      tell();
    },
    lock: () => undefined,
  };
}
