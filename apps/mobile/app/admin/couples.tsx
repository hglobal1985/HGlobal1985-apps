import { shortRank } from "@/features/rank-short";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, type Couple, type CoupleAwardMismatch, type CoupleSaveResult, type CouplesPage, type CoupleSuggestion, type CoupleSuggestionsPage } from "@/api/client";
import { CoupleNameField, type CoupleSide } from "@/features/couples/couple-name-field";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, Field, Icon, LoadingLadybug, LoadingView, NoticeBox, Screen, Select } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SegmentTabs } from "@/ui/segment-tabs";

/**
 * 夫妻管理（杜杜龍 2026-12-11；中央串接指令 2026-12-11.2，三、21、第 69 項）：
 * 夫妻名單存在中央，這裡只是管理畫面（只有超級管理員，用他的會員 Token 轉給中央）。
 * 綁定（新增一對）、修改名字、誰的名字在前；解除要輸入 ok。顯示文字一律用中央回傳的 display／label，App 不自己組（面板裡的預覽除外）。
 * 2026-12-11.5：整對的「簡稱」改成兩人各自的「顯示名稱」（a.short／b.short）；2026-12-11.6：獎銜可「共用」或「各自維持」（新增時必選）。
 */
export default function CouplesAdminScreen() {
  const { member } = useSession();
  const [items, setItems] = useState<Couple[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [ranks, setRanks] = useState<{ value: string; label: string }[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<Couple | "new" | null>(null);
  // 夫妻自動配對建議（杜杜龍 2026-12-13）：確認時帶進編輯面板的兩人。
  const [seed, setSeed] = useState<CoupleSuggestion | null>(null);
  const [sugKey, setSugKey] = useState(0);
  const seq = useRef(0);

  const load = async (more = false) => {
    const my = ++seq.current;
    setBusy(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (more && next) qs.set("cursor", next);
      const r = await api<CouplesPage>("GET", `/assist/couples?${qs}`);
      if (my !== seq.current) return;
      setItems((old) => (more ? [...(old ?? []), ...r.items] : r.items));
      setNext(r.next);
      if (r.rankOptions?.length) setRanks(r.rankOptions);
    } catch (e) {
      if (my === seq.current) {
        setError((e as Error).message);
        setItems((old) => old ?? []);
      }
    } finally {
      if (my === seq.current) setBusy(false);
    }
  };
  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 350 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  if (!canUseSuperPage(member, "admin/couples"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" />
      </Screen>
    );
  if (items === null) return <LoadingView />;

  const unbind = async (c: Couple) => {
    if (!(await confirmDanger("解除這一對夫妻？", `「${c.label}」解除後，上手白金／上手鑽石填這一對的地方會改回只顯示當初填的名字。要解除請輸入 ok。`, "解除"))) return;
    try {
      const r = await api<{ ok: true; unbound: boolean }>("DELETE", `/assist/couples/${encodeURIComponent(c.id)}`);
      setItems((old) => (old ?? []).filter((x) => x.id !== c.id));
      flashText(r.unbound ? "已解除，相關會員資料已改回單人名字" : "已解除");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Screen header={false}>
      <AppText variant="callout" tone="muted">會員的「上手白金」「上手鑽石」選到夫妻其中一人時，會自動顯示成夫妻二人（例如「王大明&amp;林小美」）；「會後會白金」可以只選單人。名單存在會員中心。</AppText>
      <Field label="搜尋名字" value={q} onChange={setQ} placeholder="輸入夫妻其中一人的名字" />
      <Button label="綁定一對夫妻" icon="add" onPress={() => (setSeed(null), setEdit("new"))} />
      {q ? null : (
        <CoupleSuggestions
          key={sugKey}
          onConfirm={(x) => {
            setSeed(x);
            setEdit("new");
          }}
        />
      )}
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {items.length === 0 && !busy ? <EmptyState icon="people-outline" title={q ? "找不到符合的夫妻" : "還沒有綁定任何夫妻"} /> : null}
      {items.map((c) => (
        <CoupleRow key={c.id} c={c} onEdit={() => setEdit(c)} onUnbind={() => void unbind(c)} />
      ))}
      {busy ? <LoadingLadybug /> : next ? <Button variant="secondary" label="載入更多" onPress={() => void load(true)} /> : null}
      {edit ? (
        <CoupleSheet
          couple={edit === "new" ? null : edit}
          seed={edit === "new" && seed ? { a: seed.a, b: seed.b } : null}
          ranks={ranks}
          onClose={() => setEdit(null)}
          onSaved={(c) => {
            setEdit(null);
            if (seed) setSugKey((k) => k + 1); // 確認完重新算建議（這兩位已經是夫妻，名單往後接著配）
            setSeed(null);
            setItems((old) => (old?.some((x) => x.id === c.id) ? old.map((x) => (x.id === c.id ? c : x)) : [c, ...(old ?? [])]));
            flashText("已儲存");
          }}
        />
      ) : null}
    </Screen>
  );
}

function CoupleRow({ c, onEdit, onUnbind }: { c: Couple; onEdit: () => void; onUnbind: () => void }) {
  const { c: col } = useTheme();
  // 清單標題用中央回的 label（各自維持獎銜時名字後面括弧獎銜）；名字旁顯示「顯示為○○」。
  const who = (p: Couple["a"]) => `${p.name}${p.memberId ? "（會員）" : p.personId ? "（人名簿）" : ""}${p.short && p.short !== p.name ? `，顯示為「${p.short}」` : ""}`;
  return (
    <View style={[styles.row, { borderColor: col.border, backgroundColor: col.surface }]}>
      <Pressable onPress={onEdit} style={styles.main} accessibilityRole="button" accessibilityLabel={`修改 ${c.label}`}>
        <AppText variant="headline">{c.label}</AppText>
        <AppText variant="caption" tone="muted">{`${who(c.a)}・${who(c.b)}`}</AppText>
        <AppText variant="caption">{c.rankMode === "separate" ? "各自維持獎銜" : c.rankLabel ? `共同獎銜：${c.rankLabel}` : "共用獎銜：自動用兩人中較高的"}</AppText>
      </Pressable>
      <Pressable onPress={onUnbind} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={`解除 ${c.label}`}>
        <Icon name="unlink-outline" size={22} color={col.danger} />
      </Pressable>
    </View>
  );
}

type Mode = "shared" | "separate";
function CoupleSheet({ couple, seed, ranks, onClose, onSaved }: { couple: Couple | null; seed?: { a: CoupleSide; b: CoupleSide } | null; ranks: { value: string; label: string }[]; onClose: () => void; onSaved: (c: Couple) => void }) {
  // 兩個名字欄一律用中央的名字關聯詞（串接指令 2026-12-11.4）：選會員就帶 member_id，手動改字就取消連結。
  // 從自動配對建議按「確認是夫妻」打開時，兩個名字欄先帶好建議的兩人（seed）。
  const init = (k: "a" | "b"): CoupleSide => (couple ? { name: couple[k].name, memberId: couple[k].memberId, personId: couple[k].personId ?? null } : seed ? { ...seed[k] } : { name: "", memberId: null, personId: null });
  const [a, setA] = useState<CoupleSide>(init("a"));
  const [b, setB] = useState<CoupleSide>(init("b"));
  // 兩人各自的顯示名稱（2026-12-11.5，可不填＝用名字）。
  const [short, setShort] = useState({ a: couple?.a.short ?? "", b: couple?.b.short ?? "" });
  const [first, setFirst] = useState<"a" | "b">(couple?.first ?? "a");
  // 獎銜「共用」或「各自維持」（2026-12-11.6）：預設「共用」、共同獎銜預設「自動用兩人中較高的」（杜杜龍 2026-12-13），可手動改成各自維持或指定獎銜。
  const [mode, setMode] = useState<Mode | null>(couple?.rankMode ?? "shared");
  const award0 = couple?.rank || HIGHER;
  const [award, setAward] = useState(award0);
  const [rank, setRank] = useState({ a: couple?.a.rank ?? "", b: couple?.b.rank ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 兩人獎銜不同（409 award_mismatch）：讓超級管理員選一個再重送。
  const [mismatch, setMismatch] = useState<CoupleAwardMismatch | null>(null);
  const changed = (k: "a" | "b", v: CoupleSide) => v.name !== (couple?.[k].name ?? "") || v.memberId !== (couple?.[k].memberId ?? null) || (v.personId ?? null) !== (couple?.[k].personId ?? null);
  const shortChanged = (k: "a" | "b") => short[k].trim() !== (couple?.[k].short ?? "");
  const rankChanged = (k: "a" | "b") => rank[k] !== (couple?.[k].rank ?? "");
  const awardChanged = award !== award0 || (!couple && award === HIGHER);
  const dirty = changed("a", a) || changed("b", b) || shortChanged("a") || shortChanged("b") || first !== (couple?.first ?? "a") || mode !== (couple?.rankMode ?? null) || (mode === "shared" && awardChanged) || (mode === "separate" && (rankChanged("a") || rankChanged("b")));
  const rankName = (v: string) => ranks.find((o) => o.value === v)?.label ?? "";
  // 預覽：照中央的規則在畫面上先組一次（實際以儲存後中央回傳的 label 為準）：顯示名稱用 & 相連；各自維持時名字後面括弧獎銜。
  const shown = (k: "a" | "b") => {
    const n = (short[k].trim() || (k === "a" ? a.name : b.name)).trim();
    const r = mode === "separate" ? rankName(rank[k]) : "";
    return n && r ? `${n}（${r}）` : n;
  };
  const preview = [shown(first), shown(first === "a" ? "b" : "a")].filter(Boolean).join("&");
  const rankOpts = [{ key: "", label: "（沒有獎銜）" }, ...ranks.map((o) => ({ key: o.value, label: shortRank(o.label) }))];

  // 修改時：已連帳號的那一位名字鎖住（顯示名稱、獎銜仍可改）；還沒連的那一位可以改名字，或從關聯詞選會員（PATCH 帶 member_id 連上帳號）。
  const patchOf = (k: "a" | "b", v: CoupleSide) => {
    if (!couple || couple[k].memberId || !changed(k, v)) return {};
    // 人名簿上的人（2026-12-11.7）：名字＋person_id 一起送。
    return v.memberId ? { [`${k}MemberId`]: v.memberId } : { [`${k}Name`]: v.name, ...(v.personId ? { [`${k}PersonId`]: v.personId } : {}) };
  };

  const save = async (pickedAward?: string) => {
    if (!a.name.trim() || !b.name.trim()) return setError("兩位的名字都要填");
    if (!mode) return setError("請先選「共用獎銜」或「各自維持獎銜」");
    setBusy(true);
    setError(null);
    setMismatch(null);
    // 共用＋自動較高：新增、從各自改成共用、或指定改回自動時送 award: "higher"（中央自動取較高的）。
    const sendAward = pickedAward ?? (mode === "shared" && award && (awardChanged || (couple?.rankMode !== "shared" && award === HIGHER)) ? award : undefined);
    try {
      const r = couple
        ? await api<CoupleSaveResult>("PATCH", `/assist/couples/${encodeURIComponent(couple.id)}`, {
            first,
            rankMode: mode,
            ...patchOf("a", a),
            ...patchOf("b", b),
            ...(shortChanged("a") ? { aShort: short.a.trim() || null } : {}),
            ...(shortChanged("b") ? { bShort: short.b.trim() || null } : {}),
            ...(mode === "separate" && rankChanged("a") ? { aRank: rank.a || null } : {}),
            ...(mode === "separate" && rankChanged("b") ? { bRank: rank.b || null } : {}),
            ...(sendAward ? { award: sendAward } : {}),
          })
        : await api<CoupleSaveResult>("POST", "/assist/couples", {
            a: { name: a.name.trim(), ...(a.memberId ? { memberId: a.memberId } : a.personId ? { personId: a.personId } : {}), ...(short.a.trim() ? { short: short.a.trim() } : {}), ...(mode === "separate" && rank.a ? { rank: rank.a } : {}) },
            b: { name: b.name.trim(), ...(b.memberId ? { memberId: b.memberId } : b.personId ? { personId: b.personId } : {}), ...(short.b.trim() ? { short: short.b.trim() } : {}), ...(mode === "separate" && rank.b ? { rank: rank.b } : {}) },
            first,
            rankMode: mode,
            ...(sendAward ? { award: sendAward } : {}),
          });
      if (!r.ok) {
        setMismatch(r.awardMismatch);
        setBusy(false);
        return;
      }
      if (!r.couple) throw new Error("會員中心沒有回傳這一對夫妻，請重新整理");
      onSaved(r.couple);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <EditSheet title={couple ? "修改夫妻" : "綁定一對夫妻"} onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      {(["a", "b"] as const).map((k) => {
        const label = k === "a" ? "第一位" : "第二位";
        const v = k === "a" ? a : b;
        return (
          <View key={k} style={[styles.person, { gap: space.xs }]}>
            {couple?.[k].memberId ? (
              <View style={{ gap: 2 }}>
                <AppText>{label}：{v.name}（會員）</AppText>
                <AppText variant="caption" tone="muted">已連到會員帳號，名字由會員本人在會員中心修改；顯示名稱和獎銜可以在這裡設定。</AppText>
              </View>
            ) : (
              <CoupleNameField label={`${label}名字`} value={v} onChange={k === "a" ? setA : setB} other={k === "a" ? b : a} placeholder={k === "a" ? "例如 王大明" : "例如 林小美"} />
            )}
            <Field label="顯示名稱（可不填）" value={short[k]} onChange={(t) => setShort((o) => ({ ...o, [k]: t }))} placeholder="不填就用名字" />
            {mode === "separate" ? <Select label={`${label}的獎銜`} value={rank[k]} options={rankOpts} onChange={(x) => setRank((o) => ({ ...o, [k]: x }))} placeholder="（沒有獎銜）" /> : null}
          </View>
        );
      })}
      <AppText variant="headline">誰的名字在前面</AppText>
      <SegmentTabs value={first} onChange={setFirst} options={[{ key: "a", label: short.a.trim() || a.name.trim() || "第一位" }, { key: "b", label: short.b.trim() || b.name.trim() || "第二位" }]} />
      <AppText variant="headline">夫妻的獎銜</AppText>
      <SegmentTabs<Mode | "">
        value={mode ?? ""}
        onChange={(x) => x && setMode(x)}
        options={[
          { key: "shared", label: "共用獎銜" },
          { key: "separate", label: "各自維持獎銜" },
        ]}
      />
      <AppText variant="caption" tone="muted">
        {mode === "shared" ? "共用：兩人的獎銜永遠一樣，其中一人改了另一人也一起改。" : mode === "separate" ? "各自維持：兩人各有自己的獎銜，互不影響（已註冊的會員也會直接改他本人的獎銜）。" : "請選一種。"}
      </AppText>
      {mode === "shared" ? <Select label="共同獎銜" value={award} options={[{ key: HIGHER, label: "自動：用兩人中較高的獎銜（預設）" }, ...ranks.map((o) => ({ key: o.value, label: o.label }))]} onChange={setAward} /> : null}
      <AppText variant="caption" tone="muted">預覽：{preview || "—"}（實際以會員中心儲存後的為準）</AppText>
      {mismatch ? <AwardPick m={mismatch} onClose={() => setMismatch(null)} onPick={(x) => void save(x)} /> : null}
    </EditSheet>
  );
}

/** 共同獎銜「自動用兩人中較高的」（中央 award: "higher"）。 */
const HIGHER = "higher";

/**
 * 夫妻自動配對建議（杜杜龍 2026-12-13）：只掃 /Award（安麗表揚大會）的上台者名單，同一則教材相鄰的第 1+2、3+4 位列入可能配對。
 * 一次只看一對（一對一審核）：確認是夫妻＝打開綁定面板（已帶好兩人）；不是夫妻＝記下排除，跳過前一位往後繼續配對；略過＝先看下一對。
 * 最下面「看已排除的配對」可以恢復。
 */
function CoupleSuggestions({ onConfirm }: { onConfirm: (x: CoupleSuggestion) => void }) {
  const { c: col } = useTheme();
  const [page, setPage] = useState<CoupleSuggestionsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [showRejected, setShowRejected] = useState(false);
  const load = async () => {
    try {
      setPage(await api<CoupleSuggestionsPage>("GET", "/assist/couple-suggestions"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  if (error) return <NoticeBox tone="danger" text={`可能是夫妻的建議讀不到：${error}`} />;
  if (!page) return <LoadingLadybug />;
  const left = page.items.filter((x) => !skipped.includes(x.key));
  const cur = left[0] ?? null;
  const who = (p: CoupleSuggestion["a"]) => `${p.name}${p.memberId ? "（會員）" : p.personId ? "（人名簿）" : ""}`;
  const reject = async (x: CoupleSuggestion) => {
    setBusy(true);
    try {
      await api("POST", "/assist/couple-suggestions/reject", { a: x.a.name, b: x.b.name });
      flashText("已排除，接著配下一對");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 「單身」（杜杜龍 2026-12-13）：這個人以後不再列入配對；只有超級管理員看得到，不寫入中央。
  const markSingle = async (name: string) => {
    setBusy(true);
    try {
      await api("POST", "/assist/couple-suggestions/single", { name });
      flashText(`已把 ${name} 設成單身，以後不會再問`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const restore = async (key: string, single = false) => {
    setBusy(true);
    try {
      await api("DELETE", `/assist/couple-suggestions/${single ? "single" : "reject"}?key=${encodeURIComponent(key)}`);
      flashText("已恢復");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.sug, { borderColor: col.accent, backgroundColor: col.surface }]}>
      <AppText variant="headline">{`可能是夫妻（${left.length}）`}</AppText>
      <AppText variant="caption" tone="muted">{`從「${page.series}」的上台者名單自動找：同一則教材相鄰的第 1、2 位，第 3、4 位…`}</AppText>
      {cur ? (
        <>
          <AppText variant="title">{`${cur.a.name}♥${cur.b.name}`}</AppText>
          <AppText variant="caption">{`${who(cur.a)}・${who(cur.b)}`}</AppText>
          <AppText variant="caption" tone="muted">{`${cur.lessons} 則教材相鄰上台，例如「${cur.courseTitle}」›「${cur.lessonTitle}」`}</AppText>
          <Button label="確認是夫妻" icon="heart" disabled={busy} onPress={() => onConfirm(cur)} />
          <View style={styles.sugRow}>
            <View style={{ flex: 1 }}>
              <Button variant="cancel" label="不是夫妻" disabled={busy} onPress={() => void reject(cur)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label={left.length > 1 ? "略過，看下一對" : "略過"} disabled={busy} onPress={() => setSkipped((s) => [...s, cur.key])} />
            </View>
          </View>
          <View style={styles.sugRow}>
            {[cur.a.name, cur.b.name].map((n) => (
              <View key={n} style={{ flex: 1 }}>
                <Button variant="secondary" icon="person-outline" label={`${n} 是單身`} disabled={busy} onPress={() => void markSingle(n)} />
              </View>
            ))}
          </View>
          <AppText variant="caption" tone="muted">單身＝這個人以後不再列入配對建議；只有超級管理員看得到，不會公開、不寫入會員中心。</AppText>
        </>
      ) : (
        <AppText variant="callout" tone="muted">{skipped.length ? `其他 ${skipped.length} 對已略過，重新打開這一頁會再出現。` : "目前沒有新的建議。"}</AppText>
      )}
      <Button variant="secondary" icon="eye-off-outline" label={`看已排除的配對與單身（${page.rejected.reduce((n, r) => n + r.singles.length, 0) + page.singleList.length}）`} disabled={!page.rejected.length && !page.singleList.length} onPress={() => setShowRejected(true)} />
      {showRejected ? (
        <BottomSheet onClose={() => setShowRejected(false)}>
          <AppText variant="headline">已排除的配對與單身</AppText>
          <AppText variant="caption" tone="muted">一人一列；已經確認綁定成夫妻的人不再列出。按「恢復」會把他重新列入配對建議。單身只有超級管理員看得到。</AppText>
          <SheetScroll>
            {page.singleList.map((x) => (
              <SheetRow key={`single|${x.key}`} title={x.name} subtitle={`單身・設定於 ${x.at.slice(0, 10)}`} chevron={false} disabled={busy} right={<AppText variant="callout" style={{ color: col.accentText, fontWeight: "700" }}>恢復</AppText>} onPress={() => void restore(x.key, true)} accessibilityLabel={`取消 ${x.name} 的單身設定`} />
            ))}
            {/* 一人一列（杜杜龍 2026-12-13：被排除的都分開顯示單人）；按「恢復」恢復他被排除的那一對。 */}
            {page.rejected.flatMap((r) =>
              r.singles.map((n) => {
                const other = n === r.a ? r.b : r.a;
                return (
                  <SheetRow key={`${r.key}|${n}`} title={n} subtitle={`和 ${other} 不是夫妻・排除於 ${r.at.slice(0, 10)}`} chevron={false} disabled={busy} right={<AppText variant="callout" style={{ color: col.accentText, fontWeight: "700" }}>恢復</AppText>} onPress={() => void restore(r.key)} accessibilityLabel={`恢復 ${n} 和 ${other} 的配對建議`} />
                );
              }),
            )}
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sug: { borderWidth: 2, borderRadius: radius.md, padding: space.md, gap: space.sm },
  sugRow: { flexDirection: "row", gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md, paddingLeft: space.md },
  main: { flex: 1, paddingVertical: space.sm, gap: 2, minHeight: minTouch, justifyContent: "center" },
  iconBtn: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  person: { paddingBottom: space.sm },
});

/** 兩人獎銜不同（中央 409 award_mismatch）：列出兩人各自的獎銜（和這對記著的獎銜），另加「用較高的」；選完帶 award 重送。 */
function AwardPick({ m, onClose, onPick }: { m: CoupleAwardMismatch; onClose: () => void; onPick: (award: string) => void }) {
  const opts: { key: string; label: string }[] = [];
  for (const x of [...m.members.map((p) => ({ rank: p.rank, label: p.rankLabel })), { rank: m.coupleRank, label: m.coupleRankLabel ?? "" }])
    if (x.rank && !opts.some((o) => o.key === x.rank)) opts.push({ key: x.rank, label: x.label || x.rank });
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">兩人的獎銜不一樣</AppText>
      <AppText variant="callout" tone="muted">綁定成夫妻後兩人的獎銜一律相同。請選這對夫妻要用哪一個獎銜：</AppText>
      {m.members.map((p, i) => (
        <AppText key={p.memberId || i} variant="caption" tone="muted">{`${i === 0 ? "第一位" : "第二位"}目前：${p.rankLabel}`}</AppText>
      ))}
      {opts.map((o) => (
        <SheetRow key={o.key} title={o.label} onPress={() => onPick(o.key)} />
      ))}
      <SheetRow title="用較高的" subtitle="由會員中心自動選兩人中較高的獎銜" onPress={() => onPick("higher")} />
      <Button variant="cancel" label="取消" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
