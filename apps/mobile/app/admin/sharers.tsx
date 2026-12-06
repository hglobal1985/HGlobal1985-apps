import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { confirmAsk } from "@/features/confirm";
import { type SharerRow } from "@/features/sharers/bind-row";
import { SharerBindSheet } from "@/features/sharers/bind-sheet";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, Pill, Screen, SegmentTabs, Section } from "@/ui";
import { shareLink } from "@/lib/share";
import { flashText } from "@/ui/flash-notice";

type Suggestion = { key: string; name: string; lessons: number; candidates: { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[] };

/**
 * 分享者與會員綁定（杜杜龍 2026-12-06，方案二＋方案四）：①自動比對＝姓名與會員暱稱／本名完全相同的建議，逐筆確認（只有一位候選的可以一次全部確認）；
 * ②所有分享者清單：已綁定的顯示會員、可更換或解除；沒綁的可手動搜尋會員綁定。只有超級管理員。
 */
export default function SharersScreen() {
  const { member, ready } = useSession();
  const isSuper = !!member?.titles.includes("超級管理員");
  const list = useApi<{ sharers: SharerRow[] }>(isSuper ? "/admin/sharers" : null);
  const sug = useApi<{ suggestions: Suggestion[] }>(isSuper ? "/admin/sharers/suggestions" : null);
  const [bind, setBind] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "most" | "unbound">("all");
  // 已確認綁定的建議在本機直接移除、不重抓建議（建議要向會員中心逐一查詢、很慢，重抓時整份會先消失；杜杜龍 2026-12-06 回報）。
  const [done, setDone] = useState<Set<string>>(new Set());
  const reload = () => list.reload();
  if (!ready) return <Screen><LoadingView /></Screen>;
  if (!isSuper) return <Screen><ErrorView message="只有超級管理員可以使用" /></Screen>;

  const link = async (name: string, sub: string, memberName: string) => {
    await api("POST", "/admin/sharers/link", { name, memberSub: sub, memberName });
  };
  const confirmOne = async (s: Suggestion, i: number) => {
    const m = s.candidates[i]!;
    if (!(await confirmAsk("確認綁定", `把分享者「${s.name}」綁定給會員「${m.name}」？`, "綁定"))) return;
    try {
      await link(s.name, m.sub, m.name);
      setDone((d) => new Set(d).add(s.key));
      flashText("已綁定");
      reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const shown = (sug.data?.suggestions ?? []).filter((s) => !done.has(s.key));
  const unique = shown.filter((s) => s.candidates.length === 1);
  const confirmAll = async () => {
    if (!unique.length || busy) return;
    if (!(await confirmAsk("全部確認", `把 ${unique.length} 位「只有一位同名會員」的分享者一次綁定？請先確認名單沒有同名不同人。`, "全部綁定"))) return;
    setBusy(true);
    let ok = 0;
    for (const s of unique) {
      try {
        await link(s.name, s.candidates[0]!.sub, s.candidates[0]!.name);
        setDone((d) => new Set(d).add(s.key));
        ok++;
      } catch {
        /* 其餘繼續 */
      }
    }
    setBusy(false);
    flashText(`已綁定 ${ok} 位`);
    reload();
  };
  const unlink = async (r: SharerRow) => {
    if (!(await confirmAsk("解除綁定", `解除「${r.name}」與會員「${r.link?.memberName ?? ""}」的綁定？他將不再免審核、「我的上台」也會消失。`, "解除"))) return;
    try {
      await api("POST", "/admin/sharers/unlink", { name: r.name });
      flashText("已解除");
      reload();
    } catch (e) {
      flashText((e as Error).message);
    }
  };

  const all = list.data?.sharers ?? [];
  const rows = filter === "unbound" ? all.filter((r) => !r.link) : filter === "most" ? [...all].sort((a, b) => b.lessons - a.lessons) : all;
  const totalLessons = all.reduce((n, r) => n + r.lessons, 0);
  return (
    <Screen>
      <AppText variant="callout" tone="muted">
        綁定後：①這位會員本人看自己分享過的那門課，不用報名審核、全部教材都能看；②課程頁最上面出現金黃色「我的上台」，放他分享過的課程卡。綁定以名字為單位，所有同名課程一起生效。
      </AppText>
      <Section title={`自動比對建議（${sug.data ? shown.length : "…"}）`}>
        {sug.loading && !sug.data ? <LoadingView /> : null}
        {sug.data && !shown.length ? <AppText tone="muted">目前沒有可自動比對的建議（會員中心找不到暱稱與分享者名字完全相同的會員）。</AppText> : null}
        {unique.length ? <Button label={`一次確認「只有一位候選」的 ${unique.length} 位`} icon="checkmark-done-outline" loading={busy} disabled={busy} onPress={() => void confirmAll()} fullWidth /> : null}
        {shown.map((s) => (
          <Card key={s.key} style={{ gap: space.xs }}>
            <View style={styles.head}>
              <AppText variant="headline" style={{ flex: 1 }}>{s.name}</AppText>
              <Pill label={s.candidates.length === 1 ? "一位候選" : `${s.candidates.length} 位同名，請確認`} tone={s.candidates.length === 1 ? "success" : "warning"} />
            </View>
            {s.candidates.map((m, i) => (
              <View key={m.sub} style={styles.head}>
                <AppText style={{ flex: 1 }}>{`${m.name}${m.legalName ? `（本名 ${m.legalName}）` : ""}　${m.by === "legal" ? "本名相同" : "暱稱相同"}`}</AppText>
                <Button variant="secondary" label="確認" onPress={() => void confirmOne(s, i)} />
              </View>
            ))}
          </Card>
        ))}
      </Section>
      <Section title="分享者統計">
        <View style={styles.head}>
          {[
            ["分享者", all.length],
            ["已綁定會員", all.filter((r) => r.link).length],
            ["教材出現次數", totalLessons],
          ].map(([k, v]) => (
            <Card key={String(k)} style={{ flex: 1, minWidth: 100, alignItems: "center", gap: 2 }}>
              <AppText variant="title">{String(v)}</AppText>
              <AppText variant="caption" tone="muted">{String(k)}</AppText>
            </Card>
          ))}
        </View>
        <SegmentTabs value={filter} onChange={setFilter} options={[{ key: "all", label: "全部" }, { key: "most", label: "教材最多" }, { key: "unbound", label: "未綁定" }]} />
      </Section>
      <Section title={`所有分享者（${rows.length}）`}>
        {list.loading && !list.data ? <LoadingView /> : null}
        {list.error ? <AppText tone="danger">{list.error}</AppText> : null}
        {list.data && !rows.length ? <EmptyState icon="people-outline" title="還沒有任何分享者" /> : null}
        {rows.map((r) => (
          <Card key={r.key} style={{ gap: space.xs }}>
            <View style={styles.head}>
              <AppText variant="headline" style={{ flex: 1 }}>{r.name}</AppText>
              {r.link ? <Pill label={`✓ ${r.link.memberName || "已綁定"}`} tone="success" /> : <Pill label="未綁定" tone="warning" />}
            </View>
            {r.code ? <AppText variant="caption" tone="muted" onPress={() => void shareLink(r.name, `https://learn.hglobal1985.com/${r.code}`)}>{`短網址 learn.hglobal1985.com/${r.code}（點一下分享／複製）`}</AppText> : r.link ? <AppText variant="caption" tone="muted">短網址：此會員沒有公開編號</AppText> : null}
            <AppText variant="caption" tone="muted">{`出現在 ${r.courses} 門課、${r.lessons} 堂${r.lastDate ? `·最近 ${r.lastDate}` : ""}`}</AppText>
            <View style={[styles.head, { justifyContent: "flex-end" }]}>
              <Button variant="secondary" icon="eye-outline" label="個人頁" onPress={() => router.push(r.link ? `/people?sub=${encodeURIComponent(r.link.memberSub)}` : `/people?name=${encodeURIComponent(r.name)}`)} />
              {r.link ? <Button variant="cancel" label="解除" onPress={() => void unlink(r)} /> : null}
              <Button variant="secondary" icon="link-outline" label={r.link ? "更換" : "綁定會員"} onPress={() => setBind(r.name)} />
            </View>
          </Card>
        ))}
      </Section>
      {bind ? <SharerBindSheet name={bind} onClose={() => setBind(null)} onDone={reload} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ head: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" } });
