/** 名單條上的工具列（左右滑、長按、「⋯」都是這一種）：釘選、把他加到自己的分類、隱藏。按了就生效，五秒內可以復原；系統自動分的不能移出。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { flashText, SlideTools, undoBar, type SlideAct } from "@kit/ui";
import { CHAT_OWN_TABS, CHAT_TAB_LABEL, type ChatOwnTab, type ChatRow } from "@shared/chat.ts";
import { hideChat } from "./hide.ts";
import { homeChanged } from "./home-store.ts";
import { tagLook } from "./tag-look.ts";

const ICON = { friend: ["heart-outline", "heart"], center: ["business-outline", "business"], up: ["arrow-up-circle-outline", "arrow-up-circle"], down: ["arrow-down-circle-outline", "arrow-down-circle"] } as const;
export default function Tools({ row, close }: { row: ChatRow; close: () => void }) {
  const { peer } = row;
  const [own, setOwn] = useState<readonly ChatOwnTab[]>(row.own);
  const [pinned, setPinned] = useState(row.pinned);
  const pin = async (on: boolean) => {
    // 還沒聊過的人也可以釘選：先開好對話。
    const id = row.id ?? (await api<{ id: number }>("POST", "/chat/open", { to: peer.id })).id;
    await api("POST", `/chat/${id}/pin`, { on });
    homeChanged();
  };
  const tag = async (tab: ChatOwnTab, on: boolean) => {
    const r = await api<{ own: ChatOwnTab[] }>("POST", "/chat/tag", { id: peer.id, tab, on });
    setOwn(r.own);
    homeChanged();
  };
  /** 先變樣子、再送出；成功了給「復原」，失敗就變回來、說原因。 */
  const go = async (say: string, send: () => Promise<void>, back: () => void, undo: () => Promise<void>) => {
    try {
      await send();
      undoBar(say, undo);
    } catch (e) {
      back();
      flashText(errorText(e), "bad");
    }
  };
  const acts: SlideAct[] = [
    {
      key: "pin",
      label: "釘選",
      icon: pinned ? "pin" : "pin-outline",
      on: pinned,
      onPress: () => {
        const on = !pinned;
        setPinned(on);
        // 釘選以後這一列會換位置，先收起來。
        close();
        void go(on ? `已釘選 ${peer.name}` : `已取消釘選 ${peer.name}`, () => pin(on), () => setPinned(!on), () => pin(!on));
      },
    },
    ...CHAT_OWN_TABS.map((t): SlideAct => {
      const { on, why } = tagLook(t, own, row.auto);
      const name = CHAT_TAB_LABEL[t];
      return {
        key: t,
        label: name,
        icon: ICON[t][on ? 1 : 0],
        on,
        why: peer.gone ? "他已經刪除帳號，不用再分類" : why,
        onPress: () => {
          const was = own;
          setOwn(on ? own.filter((x) => x !== t) : [...own, t]);
          void go(on ? `已把 ${peer.name} 移出「${name}」` : `已把 ${peer.name} 加到「${name}」`, () => tag(t, !on), () => setOwn(was), () => tag(t, on));
        },
      };
    }),
    {
      key: "hide",
      label: "隱藏",
      icon: "eye-off-outline",
      onPress: () => {
        close();
        void hideChat(peer, true);
      },
    },
  ];
  return <SlideTools acts={acts} />;
}
