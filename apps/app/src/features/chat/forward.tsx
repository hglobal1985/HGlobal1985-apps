/** 站內分享：把選的訊息（或別頁給的一段文字、檔案、名片）送給聊天的人。人多的在背景送完。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { flashText } from "@kit/ui";
import { CHAT_SHARE_MAX, type ChatAs, type ChatDraft } from "@shared/chat.ts";
import { homeChanged } from "./home-store.ts";
import { Picker } from "./picker.tsx";

export type ForwardProps = { from?: { id: number; seqs: number[] }; items?: ChatDraft[]; as?: ChatAs; onClose: (done: boolean) => void };
export default function Forward({ from, items, as, onClose }: ForwardProps) {
  // 斷線後再按一次還是同一次分享：帶一樣的編號，大家才不會收到兩份。
  const [tag] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);
  return (
    <Picker
      title="分享給誰"
      button="分享"
      most={CHAT_SHARE_MAX.people}
      note="可以打一句話，和內容一起送出"
      onClose={() => onClose(false)}
      onDone={async (people, note) => {
        try {
          const r = await api<{ sent: number; later: boolean }>("POST", "/chat/share", { to: people.map((p) => p.id), ...(from ? { from } : { items }), note, as, tag });
          const out = people.length - r.sent;
          flashText(r.later ? `正在分享給 ${r.sent} 位，會在背景送完` : !r.sent ? "這幾位還不是你的好友，沒有送出去" : people.length === 1 ? `已分享給${people[0]!.name}` : out > 0 ? `已分享給 ${r.sent} 位，另外 ${out} 位還不是好友` : `已分享給 ${r.sent} 位`, r.sent ? "good" : "bad");
          homeChanged();
          onClose(true);
          return true;
        } catch (e) {
          flashText(errorText(e), "bad");
          return false;
        }
      }}
    />
  );
}
