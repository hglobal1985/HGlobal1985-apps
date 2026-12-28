/**
 * 訂閱：全站（系列、品牌、中心、課程、頻道、標籤、個人頁、資料櫃）按下去做的事只有這一份，樣子是 kit 的 FollowBell。
 * 按了就生效，再按一次取消；幾人訂閱寫在名稱下面那一排數字。要多一種可以訂閱的頁，用 FollowButton，不可以自己另寫。
 */
import { FollowBell } from "@kit/content";
import { api, errorText, mutate, refresh } from "@kit/data";
import { useSession } from "@kit/session";
import { askLogin, flashText } from "@kit/ui";
import type { Follow } from "@shared/walk/find.ts";

/** path＝這一頁的資料網址（裡面有 follow 這一欄）：按了先改畫面，再送出去。 */
export type FollowProps = {
  kind: "series" | "brand" | "center" | "course" | "channel" | "tag";
  id: string;
  follow: Follow;
  path: string;
  /** follow 不在最外層的那一頁（標籤頁、資料櫃）：自己放進去。 */
  paint?: (d: never, next: Follow) => unknown;
  /** 現在不能訂閱的原因：灰色，按了說原因。 */
  off?: string;
};
export function FollowButton({ kind, id, follow, path, paint, off }: FollowProps) {
  const { state } = useSession();
  const on = follow.on;
  const press = () => {
    if (off) return flashText(off);
    // 只有確定沒登入才請他登入；還不知道是誰的照樣送，由伺服器決定。
    if (state === "guest") return void askLogin("登入後就能訂閱", "有新內容時會通知你。");
    const next = { on: !on, n: Math.max(0, follow.n + (on ? -1 : 1)) };
    void mutate<{ follow: Follow }, Follow>(path, (d) => (paint ? (paint(d as never, next) as typeof d) : { ...d, follow: next }), () => api("POST", "/follow", { kind, id, on: !on }))
      .then(() => {
        void refresh("/find", "/me", "/people", path);
        flashText(on ? "已取消訂閱" : "已訂閱，有新內容會通知你");
      })
      .catch((e) => flashText(errorText(e), "bad"));
  };
  return <FollowBell on={on} off={!!off} onPress={press} />;
}
