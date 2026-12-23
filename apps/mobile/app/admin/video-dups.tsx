import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, resolveUrl, VIDEO_DUP_WHY, type VideoDup, type VideoDupPage, type VideoDupSide } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { canUseSuperPage } from "@/features/perm/access";
import { durationText } from "@/features/space/space-util";
import { openLinkUrl } from "@/lib/open-link";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Fold, Icon, LoadingView, Pill, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SafeImage } from "@/ui/safe-image";

const SOURCE = { youtube: "YouTube", ganjing: "乾淨世界" } as const;
const dayText = (iso: string) => new Date(iso).toLocaleDateString("zh-TW");

/** 一支影片：封面（點了看原影片）、教材名稱、課程（點了打開課程）、來源與互動數、「保留這支」。 */
function Side({ s, busy, onKeep }: { s: VideoDupSide; busy: boolean; onKeep: () => void }) {
  const { c } = useTheme();
  const router = useRouter();
  const moved = [s.comments ? `留言 ${s.comments}` : "", s.likes ? `讚 ${s.likes}` : "", s.extras ? `附件 ${s.extras}` : ""].filter(Boolean).join("・");
  const facts = [SOURCE[s.source], s.seconds ? durationText(s.seconds) : "", s.sharer, s.eventDate ?? ""].filter(Boolean).join("・");
  return (
    <View style={[styles.side, { borderColor: c.border, backgroundColor: c.surface }]}>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Pressable accessibilityRole="link" accessibilityLabel={`看原影片：${s.title}`} onPress={() => void openLinkUrl(s.watch)} style={[styles.thumb, { backgroundColor: c.surfaceMuted }]}>
          <SafeImage source={{ uri: resolveUrl(s.cover) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <View style={styles.play}><Icon name="play-circle" size={30} color="#fff" /></View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText variant="callout" style={{ fontWeight: "800" }} numberOfLines={3}>{s.title}</AppText>
          <AppText variant="caption" tone="muted">{facts}</AppText>
          {moved ? <AppText variant="caption" tone="muted">{moved}</AppText> : null}
        </View>
      </View>
      <Pressable accessibilityRole="link" accessibilityLabel={`打開課程：${s.courseTitle}`} onPress={() => router.push(`/course/${s.courseId}`)} style={styles.course}>
        <Icon name="book-outline" size={18} color={c.accent} />
        <AppText variant="callout" tone="accent" style={{ flex: 1 }} numberOfLines={2}>{s.courseTitle}</AppText>
        <Icon name="chevron-forward" size={18} color={c.accent} />
      </Pressable>
      <Button label="保留這支" icon="checkmark-circle-outline" disabled={busy} onPress={onKeep} fullWidth />
    </View>
  );
}

/**
 * 設定 › 重複影片（杜杜龍 2026-12-23：「下次遇到重複的，一樣上架，但是後台有一個管理頁面，讓我手動決定，是否要合併，要保留哪一邊，都讓我自己選」）。
 * 有新的一對會用站內聊天通知（主動提醒）。「保留這支」＝合併：另一支移除，留言、讚、收藏、進度、附件搬過來，不能復原，所以要打 ok。
 */
export default function VideoDupsScreen() {
  const { member, invalidate } = useSession();
  const can = canUseSuperPage(member, "admin/video-dups");
  const res = useApi<VideoDupPage>(can ? "/admin/video-dups" : null);
  const [now, setNow] = useState<VideoDupPage | null>(null);
  const [busy, setBusy] = useState("");
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" />
      </Screen>
    );
  const page = now ?? res.data;
  if (!page) return res.error ? <ErrorView message={res.error} onRetry={res.reload} /> : <LoadingView />;

  const run = async (key: string, job: () => Promise<{ page: VideoDupPage; say: string }>) => {
    setBusy(key);
    try {
      const r = await job();
      setNow(r.page);
      flashText(r.say);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const decide = (id: string, keep: "a" | "b" | "both" | "undo", say: string) => run(id, async () => ({ page: (await api<{ page: VideoDupPage }>("POST", "/admin/video-dups/decide", { id, keep })).page, say }));
  const merge = async (d: VideoDup, keep: "a" | "b") => {
    const [k, x] = keep === "a" ? [d.a, d.b] : [d.b, d.a];
    const ok = await confirmDanger(
      "合併這兩支影片",
      `保留：「${k.courseTitle}」裡的「${k.title}」（${SOURCE[k.source]}）\n\n移除：「${x.courseTitle}」裡的「${x.title}」（${SOURCE[x.source]}）\n\n留言、讚、收藏、觀看進度與附件會搬到保留的那一支。移除後不能復原，清單同步也不會再把它匯入這門課。`,
      "合併",
    );
    if (!ok) return;
    await decide(d.id, keep, "已合併");
    invalidate();
  };
  const scan = () =>
    run("scan", async () => {
      const r = await api<{ added: number; left: number; page: VideoDupPage }>("POST", "/admin/video-dups/scan");
      return { page: r.page, say: `${r.added ? `找到 ${r.added} 對新的重複影片` : "沒有新的重複影片"}${r.left ? `；還有 ${r.left} 支影片等著比對，系統每小時會自動接著做` : ""}` };
    });

  return (
    <Screen header={false}>
      <AppText variant="caption" tone="muted">
        清單同步遇到重複的影片照樣上架，再列在這裡由你決定。系統每小時自動找一次，有新的會用站內聊天通知你。
      </AppText>
      <Button variant="secondary" label="馬上找一次" icon="search-outline" loading={busy === "scan"} disabled={!!busy} onPress={() => void scan()} />
      {page.open.length ? (
        page.open.map((d) => (
          <Card key={d.id}>
            <View style={{ gap: space.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row" }}><Pill label={VIDEO_DUP_WHY[d.why]} tone="warning" /></View>
                <AppText variant="caption" tone="muted">{dayText(d.at)}</AppText>
              </View>
              <Side s={d.a} busy={!!busy} onKeep={() => void merge(d, "a")} />
              <Side s={d.b} busy={!!busy} onKeep={() => void merge(d, "b")} />
              <Button variant="secondary" label="兩支都保留" icon="copy-outline" loading={busy === d.id} disabled={!!busy} onPress={() => void decide(d.id, "both", "兩支都保留，以後不再提醒這一對")} fullWidth />
            </View>
          </Card>
        ))
      ) : (
        <EmptyState icon="checkmark-circle-outline" title="目前沒有等你決定的重複影片" />
      )}
      {page.done.length ? (
        <Fold title="已經決定的" subtitle={`${page.done.length} 對`}>
          {page.done.map((x) => (
            <View key={x.id} style={{ gap: space.xs }}>
              <AppText variant="callout">{x.note}</AppText>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>{dayText(x.at)}{x.status === "merged" ? "・已合併，不能復原" : ""}</AppText>
                {x.status === "both" ? <Button variant="ghost" label="重新決定" disabled={!!busy} onPress={() => void decide(x.id, "undo", "已放回等你決定的清單")} /> : null}
              </View>
            </View>
          ))}
        </Fold>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  side: { borderWidth: 1, borderRadius: radius.md, padding: space.sm, gap: space.sm },
  thumb: { width: 128, height: 72, borderRadius: radius.sm, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  play: { opacity: 0.9 },
  course: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch },
});
