import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { StaticRankBadge, type BadgeArt } from "@/features/rank-badge";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { useLayout } from "@/theme/layout";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, LoadingView, NoticeBox, Pill, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Choice = { id: string; label: string; isDefault: boolean; preview: (BadgeArt & { url: string }) | null };
type View_ = { set: string; chosen: boolean; defaultSet: string; sample: boolean; sets: Choice[] };

/**
 * 我的獎章樣式（串接指令 2026-12-09.12，杜杜龍 2026-12-09）：獎章圖有三個版本，會員選一個，你在所有寰宇 App 看到的獎章（自己的和別人的）都換成那個版本；**只有自己看得到**，別人看到的是他自己選的（串接指令 2026-12-09.13）。
 * 版本清單與示意圖都即時讀會員中心（不寫死）；**點一下就存**（沒有另外的儲存鈕，所以沒有「離開會遺失」的問題）；存檔失敗退回原本的選擇並提示。
 * 選預設版本＝送 null（之後杜杜龍換預設版本時跟著換）。
 * 版面（杜杜龍 2026-12-09）：三個樣式**上下排列**，每個一整列：左邊獎章示意圖（固定寬的欄位、置中）、右邊名稱與「預設／使用中」，整列都可以點。
 * **一個畫面放得下、不用捲動**（杜杜龍 2026-12-09「不要超出一頁要在一個畫面內」）：量出捲動區可用高度（`viewH`）與上方說明的高度（`headH`），
 * 每張樣式卡的高度＝剩下的高度平分（最高 `CARD_MAX`、最低 `CARD_MIN`），獎章示意圖跟著等比例縮小（三套之間的大小比例不變）；
 * 畫面真的太矮（例如手機打橫）才退回可以捲動。頁面標題已經是「我的獎章樣式」，不再重複一個「選擇獎章樣式」標題。
 */
export default function BadgeSetScreen() {
  const { c } = useTheme();
  const { member, reloadMember } = useSession();
  const { data, error, reload } = useApi<View_>(member && !member.demo ? "/me/badge-set" : null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lay = useLayout();
  const [viewH, setViewH] = useState(0);
  const [headH, setHeadH] = useState(0);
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

  // 卡片高度＝可用高度扣掉上下留白、說明、間距後平分；還沒量到就先用最高。
  const n = Math.max(1, data.sets.length);
  const free = viewH && headH ? viewH - PAD_TOP - PAD_BOTTOM - headH - space.md - space.sm * (n - 1) : 0;
  const cardH = free ? Math.max(CARD_MIN, Math.min(CARD_MAX, Math.floor(free / n))) : CARD_MAX;
  const k = Math.min(1, (cardH - space.sm * 2) / ART_MAX_H); // 示意圖縮放比例（三套一起縮，比例不變）

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} onLayout={(e) => setViewH(Math.floor(e.nativeEvent.layout.height))} contentContainerStyle={{ paddingHorizontal: lay.gutter, paddingTop: PAD_TOP, paddingBottom: PAD_BOTTOM, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: lay.readMax, gap: space.md }}>
        <View onLayout={(e) => setHeadH(Math.ceil(e.nativeEvent.layout.height))} style={{ gap: space.sm }}>
          <AppText tone="muted" variant="callout">點一下就換。只有你自己看得到：你在所有寰宇 App 看到的獎章（包含別人的）都會換成這一套；別人看到的是他自己選的樣式。</AppText>
          {data.sample ? <NoticeBox tone="info" text="你目前沒有獎章，先用鑽石獎章示意各版本的樣子。" /> : null}
        </View>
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
                style={[styles.card, { height: cardH, borderColor: on ? c.accentText : c.border, borderWidth: on ? 2 : 1, backgroundColor: on ? c.accentSoft : c.surface }]}
              >
                <View style={[styles.art, { width: Math.max(56, Math.round(ART_COL * k)) }]}>{s.preview ? <StaticRankBadge url={s.preview.url} width={Math.round(BIG * k)} art={s.preview} label={s.label} /> : <AppText tone="muted">沒有圖</AppText>}</View>
                <View style={styles.text}>
                  <AppText variant="headline" numberOfLines={2}>{s.label}</AppText>
                  {s.isDefault || on ? (
                    <View style={styles.tags}>
                      {s.isDefault ? <AppText variant="caption" tone="muted">預設</AppText> : null}
                      {on ? <Pill label="使用中" tone="accent" /> : null}
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

/** 示意圖的基準寬：全站獎章基準 48 的 1.5 倍，三套之間的大小比例和其他畫面一樣（欄位寬、最高也照同一比例）。畫面矮時整組等比例縮小。 */
const BIG = 72;
/** 基準寬 72 時示意圖最高 120（BADGE_MAX_H 80 × 1.5）、欄位寬 84。 */
const ART_MAX_H = 120;
const ART_COL = 84;
/** 樣式卡高度：最高 136（示意圖 120 加上下留白）、最低 88（再矮名稱與「使用中」就擠了，畫面太矮時改成可以捲動）。 */
const CARD_MAX = 136;
const CARD_MIN = 88;
const PAD_TOP = space.lg;
const PAD_BOTTOM = space.lg;

const styles = StyleSheet.create({
  row: { flexDirection: "column", gap: space.sm },
  card: { flexDirection: "row", borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md, alignItems: "center", gap: space.md },
  art: { alignSelf: "stretch", justifyContent: "center", alignItems: "center" },
  text: { flex: 1, gap: space.xs },
  tags: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
});
