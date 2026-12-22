import { usePathname } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import { FEEDBACK_FLAG, type FeedbackInfo } from "@/api/client";
import { useFeature } from "@/features/flags/use-feature";
import { lazyPart } from "@/lib/lazy-part";
import { useModeProfile } from "@/lib/app-mode";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { captureScreen, collectInfo, currentPage } from "./capture";

/** 這台裝置上次有登入（session.tsx 的 last-member 紀錄；網頁可以立刻讀到）。 */
const hadMember = () => {
  try {
    return typeof localStorage !== "undefined" && !!localStorage.getItem("hglobal:learn:last-member");
  } catch {
    return false;
  }
};

const FeedbackSheet = lazyPart(() => import("./feedback-sheet"), "FeedbackSheet");

/**
 * 全站左下角的「回報」小圓鈕（杜杜龍 2026-12-15；規則見 docs/rules/feedback.md）。
 * 放在 app/_layout.tsx 的頁面區（底部選單上方），每一頁都有；只有登入會員看得到（訪客、檢視身份時不顯示）。
 * 整個功能掛在功能開關 feedback_report：正式上線後到「設定 › 預覽版與功能開關」關掉，這顆鈕就整站消失，不用改程式。
 * 按下去：先在背景截下目前畫面（不顯示給會員看）、記下頁面資料，再打開回報面板。
 */
export function FeedbackButton() {
  const { c } = useTheme();
  const { member, ready } = useSession();
  // 還沒確認登入前（頁面還在讀、或卡住出不來），有上次登入的紀錄就先顯示，讓會員第一時間就能回報（杜杜龍 2026-12-15）。
  const knownMember = !!member || (!ready && hadMember());
  const on = useFeature(FEEDBACK_FLAG);
  const profile = useModeProfile();
  const mode = profile.key;
  // 至尊模式（杜杜龍 2026-12-15 同步）：按鈕放大、字固定大小（不再乘至尊字體倍數，才不會撐破圓鈕）。
  const big = profile.bigNav;
  const size = big ? 68 : SIZE;
  const [open, setOpen] = useState<{ shot: Promise<Blob | null>; page: string; info: Promise<FeedbackInfo> } | null>(null);
  const [busy, setBusy] = useState(false);
  // 聊天（底部選單「聊天」＝/notices，以及聊天室、好友、秘書信箱等 /chat/…）不顯示（杜杜龍 2026-12-18）：會蓋住聊天室左下角的「＋」。
  const path = usePathname();
  const inChat = path === "/notices" || path.startsWith("/notices/") || path === "/chat" || path.startsWith("/chat/");
  // 首頁短影音（/）一律不顯示（杜杜龍 2026-12-22）：會蓋住左下角的「看完整版」。
  if (!on || !knownMember || member?.viewAs || inChat || path === "/") return null;
  const press = async () => {
    if (busy) return;
    setBusy(true);
    const page = currentPage();
    // 截圖要在面板打開前拍完，才不會拍到面板自己；頁面資料同時準備。
    const blob = await captureScreen();
    setBusy(false);
    setOpen({ shot: Promise.resolve(blob), page, info: collectInfo(mode) });
  };
  return (
    <>
      {open ? null : (
        <View pointerEvents="box-none" style={styles.wrap} {...(Platform.OS === "web" ? { dataSet: { feedbackIgnore: "1" } } : null)}>
          <Pressable accessibilityRole="button" accessibilityLabel="回報問題或建議" onPress={() => void press()} disabled={busy} style={({ pressed }) => [styles.btn, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface, borderColor: c.accent, opacity: pressed ? 0.7 : 0.92 }]}>
            {busy ? <ActivityIndicator size="small" color={c.accent} /> : <Icon name="warning-outline" size={big ? 30 : 22} color={c.accent} {...({ uiOnly: true } as object)} />}
            <AppText {...({ dataSet: { uiOnly: "" } } as object)} style={[styles.label, big ? { fontSize: 15, lineHeight: 18 } : null, { color: c.accent }]}>回報</AppText>
          </Pressable>
        </View>
      )}
      {open ? <FeedbackSheet shot={open.shot} page={open.page} info={open.info} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const SIZE = 48;
const styles = StyleSheet.create({
  // 位置：左下角（杜杜龍 2026-12-15 指定；右下角留給「回到頁首」與＋）。高度和右下角的回到頁首鈕對齊。
  wrap: { position: "absolute", left: space.lg + 6, bottom: space.lg + 6, zIndex: 18 },
  btn: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1.5, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  label: { fontSize: 11, lineHeight: 13, fontWeight: "800" },
});
