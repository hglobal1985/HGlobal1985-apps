import { router } from "expo-router";
import { useEffect } from "react";
import { Platform, Pressable, View } from "react-native";
import { useModeProfile } from "@/lib/app-mode";
import { noteSwap } from "@/lib/nav-trail";
import { runGuarded } from "@/lib/unsaved-guard";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, SegmentTabs } from "@/ui";
import { canSeeItem, findSettingsRoute, tabEntries, touchRecent } from "./menu";

/**
 * 設定功能頁上方的「同組分頁」（杜杜龍 2026-12-08，設定頁整合）：放在全站上方返回工具列的正下方（app/_layout.tsx 的 Stack header），固定不跟著捲動。
 * 目前這一頁屬於功能總表（menu.ts）的哪一組，就列出同組裡這個人看得到的功能；點分頁＝換到那一頁（取代目前這頁，按返回一樣回設定頁）。
 * 有未儲存的修改時走 runGuarded：先跳出「儲存／放棄／繼續編輯」（和返回、底部選單同一套，不可繞過）。
 * 順便記「常用」：開過哪個設定功能頁，設定頁的常用就把它排到最前面。
 */
/**
 * 換到同組的另一頁（取代目前這頁）。網頁上剛按完「儲存後離開／放棄修改並離開」時，未儲存攔截（useUnsavedPrompt）多記的那一筆瀏覽紀錄還在退，
 * 這時馬上換頁會被它退回原頁；所以等那一筆退掉（最多等 1 秒）再換。
 */
function switchTo(path: string): void {
  noteSwap(); // 切同組分頁＝同一頁裡換標籤：按返回要回到真正的上一頁，不是上一個標籤
  if (Platform.OS !== "web" || typeof window === "undefined") return router.replace(path as never);
  let n = 0;
  const tick = () => {
    if ((window.history.state as { hgDirty?: number } | null)?.hgDirty && n++ < 20) return void setTimeout(tick, 50);
    router.replace(path as never);
  };
  setTimeout(tick, 0);
}

export function SettingsGroupTabs({ route }: { route: string }) {
  const { c } = useTheme();
  const lay = useLayout();
  const { member } = useSession();
  const { features } = useModeProfile();
  const hit = findSettingsRoute(route);
  // 只有「人員與權限」這一組需要先問中央能不能指派職務（任何非 200 都當沒有）。
  const staff = useApi<{ available: boolean }>(member && hit?.group.key === "people" ? "/staff-roles/access" : null);
  const ctx = member ? { member, isWeb: Platform.OS === "web", isHelper: false, staff: !!staff.data?.available } : null;
  const allowed = !!(hit && ctx && features.manageSection && canSeeItem(hit.item, { ...ctx, isHelper: true, isLeader: true }));
  const path = hit?.item.path;
  useEffect(() => {
    if (allowed && path) touchRecent(path);
  }, [allowed, path]);
  if (!hit || !ctx || !features.manageSection) return null;
  const visible = hit.group.items.filter((i) => i.route === route || canSeeItem(i, ctx));
  // 家族合併（杜杜龍 2026-12-16 後台整併）：同一家族在第一排只佔一格；目前這頁屬於家族時，第二排列出家族裡的頁。
  const items = tabEntries(visible);
  const current = items.find((e) => e.items.some((i) => i.path === hit.item.path));
  const famTabs = current && current.items.length > 1 ? current.items : [];
  if (items.length < 2 && famTabs.length < 2) return null;
  const pick = (p: string) => (p === hit.item.path ? undefined : runGuarded(() => switchTo(p)));
  // 每列幾個（杜杜龍 2026-12-17「分類按鈕太擠」）：3 個以內一列；4 個以上分成多列、每列最多 3 個再平均分配（4 個＝2＋2、5 個＝3＋2、6 個＝3＋3），每格夠寬、名稱完整。
  const cols = Math.ceil(items.length / Math.ceil(items.length / 3));
  const on = current?.key;
  return (
    <View style={{ backgroundColor: c.background, paddingHorizontal: lay.gutter, paddingTop: space.md, paddingBottom: space.sm, alignItems: "center" }}>
      <View style={{ maxWidth: lay.readMax, width: "100%" }}>
        {items.length < 2 ? null : items.length <= 3 ? (
          <SegmentTabs options={items.map((i) => ({ key: i.key, label: i.short }))} value={on ?? ""} onChange={(k) => pick(items.find((i) => i.key === k)?.path ?? hit.item.path)} />
        ) : (
          // 超過 4 個分頁時（杜杜龍 2026-12-11：一列擠 6 個變成「品牌…縮圖…」看不懂）：改成多列，每列最多 4 個、各列平均分配，名稱完整顯示。
          <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", borderRadius: radius.md, padding: 4, rowGap: 4, backgroundColor: c.surfaceMuted }}>
            {items.map((i) => {
              const sel = i.key === on;
              return (
                <Pressable key={i.key} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={i.short} onPress={() => pick(i.path)} style={{ width: `${100 / cols}%`, minHeight: 44, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm, backgroundColor: sel ? c.accent : "transparent" }}>
                  <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", color: sel ? c.textOnAccent : c.text }}>
                    {i.short}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        )}
        {famTabs.length > 1 ? (
          // 家族分頁（第二排）：例如「負責人指派」裡的協助窗口／審核人員。
          <View style={{ marginTop: items.length < 2 ? 0 : space.sm }}>
            <SegmentTabs options={famTabs.map((i) => ({ key: i.path, label: i.short }))} value={hit.item.path} onChange={pick} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
