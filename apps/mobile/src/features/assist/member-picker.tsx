import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type StaffMember, type StaffSearch } from "@/api/client";
import { PersonLine } from "@/features/people/person-line";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingLadybug, NoticeBox } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { NO_AUTOFILL } from "@/lib/no-autofill";

export type PickedPerson = { memberId: string; name: string; legalName?: string; avatarUrl?: string | null; center?: string };

/** 搜尋並選一位會員（協助窗口管理、夫妻管理共用）：用職務指派的會員搜尋，打 1 個字就能找。 */
export function MemberPicker({ title, onClose, onPick }: { title: string; onClose: () => void; onPick: (p: PickedPerson) => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [list, setList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      api<StaffSearch>("GET", q.trim() ? `/staff-roles?q=${encodeURIComponent(q.trim().slice(0, 30))}` : "/staff-roles?scope=all&order=newest")
        .then((r) => alive && (setList(r.members), setError(null)))
        .catch((e: Error) => alive && setError(e.message))
        .finally(() => alive && setLoading(false));
    }, q.trim() ? 400 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{title}</AppText>
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="輸入姓名（1 個字也可以）" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
      </View>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {loading ? <LoadingLadybug /> : null}
      <View style={{ gap: space.xs }}>
        {list.map((m) => (
          <Pressable key={m.memberId} accessibilityRole="button" accessibilityLabel={`選擇${m.legalName || m.name}`} onPress={() => onPick(m)} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
            <PersonLine memberSub={m.memberId} name={m.name} legalName={m.legalName} avatarUrl={m.avatarUrl} center={m.center} />
          </Pressable>
        ))}
      </View>
      {!loading && !list.length && !error ? <EmptyState icon="people-outline" title="找不到符合的會員" /> : null}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});
