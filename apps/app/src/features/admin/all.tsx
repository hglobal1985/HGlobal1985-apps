/** 全部房間（手機下面第五格）。 */
import { useViewer } from "@kit/session";
import { ROOM_LOOK } from "./looks.ts";
import { Often } from "./often.tsx";
import { RoomCards } from "./room-cards.tsx";
import { roomPath, roomsOf } from "./rooms.ts";
import { AdminScreen } from "./screen.tsx";
import { roomCounts } from "./slots.ts";

export default function AllRooms() {
  const viewer = useViewer();
  const counts = roomCounts.use();
  const rooms = roomsOf(viewer).filter((r) => r.key !== "today");
  return (
    <AdminScreen title="全部" sub={`「今天」再加上這 ${rooms.length} 個房間`}>
      <Often />
      <RoomCards list={rooms.map((r) => ({ key: r.key, title: r.label, hint: r.hint, icon: ROOM_LOOK[r.key].on, tint: ROOM_LOOK[r.key].tint, href: roomPath(r.key), count: counts[r.key] }))} />
    </AdminScreen>
  );
}
