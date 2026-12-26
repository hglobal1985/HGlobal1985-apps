/** 「從現有的圖挑」：只有超級管理員看得到。挑好回它的網址，後面和自己選照片一樣框、一樣另外存一張。 */
import { useState } from "react";
import { useViewer } from "@kit/session";
import { Button, lazyPart, SheetRow } from "@kit/ui";
import type { CoverItem } from "@shared/covers.ts";
import { isSuper } from "@shared/member.ts";
import type { CoverTab } from "./covers.tsx";

const CoverSheet = lazyPart(() => import("./cover-sheet"));
type Props = { start: CoverTab; look: "row" | "button"; label?: string; why?: string | undefined; disabled?: boolean; onPick: (x: CoverItem) => void };
export function CoverFrom({ start, look, label = "從現有的圖挑", why, disabled, onPick }: Props) {
  const viewer = useViewer();
  const [open, setOpen] = useState(false);
  if (!viewer || !isSuper(viewer)) return null;
  return (
    <>
      {look === "row" ? (
        <SheetRow icon="ph-images-bold" title={label} subtitle="別的課程的封面、人物照、沒人在用的" why={why} disabled={disabled} onPress={() => setOpen(true)} />
      ) : (
        <Button fullWidth size="small" variant="secondary" icon="ph-images-bold" label={label} disabled={disabled || !!why} onPress={() => setOpen(true)} />
      )}
      {open ? <CoverSheet start={start} onPick={onPick} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
