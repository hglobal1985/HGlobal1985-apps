/** 封面庫：全站正在用的封面，點圖放大、點名字打開那一頁。 */
import { useState } from "react";
import { go } from "@kit/layers";
import { refresh } from "@kit/data";
import { Lightbox } from "@kit/ui";
import type { CoverItem } from "@shared/covers.ts";
import { CoverLibrary } from "../../studio/covers.tsx";
import { AdminScreen } from "../screen.tsx";

export default function Covers() {
  const [big, setBig] = useState<CoverItem | null>(null);
  return (
    <AdminScreen code="covers" onRefresh={() => refresh("/admin/covers")}>
      <CoverLibrary onPic={setBig} onName={(x) => x.path && go(x.path)} />
      {big ? <Lightbox items={[{ url: big.whole ?? big.pic, caption: big.title }]} onClose={() => setBig(null)} /> : null}
    </AdminScreen>
  );
}
