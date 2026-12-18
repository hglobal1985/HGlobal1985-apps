import { useEffect, useRef, useState } from "react";
import { afterSheetClose } from "@/lib/sheet-back";
import { router } from "expo-router";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type StaffMember, type StaffRole, type StaffSearch } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { centerTitle } from "@/features/format";
import { PersonLine } from "@/features/people/person-line";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, EmptyState, Icon, LoadingView, LoadingLadybug, NoticeBox, Screen, Select } from "@/ui";
import { Check } from "@/ui/check";
import { SegmentTabs } from "@/ui/segment-tabs";
import { flashText } from "@/ui/flash-notice";
import { BottomSheet } from "@/ui/bottom-sheet";
import { NO_AUTOFILL } from "@/lib/no-autofill";

type Person = { memberId: string; name: string; center: string; legalName?: string; avatarUrl?: string | null };
type Access = { available: boolean; assignable: StaffRole[] };
type CenterPage = { center: string; members: { memberId: string; name: string; signedIn: boolean; legalName?: string; avatarUrl?: string | null }[]; next: string | null };
type Tab = "has" | "center" | "search";

/**
 * 會員職務指派（杜杜龍 2026-11-21；中央串接指令 2026-11-21.1，第三章 17、檢查清單 31）：
 * 直接修改「中央會員」的職務。只有中央判斷有權限的人才看得到入口；職務選項用中央回傳的 assignable_roles；
 * 指派＝送出「事後完整清單」，成功後用中央回應的 roles 更新畫面；名單與搜尋字只存在這個畫面的記憶體，不保存、不寫日誌。
 * 三種找人方式：有職務的人（可依中心篩選）／依中心列出所有會員／搜尋姓名（2～30 字）。
 */
export default function StaffRolesScreen() {
  const { c } = useTheme();
  const access = useApi<Access>("/staff-roles/access");
  const centers = useApi<string[]>(access.data?.available ? "/centers" : null);
  const [tab, setTab] = useState<Tab>("has");
  const [error, setError] = useState<string | null>(null);
  const [roles, setRoles] = useState<Record<string, string[]>>({}); // 目前已知的職務（成功指派後用中央回應更新）
  const [editing, setEditing] = useState<Person | null>(null);
  const [staff, setStaff] = useState<StaffMember[] | null>(null); // 有職務的人（不帶 q 的查詢）
  const [staffCenter, setStaffCenter] = useState("");
  const [center, setCenter] = useState("");
  const [cq, setCq] = useState("");
  const [cItems, setCItems] = useState<CenterPage["members"]>([]);
  const [cNext, setCNext] = useState<string | null>(null);
  const [cLoading, setCLoading] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<StaffMember[] | null>(null);
  const [searching, setSearching] = useState(false);
  // 搜尋姓名：沒打字時直接列出全部會員、最新加入的在上面（杜杜龍 2026-12-08；中央 2026-12-08.3 scope=all＋order＋cursor 分頁）。
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [fNext, setFNext] = useState<string | null>(null);
  const seq = useRef(0);
  const searchSeq = useRef(0);
  const [detail, setDetail] = useState<Person | null>(null);
  const [detailKey, setDetailKey] = useState(0);
  const assignable = access.data?.assignable ?? [];
  const labelOf = (v: string) => assignable.find((r) => r.value === v)?.label ?? v;
  const learn = (list: StaffMember[]) => setRoles((cur) => ({ ...cur, ...Object.fromEntries(list.map((m) => [m.memberId, m.roles])) }));

  const loadStaff = async () => {
    setError(null);
    try {
      const r = await api<StaffSearch>("GET", "/staff-roles");
      setStaff(r.members);
      learn(r.members);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    if (access.data?.available) loadStaff();
  }, [access.data?.available]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadCenter = async (cursor: string | null) => {
    if (!center) return;
    const id = ++seq.current;
    setCLoading(true);
    setError(null);
    try {
      const r = await api<CenterPage>("GET", `/staff-roles/center-members?center=${encodeURIComponent(center)}&q=${encodeURIComponent(cq.trim())}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (id !== seq.current) return;
      setCItems((cur) => (cursor ? [...cur, ...r.members] : r.members));
      setCNext(r.next);
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setCLoading(false);
    }
  };
  useEffect(() => {
    if (!center) {
      setCItems([]);
      setCNext(null);
      return;
    }
    const t = setTimeout(() => loadCenter(null), 300);
    return () => clearTimeout(t);
  }, [center, cq]); // eslint-disable-line react-hooks/exhaustive-deps

  // 隨打即搜（杜杜龍 2026-12-06）：停手 0.4 秒就自動查，不用按搜尋鈕；只有 1 個字也會查。沒打字＝全部會員（依加入時間），往下按「載入更多」。
  const searchPage = async (cursor: string | null) => {
    const t = q.trim();
    const id = ++searchSeq.current;
    setSearching(true);
    setError(null);
    const sp = new URLSearchParams({ order });
    if (t) sp.set("q", t.slice(0, 30));
    else sp.set("scope", "all");
    if (cursor) sp.set("cursor", cursor);
    try {
      const r = await api<StaffSearch>("GET", `/staff-roles?${sp}`);
      if (id !== searchSeq.current) return;
      setFound((cur) => (cursor ? [...(cur ?? []), ...r.members] : r.members));
      setFNext(r.next ?? null);
      learn(r.members);
    } catch (e) {
      if (id === searchSeq.current) setError((e as Error).message);
    } finally {
      if (id === searchSeq.current) setSearching(false);
    }
  };
  useEffect(() => {
    if (tab !== "search" || !access.data?.available) return;
    const timer = setTimeout(() => void searchPage(null), q.trim() ? 400 : 0);
    return () => clearTimeout(timer);
  }, [q, order, tab, access.data?.available]); // eslint-disable-line react-hooks/exhaustive-deps

  if (access.loading && !access.data) return <LoadingView />;
  if (!access.data?.available)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="你沒有指派職務的權限" body="只有會員中心授權的人可以使用" />
      </Screen>
    );

  const rolesOf = (id: string, fallback: string[] = []) => roles[id] ?? fallback;
  const row = (p: Person, key: string, note?: string, joinedAt?: string | null) => {
    const mine = rolesOf(p.memberId);
    return (
      <View key={key} style={[styles.person, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`查看${p.name || "這位會員"}的詳細資料`} onPress={() => setDetail(p)} style={styles.personMain}>
          <PersonLine
            name={p.name}
            legalName={p.legalName}
            avatarUrl={p.avatarUrl}
            center={p.center}
            extra={
              <AppText variant="caption" style={{ color: mine.length ? c.accentText : c.textMuted, fontWeight: "700" }}>
                {mine.length ? mine.map(labelOf).join("、") : note ?? "沒有職務"}
                {joinedAt ? <AppText variant="caption" tone="muted">{`・${joinedAt.slice(0, 10).replaceAll("-", "/")} 加入`}</AppText> : null}
              </AppText>
            }
          />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`修改${p.name || "這位會員"}的職務`} onPress={() => setEditing(p)} hitSlop={6} style={[styles.iconBtn, { borderColor: c.border }]}>
          <Icon name="ribbon-outline" size={22} color={c.accentText} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`前往${p.name || "這位會員"}的個人頁`} onPress={() => router.push({ pathname: "/people", params: { sub: p.memberId } })} hitSlop={6} style={[styles.iconBtn, { borderColor: c.border }]}>
          <Icon name="person-circle-outline" size={24} color={c.accentText} />
        </Pressable>
      </View>
    );
  };
  const staffCenters = [...new Set((staff ?? []).map((m) => m.center).filter(Boolean))];
  const staffShown = (staff ?? []).filter((m) => !staffCenter || m.center === staffCenter);

  return (
    <Screen header={false}>
      <AppText variant="callout" tone="muted">
        直接修改會員中心的會員職務。點選會員、勾選職務，確認後立刻生效；名單只在這個畫面顯示，不會保存。
      </AppText>
      <SegmentTabs
        value={tab}
        onChange={(v) => setTab(v as Tab)}
        options={[
          { key: "has", label: "有職務的人" },
          { key: "center", label: "依中心" },
          { key: "search", label: "搜尋姓名" },
        ]}
      />
      {error ? <NoticeBox tone="danger" text={error} /> : null}

      {tab === "has" ? (
        <>
          {staffCenters.length ? <Select label="中心" value={staffCenter} options={[{ key: "", label: "全部中心" }, ...staffCenters.map((x) => ({ key: x, label: centerTitle(x) }))]} onChange={setStaffCenter} /> : null}
          {staff === null && !error ? <LoadingView /> : null}
          {staff && !staffShown.length ? <EmptyState icon="people-outline" title="沒有符合的人" /> : null}
          {staffShown.map((m) => row(m, `s:${m.memberId}`))}
          {staff ? <Button variant="secondary" label="重新整理" onPress={loadStaff} fullWidth /> : null}
        </>
      ) : null}

      {tab === "center" ? (
        <>
          <Select label="中心" value={center} options={[{ key: "", label: "請選擇中心" }, ...(centers.data ?? []).map((x) => ({ key: x, label: centerTitle(x) }))]} onChange={setCenter} />
          {center ? (
            <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
              <Icon name="search" size={20} color={c.textMuted} />
              <TextInput {...NO_AUTOFILL} value={cq} onChangeText={setCq} placeholder="在這個中心裡找姓名" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="在這個中心裡搜尋姓名" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
            </View>
          ) : (
            <AppText variant="caption" tone="muted">
              先選擇中心，會列出該中心的所有會員。
            </AppText>
          )}
          {cItems.map((m) => row({ memberId: m.memberId, name: m.name, center, legalName: m.legalName, avatarUrl: m.avatarUrl }, `c:${m.memberId}`, "還沒有職務（或職務尚未載入）"))}
          {cLoading ? <LoadingLadybug /> : null}
          {center && !cLoading && !cItems.length && !error ? <EmptyState icon="people-outline" title="沒有符合的會員" /> : null}
          {cNext && !cLoading ? <Button variant="secondary" label="載入更多" onPress={() => loadCenter(cNext)} fullWidth /> : null}
        </>
      ) : null}

      {tab === "search" ? (
        <>
          <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Icon name="search" size={20} color={c.textMuted} />
            <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} returnKeyType="search" placeholder="輸入姓名（不打字＝全部會員）" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
          </View>
          <SegmentTabs value={order} onChange={(v) => setOrder(v as "newest" | "oldest")} options={[{ key: "newest", label: "最新加入在上" }, { key: "oldest", label: "最早加入在上" }]} />
          {found && !searching && !found.length ? <EmptyState icon="people-outline" title="找不到符合的會員" /> : null}
          {(found ?? []).map((m) => row(m, `f:${m.memberId}`, undefined, m.joinedAt))}
          {searching ? <LoadingLadybug /> : null}
          {fNext && !searching ? <Button variant="secondary" label="載入更多" onPress={() => void searchPage(fNext)} fullWidth /> : null}
        </>
      ) : null}

      {detail ? (
        <MemberDetailSheet
          key={detailKey}
          person={detail}
          onChanged={() => setDetailKey((k) => k + 1)}
          roleText={rolesOf(detail.memberId).map(labelOf).join("、")}
          onClose={() => setDetail(null)}
          onEditRoles={() => {
            setEditing(detail);
            setDetail(null);
          }}
        />
      ) : null}

      {editing ? (
        <RoleSheet
          person={editing}
          assignable={assignable}
          current={rolesOf(editing.memberId)}
          known={editing.memberId in roles}
          onClose={() => setEditing(null)}
          onSaved={(id, next) => {
            setRoles((cur) => ({ ...cur, [id]: next }));
            setStaff((cur) => (cur ? (next.length ? (cur.some((m) => m.memberId === id) ? cur.map((m) => (m.memberId === id ? { ...m, roles: next } : m)) : [...cur, { memberId: id, name: editing.name, center: editing.center, roles: next }]) : cur.filter((m) => m.memberId !== id)) : cur));
            setEditing(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** 勾選職務（選項＝中央的 assignable_roles）→ 確認 → 送出事後完整清單；成功後用中央回應的 roles 更新。 */
function RoleSheet({ person, assignable, current, known, onClose, onSaved }: { person: Person; assignable: StaffRole[]; current: string[]; known: boolean; onClose: () => void; onSaved: (id: string, roles: string[]) => void }) {
  const [base, setBase] = useState<string[]>(current);
  const [loadingBase, setLoadingBase] = useState(!known);
  const [pick, setPick] = useState<string[]>(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = (v: string) => assignable.find((r) => r.value === v)?.label ?? v;
  // 這位會員目前的職務還沒載入過（例如從「依中心」點進來）：先用姓名向中央查一次，避免把原有的職務蓋掉。
  useEffect(() => {
    if (known) return;
    let alive = true;
    (async () => {
      try {
        if (person.name.trim().length >= 1) {
          const r = await api<StaffSearch>("GET", `/staff-roles?q=${encodeURIComponent(person.name.trim().slice(0, 30))}`);
          const mine = r.members.find((m) => m.memberId === person.memberId)?.roles;
          if (alive && mine) {
            setBase(mine);
            setPick(mine);
          }
        }
      } catch {
        /* 查不到就當作目前沒有職務 */
      } finally {
        if (alive) setLoadingBase(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const same = pick.length === base.length && pick.every((r) => base.includes(r));
  const save = async () => {
    const added = pick.filter((r) => !base.includes(r));
    const removed = base.filter((r) => !pick.includes(r));
    const lines = [added.length ? `新增：${added.map(label).join("、")}` : "", removed.length ? `移除：${removed.map(label).join("、")}` : ""].filter(Boolean).join("\n");
    if (!(await confirmSheet({ title: "確認修改職務", message: `將「${person.name || "這位會員"}」的職務改為${pick.length ? `「${pick.map(label).join("、")}」` : "「沒有職務」"}？\n${lines}`, confirmLabel: "確定修改", cancelLabel: "先不要", danger: removed.length > 0, typeOk: removed.length > 0 }))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ roles: string[] }>("PUT", `/staff-roles/${encodeURIComponent(person.memberId)}`, { roles: pick });
      flashText("職務已更新");
      onSaved(person.memberId, r.roles);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={`${person.name || "會員"}的職務`} onClose={onClose} onSave={save} dirty={!same} busy={busy || loadingBase} error={error} saveLabel="修改職務">
      {person.center ? (
        <AppText variant="caption" tone="muted">
          {centerTitle(person.center)}
        </AppText>
      ) : null}
      {loadingBase ? <LoadingLadybug /> : null}
      {!assignable.length ? <NoticeBox text="中央沒有開放可指派的職務。" /> : null}
      {assignable.map((r) => (
        <Check key={r.value} label={r.label} value={pick.includes(r.value)} disabled={busy || loadingBase} onChange={(v) => setPick((cur) => (v ? [...new Set([...cur, r.value])] : cur.filter((x) => x !== r.value)))} />
      ))}
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  person: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  personMain: { flex: 1, minWidth: 0 },
  iconBtn: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});

type Detail = { memberId: string; legalName: string; center: string; system: string; avatarUrl: string | null; rank: string; title: string; rankOptions: { value: string; label: string }[] };

/**
 * 會員詳細資料（杜杜龍 2026-12-06）：本名、中心、系統、獎銜、職稱、職務（即時向中央讀、不保存）。
 * 「修改資料」＝中央 PUT /v1/eligibility/members/{id}/profile（串接指令 2026-12-07.1）：誰能改哪些欄位全由中央判斷，這裡不自己猜，
 * 沒權限就顯示中央回的 403（超管與秘書四欄都能改；中心審核員只能改自己中心會員的獎銜、職稱）。
 */
function MemberDetailSheet({ person, roleText, onClose, onEditRoles, onChanged }: { person: Person; roleText: string; onClose: () => void; onEditRoles: () => void; onChanged: () => void }) {
  const d = useApi<Detail>(`/staff-roles/member/${encodeURIComponent(person.memberId)}`);
  const [editing, setEditing] = useState(false);
  const line = (label: string, value: string) => (
    <View key={label} style={{ gap: 2 }}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="body" style={{ fontWeight: "700" }}>
        {value || "（未填寫）"}
      </AppText>
    </View>
  );
  return (
    <>
      <BottomSheet onClose={onClose}>
        <AppText variant="title" style={{ fontWeight: "800" }}>會員資料</AppText>
        <PersonLine memberSub={person.memberId} name={person.name} legalName={d.data?.legalName || person.legalName} avatarUrl={d.data?.avatarUrl || person.avatarUrl} center={d.data?.center || person.center} size={56} />
        {d.loading && !d.data ? <LoadingLadybug /> : null}
        {d.error ? <NoticeBox tone="danger" text={d.error} /> : null}
        {d.data ? (
          <>
            {line("本名", d.data.legalName)}
            {line("教育系統", d.data.system)}
            {line("中心", d.data.center || person.center)}
            {line("獎銜", d.data.rank)}
            {line("職稱", d.data.title)}
          </>
        ) : null}
        {line("職務", roleText)}
        {d.data ? <Button label="修改資料（獎銜、職稱、系統、中心）" icon="create-outline" onPress={() => setEditing(true)} fullWidth /> : null}
        <Button label="修改職務" icon="ribbon-outline" variant="secondary" onPress={onEditRoles} fullWidth />
        <Button label="前往個人頁" icon="person-circle-outline" variant="secondary" onPress={() => { onClose(); afterSheetClose(() => router.push({ pathname: "/people", params: { sub: person.memberId } })); }} fullWidth />
      </BottomSheet>
      {editing && d.data ? (
        <ProfileEditSheet
          person={person}
          detail={d.data}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}

function ProfileEditSheet({ person, detail, onClose, onSaved }: { person: Person; detail: Detail; onClose: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const centers = useApi<string[]>("/centers");
  const rankStart = detail.rankOptions.find((o) => o.label === detail.rank)?.value ?? "";
  const [rank, setRank] = useState(rankStart);
  const [title, setTitle] = useState(detail.title);
  const [system, setSystem] = useState(detail.system);
  const [center, setCenter] = useState(detail.center);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = rank !== rankStart || title !== detail.title || system !== detail.system || center !== detail.center;
  const save = async () => {
    const body: Record<string, unknown> = {};
    if (rank !== rankStart) body.rank = rank || null;
    if (title !== detail.title) body.job_title = title.split(/[,，、]+/).map((x) => x.trim()).filter(Boolean);
    if (system !== detail.system) body.education_system = system.trim() || null;
    if (center !== detail.center) body.education_center = center || null;
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/staff-roles/member/${encodeURIComponent(person.memberId)}`, body);
      flashText("會員資料已更新");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const input = { minHeight: minTouch, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16, borderColor: c.accent, color: c.text, backgroundColor: c.surface } as const;
  return (
    <EditSheet title={`修改${person.name || "會員"}的資料`} onClose={onClose} onSave={save} dirty={dirty} busy={busy} error={error} saveLabel="儲存">
      <Select label="獎銜" value={rank} options={[{ key: "", label: "（無）" }, ...detail.rankOptions.map((o) => ({ key: o.value, label: o.label }))]} onChange={setRank} />
      <AppText variant="caption" tone="muted">職稱（多個用逗號或空白分開）</AppText>
      <TextInput {...NO_AUTOFILL} value={title} onChangeText={setTitle} placeholder="例如：講師、經理" placeholderTextColor={c.textMuted} maxLength={100} accessibilityLabel="職稱" style={input} />
      <AppText variant="caption" tone="muted">教育系統</AppText>
      <TextInput {...NO_AUTOFILL} value={system} onChangeText={setSystem} placeholder="例如：寰宇" placeholderTextColor={c.textMuted} maxLength={60} accessibilityLabel="教育系統" style={input} />
      <Select label="中心" value={center} options={[{ key: "", label: "（無）" }, ...(centers.data ?? []).map((x) => ({ key: x, label: centerTitle(x) }))]} onChange={setCenter} />
      <NoticeBox text="沒有權限的欄位，儲存時會被會員中心擋下並顯示原因（中心審核員只能改自己中心會員的獎銜、職稱）。" />
    </EditSheet>
  );
}

