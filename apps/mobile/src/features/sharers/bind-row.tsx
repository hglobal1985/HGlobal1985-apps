import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, useSession } from "@/state/session";
import { AppText, Button, Pill } from "@/ui";
import { SharerBindSheet } from "./bind-sheet";
import type { SharerPhoto } from "@/api/client";

export type SharerRow = { key: string; name: string; /** 名字與綁定會員暱稱的讀音（同音／錯字搜尋，杜杜龍 2026-12-10）。 */ sounds?: string[]; courses: number; lessons: number; lastDate?: string | null; code?: string | null; /** 臨時網址（speaker＋數字）：綁定後仍永遠有效。 */ tempCode?: string | null; /** 人物封面照（正式人物照，或最近一堂音檔的封面；杜杜龍 2026-12-07）。 */ photo?: SharerPhoto | null; /** 有會員把他填成上手白金／上手鑽石（幾位；杜杜龍 2026-12-12）。 */ upline?: { plat: number; diam: number }; link: { memberSub: string; memberName: string } | null };
export const nameKeyOf = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 編輯教材時，分享者姓名下方的「綁定會員」（方案二，杜杜龍 2026-12-06）：只有超級管理員看得到；
 * 顯示這個名字有沒有綁定會員，按鈕開啟搜尋會員的面板。綁一次，所有同名課程一起生效。
 */
export function SharerBindRow({ name, bound }: { name: string; /** 剛在上方關連詞點選會員而自動綁定的結果（立即顯示已綁定）。 */ bound?: { key: string; memberName: string } | null }) {
  const { member } = useSession();
  const isSuper = !!member?.titles.includes("超級管理員");
  const list = useApi<{ sharers: SharerRow[] }>(isSuper ? "/admin/sharers" : null);
  const [open, setOpen] = useState(false);
  // 剛綁定的結果先記在畫面上，立刻顯示「已綁定」，不用等重新讀取或儲存重進（杜杜龍 2026-12-05 回報）。
  const [just, setJust] = useState<{ key: string; memberName: string } | null>(null);
  useEffect(() => {
    if (bound) list.reload();
  }, [bound]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = name.trim();
  if (!isSuper || !n) return null;
  const key = nameKeyOf(n);
  const hit = list.data?.sharers.find((x) => x.key === key);
  const link = bound?.key === key ? { memberName: bound.memberName } : just?.key === key ? { memberName: just.memberName } : hit?.link;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {link ? <Pill label={`✓ 已綁定 ${link.memberName || "會員"}`} tone="success" /> : <Pill label="未綁定會員" tone="warning" />}
      <Button variant="secondary" icon="link-outline" label={link ? "更換綁定" : "綁定會員"} onPress={() => setOpen(true)} />
      {open ? <SharerBindSheet name={n} onClose={() => setOpen(false)} onDone={(m) => (setJust({ key, memberName: m.name }), list.reload())} /> : null}
      {hit && hit.lessons > 0 ? <AppText variant="caption" tone="muted">{`出現在 ${hit.courses} 門課、${hit.lessons} 堂`}</AppText> : null}
    </View>
  );
}
