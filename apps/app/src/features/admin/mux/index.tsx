/** Mux 影片庫：帳號裡有哪些影片、放在哪一堂；點了去那一堂，還沒放的複製播放編號。 */
import { go } from "@kit/layers";
import { copyText, IconButton } from "@kit/ui";
import type { MuxItem } from "@shared/cover-ai.ts";
import { refresh } from "@kit/data";
import { MuxList } from "../../studio/mux.tsx";
import { AdminScreen } from "../screen.tsx";

const copy = (x: MuxItem) => void copyText(x.ref!, "播放編號複製好了，貼到新增教材的「貼上網址」");
export default function MuxPage() {
  return (
    <AdminScreen code="mux" onRefresh={() => refresh("/admin/mux")}>
      <MuxList onPick={(x) => (x.used[0] ? go(x.used[0].path) : copy(x))} right={(x) => (x.ref ? <IconButton icon="ph-copy-bold" label={`複製「${x.title}」的播放編號`} onPress={() => copy(x)} /> : null)} />
    </AdminScreen>
  );
}
