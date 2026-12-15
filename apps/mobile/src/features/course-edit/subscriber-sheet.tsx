import { useState } from "react";
import { Image, StyleSheet, TextInput, View } from "react-native";
import { download, type CourseDetail, type Subscribers } from "@/api/client";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { LoadingLadybug } from "@/ui/loading-ladybug";
import { EditSheet } from "./edit-sheet";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 訂閱名單（杜杜龍 2026-12-08）：不需要報名的課程（清單卡、免費教材），課程設定的「報名名單」改成這裡：
 * 列出訂閱這門課的會員（最新暱稱、頭像、訂閱時間），可搜尋、匯出 CSV。只有超級管理員與能編輯這門課的人看得到。
 */
export function SubscriberSheet({ course, onClose }: { course: CourseDetail; onClose: () => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const qs = new URLSearchParams({ page: String(page), ...(term ? { q: term } : {}) }).toString();
  const list = useApi<Subscribers>(`/admin/courses/${course.id}/subscribers?${qs}`);
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  const search = () => (setTerm(q.trim()), setPage(1));

  const exportCsv = async () => {
    setBusy(true);
    try {
      await download(`/admin/courses/${course.id}/subscribers.csv`, `訂閱名單-${course.title}-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <EditSheet title="訂閱名單" onClose={onClose} hideSave>
      <View style={styles.search}>
        <TextInput {...NO_AUTOFILL}
          accessibilityLabel="搜尋姓名"
          value={q}
          onChangeText={setQ}
          onSubmitEditing={search}
          placeholder="搜尋姓名"
          placeholderTextColor={c.textMuted}
          returnKeyType="search"
          style={[styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
        />
        <Button variant="secondary" label="搜尋" onPress={search} />
      </View>
      {d ? <AppText tone="muted">{term ? `符合「${term}」的訂閱：${d.total} 人` : `目前共 ${d.total} 人訂閱這門課`}</AppText> : null}
      <Button variant="secondary" label="匯出 CSV（全部名單）" icon="download-outline" loading={busy} disabled={busy} onPress={exportCsv} fullWidth />
      {list.loading && !d ? <LoadingLadybug /> : null}
      {list.error ? <AppText tone="danger">{list.error}</AppText> : null}
      {d && !d.rows.length ? <AppText tone="muted" style={{ textAlign: "center", paddingVertical: space.lg }}>目前還沒有人訂閱。</AppText> : null}
      {d?.rows.length ? (
        <Card style={{ paddingVertical: 0 }}>
          {d.rows.map((r, i) => (
            <View key={`${r.subscribedAt}-${i}`} style={[styles.row, i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null]}>
              {r.avatar ? (
                <Image source={{ uri: r.avatar }} style={styles.avatar} accessibilityIgnoresInvertColors />
              ) : (
                <View style={[styles.avatar, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
                  <AppText variant="headline" tone="accent">
                    {r.name.slice(0, 1) || "?"}
                  </AppText>
                </View>
              )}
              <AppText variant="headline" style={{ flex: 1 }} numberOfLines={1}>
                {r.name || "（未填本名）"}
              </AppText>
              <AppText variant="caption" tone="muted">
                {r.subscribedAt.slice(0, 10)}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}
      {d && pages > 1 ? (
        <View style={styles.pager}>
          <Button variant="secondary" label="上一頁" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
          <AppText tone="muted">
            {page} / {pages}
          </AppText>
          <Button variant="secondary" label="下一頁" disabled={page >= pages} onPress={() => setPage((p) => p + 1)} />
        </View>
      ) : null}
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  input: { flex: 1, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingVertical: space.sm },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
