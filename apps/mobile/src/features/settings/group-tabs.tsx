import { router } from "expo-router";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { useModeProfile } from "@/lib/app-mode";
import { runGuarded } from "@/lib/unsaved-guard";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { SegmentTabs } from "@/ui";
import { canSeeItem, findSettingsRoute, touchRecent } from "./menu";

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
  const allowed = !!(hit && ctx && features.manageSection && canSeeItem(hit.item, { ...ctx, isHelper: true }));
  const path = hit?.item.path;
  useEffect(() => {
    if (allowed && path) touchRecent(path);
  }, [allowed, path]);
  if (!hit || !ctx || !features.manageSection) return null;
  const items = hit.group.items.filter((i) => i.route === route || canSeeItem(i, ctx));
  if (items.length < 2) return null;
  return (
    <View style={{ backgroundColor: c.background, paddingHorizontal: lay.gutter, paddingTop: space.sm + 2, paddingBottom: space.xs, alignItems: "center" }}>
      <View style={{ maxWidth: lay.readMax, width: "100%" }}>
        <SegmentTabs options={items.map((i) => ({ key: i.path, label: i.short }))} value={hit.item.path} onChange={(p) => (p === hit.item.path ? undefined : runGuarded(() => switchTo(p)))} />
      </View>
    </View>
  );
}
