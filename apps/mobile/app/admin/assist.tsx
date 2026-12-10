import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type AssistGroup, type AssistGroupsPage, type AssistGroupType, type AssistHelper, type AssistScope, type AssistScopeType, type StaffMember, type StaffSearch } from "@/api/client";
import { SCOPE_LABEL, scopeText } from "@/features/assist/assist-parts";
import { confirmSheet } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { centerTitle } from "@/features/format";
import { PersonLine } from "@/features/people/person-line";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, EmptyState, Field, Icon, LoadingLadybug, LoadingView, NoticeBox, Screen, Select } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { Check } from "@/ui/check";
import { flashText } from "@/ui/flash-notice";
import { SegmentTabs } from "@/ui/segment-tabs";

const GROUP_TYPES: AssistGroupType[] = ["center", "upline_diamond", "upline_platinum", "after_meeting_group"];
type Person = { memberId: string; name: string; legalName?: string; avatarUrl?: string | null; center?: string };
const groupName = (t: AssistScopeType, v: string) => (t === "center" ? centerTitle(v) : v);

/**
 * 協助窗口管理（只有超級管理員＝杜杜龍；中央串接指令 2026-12-09.1，三、17、第 56 項）：
 * 「窗口」：誰是窗口、負責哪些範圍（中心／上手鑽石／上手白金／會後會小組白金領導人／個別會員），新增、修改、移除（移除要輸入 ok）。
 * 「群組」：會員實際填過的名字與人數；把不同寫法合併成同一組（不會改會員自己填的內容）、拆開；直接替某一組指定窗口。
 * 中心審核員自動負責自己的中心，不在這裡設定。名單只在畫面上，不保存；權限由中央判斷。
 */
export default function AssistAdminScreen() {
  const { member } = useSession();
  const [tab, setTab] = useState<"helpers" | "groups">("helpers");
  const [helpers, setHelpers] = useState<AssistHelper[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ person: Person; scopes: AssistScope[] } | null>(null);
  const [picking, setPicking] = useState<null | { title: string; onPick: (p: Person) => void }>(null);

  const loadHelpers = async () => {
    setError(null);
    try {
      setHelpers((await api<{ helpers: AssistHelper[] }>("GET", "/assist/helpers")).helpers);
    } catch (e) {
      setError((e as Error).message);
      setHelpers([]);
    }
  };
  useEffect(() => {
    void loadHelpers();
  }, []);
  const scopesOf = (id: string) => helpers?.find((h) => h.memberId === id)?.scopes.filter((s) => s.source === "assigned") ?? [];
  const openEdit = (p: Person) => setEdit({ person: p, scopes: scopesOf(p.memberId) });

  if (!member?.titles.includes("超級管理員"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" />
      </Screen>
    );
  if (helpers === null) return <LoadingView />;

  return (
    <Screen header={false}>
      <NoticeBox text="🔒 這一頁只有「超級管理員」可以使用（目前＝杜杜龍）。總部秘書、會長、審核員、協助窗口都看不到這一頁。" />
      <AppText variant="callout" tone="muted">指定誰可以代替會員查看、修改基本資料。中心審核員自動負責自己的中心，不用在這裡設定；窗口代改的內容直接生效、不用再審核。</AppText>
      <SegmentTabs value={tab} onChange={setTab} options={[{ key: "helpers", label: "窗口" }, { key: "groups", label: "群組" }]} />
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {tab === "helpers" ? (
        <HelpersTab helpers={helpers} onOpen={openEdit} onAdd={() => setPicking({ title: "選擇要設為窗口的會員", onPick: openEdit })} onReload={loadHelpers} />
      ) : (
        <GroupsTab helpers={helpers} onAssign={(t, name) => setPicking({ title: `替「${SCOPE_LABEL[t]}：${groupName(t, name)}」指定窗口`, onPick: (p) => { const cur = scopesOf(p.memberId); setEdit({ person: p, scopes: cur.some((s) => s.type === t && s.value === name) ? cur : [...cur, { type: t, value: name, source: "assigned", label: name }] }); } })} />
      )}
      {edit ? (
        <HelperSheet
          person={edit.person}
          initial={scopesOf(edit.person.memberId)}
          start={edit.scopes}
          onPickMember={(cb) => setPicking({ title: "選擇要負責的會員", onPick: cb })}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            void loadHelpers();
          }}
        />
      ) : null}
      {/* 選會員的面板要蓋在範圍面板上面，所以排在最後 */}
      {picking ? <MemberPicker title={picking.title} onClose={() => setPicking(null)} onPick={(p) => { setPicking(null); picking.onPick(p); }} /> : null}
    </Screen>
  );
}

function HelpersTab({ helpers, onOpen, onAdd, onReload }: { helpers: AssistHelper[]; onOpen: (p: Person) => void; onAdd: () => void; onReload: () => void }) {
  const { c } = useTheme();
  return (
    <>
      <Button label="新增窗口" icon="person-add-outline" onPress={onAdd} fullWidth />
      {!helpers.length ? <EmptyState icon="people-outline" title="還沒有指定任何窗口" body="中心審核員會自動負責自己的中心。" /> : null}
      {helpers.map((h) => (
        <Pressable key={h.memberId} accessibilityRole="button" accessibilityLabel={`修改${h.legalName || h.name}負責的範圍`} onPress={() => onOpen(h)} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
          <PersonLine name={h.name} legalName={h.legalName} avatarUrl={h.avatarUrl} center={h.center} extra={<AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>{h.scopes.map(scopeText).join("\n") || "沒有範圍"}</AppText>} />
          <Icon name="create-outline" size={22} color={c.accentText} />
        </Pressable>
      ))}
      <Button variant="secondary" label="重新整理" onPress={onReload} fullWidth />
    </>
  );
}

function GroupsTab({ helpers, onAssign }: { helpers: AssistHelper[]; onAssign: (t: AssistGroupType, name: string) => void }) {
  const { c } = useTheme();
  const [gtype, setGtype] = useState<AssistGroupType>("upline_platinum");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AssistGroup[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);
  const seq = useRef(0);
  const load = async (cursor: string | null) => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams({ type: gtype });
    if (q.trim()) sp.set("q", q.trim().slice(0, 30));
    if (cursor) sp.set("cursor", cursor);
    try {
      const r = await api<AssistGroupsPage>("GET", `/assist/groups?${sp}`);
      if (id !== seq.current) return;
      setItems((cur) => (cursor ? [...cur, ...r.groups] : r.groups));
      setNext(r.next);
    } catch (e) {
      if (id === seq.current) setError((e as Error).message);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };
  useEffect(() => {
    setSel([]);
    const t = setTimeout(() => void load(null), q.trim() ? 400 : 0);
    return () => clearTimeout(t);
  }, [gtype, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const helpersOf = (name: string) => helpers.filter((h) => h.scopes.some((s) => s.type === gtype && s.value.trim().toLowerCase() === name.trim().toLowerCase())).map((h) => h.legalName || h.name);
  const split = async (g: AssistGroup, alias: string) => {
    if (!(await confirmSheet({ title: "拆開這個寫法", message: `「${alias}」不再算成「${g.name}」這一組，會自己變成一組。會員自己填的內容不會被改。`, confirmLabel: "拆開", cancelLabel: "先不要" }))) return;
    try {
      await api("PUT", "/assist/groups/alias", { type: gtype, action: "split", from: [alias], to: g.name });
      flashText("已拆開");
      void load(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const chosen = items.filter((g) => sel.includes(g.name));
  return (
    <>
      <Select label="群組種類" value={gtype} options={GROUP_TYPES.map((t) => ({ key: t, label: SCOPE_LABEL[t] }))} onChange={(v) => setGtype(v as AssistGroupType)} />
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="搜尋名字" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋群組名字" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
      </View>
      <AppText variant="caption" tone="muted">同一個人被打成不同寫法時：勾選兩組以上，按「合併」。合併不會改會員自己填的內容。</AppText>
      {sel.length >= 2 ? <Button label={`合併選取的 ${sel.length} 組`} icon="git-merge-outline" onPress={() => setMerging(true)} fullWidth /> : null}
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {items.map((g) => {
        const hs = helpersOf(g.name);
        return (
          <View key={g.name} style={[styles.group, { borderColor: sel.includes(g.name) ? c.accent : c.border, backgroundColor: c.surface }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Check label={`${groupName(gtype, g.name)}（${g.memberCount} 位）`} value={sel.includes(g.name)} onChange={(v) => setSel((cur) => (v ? [...cur, g.name] : cur.filter((x) => x !== g.name)))} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`替${g.name}指定窗口`} onPress={() => onAssign(gtype, g.name)} hitSlop={6} style={[styles.iconBtn, { borderColor: c.border }]}>
                <Icon name="person-add-outline" size={22} color={c.accentText} />
              </Pressable>
            </View>
            <AppText variant="caption" tone={hs.length ? undefined : "muted"} style={hs.length ? { color: c.accentText, fontWeight: "700" } : undefined}>{hs.length ? `窗口：${hs.join("、")}` : "還沒有指定窗口"}</AppText>
            {g.aliases.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs, alignItems: "center" }}>
                <AppText variant="caption" tone="muted">其他寫法：</AppText>
                {g.aliases.map((a) => (
                  <Pressable key={a} accessibilityRole="button" accessibilityLabel={`拆開${a}`} onPress={() => void split(g, a)} style={[styles.chip, { borderColor: c.border }]}>
                    <AppText variant="caption">{a}</AppText>
                    <Icon name="close" size={14} color={c.textMuted} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      {loading ? <LoadingLadybug /> : null}
      {!loading && !items.length && !error ? <EmptyState icon="people-outline" title="沒有符合的群組" /> : null}
      {next && !loading ? <Button variant="secondary" label="載入更多" onPress={() => void load(next)} fullWidth /> : null}
      {merging ? (
        <MergeSheet
          type={gtype}
          groups={chosen}
          onClose={() => setMerging(false)}
          onDone={() => {
            setMerging(false);
            setSel([]);
            void load(null);
          }}
        />
      ) : null}
    </>
  );
}

/** 合併：選一個留下的名字（或自己打），其他組（含它們的其他寫法）都併進來。 */
function MergeSheet({ type: gtype, groups, onClose, onDone }: { type: AssistGroupType; groups: AssistGroup[]; onClose: () => void; onDone: () => void }) {
  const top = [...groups].sort((a, b) => b.memberCount - a.memberCount)[0]?.name ?? "";
  const [to, setTo] = useState(top);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const target = to.trim();
    if (!target) return setError("請選擇或輸入合併後的名字");
    const from = [...new Set(groups.flatMap((g) => [g.name, ...g.aliases]).filter((x) => x.trim().toLowerCase() !== target.toLowerCase()))];
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/assist/groups/alias", { type: gtype, action: "merge", from, to: target });
      flashText("已合併");
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="合併成同一組" onClose={onClose} onSave={save} dirty busy={busy} error={error} saveLabel="合併">
      <AppText variant="callout" tone="muted">合併後的名字（點一個，或自己輸入）：</AppText>
      {groups.map((g) => (
        <Check key={g.name} label={`${groupName(gtype, g.name)}（${g.memberCount} 位）`} value={to === g.name} onChange={() => setTo(g.name)} />
      ))}
      <Field label="或自己輸入名字" value={groups.some((g) => g.name === to) ? "" : to} onChange={setTo} placeholder="例如：王小明" />
      <NoticeBox text="只是把不同寫法算成同一組，會員自己填的內容不會被改；之後可以在「其他寫法」按 ✕ 拆開。" />
    </EditSheet>
  );
}

/** 一位窗口負責的範圍：刪掉、新增；整份取代送出。拿掉範圍（含全部移除）要輸入 ok。 */
function HelperSheet({ person, initial, start, onPickMember, onClose, onSaved }: { person: Person; initial: AssistScope[]; start: AssistScope[]; onPickMember: (cb: (p: Person) => void) => void; onClose: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const [scopes, setScopes] = useState<AssistScope[]>(start);
  const [addType, setAddType] = useState<AssistScopeType>("upline_platinum");
  const [addValue, setAddValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = (s: { type: string; value: string }) => `${s.type}|${s.value.trim().toLowerCase()}`;
  const dirty = scopes.length !== initial.length || scopes.some((s) => !initial.some((x) => key(x) === key(s)));
  const add = (s: AssistScope) => setScopes((cur) => (cur.some((x) => key(x) === key(s)) ? cur : [...cur, s]));
  const removed = initial.filter((x) => !scopes.some((s) => key(s) === key(x)));
  const who = person.legalName || person.name || "這位會員";
  const save = async () => {
    if (removed.length) {
      const all = !scopes.length;
      const ok = await confirmSheet({ title: all ? "移除這位窗口" : "拿掉負責範圍", message: all ? `「${who}」將不再是協助窗口（審核員自動負責的自己中心不受影響）。` : `「${who}」將不再負責：\n${removed.map(scopeText).join("\n")}`, confirmLabel: all ? "移除窗口" : "確定拿掉", cancelLabel: "先不要", danger: true, typeOk: true });
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/assist/helpers/${encodeURIComponent(person.memberId)}`, { scopes: scopes.map((s) => ({ type: s.type, value: s.value })) });
      flashText(scopes.length ? "已更新窗口範圍" : "已移除窗口");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={`${who}負責的範圍`} onClose={onClose} onSave={save} dirty={dirty} busy={busy} error={error} saveLabel="儲存">
      <PersonLine name={person.name} legalName={person.legalName} avatarUrl={person.avatarUrl} center={person.center} />
      {!scopes.length ? <AppText tone="muted">還沒有負責範圍（儲存＝不是窗口）。</AppText> : null}
      {scopes.map((s) => (
        <View key={key(s)} style={[styles.scope, { borderColor: c.border }]}>
          <AppText style={{ flex: 1, fontWeight: "700" }}>{scopeText(s)}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={`拿掉${scopeText(s)}`} onPress={() => setScopes((cur) => cur.filter((x) => key(x) !== key(s)))} hitSlop={6} style={[styles.iconBtn, { borderColor: c.border }]}>
            <Icon name="trash-outline" size={20} color={c.danger} />
          </Pressable>
        </View>
      ))}
      <AppText variant="callout" style={{ fontWeight: "800" }}>新增範圍</AppText>
      <Select label="種類" value={addType} options={(Object.keys(SCOPE_LABEL) as AssistScopeType[]).map((t) => ({ key: t, label: SCOPE_LABEL[t] }))} onChange={(v) => { setAddType(v as AssistScopeType); setAddValue(""); }} />
      {addType === "member" ? (
        <Button variant="secondary" label="選擇會員" icon="person-add-outline" onPress={() => onPickMember((p) => add({ type: "member", value: p.memberId, source: "assigned", label: p.legalName || p.name }))} fullWidth />
      ) : (
        <GroupPick type={addType} value={addValue} onChange={setAddValue} onAdd={(v) => { add({ type: addType, value: v, source: "assigned", label: v }); setAddValue(""); }} />
      )}
    </EditSheet>
  );
}

/** 選群組：輸入名字，下方列出中央的群組（依人數）可直接點；也可用自己輸入的名字。 */
function GroupPick({ type: gtype, value, onChange, onAdd }: { type: AssistGroupType; value: string; onChange: (v: string) => void; onAdd: (v: string) => void }) {
  const { c } = useTheme();
  const [list, setList] = useState<AssistGroup[]>([]);
  // 中心一律用中央的中心清單選（資料正本規則），不讓人自己打。
  const centers = useApi<string[]>(gtype === "center" ? "/centers" : null);
  const [center, setCenter] = useState("");
  useEffect(() => {
    if (gtype === "center") return;
    let alive = true;
    const t = setTimeout(() => {
      const sp = new URLSearchParams({ type: gtype });
      if (value.trim()) sp.set("q", value.trim().slice(0, 30));
      api<AssistGroupsPage>("GET", `/assist/groups?${sp}`)
        .then((r) => alive && setList(r.groups.slice(0, 20)))
        .catch(() => alive && setList([]));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [gtype, value]);
  return (
    <View style={{ gap: space.xs }}>
      {gtype === "center" ? (
        <>
          <Select label="中心" value={center} options={[{ key: "", label: "請選擇中心" }, ...(centers.data ?? []).map((x) => ({ key: x, label: centerTitle(x) }))]} onChange={setCenter} />
          {center ? <Button variant="secondary" label={`加入「${centerTitle(center)}」`} onPress={() => (onAdd(center), setCenter(""))} fullWidth /> : null}
        </>
      ) : (
        <Field label={`${SCOPE_LABEL[gtype]}的名字`} value={value} onChange={onChange} placeholder="輸入或從下面點選" />
      )}
      {gtype === "center" ? null : list.map((g) => (
        <Pressable key={g.name} accessibilityRole="button" accessibilityLabel={`加入${g.name}`} onPress={() => onAdd(g.name)} style={[styles.scope, { borderColor: c.border }]}>
          <AppText style={{ flex: 1 }}>{`${groupName(gtype, g.name)}（${g.memberCount} 位）`}</AppText>
          <Icon name="add-circle-outline" size={22} color={c.accentText} />
        </Pressable>
      ))}
      {gtype !== "center" && value.trim() && !list.some((g) => g.name === value.trim()) ? <Button variant="secondary" label={`加入「${value.trim()}」`} onPress={() => onAdd(value.trim())} fullWidth /> : null}
    </View>
  );
}

/** 選一位會員：一打開就列出最新加入的會員，輸入姓名即時搜尋（用會員職務指派的查人，超級管理員才有）。 */
function MemberPicker({ title, onClose, onPick }: { title: string; onClose: () => void; onPick: (p: Person) => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [list, setList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      api<StaffSearch>("GET", q.trim() ? `/staff-roles?q=${encodeURIComponent(q.trim().slice(0, 30))}` : "/staff-roles?scope=all&order=newest")
        .then((r) => alive && (setList(r.members), setError(null)))
        .catch((e: Error) => alive && setError(e.message))
        .finally(() => alive && setLoading(false));
    }, q.trim() ? 400 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{title}</AppText>
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={20} color={c.textMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="輸入姓名（1 個字也可以）" placeholderTextColor={c.textMuted} autoCorrect={false} maxLength={30} accessibilityLabel="搜尋會員姓名" style={[type.body, { flex: 1, minWidth: 0, color: c.text, minHeight: minTouch }]} />
      </View>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {loading ? <LoadingLadybug /> : null}
      <View style={{ gap: space.xs }}>
        {list.map((m) => (
          <Pressable key={m.memberId} accessibilityRole="button" accessibilityLabel={`選擇${m.legalName || m.name}`} onPress={() => onPick(m)} style={[styles.row, { borderColor: c.border, backgroundColor: c.surface }]}>
            <PersonLine name={m.name} legalName={m.legalName} avatarUrl={m.avatarUrl} center={m.center} />
          </Pressable>
        ))}
      </View>
      {!loading && !list.length && !error ? <EmptyState icon="people-outline" title="找不到符合的會員" /> : null}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 64, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  group: { gap: space.xs, padding: space.md, borderWidth: 2, borderRadius: radius.md },
  scope: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.md },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32, paddingHorizontal: 10, borderWidth: 1, borderRadius: radius.pill ?? 999 },
  iconBtn: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
});
