import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { StaticRankBadge, type BadgeArt } from "@/features/rank-badge";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, LoadingView, NoticeBox, Pill, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Choice = { id: string; label: string; isDefault: boolean; preview: (BadgeArt & { url: string }) | null };
type View_ = { set: string; chosen: boolean; defaultSet: string; sample: boolean; sets: Choice[] };

/**
 * 我的獎章樣式（串接指令 2026-12-09.12，杜杜龍 2026-12-09）：獎章圖有三個版本，會員選一個，你在所有寰宇 App 看到的獎章（自己的和別人的）都換成那個版本；**只有自己看得到**，別人看到的是他自己選的（串接指令 2026-12-09.13）。
 * 版本清單與示意圖都即時讀會員中心（不寫死）；**點一下就存**（沒有另外的儲存鈕，所以沒有「離開會遺失」的問題）；存檔失敗退回原本的選擇並提示。
 * 選預設版本＝送 null（之後杜杜龍換預設版本時跟著換）。
 */
export default function BadgeSetScreen() {
  const { c } = useTheme();
  const { member, reloadMember } = useSession();
  const { data, error, reload } = useApi<View_>(member && !member.demo ? "/me/badge-set" : null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) setPicked(data.set);
  }, [data]);
  if (!member || member.demo) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="請先用會員帳號登入" /></Screen>;
  if (!data) return <Screen header={false}>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;

  const choose = async (s: Choice) => {
    if (busy || s.id === picked) return;
    const before = picked;
    setPicked(s.id);
    setBusy(true);
    try {
      await api("PUT", "/me/badge-set", { set: s.id === data.defaultSet ? null : s.id });
      flashText(`已換成「${s.label}」`);
      void reloadMember(); // 個人資訊卡的獎章立刻換新版本
    } catch (e) {
      setPicked(before);
      flashText(e instanceof Error ? e.message : "儲存失敗，請稍後再試");
    }
    setBusy(false);
  };

  return (
    <Screen header={false}>
      <Section title="選擇獎章樣式">
        <AppText tone="muted">點一下就換。只有你自己看得到：你在所有寰宇 App 看到的獎章（包含別人的）都會換成這一套；別人看到的是他自己選的樣式。</AppText>
        {data.sample ? <NoticeBox tone="info" text="你目前沒有獎章，先用鑽石獎章示意各版本的樣子。" /> : null}
        <View style={styles.row}>
          {data.sets.map((s) => {
            const on = s.id === picked;
            return (
              <Pressable
                key={s.id}
                onPress={() => void choose(s)}
                disabled={busy}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: busy }}
                accessibilityLabel={`${s.label}${s.isDefault ? "（預設）" : ""}`}
                style={[styles.card, { borderColor: on ? c.accentText : c.border, borderWidth: on ? 2 : 1, backgroundColor: on ? c.accentSoft : c.surface }]}
              >
                <View style={styles.art}>{s.preview ? <StaticRankBadge url={s.preview.url} height={120} art={s.preview} label={s.label} maxWidth={96} /> : <AppText tone="muted">沒有圖</AppText>}</View>
                <AppText variant="headline" style={{ textAlign: "center" }}>{s.label}</AppText>
                {s.isDefault ? <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>預設</AppText> : null}
                <View style={{ minHeight: 26, justifyContent: "center" }}>{on ? <Pill label="使用中" tone="accent" /> : null}</View>
              </Pressable>
            );
          })}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  card: { flex: 1, minHeight: 200, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.xs, alignItems: "center", gap: space.xs },
  art: { height: 130, justifyContent: "flex-end", alignItems: "center" },
});
