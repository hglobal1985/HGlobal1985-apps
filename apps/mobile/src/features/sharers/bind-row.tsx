import { useState } from "react";
import { View } from "react-native";
import { useApi, useSession } from "@/state/session";
import { AppText, Button, Pill } from "@/ui";
import { SharerBindSheet } from "./bind-sheet";

export type SharerRow = { key: string; name: string; courses: number; lessons: number; link: { memberSub: string; memberName: string } | null };
export const nameKeyOf = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 編輯教材時，分享者姓名下方的「綁定會員」（方案二，杜杜龍 2026-12-06）：只有超級管理員看得到；
 * 顯示這個名字有沒有綁定會員，按鈕開啟搜尋會員的面板。綁一次，所有同名課程一起生效。
 */
export function SharerBindRow({ name }: { name: string }) {
  const { member } = useSession();
  const isSuper = !!member?.titles.includes("超級管理員");
  const list = useApi<{ sharers: SharerRow[] }>(isSuper ? "/admin/sharers" : null);
  const [open, setOpen] = useState(false);
  const n = name.trim();
  if (!isSuper || !n) return null;
  const hit = list.data?.sharers.find((x) => x.key === nameKeyOf(n));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {hit?.link ? <Pill label={`✓ 已綁定 ${hit.link.memberName || "會員"}`} tone="success" /> : <Pill label="未綁定會員" tone="warning" />}
      <Button variant="secondary" icon="link-outline" label={hit?.link ? "更換綁定" : "綁定會員"} onPress={() => setOpen(true)} />
      {open ? <SharerBindSheet name={n} onClose={() => setOpen(false)} onDone={list.reload} /> : null}
      {hit ? <AppText variant="caption" tone="muted">{`出現在 ${hit.courses} 門課、${hit.lessons} 堂`}</AppText> : null}
    </View>
  );
}
