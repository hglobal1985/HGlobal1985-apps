/** 功能開關：這個功能對正在用的這個人是不是開著（後台「開關和數字」；登記在 packages/shared/src/flags.ts）。 */
import { type FlagKey, flagOn } from "@shared/flags.ts";
import { useFront, useViewer } from "./session.ts";

export function useFlag(key: FlagKey): boolean {
  const set = useFront("flags");
  const viewer = useViewer();
  return flagOn(set, key, viewer);
}
