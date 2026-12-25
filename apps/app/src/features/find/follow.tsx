/** 訂閱鈕：系列、品牌、中心、頻道共用。按了就生效，再按一次取消；數字是真的人數。 */
import { api, errorText, mutate, refresh } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, flashText, Icon, Press, Text } from "@kit/ui";
import { count } from "@shared/text.ts";
import type { Follow } from "@shared/walk/find.ts";

type What = { kind: "series" | "brand" | "center" | "course" | "channel"; id: string };
/** path＝這一頁的資料網址（裡面有 follow 這一欄）：按了先改畫面，再送出去。 */
export function FollowButton({ kind, id, follow, path }: What & { follow: Follow; path: string }) {
  const { c, sz, sp } = useTheme();
  const { viewer } = useSession();
  const on = follow.on;
  const press = () => {
    if (!viewer) return void askLogin("登入後就能訂閱", "有新內容時會通知你。");
    const next = { on: !on, n: Math.max(0, follow.n + (on ? -1 : 1)) };
    void mutate<{ follow: Follow }, Follow>(path, (d) => ({ ...d, follow: next }), () => api("POST", "/follow", { kind, id, on: !on }))
      .then(() => {
        void refresh("/find", "/me");
        flashText(on ? "已取消訂閱" : "已訂閱，有新內容會通知你");
      })
      .catch((e) => flashText(errorText(e), "bad"));
  };
  return (
    <Press
      label={on ? "取消訂閱" : "訂閱"}
      aria-pressed={on}
      onPress={press}
      style={{ flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(44), paddingHorizontal: sp(16), borderRadius: 999, borderWidth: 2, borderColor: c.accent, backgroundColor: on ? c.accentSoft : c.accent }}
    >
      <Icon name={on ? "notifications" : "notifications-outline"} size={20} color={on ? c.accent : c.textOnAccent} />
      <Text bold style={{ color: on ? c.accent : c.textOnAccent }}>
        {on ? "已訂閱" : "訂閱"}
        {follow.n ? ` ${count(follow.n)}` : ""}
      </Text>
    </Press>
  );
}
