import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api, type CouplePeopleItem } from "@/api/client";
import { SuggestField } from "@/features/admin/suggest-input";
import { centerTitle } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon, LoadingLadybug } from "@/ui";
import { showFlash } from "@/ui/flash-notice";
import { ThumbFallback } from "@/ui/thumb-fallback";

/** personId＝連到中央「非會員人名簿」上的人（2026-12-11.7）；和 memberId 不會同時有值。 */
export type CoupleSide = { name: string; memberId: string | null; personId?: string | null };

/** 一列的小字：會員＝「會員｜獎銜｜中心」；未註冊＝「來源｜未註冊｜說明」（例如「行動大學｜未註冊｜上台者」）。 */
function lineOf(x: CouplePeopleItem): string {
  if (x.kind === "member") return ["會員", x.rankLabel, x.center ? centerTitle(x.center) : ""].filter(Boolean).join("｜");
  const src = x.sourceLabel || (x.source === "central" ? "夫妻名單" : x.source === "learn" ? "行動大學" : x.source);
  return [src, "未註冊", x.note].filter(Boolean).join("｜");
}

/**
 * 夫妻管理的名字欄（中央串接指令 2026-12-11.4，三、21、檢查清單 71）：名字關聯詞一律讀中央 GET .../assist/couples/people（不保存）。
 * - 點到欄位先列一次（空白＝最新會員），打字 200 毫秒後再查；每列有頭像（沒有就用 App 圖示）、名字、小字（會員或未註冊）。
 * - 選會員＝把 member_id 一起送出，欄位下方標示「已連到會員帳號」；選了之後又手動改字，就取消連結、只送名字。
 * - 人名簿上的人（2026-12-11.7，來源「人名簿」）：列上有「人名簿」小標籤；選了帶 person_id（不和 member_id 一起送），欄位下方標示「已連到人名簿」。
 * - 已經在某對夫妻裡的（couple 有值）變灰、寫「已和○○綁定」，點了只提示、不能選。
 * - 排除另一欄已選的人（同一個會員，或同一個未註冊名字）。
 */
export function CoupleNameField({ label, value, onChange, other, placeholder }: { label: string; value: CoupleSide; onChange: (v: CoupleSide) => void; other: CoupleSide; placeholder?: string }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  const [list, setList] = useState<CouplePeopleItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const q = value.name.trim();

  useEffect(() => {
    if (!focus) return;
    const my = ++seq.current;
    const t = setTimeout(() => {
      api<{ items: CouplePeopleItem[] }>("GET", `/assist/couples/people${q ? `?q=${encodeURIComponent(q.slice(0, 30))}` : ""}`)
        .then((r) => my === seq.current && (setList(r.items), setError(null)))
        .catch((e: Error) => my === seq.current && setError(e.message));
    }, list === null ? 0 : 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, q]);

  const shown = (list ?? []).filter((x) => !(other.memberId && x.memberId === other.memberId) && !(!x.memberId && !other.memberId && other.name.trim() && x.name === other.name.trim()));
  const pick = (x: CouplePeopleItem) => {
    if (x.couple) return showFlash({ icon: <Icon name="lock-closed" size={44} color={c.textMuted} />, title: `${x.name} 已經綁定`, body: `已和「${x.couple}」綁定，要先到那一對解除才能選` });
    const member = x.kind === "member" && !!x.memberId;
    onChange({ name: x.name, memberId: member ? x.memberId : null, personId: !member && x.personId ? x.personId : null });
    setFocus(false);
  };

  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" style={{ fontWeight: "700" }}>{label}</AppText>
      <SuggestField value={value.name} onChange={(v) => onChange({ name: v, memberId: null, personId: null })} onFocusChange={setFocus} placeholder={placeholder ?? "輸入名字，會列出會員與上台者"} accessibilityLabel={label} maxLength={50} />
      {value.memberId ? (
        <View style={styles.linked}>
          <Icon name="link-outline" size={16} color={c.accentText} />
          <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>已連到會員帳號（改字就會取消連結）</AppText>
        </View>
      ) : value.personId ? (
        <View style={styles.linked}>
          <RegistryTag />
          <AppText variant="caption" style={{ color: c.textMuted, fontWeight: "700" }}>已連到人名簿（改字就會取消連結）</AppText>
        </View>
      ) : null}
      {focus ? (
        <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
          {error ? <AppText variant="caption" tone="muted" style={{ padding: space.sm }}>{error}</AppText> : list === null ? <LoadingLadybug /> : !shown.length ? <AppText variant="caption" tone="muted" style={{ padding: space.sm }}>沒有符合的人，可以直接輸入名字（未註冊）</AppText> : null}
          <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {shown.map((x, i) => (
              <Pressable
                key={`${x.memberId ?? x.source}:${x.name}:${i}`}
                accessibilityRole="button"
                accessibilityLabel={x.couple ? `${x.name}，已和${x.couple}綁定，不能選` : `選用 ${x.name}，${lineOf(x)}`}
                onPress={() => pick(x)}
                style={[styles.row, i > 0 && { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }, x.couple ? { opacity: 0.45 } : null]}
              >
                <View style={[styles.avatar, { backgroundColor: c.surfaceMuted }]}>
                  {x.avatarUrl ? <Image source={{ uri: x.avatarUrl }} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : <ThumbFallback size={40} />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.nameRow}>
                    <AppText variant="body" numberOfLines={1} style={{ flexShrink: 1 }}>{x.name}</AppText>
                    {x.kind !== "member" && x.personId ? <RegistryTag /> : null}
                  </View>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>{x.couple ? `已和${x.couple}綁定` : lineOf(x)}</AppText>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** 「人名簿」小標籤：這個人在中央的非會員人名簿上（2026-12-11.7）。 */
export function RegistryTag() {
  const { c } = useTheme();
  return (
    <View style={[styles.tag, { borderColor: c.border }]} accessibilityLabel="人名簿">
      <Icon name="book-outline" size={12} color={c.textMuted} />
      <AppText variant="caption" tone="muted" style={{ fontSize: 11, lineHeight: 14 }}>人名簿</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  tag: { flexDirection: "row", alignItems: "center", gap: 2, borderWidth: 1, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  list: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  row: { minHeight: minTouch + 8, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: 6 },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden" },
  linked: { flexDirection: "row", alignItems: "center", gap: 4 },
});
