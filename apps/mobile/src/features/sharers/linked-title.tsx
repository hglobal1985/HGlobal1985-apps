import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { space } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";

/**
 * 上台者已綁定會員 → 教材的「職稱」鎖住（杜杜龍 2026-12-10）：
 * 「新增／編輯教材時，如果上台者已經是綁定的會員，則職稱鎖住灰色不允許填寫修改，但要顯示該會員資料的職稱；
 *  點擊堅持要修改，則彈出視窗，顯示簡易說明要如何修改的規則和正確管道。」
 * 是否綁定與會員職稱來自 `/admin/sharer-profile?name=`（linked、title＝會員的全部職稱）；同一個名字只查一次（記在記憶體）。
 */
export type SharerLink = { linked: boolean; title: string; /** 前台顯示的名字＝真實姓名（人名簿與會員資料共用同一個欄位，杜杜龍 2026-12-13）；沒有＝空白。 */ shown: string; /** 他資料上目前最新的獎銜（杜杜龍 2026-12-13）。 */ latestRank: string; /** 他資料上的全部職稱（「、」接起來）。 */ profileTitle: string; /** 人物照網址（兩張以上輪播）；沒有人物照用會員大頭照。 */ avatars: string[] };
const cache = new Map<string, SharerLink>();
const keyOf = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 讀一位上台者是否已綁定會員（打字時等 0.4 秒再查）；refresh 改變就重查（剛綁定完用）。 */
export function useSharerLink(name: string, refresh = 0): SharerLink | null {
  const k = keyOf(name);
  const [v, setV] = useState<SharerLink | null>(() => (k ? (cache.get(k) ?? null) : null));
  useEffect(() => {
    if (!k) return setV(null);
    if (refresh === 0 && cache.has(k)) return setV(cache.get(k)!);
    let live = true;
    const t = setTimeout(() => {
      api<{ linked?: boolean; title?: string; shown?: string; latestRank?: string; profileTitle?: string; avatars?: string[] }>("GET", `/admin/sharer-profile?name=${encodeURIComponent(name.trim())}`)
        .then((p) => {
          const r = { linked: !!p.linked, title: p.linked ? (p.title ?? "") : "", shown: p.shown ?? "", latestRank: p.latestRank ?? "", profileTitle: p.profileTitle ?? "", avatars: p.avatars ?? [] };
          cache.set(k, r);
          if (live) setV(r);
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [k, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  return k ? v : null;
}
/** 剛綁定或解除綁定後清掉記憶，下次重新查。 */
export const forgetSharerLink = (name: string) => cache.delete(keyOf(name));

/** 「職稱為什麼不能改、要去哪裡改」的說明面板。 */
export function LinkedTitleHelp({ name, onClose }: { name: string; onClose: () => void }) {
  const who = name.trim() || "這位上台者";
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: space.md, padding: space.lg }}>
        <AppText variant="headline">職稱要到會員資料修改</AppText>
        <AppText variant="body">{`「${who}」已經綁定會員，職稱一律以他的會員基本資料為準，教材這裡不能單獨修改。`}</AppText>
        <View style={{ gap: space.sm }}>
          <AppText variant="callout" style={{ fontWeight: "700" }}>
            正確的修改管道
          </AppText>
          <AppText variant="body">① 本人：到底部選單「我」，點自己的名字，打開基本資料修改「職稱」。</AppText>
          <AppText variant="body">② 超級管理員：到「人物」頁點他的名字或獎銜，代替他修改基本資料。</AppText>
          <AppText variant="body">③ 協助窗口（例如中心審核員）：在協助窗口找到這位會員代為修改。</AppText>
        </View>
        <AppText variant="body">改好之後，全站有他上台的教材都會自動換成新的職稱；有好幾個職稱會每 1 秒輪播一個。</AppText>
        <AppText variant="callout" tone="muted">
          如果是綁錯人，請到「設定 › 分享者與會員綁定」解除綁定，職稱就能在教材這裡自己填。
        </AppText>
        <Button label="知道了" onPress={onClose} fullWidth />
      </View>
    </BottomSheet>
  );
}
