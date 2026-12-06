import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { confirmAsk } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { centerTitle } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText } from "@/ui";
import { flashText } from "@/ui/flash-notice";

export type MemberHit = { sub: string; name: string; legalName: string; avatar: string | null; center: string };

/**
 * 把分享者的名字綁到一位會員（方案二，杜杜龍 2026-12-06）：搜尋會員（本名優先、其次暱稱，杜杜龍 2026-12-05）、點選、確認。
 * 綁定以「名字」為單位：這個名字在所有課程裡一起生效。只有超級管理員（後端檢查）。
 */
export function SharerBindSheet({ name, onClose, onDone }: { name: string; onClose: () => void; onDone: (m: MemberHit) => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState(name);
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = q.trim();
    if (!t) return void setHits(null);
    let alive = true;
    const timer = setTimeout(() => {
      api<{ members: MemberHit[] }>("GET", `/admin/recipe-authors?q=${encodeURIComponent(t)}`)
        .then((r) => alive && setHits(r.members))
        .catch((e: Error) => alive && (setHits([]), flashText(e.message)));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q]);
  const pick = async (m: MemberHit) => {
    if (busy) return;
    if (!(await confirmAsk("綁定會員", `把分享者「${name}」綁定給會員「${m.name}」${m.center ? `（${centerTitle(m.center)}）` : ""}？之後他分享過的課程，他本人不用審核就能看全部教材，並出現「我的成功經驗」。`, "綁定"))) return;
    setBusy(true);
    try {
      await api("POST", "/admin/sharers/link", { name, memberSub: m.sub, memberName: m.name });
      flashText(`已綁定「${name}」→「${m.name}」`);
      onDone(m);
      onClose();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={`綁定會員：${name}`} onClose={onClose} hideSave>
      <AppText variant="callout" tone="muted">
        先列「本名」相符的會員，再列暱稱相符的（本名只找得到用過行動大學的會員；暱稱 2 個字以上可找到所有會員）。確認本名與中心再點選，避免同名同姓綁錯人。
      </AppText>
      <TextInput value={q} onChangeText={setQ} autoFocus placeholder="輸入本名或暱稱" placeholderTextColor={c.textMuted} accessibilityLabel="搜尋會員" style={[styles.input, { borderColor: c.accent, color: c.text, backgroundColor: c.surface }]} />
      {q.trim() && hits === null ? <AppText tone="muted">搜尋中…</AppText> : null}
      {hits && !hits.length ? <AppText tone="muted">找不到符合的會員</AppText> : null}
      {(hits ?? []).map((m) => (
        <Pressable key={m.sub} accessibilityRole="button" accessibilityLabel={`綁定 ${m.name}`} onPress={() => void pick(m)} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
          <View style={[styles.avatar, { backgroundColor: c.surfaceMuted }]}>
            {m.avatar ? <Image source={{ uri: m.avatar }} style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors /> : <AppText style={{ fontWeight: "800" }}>{m.name.slice(0, 1)}</AppText>}
          </View>
          <View style={{ flex: 1 }}>
            <AppText numberOfLines={1} variant="headline">
              {m.name}
            </AppText>
            {m.legalName ? (
              <AppText numberOfLines={1} variant="callout" style={{ fontWeight: "700" }}>{`本名：${m.legalName}`}</AppText>
            ) : null}
            {m.center ? (
              <AppText numberOfLines={1} variant="caption" tone="muted">
                {centerTitle(m.center)}
              </AppText>
            ) : null}
          </View>
        </Pressable>
      ))}
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTouch, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 60, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
