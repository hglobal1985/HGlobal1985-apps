import { View } from "react-native";
import { GUARD_PAGE, type GuardStatus } from "@/api/client";
import { openExternal } from "@/features/locker/locker-util";
import { usePoll } from "@/lib/poll";
import { isSuperAdmin } from "@/lib/roles";
import { useApi, useSession } from "@/state/session";
import { useLayout } from "@/theme/layout";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Icon } from "@/ui";

const two = (n: number) => String(n).padStart(2, "0");
/** 台灣時間「12/24 16:40」。 */
function twWhen(ms: number): string {
  const d = new Date(ms + 8 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}

/**
 * 「已自動暫停」橫幅（杜杜龍 2026-12-24 用量保全）：設定頁最上面、每一個設定功能頁的上方工具列下面都會出現；只有超級管理員看得到，沒有暫停就不佔位置。
 * 寫明原因，按鈕連到會員中心用量頁（杜杜龍在那裡按「恢復」）。每分鐘再看一次，沒在看就停。規則見 docs/rules/performance-ops.md「用量保全」。
 */
export function GuardBanner({ bar }: { /** 放在工具列下面（自己留左右邊距）。 */ bar?: boolean }) {
  const { member } = useSession();
  return isSuperAdmin(member) ? <Banner bar={bar} /> : null;
}

function Banner({ bar }: { bar?: boolean }) {
  const { c } = useTheme();
  const lay = useLayout();
  const { data, reload } = useApi<GuardStatus>("/admin/guard");
  usePoll(reload, true, 60_000);
  const p = data?.paused;
  if (!p) return null;
  const box = (
    <View accessibilityLiveRegion="polite" style={{ width: "100%", maxWidth: lay.readMax, backgroundColor: c.dangerSoft, borderColor: c.danger, borderWidth: 2, borderRadius: radius.md, padding: space.md, gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Icon name="pause-circle" size={26} color={c.danger} />
        <AppText variant="title" style={{ color: c.danger, flex: 1 }}>已自動暫停</AppText>
        <AppText variant="caption" tone="muted">{twWhen(p.at)} 起</AppText>
      </View>
      {p.reason ? <AppText style={{ fontWeight: "700" }}>原因：{p.reason}</AppText> : null}
      <AppText variant="callout">會花錢的背景工作先停下來（逐字稿、AI 整理、轉檔、同步…），已經排隊的都留著，恢復後會自動接著做。會員登入、看課程、報名、聊天、通知都照常。</AppText>
      <Button label="去會員中心按「恢復」" icon="open-outline" fullWidth onPress={() => openExternal(GUARD_PAGE)} />
    </View>
  );
  return bar ? <View style={{ backgroundColor: c.background, paddingHorizontal: lay.gutter, paddingTop: space.md, alignItems: "center" }}>{box}</View> : box;
}
