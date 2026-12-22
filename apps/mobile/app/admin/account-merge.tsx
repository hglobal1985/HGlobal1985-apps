import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { type MergeMember, type MergePreview, type MergeSuggestion, PROVIDER_LABEL, mergeMembers, mergePreview, mergeSuggestions } from "@/api/central";
import { SuggestField, SuggestList } from "@/features/admin/suggest-input";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { canUseSuperPage } from "@/features/perm/access";
import { CompareRows } from "@/features/sharers/bind-compare";
import { soundsHit, useQuerySound } from "@/features/sharers/name-sound";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Pill, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 會員帳號合併（杜杜龍 2026-12-20；中央串接指令 2026-12-20.1，三、30）：同一個人不小心註冊了兩個帳號（例如先用 Google、後來用 LINE），
 * 由超級管理員把兩個帳號併成一個。合併在會員中心執行（用超級管理員本人的登入），行動大學收到通知後把自己這邊的資料搬到保留的帳號。
 *
 * 照「分享者與會員綁定」同一套模組做，不另做新畫面（杜杜龍 2026-12-20 指定）：
 * 頭像 PersonAvatar、搜尋 SuggestField／SuggestList、同音字 name-sound、逐欄比對 CompareRows（bind-compare）、確認 confirmDanger（打字 ok，不能復原）。
 * 建議清單＝中央比對的（信箱相同、本名相同、暱稱相同、本名＝暱稱）＋行動大學用全站人名規則補的同音字／錯字。
 */
const REASON: Record<string, string> = { same_email: "登入信箱相同", same_legal_name: "本名相同", same_display_name: "暱稱相同", similar_name: "本名＝暱稱", sound: "同音字／錯字" };
const nameOf = (m: MergeMember) => m.legal_name?.trim() || m.display_name?.trim() || "（沒有名字）";
const subOf = (m: MergeMember) =>
  [m.legal_name && m.display_name && m.legal_name !== m.display_name ? `暱稱 ${m.display_name}` : "", (m.providers ?? []).map((p) => PROVIDER_LABEL[p as keyof typeof PROVIDER_LABEL] ?? p).join("＋"), m.created_at ? `${m.created_at.slice(0, 10)} 註冊` : "", m.last_login_at ? `${m.last_login_at.slice(0, 10)} 最後登入` : "沒有登入紀錄", m.status && m.status !== "active" ? "已停用" : ""].filter(Boolean).join("｜");
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const show = (v: unknown): string => (v === null || v === undefined || v === "" ? "（未填）" : Array.isArray(v) ? v.map(String).join("、") || "（未填）" : typeof v === "boolean" ? (v ? "是" : "否") : typeof v === "object" ? JSON.stringify(v) : String(v));

/** 合併綁定以先註冊的帳號當主帳號（會員編號不變；兩邊的登入方式都保留）。 */
function orderPair(x: MergeMember, y: MergeMember): { keep: MergeMember; drop: MergeMember } {
  return (x.created_at ?? "") <= (y.created_at ?? "") ? { keep: x, drop: y } : { keep: y, drop: x };
}
const loginsOf = (m: MergeMember) => (m.providers ?? []).map((p) => PROVIDER[p] ?? p).join("、") || "原本的登入方式";
const PROVIDER: Record<string, string> = { google: "Google", line: "LINE", apple: "Apple" };

export default function AccountMergeScreen() {
  const { member, ready } = useSession();
  const isSuper = canUseSuperPage(member, "admin/account-merge");
  const [data, setData] = useState<{ suggestions: MergeSuggestion[]; members: MergeMember[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set()); // 已合併或這次先略過的組合
  const [pending, setPending] = useState<{ keep: MergeMember; drop: MergeMember; swapped?: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [qFocus, setQFocus] = useState(false);
  const [picked, setPicked] = useState<MergeMember[]>([]); // 手動挑的兩個帳號
  const qSyl = useQuerySound(q, isSuper);
  const load = async () => {
    setError(null);
    try {
      const r = await mergeSuggestions();
      const members = r.members ?? [];
      const suggestions = [...(r.suggestions ?? [])];
      const have = new Set(suggestions.map((s) => pairKey(s.a.member_id, s.b.member_id)));
      // 中央不比同音字：用全站人名規則補上（伺服器比對，不存）
      const extra = await api<{ pairs: { a: string; b: string }[]; skipped?: string[] }>("POST", "/admin/account-merge/related", { members: members.map((m) => ({ id: m.member_id, names: [m.legal_name, m.display_name].filter(Boolean) })) }).catch(() => ({ pairs: [], skipped: [] as string[] }));
      // 按過「不是同一個人」的組合永久不再出現（杜杜龍 2026-12-22）
      for (const k of extra.skipped ?? []) have.add(k);
      for (let i = suggestions.length - 1; i >= 0; i--) if ((extra.skipped ?? []).includes(pairKey(suggestions[i]!.a.member_id, suggestions[i]!.b.member_id))) suggestions.splice(i, 1);
      const byId = new Map(members.map((m) => [m.member_id, m]));
      for (const p of extra.pairs) {
        const a = byId.get(p.a), b = byId.get(p.b);
        if (!a || !b || have.has(pairKey(p.a, p.b))) continue;
        have.add(pairKey(p.a, p.b));
        const [first, second] = (a.created_at ?? "") <= (b.created_at ?? "") ? [a, b] : [b, a];
        suggestions.push({ a: first, b: second, reasons: ["sound"] });
      }
      setData({ suggestions, members });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    if (isSuper) void load();
  }, [isSuper]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = useMemo(() => (data?.members ?? []).map((m) => ({ m, all: [m.legal_name, m.display_name].filter((x): x is string => !!x?.trim()) })), [data]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return names.filter(({ all }) => all.some((n) => n.toLowerCase().includes(t)) || soundsHit(undefined, qSyl, q, all)).slice(0, 8);
  }, [names, q, qSyl]);
  if (!ready) return <Screen><LoadingView /></Screen>;
  if (!isSuper) return <Screen><ErrorView message="只有超級管理員可以使用" /></Screen>;
  const list = (data?.suggestions ?? []).filter((s) => !done.has(pairKey(s.a.member_id, s.b.member_id)));
  const sugg = qFocus ? [...new Set(hits.flatMap((h) => h.all))].slice(0, 8) : [];
  const pick = (m: MergeMember) => setPicked((x) => (x.some((y) => y.member_id === m.member_id) ? x.filter((y) => y.member_id !== m.member_id) : [...x, m].slice(-2)));
  const row = (m: MergeMember, right?: React.ReactNode) => (
    <View key={m.member_id} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
      <PersonAvatar url={m.avatar_url} size={48} name={nameOf(m)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="body" style={{ fontWeight: "800" }} numberOfLines={1}>{nameOf(m)}</AppText>
        <AppText variant="caption" tone="muted" numberOfLines={2}>{subOf(m)}</AppText>
      </View>
      {right}
    </View>
  );
  return (
    <Screen>
      <NoticeBox tone="info" text="同一個人有兩個帳號時（例如一個用 Google、一個用 Apple 登入），按「合併綁定」把兩個綁成同一個人：兩種登入方式都保留、都能登入，兩邊的報名、學習進度、收藏、留言、雲頻道檔案全部合在一起，不必重新登入。綁定後不能拆開。" />
      {error ? <NoticeBox tone="danger" text={`讀不到會員中心的資料：${error}`} /> : null}
      <Section title="自己挑兩個帳號">
        <SuggestField value={q} onChange={setQ} onFocusChange={setQFocus} accessibilityLabel="搜尋會員" placeholder="搜尋會員的本名或暱稱（同音字、錯一個字也找得到）" />
        <SuggestList list={sugg} q={q} onPick={(v) => { setQ(v); setQFocus(false); }} />
        {q.trim() && !qFocus ? (
          <Card style={{ gap: space.sm }}>
            {hits.length ? hits.map(({ m }) => row(m, <Button variant={picked.some((y) => y.member_id === m.member_id) ? "primary" : "secondary"} label={picked.some((y) => y.member_id === m.member_id) ? "已選" : "選這個"} onPress={() => pick(m)} />)) : <AppText tone="muted">找不到符合的會員</AppText>}
          </Card>
        ) : null}
        {picked.length ? (
          <Card style={{ gap: space.sm }}>
            <AppText variant="caption" tone="muted" style={{ fontWeight: "800" }}>{picked.length === 2 ? "已選兩個帳號" : "已選一個，再選一個"}</AppText>
            {picked.map((m) => row(m, <Button variant="cancel" label="移除" onPress={() => pick(m)} />))}
            {picked.length === 2 ? <Button icon="link-outline" label="合併綁定" onPress={() => setPending(orderPair(picked[0]!, picked[1]!))} /> : null}
          </Card>
        ) : null}
      </Section>
      <Section title={`可能是同一個人（${list.length}）`}>
        {!data && !error ? <LoadingView /> : null}
        {data && !list.length ? <EmptyState icon="checkmark-circle-outline" title="沒有需要合併的帳號" body="會員中心沒有找到信箱或名字相同的帳號；要合併特定的兩個帳號，用上面的搜尋自己挑。" /> : null}
        {list.map((s) => (
          <Card key={pairKey(s.a.member_id, s.b.member_id)} style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {s.reasons.map((r) => <Pill key={r} label={REASON[r] ?? r} tone="warning" />)}
            </View>
            {row(s.a)}
            {row(s.b)}
            <Button icon="link-outline" label="合併綁定" onPress={() => setPending(orderPair(s.a, s.b))} />
            <Button variant="secondary" label="不是同一個人，不再提醒" onPress={() => {
              const k = pairKey(s.a.member_id, s.b.member_id);
              setDone((x) => new Set(x).add(k));
              void api("POST", "/admin/account-merge/skip", { a: s.a.member_id, b: s.b.member_id }).catch((e) => flashText((e as Error).message));
            }} />
          </Card>
        ))}
      </Section>
      {pending ? (
        <MergeSheet
          key={`${pending.keep.member_id}:${pending.drop.member_id}`}
          keep={pending.keep}
          drop={pending.drop}
          swapped={!!pending.swapped}
          onSwap={() => setPending({ keep: pending.drop, drop: pending.keep, swapped: true })}
          onClose={(ok) => {
            if (ok) {
              setDone((x) => new Set(x).add(pairKey(pending.keep.member_id, pending.drop.member_id)));
              setPicked([]);
              setQ("");
              void load();
            }
            setPending(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** 合併前比對：兩邊不一樣、可以選的欄位逐欄選（預設保留帳號的）；中央說不能照這個方向合併時顯示原因，並可以改成保留另一個。 */
function MergeSheet({ keep, drop, swapped, onClose, onSwap }: { keep: MergeMember; drop: MergeMember; swapped: boolean; onClose: (ok: boolean) => void; onSwap: () => void }) {
  const [pv, setPv] = useState<MergePreview | null>(null);
  // 先註冊的當主帳號不行（例如另一個有夫妻綁定）：自動換另一個當主帳號再試一次，不必管理員自己選。
  useEffect(() => {
    if (pv?.blockers.length && !swapped) onSwap();
  }, [pv]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<Record<string, "a" | "b">>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    mergePreview(keep.member_id, drop.member_id)
      .then((r) => alive && (setPv(r), setPick(Object.fromEntries(r.fields.filter((f) => f.differs && f.takeable).map((f) => [f.key, "b"])))))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [keep.member_id, drop.member_id]);
  const rows = (pv?.fields ?? []).filter((f) => f.differs && f.takeable).map((f) => ({ key: f.key, label: f.label, a: show(f.drop), b: show(f.keep) }));
  const auto = (pv?.fields ?? []).filter((f) => f.differs && !f.takeable && (f.keep === null || f.keep === undefined || f.keep === "") && f.drop !== null && f.drop !== undefined && f.drop !== "");
  const blocked = !!pv?.blockers.length;
  const save = async () => {
    if (!pv || blocked) return;
    const take = Object.fromEntries(rows.filter((r) => pick[r.key] === "a").map((r) => [r.key, "drop" as const]));
    const n = Object.keys(take).length;
    if (!(await confirmDanger("確認合併綁定", `把「${nameOf(drop)}」和「${nameOf(keep)}」綁成同一個人。\n${loginsOf(keep)} 和 ${loginsOf(drop)} 都可以登入，兩邊的資料、職務、行動大學的紀錄全部合在一起${n ? `；有 ${n} 個欄位用第二個帳號的資料` : ""}。綁定後不能拆開。`, "合併綁定"))) return;
    setBusy(true);
    setError(null);
    try {
      await mergeMembers(keep.member_id, drop.member_id, take);
      flashText(`已合併綁定「${nameOf(keep)}」：兩種登入方式都能用，行動大學的資料幾分鐘內會自動合在一起`);
      onClose(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="合併綁定前比對資料" onClose={() => onClose(false)} onSave={() => void save()} busy={busy} error={error} saveLabel="合併綁定" dirty={false} hideSave={!pv || blocked}>
      <AppText variant="callout" tone="muted">{`「${nameOf(keep)}」（${loginsOf(keep)}）和「${nameOf(drop)}」（${loginsOf(drop)}）綁成同一個人，兩種登入方式都保留。`}</AppText>
      {!pv && !error ? <LoadingView /> : null}
      {blocked && swapped ? pv?.blockers.map((b) => <NoticeBox key={b.code} tone="danger" text={b.message} />) : null}
      {pv && !blocked && rows.length ? <AppText variant="caption" tone="muted">下面是兩邊不一樣的欄位，每一列點選要用哪一邊的。</AppText> : null}
      {pv && !blocked ? <CompareRows rows={rows} pick={pick} onPick={(key, side) => setPick((x) => ({ ...x, [key]: side }))} sides={{ a: { label: loginsOf(drop), icon: "person-outline" }, b: { label: loginsOf(keep), icon: "person-circle-outline" } }} /> : null}
      {pv && !blocked && !rows.length ? <AppText tone="muted">兩邊沒有需要選擇的欄位，可以直接合併。</AppText> : null}
      {pv && !blocked && auto.length ? <AppText variant="caption" tone="muted">{`只有一邊有填的（${auto.map((f) => f.label).join("、")}）會自動帶過來。`}</AppText> : null}
    </EditSheet>
  );
}
