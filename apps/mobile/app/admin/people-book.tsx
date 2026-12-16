import { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, type AssistMemberDetail } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { confirmAsk } from "@/features/confirm";
import { AssistEditSheet, SharerDefaultsSheet } from "@/features/assist/assist-parts";
import type { SharerDefaultsDetail } from "@/features/assist/sharer-defaults-edit";
import { AddMaterialFab } from "@/features/course-edit/add-material-fab";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { PersonPhotoEditor } from "@/features/admin/person-photo";
import { SuggestField } from "@/features/admin/suggest-input";
import { type SharerRow, nameKeyOf } from "@/features/sharers/bind-row";
import { soundsHit, useQuerySound } from "@/features/sharers/name-sound";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { readPeopleCsv, toPeopleCsv, type PeopleCsvRow } from "@/features/people-book/csv";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, Field, LoadingView, Pill, Screen, Section } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

/** 中央人名簿的一個人（後端 GET /admin/people-book）。 */
type Person = { personId: string; name: string; aliases: string[]; legal: string; title: string; rank: string; rankLabel: string; system: string; center: string; plat: string; diam: string; amg: string; join: string; nonAmway: boolean; hglobal: boolean | null };
type Row = { key: string; name: string; person: Person | null; sharer: SharerRow | null; member: { sub: string; name: string } | null };
type Filter = "all" | "noPhoto" | "noTitle" | "nonHg" | "noBook" | "member";
type ImportResult = { name: string; status: "created" | "updated" | "unchanged" | "skipped" | "failed"; message?: string };
const BATCH = 200;

/**
 * 人名簿（杜杜龍 2026-12-16）：所有上台者、上手（還不是會員的人）的基本資料與大頭照集中管理。
 * 資料正本在中央「非會員人名簿」，這一頁只是管理窗口（不另存一份）；會員的資料以會員中心為準（點了開代填會員資料）。
 * 清單＝中央人名簿＋「分享者與會員綁定」的分享者（教材數、照片、綁定）合併；可搜尋（同音、錯字）、依缺資料篩選。
 * 右下角＋新增人物；上方「試算表」可匯出成 CSV、改完再匯入（空白欄位不改）。只有超級管理員。
 */
export default function PeopleBookScreen() {
  const { member, ready } = useSession();
  const ok = canUseSuperPage(member, "admin/people-book");
  const book = useApi<{ canWrite: boolean; people: Person[] }>(ok ? "/admin/people-book" : null);
  const list = useApi<{ sharers: SharerRow[] }>(ok ? "/admin/sharers" : null);
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const qSyl = useQuerySound(q, ok);
  const [filter, setFilter] = useState<Filter>("all");
  const [sharerEdit, setSharerEdit] = useState<SharerDefaultsDetail | null>(null);
  const [memberEdit, setMemberEdit] = useState<AssistMemberDetail | null>(null);
  const [photoOf, setPhotoOf] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState<string | null>(null); // 匯入中的進度文字
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const reload = () => (book.reload(), list.reload());

  // 中央人名簿 ＋ 分享者清單 → 一人一列（名字或其他寫法對得上就算同一人）。
  const rows = useMemo<Row[]>(() => {
    const sharers = list.data?.sharers ?? [];
    const byKey = new Map(sharers.map((s) => [s.key, s]));
    const used = new Set<string>();
    const out: Row[] = [];
    for (const p of book.data?.people ?? []) {
      const keys = [p.name, ...p.aliases].map(nameKeyOf);
      const sk = keys.find((k) => byKey.has(k) && !used.has(k));
      if (sk) used.add(sk);
      out.push({ key: `p:${p.personId}`, name: p.name, person: p, sharer: sk ? byKey.get(sk)! : null, member: null });
    }
    for (const s of sharers) {
      if (used.has(s.key)) continue;
      out.push({ key: `s:${s.key}`, name: s.name, person: null, sharer: s, member: s.link ? { sub: s.link.memberSub, name: s.link.memberName } : null });
    }
    return out.sort((a, b) => (b.sharer?.lessons ?? 0) - (a.sharer?.lessons ?? 0) || a.name.localeCompare(b.name, "zh-Hant"));
  }, [book.data, list.data]);

  if (!ready) return <Screen><LoadingView /></Screen>;
  if (!ok) return <Screen><ErrorView message="只有超級管理員可以使用" /></Screen>;
  if (book.error && !book.data) return <Screen><ErrorView message={book.error} onRetry={reload} /></Screen>;
  const canWrite = !!book.data?.canWrite;

  const noPhoto = (r: Row) => !r.sharer?.photo?.url;
  const nonHg = (r: Row) => !r.member && r.person?.hglobal !== true;
  const is: Record<Filter, (r: Row) => boolean> = {
    all: () => true,
    noPhoto,
    noTitle: (r) => !r.member && !r.person?.title,
    nonHg,
    noBook: (r) => !r.member && !r.person,
    member: (r) => !!r.member,
  };
  const count = (f: Filter) => rows.filter(is[f]).length;
  const norm = (v: string) => v.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const nq = norm(q);
  const words = (r: Row) => [r.name, ...(r.person?.aliases ?? []), r.person?.legal ?? "", r.member?.name ?? "", r.person?.title ?? "", r.person?.center ?? ""].filter(Boolean);
  const base = rows.filter(is[filter]);
  const exact = nq ? base.filter((r) => words(r).some((w) => norm(w).includes(nq))) : base;
  const shown = nq && qSyl.length ? [...exact, ...base.filter((r) => !exact.includes(r) && soundsHit(r.sharer?.sounds, qSyl, q, [r.name, ...(r.person?.aliases ?? [])]))] : exact;

  const open = (r: Row) => {
    if (r.member)
      return void api<AssistMemberDetail>("GET", `/assist/member/${encodeURIComponent(r.member.sub)}`)
        .then(setMemberEdit)
        .catch((e: unknown) => flashText(e instanceof Error ? e.message : "讀不到這位會員的資料"));
    void api<SharerDefaultsDetail>("GET", `/admin/sharers/defaults?name=${encodeURIComponent(r.sharer?.name ?? r.name)}`)
      .then(setSharerEdit)
      .catch((e: unknown) => flashText(e instanceof Error ? e.message : "讀不到這個人的資料"));
  };
  const addPerson = (name: string) => {
    const hit = rows.find((r) => r.key === `s:${nameKeyOf(name)}` || nameKeyOf(r.name) === nameKeyOf(name) || r.person?.aliases.some((a) => nameKeyOf(a) === nameKeyOf(name)));
    setAdding(false);
    if (hit) flashText(`「${hit.name}」已經在人名簿，直接打開`);
    open(hit ?? { key: "", name, person: null, sharer: null, member: null });
  };

  // 匯出：會員以外的每一個人（人名簿裡的人＋還沒進人名簿的分享者，後者只有名字，方便補資料）。
  const exportCsv = () => {
    const out: PeopleCsvRow[] = rows
      .filter((r) => !r.member)
      .map((r) => {
        const p = r.person;
        if (!p) return { name: r.name };
        return { name: p.name, aliases: p.aliases.join("、"), legal: p.legal, title: p.title, rank: p.rankLabel || p.rank, system: p.system, center: p.center, plat: p.plat, diam: p.diam, amg: p.amg, join: p.join, nonAmway: p.nonAmway ? "是" : "" };
      });
    if (!saveFile(`人名簿-${new Date().toISOString().slice(0, 10)}.csv`, toPeopleCsv(out))) return flashText("請用瀏覽器打開行動大學再匯出");
    flashText(`已匯出 ${out.length} 人`);
  };
  const importCsv = async () => {
    const text = await pickTextFile();
    if (text === null) return;
    const parsed = readPeopleCsv(text);
    if (!parsed) return flashText("讀不到「名字」欄，請用匯出的試算表格式");
    if (!parsed.rows.length) return flashText("試算表裡沒有任何名字");
    const note = parsed.unknown.length ? `\n這些欄位認不得，會略過：${parsed.unknown.join("、")}` : "";
    if (!(await confirmAsk("匯入人名簿", `要匯入 ${parsed.rows.length} 人嗎？\n已經在人名簿的人只改有填的欄位，空白欄位不會改；不在人名簿的會新增；已綁定會員的會跳過。${note}`, "匯入"))) return;
    const all: ImportResult[] = [];
    try {
      for (let i = 0; i < parsed.rows.length; i += BATCH) {
        setImporting(`匯入中… ${Math.min(i + BATCH, parsed.rows.length)}／${parsed.rows.length}`);
        const r = await api<{ results: ImportResult[] }>("POST", "/admin/people-book/import", { rows: parsed.rows.slice(i, i + BATCH) });
        all.push(...r.results);
      }
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setImporting(null);
      if (all.length) setResults(all);
      reload();
    }
  };

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: `全部 ${rows.length}` },
    { key: "noPhoto", label: `缺大頭照 ${count("noPhoto")}` },
    { key: "noTitle", label: `缺職稱 ${count("noTitle")}` },
    { key: "nonHg", label: `非寰宇 ${count("nonHg")}` },
    { key: "noBook", label: `不在人名簿 ${count("noBook")}` },
    { key: "member", label: `會員 ${count("member")}` },
  ];
  const desc = (r: Row) =>
    r.member
      ? `會員：${r.member.name || "（沒有名字）"}・資料以會員中心為準`
      : !r.person
        ? "還不在人名簿（算非寰宇）・點一下補資料就會加進去"
        : [r.person.rankLabel, r.person.title, r.person.center].filter(Boolean).join("・") || "還沒有獎銜、職稱、中心";
  const loading = (book.loading && !book.data) || (list.loading && !list.data);
  return (
    <>
      <Screen>
        <AppText variant="callout" tone="muted">
          所有上台者、上手的基本資料與大頭照都在這裡管理。資料存在會員中心的「人名簿」，改了全站與其他寰宇 App 一起更新；會員的資料以會員中心為準。
        </AppText>
        {!canWrite && book.data ? <AppText variant="caption" tone="danger">只有超級管理員本人登入才能修改人名簿，現在只能看。</AppText> : null}
        <Card style={{ gap: space.sm }}>
          <View style={styles.row}>
            <Ionicons name="grid-outline" size={22} color={c.accent} />
            <AppText variant="headline" style={{ flex: 1 }}>試算表</AppText>
          </View>
          <AppText variant="caption" tone="muted">一次整理很多人：先匯出，用 Excel 或 Google 試算表修改，存成 CSV 再匯入。空白欄位不會改；第一欄「名字」一定要有。大頭照請在清單裡點頭像上傳。</AppText>
          <View style={styles.pair}>
            <Button variant="secondary" icon="download-outline" label="匯出" disabled={loading} onPress={exportCsv} fullWidth />
            <Button variant="secondary" icon="cloud-upload-outline" label={importing ?? "匯入"} loading={!!importing} disabled={!canWrite || !!importing} onPress={() => void importCsv()} fullWidth />
          </View>
        </Card>
        <Section title="找人">
          <SuggestField value={q} onChange={setQ} onFocusChange={() => undefined} accessibilityLabel="搜尋人名簿" placeholder="名字、其他寫法、職稱、中心（同音字也找得到）" />
          <Chips perm="filter" options={filters} value={filter} onChange={setFilter} />
        </Section>
        <Section title={`${filters.find((f) => f.key === filter)!.label.replace(/ \d+$/, "")}（${shown.length}）`}>
          {loading ? <LoadingView /> : null}
          {!loading && !shown.length ? <EmptyState icon="people-outline" title={nq ? `找不到「${q.trim()}」` : "這一類目前沒有人"} /> : null}
          {shown.length ? (
            <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
              {shown.slice(0, 300).map((r, i) => (
                <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`${r.name}，打開基本資料`} onPress={() => open(r)} style={({ pressed }) => [styles.lrow, { borderTopColor: c.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, opacity: pressed ? 0.7 : 1 }]}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`修改 ${r.name} 的大頭照`} onPress={() => setPhotoOf(r)} hitSlop={4}>
                    <PersonAvatar url={r.sharer?.photo?.url ?? null} urls={r.sharer?.photo?.urls} size={52} name={r.name} />
                    <View style={[styles.camBadge, { backgroundColor: c.accent, borderColor: c.surface }]}>
                      <Ionicons name="camera" size={13} color="#fff" />
                    </View>
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <AppText variant="headline" numberOfLines={1}>{r.person?.legal && r.person.legal !== r.name ? `${r.name}（${r.person.legal}）` : r.name}</AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={2}>{desc(r)}</AppText>
                    {r.sharer?.lessons ? <AppText variant="caption" tone="muted" numberOfLines={1}>{`上台 ${r.sharer.lessons} 堂`}</AppText> : null}
                  </View>
                  <View style={{ maxWidth: 104, flexShrink: 1 }}>
                    {r.member ? <Pill label="會員" tone="success" /> : !r.person ? <Pill label="不在人名簿" tone="warning" /> : nonHg(r) ? <Pill label="非寰宇" tone="neutral" /> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {shown.length > 300 ? <AppText variant="caption" tone="muted">只列前 300 人，請用搜尋或篩選縮小範圍。</AppText> : null}
        </Section>
        {sharerEdit ? <SharerDefaultsSheet showStatus detail={sharerEdit} onClose={() => setSharerEdit(null)} onSaved={() => (setSharerEdit(null), reload())} /> : null}
        {memberEdit ? <AssistEditSheet member={memberEdit} status="bound" rankOptions={memberEdit.rankOptions} onClose={() => setMemberEdit(null)} onSaved={() => (setMemberEdit(null), reload())} /> : null}
        {photoOf ? (
          <BottomSheet onClose={() => setPhotoOf(null)}>
            <AppText variant="headline">{`${photoOf.name}的大頭照`}</AppText>
            <SheetScroll gap={8}>
              <AppText variant="caption" tone="muted">課程「人物」名片、「認識他」頁、相簿人物封面照都會用它；可以放好幾張，顯示時輪流換。</AppText>
              <PersonPhotoEditor name={photoOf.sharer?.name ?? photoOf.name} photo={photoOf.sharer?.photo ?? null} onChanged={reload} />
            </SheetScroll>
            <Button variant="cancel" label="關閉" onPress={() => setPhotoOf(null)} fullWidth />
          </BottomSheet>
        ) : null}
        {adding ? <NewPersonSheet onClose={() => setAdding(false)} onNext={addPerson} /> : null}
        {results ? <ImportResultSheet results={results} onClose={() => setResults(null)} /> : null}
      </Screen>
      {canWrite ? <AddMaterialFab kinds={["person"]} onPick={() => setAdding(true)} /> : null}
    </>
  );
}

/** 新增人物：先打名字，再打開同一個基本資料面板填其他欄位（存檔才寫進人名簿）。 */
function NewPersonSheet({ onClose, onNext }: { onClose: () => void; onNext: (name: string) => void }) {
  const [name, setName] = useState("");
  const to = name.trim().replace(/\s+/g, " ");
  return (
    <EditSheet title="新增人物" saveLabel="下一步" onClose={onClose} onSave={() => (to ? onNext(to) : undefined)} dirty={!!to}>
      <Field label="名字" value={name} onChange={setName} placeholder="例如：王小明（教材上顯示的名字）" />
      <AppText variant="caption" tone="muted">下一步會打開基本資料，填好職稱、獎銜、中心、系統後按儲存，就會加進人名簿。已經有這個人就直接打開他的資料。</AppText>
    </EditSheet>
  );
}

const STATUS_LABEL: Record<ImportResult["status"], string> = { created: "新增", updated: "更新", unchanged: "沒有變", skipped: "跳過", failed: "失敗" };
function ImportResultSheet({ results, onClose }: { results: ImportResult[]; onClose: () => void }) {
  const n = (s: ImportResult["status"]) => results.filter((r) => r.status === s).length;
  const problems = results.filter((r) => r.status === "failed" || r.status === "skipped");
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">匯入完成</AppText>
      <AppText>{(["created", "updated", "unchanged", "skipped", "failed"] as const).filter((s) => n(s)).map((s) => `${STATUS_LABEL[s]} ${n(s)} 人`).join("、")}</AppText>
      <SheetScroll gap={4}>
        {problems.map((r, i) => (
          <AppText key={`${r.name}-${i}`} variant="caption" tone={r.status === "failed" ? "danger" : "muted"}>{`${STATUS_LABEL[r.status]}：${r.name}${r.message ? `——${r.message}` : ""}`}</AppText>
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 網頁：把文字存成檔案下載。不是網頁回 false。 */
function saveFile(filename: string, text: string): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") return false;
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

/** 網頁：選一個 CSV 檔讀成文字（取消＝null）。 */
function pickTextFile(): Promise<string | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    flashText("請用瀏覽器打開行動大學再匯入");
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      void f.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  pair: { gap: space.sm },
  list: { borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  lrow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: 10, minHeight: 72 },
  camBadge: { position: "absolute", right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
