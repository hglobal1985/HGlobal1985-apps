/** 一個房間裡有哪些頁。哪一區想讓房間一打開就是自己的畫面，就在 app/admin/ 放同名的路由檔（例 content.tsx），會優先用它。 */
import { useLocalSearchParams } from "expo-router";
import { useViewer } from "@kit/session";
import { EmptyState, type IconName } from "@kit/ui";
import { ROOMS } from "@shared/pages/index.ts";
import { ROOM_LOOK } from "./looks.ts";
import { RoomCards } from "./room-cards.tsx";
import { pagesIn } from "./rooms.ts";
import { AdminScreen } from "./screen.tsx";

export default function RoomPage() {
  const { room } = useLocalSearchParams<{ room: string }>();
  const viewer = useViewer();
  const r = ROOMS.find((x) => x.key === room);
  if (!r)
    return (
      <AdminScreen title="找不到這一頁">
        <EmptyState title="找不到這一頁" body="這個功能可能換了位置，按右上角的放大鏡找找看。" />
      </AdminScreen>
    );
  const look = ROOM_LOOK[r.key];
  const pages = pagesIn(r.key, viewer);
  return (
    <AdminScreen title={r.label} sub={r.hint}>
      {pages.length ? <RoomCards list={pages.map((p) => ({ key: p.code, title: p.title, hint: p.hint, icon: (p.icon as IconName | undefined) ?? look.on, tint: look.tint, href: p.path }))} /> : <EmptyState icon={look.on} title="這個房間還沒有你能用的功能" />}
    </AdminScreen>
  );
}
