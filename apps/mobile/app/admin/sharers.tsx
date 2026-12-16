import { useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api } from "@/api/client";
import { confirmAsk, confirmDanger } from "@/features/confirm";
import { type SharerRow } from "@/features/sharers/bind-row";
import { soundsHit, useQuerySound } from "@/features/sharers/name-sound";
import { SharerBindSheet } from "@/features/sharers/bind-sheet";
import { useBindFlow } from "@/features/sharers/bind-compare";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { PeopleMigrateCard } from "@/features/sharers/people-migrate";
import { HgSystemOnceCard } from "@/features/sharers/hg-system-once";
import { ImportRestCard } from "@/features/sharers/import-rest";
import { isSuperAdmin } from "@/lib/roles";
import { PersonPhotoEditor } from "@/features/admin/person-photo";
import { SuggestField, SuggestList } from "@/features/admin/suggest-input";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Field, LoadingView, Pill, Screen, SegmentTabs, Section, ShareIcon } from "@/ui";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useTheme } from "@/theme/theme";
import { shareLink } from "@/lib/share";
import { flashText } from "@/ui/flash-notice";

type Suggestion = { key: string; name: string; lessons: number; candidates: { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[] };

/**
 * 分享者與會員綁定（杜杜龍 2026-12-06，方案二＋方案四）：①自動比對＝姓名與會員暱稱／本名完全相同的建議，逐筆確認（只有一位候選的可以一次全部確認）；
 * ②所有分享者清單：已綁定的顯示會員、可更換或解除；沒綁的可手動搜尋會員綁定。只有超級管理員。
 */
export default function SharersScreen() {
  const { member, ready } = useSession();
  const isSuper = canUseSuperPage(member, "admin/sharers"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const list = useApi<{ sharers: SharerRow[] }>(isSuper ? "/admin/sharers" : null);
  const sug = useApi<{ suggestions: Suggestion[] }>(isSuper ? "/admin/sharers/suggestions" : null);
  const [bind, setBind] = useState<string | null>(null);
  const [photoOf, setPhotoOf] = useState<string | null>(null);
  const [mergeOf, setMergeOf] = useState<SharerRow | null>(null); // 正在手動合併的分享者
  const [menuOf, setMenuOf] = useState<SharerRow | null>(null); // 「⋯」選單打開的分享者（C 款，杜杜龍 2026-12-13）
  const [renameOf, setRenameOf] = useState<SharerRow | null>(null); // 正在改名字的分享者 // 正在改人物封面照的分享者（名字鍵）
  const [busy, setBusy] = useState(false);
  const { c } = useTheme();
  // 分類標籤（杜杜龍 2026-12-07）：拿掉「全部」，新增「已綁定」；預設「教材最多」（＝全部，依教材數排序）。
  const [filter, setFilter] = useState<"most" | "unbound" | "bound">("most");
  const [q, setQ] = useState(""); // 搜尋（杜杜龍 2026-12-07：打字就自動顯示關聯詞）
  // 搜尋的讀音（人名同音字、錯一個字也找得到，杜杜龍 2026-12-10；features/sharers/name-sound.ts 共用規則）。
  const qSyl = useQuerySound(q, isSuper);
  const [qFocus, setQFocus] = useState(false);
  // 已確認綁定的建議在本機直接移除、不重抓建議（建議要向會員中心逐一查詢、很慢，重抓時整份會先消失；杜杜龍 2026-12-06 回報）。
  const [done, setDone] = useState<Set<string>>(new Set());
  const reload = () => list.reload();
  const flow = useBindFlow(); // 綁定前比對兩邊資料（杜杜龍 2026-12-10）
  if (!ready) return <Screen><LoadingView /></Screen>;
  if (!isSuper) return <Screen><ErrorView message="只有超級管理員可以使用" /></Screen>;

  const link = async (name: string, sub: string, memberName: string) => {
    await api("POST", "/admin/sharers/link", { name, memberSub: sub, memberName });
  };
  const confirmOne = async (s: Suggestion, i: number) => {
    const m = s.candidates[i]!;
    try {
      // 有差異就打開比對面板逐欄選；沒差異照舊確認一次（杜杜龍 2026-12-10）。
      if (!(await flow.bind(s.name, { sub: m.sub, name: m.name }, { title: "確認綁定", body: `把分享者「${s.name}」綁定給會員「${m.name}」？` }))) return;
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
    // 在人名簿上的人綁定後不能復原（串接指令 2026-12-11.7）：一律打字輸入 ok。
    if (!(await confirmDanger("全部確認", `把 ${unique.length} 位「只有一位同名會員」的分享者一次綁定？請先確認名單沒有同名不同人。\n在人名簿上的人綁定後不能復原（併進會員帳號，以會員中心的資料為準）。`, "全部綁定"))) return;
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
  const byLessons = [...all].sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
  // 搜尋比對：分享者名字、綁定會員的名字、短網址代碼（不分大小寫、忽略空白）。
  const norm = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  const nq = norm(q);
  const wordsOf = (r: (typeof all)[number]) => [r.name, r.link?.memberName ?? "", r.code ?? "", r.tempCode ?? ""].filter(Boolean);
  const hit = (r: (typeof all)[number]) => !nq || wordsOf(r).some((w) => norm(w).includes(nq));
  const base = filter === "unbound" ? byLessons.filter((r) => !r.link) : filter === "bound" ? byLessons.filter((r) => r.link) : byLessons;
  const exact = base.filter(hit);
  // 文字符合的在前，同音字、錯字（全站人名關聯規則，2026-12-15）的接在後面。
  const rows = nq && qSyl.length ? [...exact, ...base.filter((r) => !exact.includes(r) && soundsHit(r.sounds, qSyl, q, [r.name, r.link?.memberName ?? ""]))] : exact;
  const sugg = nq && qFocus ? [...new Set(byLessons.flatMap(wordsOf).filter((w) => norm(w).includes(nq) && w !== q))].slice(0, 50) : [];
  const urlOf = (code: string) => `https://learn.hglobal1985.com/${code}`;
  const totalLessons = all.reduce((n, r) => n + r.lessons, 0);
  return (
    <Screen>
      <AppText variant="callout" tone="muted">
        綁定後：①這位會員本人看自己分享過的那門課，不用報名審核、全部教材都能看；②課程頁最上面出現金黃色「我的上台」，放他分享過的課程卡。綁定以名字為單位，所有同名課程一起生效。
      </AppText>
      {isSuperAdmin(member) ? <ImportRestCard /> : null}
      {isSuperAdmin(member) ? <HgSystemOnceCard /> : null}
      {isSuperAdmin(member) ? <PeopleMigrateCard /> : null}
      <Section title={`自動比對建議（${sug.data ? shown.length : "…"}）`}>
        {sug.loading && !sug.data ? <LoadingView /> : null}
        {sug.data && !shown.length ? <AppText tone="muted">目前沒有可自動比對的建議（會員中心找不到本名與分享者名字完全相同的會員）。</AppText> : null}
        {unique.length ? <Button label={`一次確認「只有一位候選」的 ${unique.length} 位`} icon="checkmark-done-outline" loading={busy} disabled={busy} onPress={() => void confirmAll()} fullWidth /> : null}
        {shown.map((s) => (
          <Card key={s.key} style={{ gap: space.xs }}>
            <View style={styles.head}>
              <AppText variant="headline" style={{ flex: 1 }}>{s.name}</AppText>
              {!s.lessons ? <Pill label="上手名單" tone="neutral" /> : null}
              <Pill label={s.candidates.length === 1 ? "一位候選" : `${s.candidates.length} 位同名，請確認`} tone={s.candidates.length === 1 ? "success" : "warning"} />
            </View>
            {s.candidates.map((m, i) => (
              <View key={m.sub} style={styles.head}>
                <AppText style={{ flex: 1 }}>{`${m.name}${m.legalName ? `（本名 ${m.legalName}）` : ""}　本名相同`}</AppText>
                <Button variant="secondary" label="確認" onPress={() => void confirmOne(s, i)} />
              </View>
            ))}
          </Card>
        ))}
      </Section>
      <Section title="統計">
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
        <SegmentTabs perm="filter" value={filter} onChange={setFilter} options={[{ key: "most", label: "教材最多" }, { key: "unbound", label: "未綁定" }, { key: "bound", label: "已綁定" }]} />
        <SuggestField value={q} onChange={setQ} onFocusChange={setQFocus} accessibilityLabel="搜尋分享者" placeholder="搜尋分享者名字、會員名字或短網址代碼" />
        <SuggestList list={sugg} q={q} onPick={(v) => { setQ(v); setQFocus(false); }} />
      </Section>
      <Section title={`${filter === "bound" ? "已綁定的分享者" : filter === "unbound" ? "未綁定的分享者" : "所有分享者"}（${rows.length}）`}>
        {list.loading && !list.data ? <LoadingView /> : null}
        {list.error ? <AppText tone="danger">{list.error}</AppText> : null}
        {list.data && !rows.length ? <EmptyState icon="people-outline" title={nq ? `找不到「${q.trim()}」` : filter === "bound" ? "還沒有綁定會員的分享者" : filter === "unbound" ? "全部都綁定好了" : "還沒有任何分享者"} /> : null}
        {/* 緊密清單＋「⋯」選單（杜杜龍 2026-12-13 從五款選 C）：一人一列像課程「人物」頁；所有動作收進右邊「⋯」上拉選單。
            點照片＝改人物封面照；點其他地方或「⋯」＝打開選單。 */}
        {rows.length ? (
          <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]}>
            {rows.map((r, i) => (
              <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`${r.name}，${r.link ? `已綁定 ${r.link.memberName}` : "未綁定"}，打開功能選單`} onPress={() => setMenuOf(r)} style={({ pressed }) => [styles.lrow, { borderTopColor: c.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, opacity: pressed ? 0.7 : 1 }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`修改 ${r.name} 的人物封面照`} onPress={() => setPhotoOf(r.key)} hitSlop={4}>
                  <PersonAvatar url={r.photo?.url ?? null} urls={r.photo?.urls} size={52} name={r.name} />
                  <View style={[styles.camBadge, { backgroundColor: c.accent, borderColor: c.surface }]}>
                    <Ionicons name="camera" size={13} color="#fff" />
                  </View>
                </Pressable>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={1}>{r.name}</AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={2}>{r.lessons ? `出現在 ${r.courses} 門課、${r.lessons} 堂${r.lastDate ? `·最近 ${r.lastDate}` : ""}` : "還沒有上台教材（不會出現在課程「人物」）"}</AppText>
                  {r.upline ? <AppText variant="caption" tone="muted" numberOfLines={2}>{[r.upline.plat ? `${r.upline.plat} 位會員填他當上手白金` : "", r.upline.diam ? `${r.upline.diam} 位會員填他當上手鑽石` : ""].filter(Boolean).join("、")}</AppText> : null}
                </View>
                <View style={{ maxWidth: 110, flexShrink: 1 }}>
                  {r.link ? <Pill label={`✓ ${r.link.memberName || "已綁定"}`} tone="success" /> : <Pill label="未綁定" tone="warning" />}
                </View>
                <View style={styles.more}>
                  <Ionicons name="ellipsis-horizontal" size={26} color={c.accent} />
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Section>
      {menuOf ? (
        <BottomSheet onClose={() => setMenuOf(null)}>
          <AppText variant="headline">{menuOf.name}</AppText>
          <AppText variant="caption" tone="muted">{menuOf.link ? `已綁定會員：${menuOf.link.memberName || "（沒有名字）"}` : "還沒綁定會員"}</AppText>
          <SheetScroll>
            {(() => {
              const r = menuOf;
              const go = (f: () => void) => () => {
                setMenuOf(null);
                f();
              };
              const ic = (name: React.ComponentProps<typeof Ionicons>["name"], color = c.accent) => <Ionicons name={name} size={24} color={color} />;
              return (
                <>
                  <SheetRow leading={ic("eye-outline")} title="個人頁" chevron={false} onPress={go(() => router.push(r.link ? `/people?sub=${encodeURIComponent(r.link.memberSub)}` : `/people?name=${encodeURIComponent(r.name)}`))} />
                  <SheetRow leading={ic("link-outline")} title={r.link ? "更換會員" : "綁定會員"} chevron={false} onPress={go(() => setBind(r.name))} />
                  <SheetRow leading={ic("create-outline")} title="改名字" subtitle="所有教材、人物、綁定、短網址一起改" chevron={false} onPress={go(() => setRenameOf(r))} />
                  <SheetRow leading={ic("camera-outline")} title="人物封面照" chevron={false} onPress={go(() => setPhotoOf(r.key))} />
                  <SheetRow leading={ic("git-merge-outline")} title="合併" subtitle="和另一位寫法不同的同一人合併" chevron={false} onPress={go(() => setMergeOf(r))} />
                  {/* 不能用的功能保持顯示、灰色（杜杜龍 2026-12-11）。 */}
                  <SheetRow leading={<ShareIcon size={24} color={c.accent} />} title="分享短網址" subtitle={r.code ? undefined : "還沒有短網址"} chevron={false} disabled={!r.code} onPress={go(() => void shareLink(r.name, urlOf(r.code!)))} />
                  <SheetRow leading={ic("close-circle-outline", c.danger)} title="解除綁定" subtitle={r.link ? undefined : "還沒綁定會員"} chevron={false} disabled={!r.link} onPress={go(() => void unlink(r))} />
                </>
              );
            })()}
          </SheetScroll>
          <Button variant="cancel" label="關閉" onPress={() => setMenuOf(null)} fullWidth />
        </BottomSheet>
      ) : null}
      {mergeOf ? <SharerMergeSheet row={mergeOf} all={list.data?.sharers ?? []} onClose={() => setMergeOf(null)} onDone={reload} /> : null}
      {renameOf ? <SharerRenameSheet row={renameOf} all={list.data?.sharers ?? []} onClose={() => setRenameOf(null)} onDone={reload} /> : null}
      {flow.sheet}
      {bind ? <SharerBindSheet name={bind} onClose={() => setBind(null)} onDone={reload} /> : null}
      {photoOf && list.data?.sharers.some((x) => x.key === photoOf) ? (() => {
        const r = list.data!.sharers.find((x) => x.key === photoOf)!;
        return (
          <BottomSheet onClose={() => setPhotoOf(null)}>
            <AppText variant="headline">{`${r.name}的人物封面照`}</AppText>
            {/* 照片多時要能上下捲動（杜杜龍 2026-12-11 電腦版捲不動）：內容放進共用 SheetScroll，「關閉」固定在下面。 */}
            <SheetScroll gap={8}>
              <AppText variant="caption" tone="muted">課程頁「人物」名片、「認識他」頁、沒有自己封面的音檔教材都會用它；可以放好幾張，每次顯示時隨機挑一張。</AppText>
              <PersonPhotoEditor name={r.name} photo={r.photo ?? null} onChanged={reload} />
            </SheetScroll>
            <Button variant="cancel" label="關閉" onPress={() => setPhotoOf(null)} fullWidth />
          </BottomSheet>
        );
      })() : null}
    </Screen>
  );
}

/**
 * 分享者改名（杜杜龍 2026-12-08）：只有超級管理員（綁定的會員本人不能改）。新名字已經是另一位分享者＝合併成同一人（先確認）。
 */
function SharerRenameSheet({ row, all, onClose, onDone }: { row: SharerRow; all: SharerRow[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(row.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const to = name.trim().replace(/\s+/g, " ");
  const submit = async () => {
    if (!to) return setError("請輸入名字");
    const other = all.find((x) => x.key !== row.key && x.key === to.replace(/\s+/g, "").toLowerCase());
    if (other && !(await confirmAsk("合併成同一人？", `「${to}」已經是另一位分享者（${other.lessons} 堂）。改名後兩人會合併成同一位，教材與人物照都歸在「${to}」。`, "合併"))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ lessons: number; note?: string }>("POST", "/admin/sharers/rename", { from: row.name, to });
      flashText(`已改名，${r.lessons} 堂教材一起更新${r.note ? `（${r.note}）` : ""}`); // note：人名簿那邊沒能一起改的說明（串接指令 2026-12-11.7）
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="修改分享者名字" onClose={onClose} onSave={() => void submit()} dirty={to !== row.name} busy={busy} error={error}>
      <Field label="分享者名字" value={name} onChange={setName} placeholder="例如：王小明" />
      <AppText variant="caption" tone="muted">
        {`改名後，所有教材的分享者（含其他分享者）、相簿「人物」裡的名稱、會員綁定與短網址會一起改；舊的短網址照樣有效。${row.link ? "已綁定會員：綁定不變，會員本人不能改這個名字。" : ""}`}
      </AppText>
    </EditSheet>
  );
}

/**
 * 手動合併（杜杜龍 2026-12-13「讓我可以手動合併，例如賴忠廷、賴宗廷」）：①挑另一位分享者（預設列出名字有兩個字以上相同的，也可搜尋全部）；
 * ②選要保留哪一個名字；③打字 ok 確認。合併＝把另一個名字改成保留的名字（同一支 /admin/sharers/rename），所有教材、人物照、綁定、短網址都歸到保留的名字，舊短網址照樣有效。
 * 兩邊綁定不同會員時不能合併（灰色、說明先解除其中一邊）。
 */
function SharerMergeSheet({ row, all, onClose, onDone }: { row: SharerRow; all: SharerRow[]; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [other, setOther] = useState<SharerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const norm = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  const same = (a: string, b: string) => [...new Set(norm(a))].filter((ch) => norm(b).includes(ch)).length;
  const nq = norm(q);
  const others = all.filter((x) => x.key !== row.key);
  const list = (nq ? others.filter((x) => norm(x.name).includes(nq) || norm(x.link?.memberName ?? "").includes(nq)) : others.filter((x) => same(row.name, x.name) >= 2))
    .sort((a, b) => same(row.name, b.name) - same(row.name, a.name) || b.lessons - a.lessons)
    .slice(0, 40);
  const conflict = !!(other && row.link && other.link && row.link.memberSub !== other.link.memberSub);
  const desc = (x: SharerRow) => [x.link ? `已綁定 ${x.link.memberName || "會員"}` : "未綁定", `${x.lessons} 堂`].join("・");
  const keep = async (kept: SharerRow, dropped: SharerRow) => {
    if (!(await confirmDanger("合併成同一人？", `「${dropped.name}」（${dropped.lessons} 堂）會併進「${kept.name}」：所有教材、人物照、綁定與短網址都歸到「${kept.name}」，「${dropped.name}」從清單消失（舊短網址照樣有效）。合併後無法自動拆回。`, "合併"))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ lessons: number; note?: string }>("POST", "/admin/sharers/rename", { from: dropped.name, to: kept.name });
      flashText(`已合併成「${kept.name}」，${r.lessons} 堂教材一起更新${r.note ? `（${r.note}）` : ""}`);
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{other ? "要保留哪一個名字？" : `把誰和「${row.name}」合併？`}</AppText>
      {error ? <AppText tone="danger">{error}</AppText> : null}
      {!other ? (
        <>
          <Field label="搜尋分享者" value={q} onChange={setQ} placeholder="輸入名字（不輸入＝列出名字相近的）" />
          <SheetScroll gap={0}>
            {list.length ? (
              list.map((x) => <SheetRow key={x.key} leading={<PersonAvatar url={x.photo?.url ?? null} urls={x.photo?.urls} size={40} name={x.name} />} title={x.name} subtitle={desc(x)} onPress={() => setOther(x)} />)
            ) : (
              <AppText variant="caption" tone="muted" style={{ paddingVertical: space.sm }}>{nq ? `找不到「${q.trim()}」` : "沒有名字相近的分享者，請輸入名字搜尋。"}</AppText>
            )}
          </SheetScroll>
          <Button variant="cancel" label="取消" onPress={onClose} fullWidth />
        </>
      ) : (
        <>
          <AppText variant="caption" tone="muted">點要保留的名字；另一個名字的教材、人物照、綁定、短網址都會歸到它。</AppText>
          {[row, other].map((kept) => {
            const dropped = kept === row ? other : row;
            return <SheetRow key={kept.key} disabled={busy || conflict} leading={<PersonAvatar url={kept.photo?.url ?? null} urls={kept.photo?.urls} size={40} name={kept.name} />} title={`保留「${kept.name}」`} subtitle={desc(kept)} onPress={() => void keep(kept, dropped)} />;
          })}
          {conflict ? <AppText variant="caption" tone="danger">兩位綁定了不同的會員，不能合併；請先「解除」其中一邊的綁定。</AppText> : null}
          <Button variant="cancel" label="上一步" onPress={() => setOther(null)} fullWidth />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  list: { borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  lrow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: 10, minHeight: 72 },
  more: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  camBadge: { position: "absolute", right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
