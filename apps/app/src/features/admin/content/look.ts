/** 四個面板共用：勾起來的是什麼、選單的內容。 */
import { useEffect, useState } from "react";
import { api, errorText, useApi } from "@kit/data";
import { flashText } from "@kit/ui";
import type { LibDo, LibLook } from "@shared/library.ts";
import type { StudioOptions } from "@shared/studio-api.ts";
import { CONTENT } from "./run.ts";

export type SheetProps = { ids: readonly string[]; onDo: (steps: LibDo[], say: string) => void; onClose: () => void };
/** 打開面板才問；還沒回來是 null。 */
export function useLook(ids: readonly string[]): LibLook | null {
  const [look, setLook] = useState<LibLook | null>(null);
  useEffect(() => {
    // 改好以後會清掉勾選，這時面板還在往下滑：不要再問一次空的。
    if (!ids.length) return;
    let alive = true;
    api<LibLook>("POST", `${CONTENT}/look`, { ids })
      .then((x) => alive && setLook(x))
      .catch((e: unknown) => alive && flashText(errorText(e), "bad"));
    return () => {
      alive = false;
    };
  }, [ids]);
  return look;
}
/** 「2 門課、3 支影片、1 本相簿」。 */
export const sayLook = (x: LibLook | null): string => (x ? [x.courses && `${x.courses} 門課`, x.lessons && `${x.lessons} 支影片或檔案`, x.albums && `${x.albums} 本相簿`].filter(Boolean).join("、") : "");
export const useOptions = () => useApi<StudioOptions>("/studio/options", { fresh: 60 }).data;
