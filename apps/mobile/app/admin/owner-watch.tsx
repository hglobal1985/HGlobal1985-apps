import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { api, WATCH_GROUPS, type WatchItem, type WatchPage } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, space } from "@/theme/tokens";
import { AppText, Button, Card, CountPill, EmptyState, ErrorView, Fold, Icon, LoadingView, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const when = (iso: string | null) => {
  if (!iso) return "還沒檢查過";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} 檢查`;
};

/**
 * 設定 › 主動提醒（杜杜龍 2026-12-23：「只要有發生，要主動透過站內的聊天通知我，而不是讓我被動的去點選，這樣我會忘記」）。
 * 每一種目前有幾件、要不要通知、點了到處理的頁面。種類清單在後端 core/owner-watch.ts 的 KINDS，加一種這裡自動多一列。
 */
export default function OwnerWatchScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/owner-watch");
  const res = useApi<WatchPage>(can ? "/admin/owner-watch" : null);
  const [now, setNow] = useState<WatchPage | null>(null);
  const [busy, setBusy] = useState("");
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" />
      </Screen>
    );
  const page = now ?? res.data;
  if (!page) return res.error ? <ErrorView message={res.error} onRetry={res.reload} /> : <LoadingView />;

  const check = async () => {
    setBusy("run");
    try {
      const r = await api<{ sent: number; page: WatchPage }>("POST", "/admin/owner-watch/run");
      setNow(r.page);
      flashText(r.sent ? "檢查完了，有新的狀況，已用聊天通知你" : "檢查完了，沒有新的狀況");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const toggle = async (x: WatchItem, on: boolean) => {
    setBusy(x.kind);
    try {
      setNow(await api<WatchPage>("PUT", "/admin/owner-watch", { kind: x.kind, off: !on }));
      flashText(on ? `「${x.label}」會通知你` : `「${x.label}」不再通知`);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        下面這些狀況一發生，就用站內「聊天 › AI助理(報名與審核)」通知你；同一件事只通知一次，好幾件同時發生會合併成一則。點名稱可以直接去處理，右邊的開關決定要不要通知。
      </AppText>
      <Button variant="secondary" label="馬上檢查一次" icon="refresh-outline" loading={busy === "run"} disabled={!!busy} onPress={() => void check()} />
      {WATCH_GROUPS.map((g) => (
        <Section key={g.key} title={g.label}>
          <Card>
            <AppText variant="caption" tone="muted">{g.desc}</AppText>
            {page.items.filter((x) => x.group === g.key).map((x) => (
              <View key={x.kind} style={[styles.row, { borderTopColor: c.border }]}>
                <Pressable accessibilityRole="link" accessibilityLabel={`${x.label}，目前 ${x.n} 件，前往處理`} onPress={() => router.push(x.link as never)} style={styles.main}>
                  <View style={styles.head}>
                    <AppText variant="callout" style={{ fontWeight: "800", flexShrink: 1 }}>{x.label}</AppText>
                    {x.n ? <CountPill count={x.n} /> : null}
                    <Icon name="chevron-forward" size={18} color={c.textMuted} />
                  </View>
                  <AppText variant="caption" tone="muted">{x.desc}</AppText>
                  {x.n && x.note ? <AppText variant="caption" numberOfLines={3}>{x.note}</AppText> : null}
                  <AppText variant="caption" tone="muted">{when(x.checkedAt)}{x.live ? "・你打開 App 時檢查" : "・每小時自動檢查"}</AppText>
                </Pressable>
                <Switch value={!x.off} disabled={busy === x.kind} onValueChange={(v) => void toggle(x, v)} trackColor={{ false: c.border, true: c.accent }} thumbColor="#fff" accessibilityLabel={`通知我：${x.label}`} />
              </View>
            ))}
          </Card>
        </Section>
      ))}
      <Fold title="原本就會通知你的" subtitle={`${page.already.length} 種`}>
        {page.already.map((x) => (
          <Pressable key={x.label} accessibilityRole="link" onPress={() => router.push(x.link as never)} style={{ minHeight: minTouch, justifyContent: "center", gap: 2 }}>
            <AppText variant="callout" style={{ fontWeight: "800" }}>{x.label}</AppText>
            <AppText variant="caption" tone="muted">{x.desc}</AppText>
          </Pressable>
        ))}
      </Fold>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, borderTopWidth: 1, paddingTop: space.sm, marginTop: space.sm },
  main: { flex: 1, minWidth: 0, gap: 2, minHeight: minTouch },
  head: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
