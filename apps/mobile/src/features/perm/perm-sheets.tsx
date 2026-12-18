import { useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, type StaffSearch } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { PersonLine } from "@/features/people/person-line";
import type { PermPoint } from "@/lib/perm-point";
import { afterSheetClose } from "@/lib/sheet-back";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Check, Chips, EmptyState, Icon, LoadingLadybug, NoticeBox, SheetRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { PERM_KINDS, PERM_ROLES, permBaseOf, permLevelChoices, permMemberKey, permPageOf, type PermLevel, type PermPage } from "./contract";
import { closeSheet, openSheet, savePatch, usePermState } from "./store";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 功能權限模組的面板（杜杜龍 2026-12-10；只有超級管理員在權限編輯模式會用到，由 perm-host.tsx 用到才下載）：
 * - PageSheet「這一頁誰可以用」：每個身分選 預設／只能看／可以用（或關閉），也可以指定個別會員；
 * - PointSheet「誰看得到這個元素」：每個身分一個勾勾（打勾＝看得到）；
 * - PointsSheet：一排選項（子分頁、分類標籤）先選是哪一個；
 * - AskSheet：編輯模式點了按鈕，問要「設定權限」還是「照常執行」。
 * 面板一律是 EditSheet／BottomSheet（瀏覽器上一頁、手機返回手勢＝關閉面板，有沒存的修改會先問）。
 */
const LEVEL_LABEL: Record<PermLevel, string> = { view: "只能看", edit: "可以用", none: "關閉" };
type Pick = "default" | PermLevel;
const errText = (e: unknown) => (e instanceof Error ? e.message : "儲存失敗，請再試一次");

/**
 * 疊著的面板「全部都畫」（後開的蓋在上面），關掉最上面那個就露出下面那個。
 * **不可以「同一瞬間關一個、開另一個」**：面板關閉時要退掉一筆瀏覽紀錄（lib/sheet-back.ts），同時又開新面板會把紀錄退過頭、整頁被退掉。
 * 要換面板就用「先關、等關好再開」（closeSheet＋afterSheetClose），或直接疊上去（openSheet）。
 */
export function PermSheets() {
  const s = usePermState();
  return (
    <>
      {s.sheets.map((sh, i) => {
        const key = `${i}:${sh.type}:${"point" in sh ? sh.point.id : sh.route}`;
        if (sh.type === "page") return <PageSheet key={key} route={sh.route} />;
        if (sh.type === "points") return <PointsSheet key={key} route={sh.route} title={sh.title} points={sh.points} />;
        if (sh.type === "point") return <PointSheet key={key} route={sh.route} point={sh.point} />;
        return <AskSheet key={key} route={sh.route} point={sh.point} run={sh.run} />;
      })}
    </>
  );
}

/** 身分一列的外框：名稱（＋右邊小字）在上，下面放選項。 */
function WhoRow({ name, note, children }: { name: string; note?: string; children?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
        <AppText variant="headline" style={{ fontWeight: "800" }}>
          {name}
        </AppText>
        {note ? (
          <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
            {note}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** 這個身分目前進不進得了這一頁（照已儲存的規則＋內建規則）。 */
const hasAccess = (page: PermPage, row: Record<string, PermLevel>, base: string[], who: string): boolean => (row[who] ? row[who] !== "none" : base.includes(who));

// ---------- 這一頁誰可以用 ----------
function PageSheet({ route }: { route: string }) {
  const page = permPageOf(route)!;
  const { rules, statsRoles, loading } = usePermState();
  const saved = useMemo(() => rules.pages[page.route] ?? {}, [rules, page.route]);
  const base = permBaseOf(page, statsRoles);
  const [draft, setDraft] = useState<Record<string, Pick>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (page.kind === "locked") {
    return (
      <BottomSheet onClose={closeSheet}>
        <AppText variant="title" accessibilityRole="header">{`「${page.title}」不開放分配`}</AppText>
        <NoticeBox tone="warning" text={page.why ?? "這一頁固定只有超級管理員可以使用。"} />
        <Button variant="cancel" label="關閉" onPress={closeSheet} fullWidth />
      </BottomSheet>
    );
  }
  const cur = (who: string): Pick => draft[who] ?? saved[who] ?? "default";
  const pick = (who: string, v: Pick) => setDraft((d) => ({ ...d, [who]: v }));
  const changed = Object.entries(draft).filter(([who, v]) => v !== (saved[who] ?? "default"));
  const members = [...new Set([...Object.keys(saved).filter((k) => k.startsWith("m:")), ...added])];
  const nameOf = (who: string) => names[who.slice(2)] ?? rules.members[who.slice(2)] ?? "（已不在名單上的會員）";
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await savePatch({ page: page.route, set: Object.fromEntries(changed.map(([who, v]) => [who, v === "default" ? null : v])), names });
      flashText("權限已儲存");
      closeSheet();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const anySet = Object.keys(saved).length > 0 || changed.length > 0;
  return (
    <>
    <EditSheet title={`「${page.title}」誰可以用`} onClose={closeSheet} onSave={() => void save()} dirty={changed.length > 0} busy={busy} error={error}>
      <NoticeBox
        text={
          page.kind === "open"
            ? "超級管理員永遠可以用。下面可以把這一頁開放給其他身分：「只能看」看得到但不能改；「可以用」看得到也能改。"
            : "這一頁看得到的資料跟著身分走（例如審核員只看得到自己負責的報名），所以只能「限制」原本就能用的身分（只能看／關閉），不能另外開放給其他身分。"
        }
      />
      {loading ? <LoadingLadybug /> : null}
      <View>
        {PERM_ROLES.map((r) => {
          const choices = permLevelChoices(page, r.key, base);
          const inBase = base.includes(r.key);
          if (!choices.length) return <WhoRow key={r.key} name={r.label} note="本來就沒有這一頁，不能另外開放" />;
          return (
            <WhoRow key={r.key} name={r.label}>
              <Chips label={`${r.label}的權限`} value={cur(r.key)} onChange={(v) => pick(r.key, v)} options={[{ key: "default" as Pick, label: inBase ? "預設：可以用" : "預設：不開放" }, ...choices.map((lv) => ({ key: lv as Pick, label: LEVEL_LABEL[lv] }))]} />
            </WhoRow>
          );
        })}
        {members.map((who) => (
          <WhoRow key={who} name={nameOf(who)} note="個別指定（優先於職務）">
            <Chips label={`${nameOf(who)}的權限`} value={cur(who)} onChange={(v) => pick(who, v)} options={[...permLevelChoices(page, who, base).map((lv) => ({ key: lv as Pick, label: LEVEL_LABEL[lv] })), { key: "default" as Pick, label: "取消指定" }]} />
          </WhoRow>
        ))}
      </View>
      <Button variant="secondary" icon="person-add-outline" label="指定個別會員" onPress={() => setPicking(true)} fullWidth />
      {anySet ? <Button variant="ghost" icon="refresh-outline" label="這一頁全部恢復預設" onPress={() => setDraft(Object.fromEntries([...PERM_ROLES.map((r) => r.key as string), ...members].map((who) => [who, "default" as Pick])))} fullWidth /> : null}
    </EditSheet>
    {/* 選會員的面板疊在上面（編輯面板不關，選完回來剛才改的都還在） */}
    {picking ? (
      <MemberPicker
        title="指定哪一位會員"
        onClose={() => setPicking(false)}
        onPick={(m) => {
          const who = permMemberKey(m.id);
          setNames((n) => ({ ...n, [m.id]: m.name }));
          setAdded((a) => (a.includes(who) ? a : [...a, who]));
          if (cur(who) === "default") pick(who, "view");
          setPicking(false);
        }}
      />
    ) : null}
    </>
  );
}

// ---------- 誰看得到這個元素 ----------
function PointSheet({ route, point }: { route: string; point: PermPoint }) {
  const page = permPageOf(route)!;
  const id = `${route}#${point.id}`;
  const { rules, statsRoles } = usePermState();
  const base = permBaseOf(page, statsRoles);
  const row = rules.pages[page.route] ?? {};
  const savedWho = useMemo(() => rules.hide[id]?.who ?? [], [rules, id]);
  const [hide, setHide] = useState<string[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cur = hide ?? savedWho;
  const dirty = !!hide && JSON.stringify([...hide].sort()) !== JSON.stringify([...savedWho].sort());
  const toggle = (who: string, visible: boolean) => setHide(visible ? cur.filter((x) => x !== who) : [...new Set([...cur, who])]);
  const members = [...new Set([...Object.keys(row).filter((k) => k.startsWith("m:")), ...savedWho.filter((k) => k.startsWith("m:")), ...added])];
  const nameOf = (who: string) => names[who.slice(2)] ?? rules.members[who.slice(2)] ?? "（已不在名單上的會員）";
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await savePatch({ hide: id, label: point.label, who: cur, names });
      flashText("權限已儲存");
      closeSheet();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
    <EditSheet title={`誰看得到「${point.label}」`} onClose={closeSheet} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <AppText variant="callout" tone="muted">{`${PERM_KINDS[point.kind]}・${page.title}。打勾＝看得到；取消打勾＝這個身分的畫面上不會出現它。超級管理員永遠看得到。`}</AppText>
      <View>
        {PERM_ROLES.map((r) => (
          <Check key={r.key} label={hasAccess(page, row, base, r.key) ? r.label : `${r.label}（目前不能進這一頁）`} value={!cur.includes(r.key)} onChange={(v) => toggle(r.key, v)} />
        ))}
        {members.map((who) => (
          <Check key={who} label={`${nameOf(who)}（個別會員）`} value={!cur.includes(who)} onChange={(v) => toggle(who, v)} />
        ))}
      </View>
      <Button variant="secondary" icon="person-remove-outline" label="不讓個別會員看到" onPress={() => setPicking(true)} fullWidth />
      {cur.length ? <Button variant="ghost" icon="refresh-outline" label="全部恢復看得到" onPress={() => setHide([])} fullWidth /> : null}
      <NoticeBox text="這裡是把畫面上的東西藏起來。要連資料都擋下來，請用上方橘色列的「這一頁誰可以用」把整頁設成關閉或只能看。" />
    </EditSheet>
    {picking ? (
      <MemberPicker
        title="不讓哪一位會員看到"
        onClose={() => setPicking(false)}
        onPick={(m) => {
          const who = permMemberKey(m.id);
          setNames((n) => ({ ...n, [m.id]: m.name }));
          setAdded((a) => (a.includes(who) ? a : [...a, who]));
          setHide([...new Set([...cur, who])]);
          setPicking(false);
        }}
      />
    ) : null}
    </>
  );
}

// ---------- 一排選項：先選哪一個 ----------
function PointsSheet({ route, title, points }: { route: string; title: string; points: PermPoint[] }) {
  const { rules } = usePermState();
  return (
    <BottomSheet onClose={closeSheet}>
      <AppText variant="title" accessibilityRole="header">{`「${title}」要設定哪一個`}</AppText>
      <SheetScroll>
        {points.map((p) => {
          const n = rules.hide[`${route}#${p.id}`]?.who.length ?? 0;
          return <SheetRow key={p.id} title={p.label} subtitle={n ? `${n} 個身分看不到` : "全部看得到"} onPress={() => openSheet({ type: "point", route, point: p })} />;
        })}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={closeSheet} fullWidth />
    </BottomSheet>
  );
}

// ---------- 編輯模式點了按鈕 ----------
function AskSheet({ route, point, run }: { route: string; point: PermPoint; run: (() => void) | undefined }) {
  return (
    <BottomSheet onClose={closeSheet}>
      <AppText variant="title" accessibilityRole="header">{`按鈕「${point.label}」`}</AppText>
      <AppText tone="muted">現在是權限編輯模式。要設定誰看得到這個按鈕，還是照平常執行它？</AppText>
      <Button icon="key-outline" label="設定誰看得到這個按鈕" onPress={() => (closeSheet(), afterSheetClose(() => openSheet({ type: "point", route, point })))} fullWidth />
      {run ? <Button variant="secondary" icon="play-outline" label="照常執行這個按鈕" onPress={() => (closeSheet(), afterSheetClose(run))} fullWidth /> : <NoticeBox text="這個按鈕現在不能按（例如還沒有可以儲存的修改），只能設定權限。" />}
      <Button variant="cancel" label="取消" onPress={closeSheet} fullWidth />
    </BottomSheet>
  );
}

// ---------- 選一位會員（查人用會員職務指派的搜尋，只有超級管理員查得到）----------
function MemberPicker({ title, onClose, onPick }: { title: string; onClose: () => void; onPick: (m: { id: string; name: string }) => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [list, setList] = useState<StaffSearch["members"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(
      () => {
        api<StaffSearch>("GET", q.trim() ? `/staff-roles?q=${encodeURIComponent(q.trim().slice(0, 30))}` : "/staff-roles?scope=all&order=newest")
          .then((r) => alive && (setList(r.members), setError(r.available ? null : "會員中心目前不讓這個帳號查會員名單")))
          .catch((e: Error) => alive && setError(e.message))
          .finally(() => alive && setLoading(false));
      },
      q.trim() ? 400 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, borderColor: c.border, backgroundColor: c.surface }}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="輸入姓名（1 個字也可以）" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, color: c.text, minHeight: minTouch }]} />
      </View>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {loading ? <LoadingLadybug /> : null}
      <SheetScroll gap={space.xs}>
        {list.map((m) => (
          <Pressable key={m.memberId} accessibilityRole="button" accessibilityLabel={`選擇${m.legalName || m.name}`} onPress={() => onPick({ id: m.memberId, name: m.legalName || m.name })} style={{ minHeight: minTouch, flexDirection: "row", alignItems: "center", padding: space.sm, borderWidth: 1, borderRadius: radius.md, borderColor: c.border, backgroundColor: c.surface }}>
            <PersonLine memberSub={m.memberId} name={m.name} legalName={m.legalName} avatarUrl={m.avatarUrl} center={m.center} />
          </Pressable>
        ))}
      </SheetScroll>
      {!loading && !list.length && !error ? <EmptyState icon="people-outline" title="找不到符合的會員" /> : null}
      <Button variant="cancel" label="返回" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
