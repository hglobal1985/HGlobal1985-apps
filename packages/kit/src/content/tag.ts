/** 卡片右上角的日期標：哪幾種要標、寫什麼字，照後台「卡片標記」的設定。 */
import { useFront } from "../session/session.ts";
import { today } from "../ui/date-core.ts";
import { whenTag } from "./say.ts";

export function useDayTag(): (starts: string | null, ends: string | null) => ReturnType<typeof whenTag> {
  const tags = useFront("ribbons");
  return (starts, ends) => whenTag(starts, ends, today(), tags);
}
