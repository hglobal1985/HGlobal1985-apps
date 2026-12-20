import { useEffect, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { api, GLOSSARY_KIND_LABEL, type TrEdit, type TrTerm } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Check, EmptyState, ErrorView, LoadingView, NoticeBox, Screen, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Tab = "pending" | "done";
type Page = { edits: TrEdit[]; next: string; pending: number };
const KIND_TEXT: Record<TrEdit["kind"], string> = { auto: "自己修改，自動加進詞庫", owner: "上傳者改自己的逐字稿（文字已經更新、詞已經進他自己的關鍵字庫，只審核要不要加進全網共用詞庫）", member: "會員幫忙改（通過才會更新逐字稿）" };
const STATUS_TEXT: Record<TrEdit["status"], string> = { pending: "待審核", approved: "已採用", rejected: "不採用", auto: "自動處理" };
const day = (iso: string) => new Date(iso).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** 前後一樣的字去掉，只留中間有改的部分（前後各留幾個字），讓杜杜龍一眼看到改了什麼。 */
function diffParts(before: string, after: string) {
  const a = [...before];
  const b = [...after];
  let h = 0;
  while (h < a.length && h < b.length && a[h] === b[h]) h++;
  let t = 0;
  while (t < a.length - h && t < b.length - h && a[a.length - 1 - t] === b[b.length - 1 - t]) t++;
  return { head: a.slice(0, h).join(""), was: a.slice(h, a.length - t).join(""), now: b.slice(h, b.length - t).join(""), tail: a.slice(a.length - t).join("") };
}

function EditCard({ e, busy, onDecide, onAnalyze, onOpen }: { e: TrEdit; busy: boolean; onDecide: (ok: boolean, text: boolean, terms: TrTerm[]) => void; onAnalyze: () => void; onOpen: () => void }) {
  const { c } = useTheme();
  const [on, setOn] = useState<Record<string, boolean>>({});
  const d = diffParts(e.before, e.after);
  const picked = e.terms.filter((t) => on[t.wrong] !== false);
  const pending = e.status === "pending";
  return (
    <Card>
      <AppText variant="caption" tone="muted">{day(e.createdAt)} · {e.byName || "會員"} · {pending ? KIND_TEXT[e.kind] : STATUS_TEXT[e.status]}</AppText>
      <AppText style={{ fontWeight: "700" }} numberOfLines={2}>{e.itemName || "（檔案已刪除）"}</AppText>
      <AppText selectable style={{ lineHeight: 24 }}>
        {d.head}
        {d.was ? <AppText style={{ backgroundColor: c.dangerSoft, color: c.danger, textDecorationLine: "line-through" }}>{d.was}</AppText> : null}
        {d.now ? <AppText style={{ backgroundColor: c.accentSoft, color: c.accentText, fontWeight: "700" }}>{d.now}</AppText> : null}
        {d.tail}
      </AppText>
      <AppText variant="caption" tone="muted">紅色刪除線＝原本的字，綠色＝改成的字。</AppText>
      {pending ? (
        e.ai === "fail" ? (
          <>
            <NoticeBox tone="warning" text="AI 這次沒有分析成功（可能是額度用完）。可以再試一次，或直接決定要不要採用。" />
            <Button variant="secondary" label="請 AI 再分析一次" icon="refresh-outline" disabled={busy} onPress={onAnalyze} fullWidth />
          </>
        ) : e.ai !== "done" ? (
          <AppText tone="muted">AI 還在分析哪些是專有名詞…</AppText>
        ) : e.terms.length ? (
          <>
            <AppText style={{ fontWeight: "700" }}>AI 判斷這些是專有名詞，勾選的會加進詞庫：</AppText>
            {e.terms.map((t) => (
              <Check key={t.wrong} label={`${t.wrong} → ${t.right}（${GLOSSARY_KIND_LABEL[t.kind]}）`} value={on[t.wrong] !== false} onChange={(v) => setOn({ ...on, [t.wrong]: v })} />
            ))}
          </>
        ) : (
          <AppText tone="muted">AI 判斷這次改的不是專有名詞，不會加進詞庫。</AppText>
        )
      ) : e.added.length ? (
        <AppText>已加進詞庫：{e.added.map((t) => `${t.wrong}→${t.right}`).join("、")}</AppText>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {pending ? (
          <>
            <Button variant="cancel" label="不採用" disabled={busy} onPress={() => onDecide(false, false, [])} />
            {e.kind === "member" ? <Button variant="secondary" label="只加詞庫" disabled={busy || !picked.length} onPress={() => onDecide(true, false, picked)} /> : null}
            <Button label={e.kind === "member" ? "採用" : "加進詞庫"} disabled={busy || (e.kind !== "member" && !picked.length)} onPress={() => onDecide(true, true, picked)} />
          </>
        ) : null}
        <Button variant="secondary" label="看檔案" icon="open-outline" disabled={!e.itemName} onPress={onOpen} />
      </View>
    </Card>
  );
}

/**
 * 逐字稿改錯字審核（杜杜龍 2026-12-18）：會員幫忙改的錯字不會馬上生效，AI 先找出專有名詞，杜杜龍在這裡決定；
 * 「已處理」也列出杜杜龍自己修改時自動加進詞庫的詞。詞庫內容到「逐字稿詞庫」頁編輯。規則見 docs/rules/media-transcribe.md。
 */
export default function TrEditsScreen() {
  const router = useRouter();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/tr-edits");
  const [tab, setTab] = useState<Tab>("pending");
  const [list, setList] = useState<TrEdit[] | null>(null);
  const [next, setNext] = useState("");
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = async (t: Tab, cursor = "") => {
    try {
      const r = await api<Page>("GET", `/admin/tr-edits?tab=${t}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      setList((old) => (cursor && old ? [...old, ...r.edits] : r.edits));
      setNext(r.next);
      setPending(r.pending);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    if (!ok) return;
    setList(null);
    void load(tab);
  }, [ok, tab]);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以審核" /></Screen>;

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      flashText(done);
      await load(tab);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={false}>
      <NoticeBox text="會員幫忙改的逐字稿錯字，不會馬上更新。AI 會先找出哪些是專有名詞，由你決定要不要採用、哪些詞加進詞庫。你自己改逐字稿時，AI 找到的專有名詞會直接加進詞庫（列在「已處理」），詞庫內容隨時可以到「逐字稿詞庫」修改。" />
      <SegmentTabs options={[{ key: "pending", label: pending ? `待審核（${pending}）` : "待審核" }, { key: "done", label: "已處理" }]} value={tab} onChange={setTab} />
      <Button variant="secondary" label="打開逐字稿詞庫" icon="book-outline" onPress={() => router.push("/admin/glossary" as never)} fullWidth />
      {err ? <NoticeBox tone="danger" text={err} /> : null}
      {!list ? (error ? <ErrorView message={error} onRetry={() => void load(tab)} /> : <LoadingView />) : null}
      {list && !list.length ? <EmptyState icon="checkmark-done-outline" title={tab === "pending" ? "目前沒有要審核的" : "還沒有紀錄"} /> : null}
      {list?.map((e) => (
        <EditCard
          key={e.id}
          e={e}
          busy={busy}
          onOpen={() => router.push(`/f/${e.itemId}` as never)}
          onAnalyze={() => void act(() => api("POST", `/admin/tr-edits/${e.id}/analyze`, {}), "已重新分析")}
          onDecide={(yes, text, terms) => void act(() => api("POST", `/admin/tr-edits/${e.id}/decide`, { ok: yes, text, terms }), yes ? "已採用" : "已標成不採用")}
        />
      ))}
      {list && next ? <Button variant="secondary" label="載入更多" disabled={busy} onPress={() => void load(tab, next)} fullWidth /> : null}
    </Screen>
  );
}
