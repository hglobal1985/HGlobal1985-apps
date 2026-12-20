import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, type AssistMemberDetail } from "@/api/client";
import { confirmAsk, confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { centerTitle } from "@/features/format";
import { shortRank } from "@/features/rank-short";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/**
 * 綁定前比對資料（杜杜龍 2026-12-10）：把「非會員（上台者）」綁定給「已註冊會員」時，
 * 先比對非會員的預設基本資料（sharer_defaults，沒填過就用教材上最近一筆手動填的獎銜／職稱）與會員中心的資料，
 * 有差異的欄位一列一列列出，每個欄位獨立勾選要保留哪一邊；選「非會員」的欄位在綁定後寫進會員中心（代填，會員會收到通知）。
 * 沒有差異就照舊只問一次「確認綁定」。三個綁定入口（上台者管理、綁定建議、教材編輯選會員）都用這一份。
 * 非會員人名簿（串接指令 2026-12-11.7）：非會員那一邊讀中央人名簿；人名簿上有這個人（personId）時，後端 POST /admin/sharers/link 會先請中央綁定
 * （中央 POST /v1/people/<id>/merge，take_from_person＝選「非會員」的欄位，中央直接寫進會員資料並通知會員）；只有年份的加入日期不能帶（中央 422 year_only），
 * 那一列只能保留會員的。人名簿綁定不能復原：一律打字輸入 ok 才能確定（confirmDanger）。人名簿沒有這個人（中央沒回應等）才照舊本地綁定＋代填（可以解除，照舊的確認方式）。
 */
type Key = "legal" | "title" | "join" | "rank" | "system" | "center" | "plat" | "diam" | "amg";
type Vals = Record<Key, string> & { nonAmway: boolean };
type Row = { key: Key; label: string; guest: string; member: string; guestShown: string; memberShown: string };
const LABEL: Record<Key, string> = { legal: "真實姓名", title: "職稱", join: "加入安麗年份", rank: "獎銜", system: "系統", center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人" };
const ORDER: Key[] = ["legal", "title", "join", "rank", "system", "center", "plat", "diam", "amg"];
const titles = (s: string) => s.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean);

function memberVals(m: AssistMemberDetail): Record<Key, string> {
  return { legal: m.legalName, title: m.jobTitle.join("、"), join: m.joinDate, rank: m.rank, system: m.system, center: m.center, plat: m.uplinePlatinum, diam: m.uplineDiamond, amg: m.afterMeetingGroup };
}

function diffRows(g: Vals, m: AssistMemberDetail): Row[] {
  const mv = memberVals(m);
  const rankName = (code: string) => (code === "none" ? "無" : shortRank(m.rankOptions.find((o) => o.value === code)?.label ?? (code === m.rank ? m.rankLabel : code)));
  const shown = (k: Key, x: string) => (!x.trim() ? "（未填）" : k === "rank" ? rankName(x) : k === "center" ? centerTitle(x) : k === "join" ? `${x.slice(0, 4)}年` : x);
  const same = (k: Key, a: string, b: string) => (k === "join" ? a.slice(0, 4) === b.slice(0, 4) : k === "title" ? titles(a).sort().join("、") === titles(b).sort().join("、") : a.trim() === b.trim());
  return ORDER.filter((k) => !(g.nonAmway && !["legal", "title"].includes(k)))
    .filter((k) => g[k].trim() && !same(k, g[k], mv[k]))
    .map((k) => ({ key: k, label: LABEL[k], guest: g[k], member: mv[k], guestShown: shown(k, g[k]), memberShown: shown(k, mv[k]) }));
}

/** 寫進會員中心的欄位名稱（和代填會員資料面板同一套）。 */
function centralBody(rows: Row[], pick: Record<string, "guest" | "member">): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const r of rows) {
    if (pick[r.key] !== "guest") continue;
    const x = r.guest.trim();
    if (r.key === "rank") body.rank = x || null;
    if (r.key === "system") body.education_system = x || null;
    if (r.key === "center") body.education_center = x || null;
    if (r.key === "plat") body.upline_platinum = x || null;
    if (r.key === "diam") body.upline_diamond = x || null;
    if (r.key === "amg") body.after_meeting_group = x || null;
    if (r.key === "join") body.join_date = /^\d{4}$/.test(x) ? `${x}-01-01` : x || null;
    if (r.key === "legal") body.legal_name = x || null;
    if (r.key === "title") body.job_title = titles(x);
  }
  return body;
}

type Pending = { name: string; member: { sub: string; name: string }; rows: Row[]; personId: string | null; done: (ok: boolean) => void };
/** 只有年份的加入日期不能從人名簿帶到會員（中央 422 year_only）。 */
const yearOnly = (r: Row) => r.key === "join" && /^\d{4}$/.test(r.guest.trim());
const BIND_WARN = "綁定之後不能復原：人名簿上的這個人會併進會員帳號（只留名字），之後一律以會員中心的資料為準。";

/**
 * 綁定流程：`bind(名字, 會員, 沒差異時的確認文字)` → 有差異就打開比對面板，沒差異就照舊確認（不給文字＝直接綁定）。
 * 回傳 true＝已綁定。呼叫端要把 `sheet` 放進畫面。
 */
export function useBindFlow(): { bind: (name: string, member: { sub: string; name: string }, confirm?: { title: string; body: string } | null) => Promise<boolean>; sheet: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null);
  const link = (name: string, m: { sub: string; name: string }) => api("POST", "/admin/sharers/link", { name, memberSub: m.sub, memberName: m.name });
  const bind = async (name: string, member: { sub: string; name: string }, confirm?: { title: string; body: string } | null) => {
    // 兩邊資料一起讀；讀不到（已綁定過、會員中心沒回應）就不比對，照舊綁定。
    const [g, m] = await Promise.all([
      api<{ vals: Vals; personId?: string | null }>("GET", `/admin/sharers/defaults?name=${encodeURIComponent(name)}`).catch(() => null),
      api<AssistMemberDetail>("GET", `/assist/member/${encodeURIComponent(member.sub)}`).catch(() => null),
    ]);
    const personId = g?.personId ?? null;
    const rows = g && m ? diffRows(g.vals, m) : [];
    if (!rows.length) {
      if (personId) {
        // 人名簿上的人：綁定不能復原，一律打字輸入 ok（教材編輯選會員也一樣）。
        const body = `${confirm?.body ?? `把上台者「${name}」綁定給會員「${member.name}」。`}\n${BIND_WARN}`;
        if (!(await confirmDanger(confirm?.title ?? "確認綁定", body, "綁定"))) return false;
        await api("POST", "/admin/sharers/link", { name, memberSub: member.sub, memberName: member.name, take: [] });
        return true;
      }
      // 人名簿沒有這個人：只是本地綁定（可以解除），照舊（給了文字才問一次）。
      if (confirm && !(await confirmAsk(confirm.title, confirm.body, "綁定"))) return false;
      await link(name, member);
      return true;
    }
    return new Promise<boolean>((done) => setPending({ name, member, rows, personId, done }));
  };
  const sheet = pending ? (
    <CompareSheet
      key={`${pending.name}:${pending.member.sub}`}
      p={pending}
      onClose={(ok) => {
        pending.done(ok);
        setPending(null);
      }}
      link={link}
    />
  ) : null;
  return { bind, sheet };
}

function CompareSheet({ p, onClose, link }: { p: Pending; onClose: (ok: boolean) => void; link: (name: string, m: { sub: string; name: string }) => Promise<unknown> }) {
  // 預設保留會員中心的資料（會員資料以中央為準）；會員那邊沒填的欄位預設用非會員的。
  // 人名簿綁定時，只有年份的加入日期只能保留會員的。
  const locked = (r: Row) => !!p.personId && yearOnly(r);
  const [pick, setPick] = useState<Record<string, "guest" | "member">>(() => Object.fromEntries(p.rows.map((r) => [r.key, r.member.trim() || locked(r) ? "member" : "guest"])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = useRef(false);
  const save = async () => {
    const take = p.rows.filter((r) => pick[r.key] === "guest" && !locked(r)).map((r) => r.key);
    if (p.personId && !(await confirmDanger("確認綁定", `把上台者「${p.name}」綁定給會員「${p.member.name}」${take.length ? `，並把 ${take.length} 個欄位改成非會員的資料（會員會收到通知）` : ""}。\n${BIND_WARN}`, "綁定"))) return;
    setBusy(true);
    setError(null);
    try {
      if (p.personId) {
        // 人名簿上的人：中央一次完成綁定與欄位帶入（不能復原）。
        await api("POST", "/admin/sharers/link", { name: p.name, memberSub: p.member.sub, memberName: p.member.name, take });
        flashText(take.length ? `已綁定，並把 ${take.length} 個欄位寫進會員資料（會員會收到通知）` : `已綁定「${p.name}」→「${p.member.name}」`);
        ok.current = true;
        onClose(true);
        return;
      }
      await link(p.name, p.member);
      const body = centralBody(p.rows, pick);
      if (Object.keys(body).length) {
        try {
          await api("PUT", `/assist/member/${encodeURIComponent(p.member.sub)}`, body);
          flashText(`已綁定，並把 ${Object.keys(body).length} 個欄位寫進會員資料（會員會收到通知）`);
        } catch (e) {
          flashText(`已綁定，但會員資料沒有更新成功：${(e as Error).message}`);
        }
      } else flashText(`已綁定「${p.name}」→「${p.member.name}」`);
      ok.current = true;
      onClose(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="綁定前比對資料" onClose={() => onClose(ok.current)} onSave={() => void save()} busy={busy} error={error} saveLabel="綁定" dirty={false}>
      <AppText variant="callout" tone="muted">
        {`把上台者「${p.name}」綁定給會員「${p.member.name}」。下面是兩邊不一樣的欄位，每一列點選要保留哪一邊；選「非會員」的會寫進會員資料（會員會收到通知）。`}
      </AppText>
      <CompareRows
        rows={p.rows.map((r) => ({ key: r.key, label: r.label, a: r.guestShown, b: r.memberShown, lockA: locked(r) ? "非會員只有年份，不能帶到會員資料（會員的加入日期需要完整日期），只能保留會員的。" : undefined }))}
        pick={Object.fromEntries(p.rows.map((r) => [r.key, pick[r.key] === "guest" ? "a" : "b"]))}
        onPick={(key, side) => setPick((x) => ({ ...x, [key]: side === "a" ? "guest" : "member" }))}
        sides={{ a: { label: "非會員", icon: "person-outline" }, b: { label: "會員", icon: "person-circle-outline" } }}
      />
    </EditSheet>
  );
}

/**
 * 「兩邊不一樣的欄位，一列一列選要保留哪一邊」的共用畫面（杜杜龍 2026-12-10 綁定前比對；2026-12-20 會員帳號合併頁共用同一份，不可另做）。
 * rows：每個欄位兩邊顯示的文字；lockA＝a 那一邊不能選的原因（保持顯示、灰色）。pick／onPick：每個欄位選哪一邊。
 */
export type CompareRow = { key: string; label: string; a: string; b: string; lockA?: string };
export function CompareRows({ rows, pick, onPick, sides }: { rows: CompareRow[]; pick: Record<string, "a" | "b">; onPick: (key: string, side: "a" | "b") => void; sides: Record<"a" | "b", { label: string; icon: "person-outline" | "person-circle-outline" | "person-remove-outline" }> }) {
  const { c } = useTheme();
  return (
    <>
      {rows.map((r) => (
        <View key={r.key} style={[styles.card, { borderColor: c.border, backgroundColor: c.surface }]}>
          <AppText variant="caption" tone="muted" style={{ fontWeight: "800" }}>
            {r.label}
          </AppText>
          {r.lockA ? (
            <AppText variant="caption" tone="muted">
              {r.lockA}
            </AppText>
          ) : null}
          {(["a", "b"] as const).map((side) => {
            const on = pick[r.key] === side;
            const off = side === "a" && !!r.lockA;
            return (
              <Pressable key={side} disabled={off} onPress={() => onPick(r.key, side)} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={`${r.label}保留${sides[side].label}的資料`} style={[styles.opt, { borderColor: on ? c.accentText : c.border, backgroundColor: on ? c.accentSoft : c.surface }, off ? { opacity: 0.45 } : null]}>
                <Icon name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? c.accentText : c.textMuted} />
                <Icon name={sides[side].icon} size={18} color={on ? c.accentText : c.textMuted} />
                <Text style={{ fontSize: 12, fontWeight: "800", color: on ? c.accentText : c.textMuted, flexShrink: 0 }}>{sides[side].label}</Text>
                <Text numberOfLines={2} style={{ flex: 1, fontSize: 15, color: c.text, fontWeight: on ? "700" : "400" }}>
                  {side === "a" ? r.a : r.b}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: space.sm, gap: 6 },
  opt: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.sm },
});
