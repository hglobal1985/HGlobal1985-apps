import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { useModeProfile } from "@/lib/app-mode";
import { isSuperAdmin } from "@/lib/roles";
import { useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon, NoticeBox, TopBarButton } from "@/ui";
import { pageLevel } from "./access";
import { permPageOf } from "./contract";
import { openSheet, permState, startEdit, stopEdit, usePermState } from "./store";

/**
 * 設定功能頁上方工具列右邊的「編輯」按鈕（杜杜龍 2026-12-10：設定裡所有頁面都要有，讓超級管理員分配這一頁每個功能的使用權限）。
 * 只有超級管理員看得到；按下去進入這一頁的「權限編輯模式」（再按「完成」離開）。
 * 固定只有超級管理員能用的頁面（備份還原、職務指派…）按了只會說明為什麼不開放分配。
 * 放在 app/_layout.tsx 的全站標題列，頁面本身不用寫任何程式；新增設定功能頁只要登記進權限總表（contract/perm.ts）就會自動出現。
 */
export function PermEditButton({ route }: { route: string }) {
  const { member } = useSession();
  const { features } = useModeProfile();
  const s = usePermState();
  const page = permPageOf(route);
  if (!page || !features.manageSection || !isSuperAdmin(member)) return null;
  const on = s.editing === route;
  return (
    <TopBarButton
      label={on ? "完成" : "編輯"}
      iconName={on ? "checkmark-circle-outline" : page.kind === "locked" ? "lock-closed-outline" : "key-outline"}
      accessibilityLabel={on ? "完成權限設定" : "編輯這一頁的使用權限"}
      onPress={() => (on ? stopEdit() : page.kind === "locked" ? openSheet({ type: "page", route }) : startEdit(route))}
    />
  );
}

/**
 * 標題列下方的那一條：
 * - 權限編輯模式：橘色說明＋「這一頁誰可以用」（頁面層級的設定入口）；
 * - 登入者在這一頁「只能看」：一行說明（伺服器也會擋下修改）。
 * 離開頁面（返回、換到同組的另一頁）就自動結束編輯模式。
 */
export function PermEditBar({ route }: { route: string }) {
  const { c } = useTheme();
  const lay = useLayout();
  const { member } = useSession();
  const s = usePermState();
  const page = permPageOf(route);
  useEffect(
    () => () => {
      if (permState().editing === route) stopEdit();
    },
    [route],
  );
  if (!page) return null;
  if (s.editing === route) {
    const n = Object.keys(s.rules.pages[page.route] ?? {}).length;
    return (
      <View style={{ backgroundColor: c.warningSoft, borderBottomWidth: 2, borderBottomColor: c.warning, paddingHorizontal: lay.gutter, paddingVertical: space.sm, alignItems: "center" }}>
        <View style={{ maxWidth: lay.readMax, width: "100%", gap: space.sm }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <Icon name="key" size={18} color={c.warning} />
            <AppText variant="callout" style={{ color: c.warning, fontWeight: "800", flex: 1 }}>
              權限編輯中：點橘色鑰匙或任何按鈕，設定誰看得到
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`設定「${page.title}」這一頁誰可以用`}
            onPress={() => openSheet({ type: "page", route })}
            style={({ pressed }) => [{ minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: c.warning }, pressed && { opacity: 0.8 }]}
          >
            <Icon name="people" size={20} color={c.warningSoft} />
            <AppText variant="headline" numberOfLines={1} style={{ color: c.warningSoft, fontWeight: "800", flex: 1 }}>
              這一頁誰可以用
            </AppText>
            <AppText variant="callout" numberOfLines={1} style={{ color: c.warningSoft, fontWeight: "700" }}>
              {s.loading ? "讀取中…" : n ? `已設定 ${n} 個身分` : "照預設"}
            </AppText>
            <Icon name="chevron-forward" size={20} color={c.warningSoft} />
          </Pressable>
          {s.error ? <NoticeBox tone="danger" text={`讀不到權限設定：${s.error}`} /> : null}
        </View>
      </View>
    );
  }
  if (pageLevel(member, route) === "view") {
    return (
      <View style={{ backgroundColor: c.background, paddingHorizontal: lay.gutter, paddingTop: space.sm, alignItems: "center" }}>
        <View style={{ maxWidth: lay.readMax, width: "100%" }}>
          <NoticeBox text="你只能查看這一頁，不能修改。" />
        </View>
      </View>
    );
  }
  return null;
}
