/** 長按名單：釘選、把他加到自己的分類。按了就生效；系統自動分的打勾、灰色，不能移出。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { BottomSheet, flashText, SheetRow } from "@kit/ui";
import { CHAT_OWN_TABS, CHAT_PIN_MAX, CHAT_TAB_LABEL, type ChatOwnTab, type ChatRow } from "@shared/chat.ts";
import { homeChanged } from "./home-store.ts";

const ICON = { friend: "heart-outline", center: "business-outline", up: "arrow-up-circle-outline", down: "arrow-down-circle-outline" } as const;
export default function TagSheet({ row, onClose }: { row: ChatRow; onClose: () => void }) {
  const { peer } = row;
  const [own, setOwn] = useState<readonly ChatOwnTab[]>(row.own);
  const [pinned, setPinned] = useState(row.pinned);
  const inOther = own.length + row.auto.length > 0;
  const pin = async () => {
    const on = !pinned;
    setPinned(on);
    try {
      // 還沒聊過的人也可以釘選：先開好對話。
      const id = row.id ?? (await api<{ id: number }>("POST", "/chat/open", { to: peer.id })).id;
      await api("POST", `/chat/${id}/pin`, { on });
      homeChanged();
    } catch (e) {
      setPinned(!on);
      flashText(errorText(e), "bad");
    }
  };
  const tag = async (tab: ChatOwnTab) => {
    const on = !own.includes(tab);
    const was = own;
    setOwn(on ? [...own, tab] : own.filter((x) => x !== tab));
    try {
      const r = await api<{ own: ChatOwnTab[] }>("POST", "/chat/tag", { id: peer.id, tab, on });
      setOwn(r.own);
      homeChanged();
    } catch (e) {
      setOwn(was);
      flashText(errorText(e), "bad");
    }
  };
  return (
    <BottomSheet title={peer.name} subtitle={`分類只有你自己看得到；最多釘選 ${CHAT_PIN_MAX} 位`} onClose={onClose}>
      <SheetRow icon="pin-outline" title={pinned ? "取消釘選" : "釘選在最上面"} selected={pinned} onPress={() => void pin()} />
      {CHAT_OWN_TABS.map((t) => {
        const auto = row.auto.includes(t);
        // 在其他分類裡的人都會列在好友，單獨拿掉好友沒有用。
        const stuck = t === "friend" && !auto && !own.includes("friend") && inOther;
        const on = auto || own.includes(t) || stuck;
        return <SheetRow key={t} icon={ICON[t]} title={`${on ? "在" : "加到"}「${CHAT_TAB_LABEL[t]}」`} selected={on} why={auto ? "系統自動分類的，不能移出" : stuck ? "在其他分類裡的人，都會列在好友" : undefined} disabled={auto || stuck} onPress={() => void tag(t)} />;
      })}
    </BottomSheet>
  );
}
