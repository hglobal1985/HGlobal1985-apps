import { MemberAvatar } from "@/features/avatar/member-avatar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, GUEST_VIEW, guestViewing, resolveUrl, setViewAs, viewAsSub, type AssistMemberDetail, type Rank } from "@/api/client";
import { AssistEditSheet } from "@/features/assist/assist-parts";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Chips, Icon, LoadingLadybug, NoticeBox, SegmentTabs } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { SafeImage as Image } from "@/ui/safe-image";
import { flashText } from "@/ui/flash-notice";
import { TopBarButton } from "@/ui/top-bar";
import { isSuperAdmin } from "@/lib/roles";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 檢視身份（杜杜龍 2026-12-12，只有超級管理員）：「我」頁上方工具列的「檢視身份」。
 * 輸入會員編號，或從名單挑一位（名單最上面固定有「訪客（沒有登入）」，杜杜龍 2026-12-16；可依「有職務的人／全部會員」、職務、獎銜篩選、搜尋姓名），整個 App 就換成用他的身份看（只能看、不能改）。
 * 進入後全站最上方有一條橘色提示＋「結束檢視」（ViewAsBanner）。伺服器規則見 apps/launch/src/core/view-as.ts。
 */
type Row = { memberId: string; name: string; center: string; avatarUrl: string | null; roles: string[]; rankCode: string; rankLabel: string };
type Page = { members: Row[]; next: string | null; roleOptions: { value: string; label: string }[] };

export async function startViewAs(sub: string, reload: () => Promise<void>): Promise<void> {
  setViewAs(sub);
  try {
    await reload();
  } catch (e) {
    setViewAs(null);
    await reload();
    flashText((e as Error).message);
  }
}

/**
 * 上方工具列的「檢視身份」按鈕（全站共用一顆，杜杜龍 2026-12-12：「我」頁、我的團隊頁都要有）：
 * 只有超級管理員（或正在檢視別人的身份時）才出現；按了打開 `ViewAsSheet`。沒權限回 null。
 */
export function ViewAsButton() {
  const { member } = useSession();
  const [open, setOpen] = useState(false);
  if (!isSuperAdmin(member) && !member?.viewAs) return null;
  return (
    <>
      <TopBarButton label="檢視身份" iconName="eye-outline" accessibilityLabel="用其他會員的身份檢視畫面" onPress={() => setOpen(true)} />
      {open ? <ViewAsSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * 訪客檢視（杜杜龍 2026-12-17，所有會員都有；訪客沒有）：「我」頁工具列的「訪客檢視」，按了不出現任何選單，
 * 整頁直接變成「沒登入的人看我的頁面」的樣子（我的個人資訊卡＋訪客看得到的儲存櫃內容）；按鈕變成「復原檢視」，再按回到原狀。
 * 只限「我」頁：離開「我」頁就自動復原（me-page.tsx 的離開處理）。做法沿用檢視身份的「訪客」（不帶登入憑證、只能看、登入憑證完全不動）。
 * 超級管理員不用這顆，照舊用上面的 `ViewAsButton`（有選單、可跨頁）。
 */
let previewOf: string | null = null;
/** 正在用訪客檢視看「誰的」我頁（沒有＝null）。 */
export const guestPreviewOf = () => (guestViewing() ? previewOf : null);
export function endGuestPreview(reload: () => Promise<void>): void {
  if (!previewOf) return;
  previewOf = null;
  setViewAs(null);
  void reload();
}
export function GuestPreviewButton() {
  const { member, reloadMember } = useSession();
  const on = !!guestPreviewOf();
  if (!on && (!member || member.viewAs || isSuperAdmin(member))) return null;
  return (
    <TopBarButton
      label={on ? "復原檢視" : "訪客檢視"}
      iconName="eye-outline"
      accessibilityLabel={on ? "回到我自己看到的畫面" : "看看訪客看到的我的頁面"}
      onPress={() => {
        if (on) return endGuestPreview(reloadMember);
        previewOf = member!.sub;
        void startViewAs(GUEST_VIEW, reloadMember);
      }}
    />
  );
}

export function ViewAsSheet({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const { reloadMember } = useSession();
  const [scope, setScope] = useState<"roles" | "all">("roles");
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [roleOpts, setRoleOpts] = useState<{ value: string; label: string }[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<string>("*");
  const [rank, setRank] = useState<string>("*");
  const [busy, setBusy] = useState(false);
  // 只指定獎銜（杜杜龍 2026-12-16）：點「獎銜」展開獎銜清單，選一個就用那個獎銜的「示範會員」看（沒有中心、沒有職務）。
  const [rankOpen, setRankOpen] = useState(false);
  const allRanks = useApi<Rank[]>(rankOpen ? "/ranks" : null);

  const gen = useRef(0); // 切換分頁或搜尋字後，舊的連續載入結果丟掉
  const load = async (cursor: string | null, g = gen.current) => {
    setError(null);
    const qs = new URLSearchParams({ scope });
    if (q.trim()) qs.set("q", q.trim());
    if (cursor) qs.set("cursor", cursor);
    try {
      const r = await api<Page>("GET", `/view-as/members?${qs}`);
      if (g !== gen.current) return;
      setRows((old) => (cursor ? [...(old ?? []), ...r.members] : r.members));
      setRoleOpts(r.roleOptions);
      setNext(r.next);
      // 全部會員一次載完（杜杜龍 2026-12-15 回報「全部的名單並沒有真的全部」：以前一頁 30 位要按「載入更多」，獎銜／職務篩選也只篩到已載入的）。
      if (r.next && !q.trim()) void load(r.next, g);
    } catch (e) {
      if (g !== gen.current) return;
      setError((e as Error).message);
      if (!cursor) setRows([]);
    }
  };
  useEffect(() => {
    setRows(null);
    const g = ++gen.current;
    const t = setTimeout(() => void load(null, g), q ? 400 : 0);
    return () => clearTimeout(t);
  }, [scope, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const rankOpts = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rows ?? []) if (r.rankLabel) seen.set(r.rankCode || r.rankLabel, r.rankLabel);
    return [...seen].map(([key, label]) => ({ key, label }));
  }, [rows]);
  const roleLabel = (v: string) => roleOpts.find((o) => o.value === v)?.label ?? v;
  const shown = (rows ?? []).filter((r) => (role === "*" || (role === "-" ? !r.roles.length : r.roles.includes(role))) && (rank === "*" || (r.rankCode || r.rankLabel) === rank));
  const go = async (sub: string) => {
    if (!sub.trim()) return;
    setBusy(true);
    await startViewAs(sub.trim(), reloadMember);
    setBusy(false);
    onClose();
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">檢視身份</AppText>
      <AppText variant="caption" tone="muted">選一位會員，用他的身份看整個 App（只能看、不能改）。</AppText>
      <View style={styles.row}>
        <TextInput {...NO_AUTOFILL} value={typed} onChangeText={setTyped} placeholder="直接輸入會員編號" autoCapitalize="none" placeholderTextColor={c.textMuted} style={[styles.input, { flex: 1, borderColor: c.border, color: c.text, backgroundColor: c.surface }]} accessibilityLabel="會員編號" />
        <Button label="檢視" onPress={() => void go(typed)} disabled={!typed.trim() || busy} loading={busy} />
      </View>
      <SegmentTabs options={[{ key: "roles", label: "有職務的人" }, { key: "all", label: "全部會員" }]} value={scope} onChange={(k) => (setScope(k as "roles" | "all"), setRole("*"), setRank("*"))} />
      <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surface }]}>
        <Icon name="search" size={18} color={c.textMuted} />
        <TextInput {...NO_AUTOFILL} value={q} onChangeText={setQ} placeholder="搜尋姓名" placeholderTextColor={c.textMuted} style={[styles.input, { flex: 1, borderWidth: 0, color: c.text, paddingHorizontal: 0 }]} accessibilityLabel="搜尋姓名" />
      </View>
      {roleOpts.length ? <Chips title="職務" options={[{ key: "*", label: "全部" }, ...roleOpts.map((o) => ({ key: o.value, label: o.label })), { key: "-", label: "沒有職務" }]} value={role} onChange={setRole} /> : null}
      {rankOpts.length ? <Chips title="獎銜" options={[{ key: "*", label: "全部" }, ...rankOpts]} value={rank} onChange={setRank} /> : null}
      {error ? <NoticeBox tone="warning" text={error} /> : null}
      <SheetScroll>
        {/* 訪客（杜杜龍 2026-12-16）：看沒登入的人看到什麼，永遠排第一個。 */}
        <SheetRow
          leading={<View style={[styles.avatar, { backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }]}><Icon name="person-outline" size={22} color={c.textMuted} /></View>}
          title="訪客（沒有登入）"
          subtitle="看還沒登入的人看到的畫面"
          onPress={() => void go(GUEST_VIEW)}
          disabled={busy}
        />
        <SheetRow
          leading={<View style={[styles.avatar, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}><Icon name="ribbon-outline" size={22} color={c.accentText} /></View>}
          title="獎銜（不指定會員）"
          subtitle={rankOpen ? "選一個獎銜；點一下收起" : "看某個獎銜的會員看到的畫面（沒有中心、沒有職務）"}
          chevron={false}
          right={<Icon name={rankOpen ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />}
          onPress={() => setRankOpen((v) => !v)}
          disabled={busy}
        />
        {rankOpen ? (
          <View style={{ paddingLeft: space.lg }}>
            {!allRanks.data ? <LoadingLadybug /> : null}
            {(allRanks.data ?? []).filter((r) => r.code !== "none").map((r) => (
              <SheetRow key={r.code} title={r.name} onPress={() => void go(`rank:${r.code}`)} disabled={busy} />
            ))}
          </View>
        ) : null}
        {!rows ? <LoadingLadybug /> : null}
        {rows && !shown.length && !error ? <AppText tone="muted" style={{ textAlign: "center", padding: space.md }}>沒有符合的會員</AppText> : null}
        {shown.map((r) => (
          <SheetRow
            key={r.memberId}
            fitTitle
            fitSubtitle
            leading={<MemberAvatar sub={r.memberId} size={40} name={r.name} fallback={r.avatarUrl ? <Image source={{ uri: resolveUrl(r.avatarUrl) }} style={styles.avatar} accessibilityIgnoresInvertColors /> : <View style={[styles.avatar, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}><AppText style={{ color: c.accentText, fontWeight: "800" }}>{(r.name || "?").slice(0, 1)}</AppText></View>} />}
            title={r.name || r.memberId}
            subtitle={[r.rankLabel, r.center, r.roles.map(roleLabel).join("、")].filter(Boolean).join("・")}
            onPress={() => void go(r.memberId)}
            disabled={busy}
          />
        ))}
        {next && rows ? <Button variant="secondary" label="載入更多" onPress={() => void load(next)} fullWidth /> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 全站最上方的橘色提示條：正在用別人的身份看，按「結束檢視」回到自己。 */
export function ViewAsBanner() {
  const { c } = useTheme();
  const { member, reloadMember } = useSession();
  const guest = guestViewing();
  if (!guest && (!member?.viewAs || !viewAsSub())) return null;
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: c.warningSoft, borderBottomColor: c.warning }]}>
      <Icon name="eye-outline" size={20} color={c.warning} />
      <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>
        {guest ? "正在用「訪客（沒有登入）」的身份檢視，只能看" : `正在用「${member!.name}」${member!.rankLabel ? `（${member!.rankLabel}）` : ""}的身份檢視，只能看`}
      </AppText>
      <Pressable accessibilityRole="button" onPress={() => ((previewOf = null), setViewAs(null), void reloadMember())} style={[styles.endBtn, { backgroundColor: c.warning }]}>
        <AppText style={{ color: "#fff", fontWeight: "800" }}>結束檢視</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  input: { minHeight: 44, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16 },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  banner: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: 2 },
  endBtn: { minHeight: 40, paddingHorizontal: space.md, borderRadius: 20, justifyContent: "center" },
});

/**
 * 檢視身份時點名片「幫他改基本資料」（杜杜龍 2026-12-15：要和其他會員一樣可以點名字修改）。
 * 和「認識他」頁超級管理員代改用同一個面板（AssistEditSheet）；後端對 /assist/member/被檢視者 這個網址改用超級管理員本人身份（api.ts）。
 */
export function useViewAsEdit(): { open: () => void; element: ReactNode } {
  const { member, reloadMember } = useSession();
  const [editing, setEditing] = useState<AssistMemberDetail | null>(null);
  const open = () => {
    if (!member?.viewAs || member.sub.startsWith("viewas-rank.")) return; // 只指定獎銜的示範會員沒有基本資料可以改
    void api<AssistMemberDetail>("GET", `/assist/member/${encodeURIComponent(member.sub)}`)
      .then(setEditing)
      .catch((e: unknown) => flashText(e instanceof Error ? e.message : "讀不到這位會員的資料"));
  };
  const element = editing ? <AssistEditSheet member={editing} status="member" rankOptions={editing.rankOptions} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), void reloadMember())} /> : null;
  return { open, element };
}
