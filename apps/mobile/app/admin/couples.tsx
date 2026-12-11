import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, type Couple, type CouplesPage } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { canUseSuperPage } from "@/features/perm/access";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, EmptyState, Field, Icon, LoadingLadybug, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SegmentTabs } from "@/ui/segment-tabs";

/**
 * 夫妻管理（杜杜龍 2026-12-11；中央串接指令 2026-12-11.2，三、21、第 69 項）：
 * 夫妻名單存在中央，這裡只是管理畫面（只有超級管理員，用他的會員 Token 轉給中央）。
 * 綁定（新增一對）、修改名字、誰的名字在前、自訂簡稱；解除要輸入 ok。顯示文字一律用中央回傳的 display，App 不自己組。
 */
export default function CouplesAdminScreen() {
  const { member } = useSession();
  const [items, setItems] = useState<Couple[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<Couple | "new" | null>(null);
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
    if (!(await confirmDanger("解除這一對夫妻？", `「${c.display}」解除後，上手白金／上手鑽石填這一對的地方會改回只顯示當初填的名字。要解除請輸入 ok。`, "解除"))) return;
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
      <Button label="＋ 綁定一對夫妻" icon="add" onPress={() => setEdit("new")} />
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      {items.length === 0 && !busy ? <EmptyState icon="people-outline" title={q ? "找不到符合的夫妻" : "還沒有綁定任何夫妻"} /> : null}
      {items.map((c) => (
        <CoupleRow key={c.id} c={c} onEdit={() => setEdit(c)} onUnbind={() => void unbind(c)} />
      ))}
      {busy ? <LoadingLadybug /> : next ? <Button variant="secondary" label="載入更多" onPress={() => void load(true)} /> : null}
      {edit ? (
        <CoupleSheet
          couple={edit === "new" ? null : edit}
          onClose={() => setEdit(null)}
          onSaved={(c) => {
            setEdit(null);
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
  return (
    <View style={[styles.row, { borderColor: col.border, backgroundColor: col.surface }]}>
      <Pressable onPress={onEdit} style={styles.main} accessibilityRole="button" accessibilityLabel={`修改 ${c.display}`}>
        <AppText variant="headline">{c.display}</AppText>
        <AppText variant="caption" tone="muted">
          {c.a.name}
          {c.a.memberId ? "（會員）" : ""}・{c.b.name}
          {c.b.memberId ? "（會員）" : ""}
          {c.shortName ? `・簡稱「${c.shortName}」` : ""}
        </AppText>
      </Pressable>
      <Pressable onPress={onUnbind} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={`解除 ${c.display}`}>
        <Icon name="unlink-outline" size={22} color={col.danger} />
      </Pressable>
    </View>
  );
}

function CoupleSheet({ couple, onClose, onSaved }: { couple: Couple | null; onClose: () => void; onSaved: (c: Couple) => void }) {
  const [aName, setA] = useState(couple?.a.name ?? "");
  const [bName, setB] = useState(couple?.b.name ?? "");
  const [first, setFirst] = useState<"a" | "b">(couple?.first ?? "a");
  const [shortName, setShort] = useState(couple?.shortName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = aName !== (couple?.a.name ?? "") || bName !== (couple?.b.name ?? "") || first !== (couple?.first ?? "a") || shortName !== (couple?.shortName ?? "");
  const preview = shortName.trim() || [first === "a" ? aName : bName, first === "a" ? bName : aName].map((x) => x.trim()).filter(Boolean).join("&");

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = couple
        ? await api<{ ok: true; couple: Couple }>("PATCH", `/assist/couples/${encodeURIComponent(couple.id)}`, {
            first,
            shortName: shortName.trim() || null,
            ...(aName !== couple.a.name && !couple.a.memberId ? { aName } : {}),
            ...(bName !== couple.b.name && !couple.b.memberId ? { bName } : {}),
          })
        : await api<{ ok: true; couple: Couple }>("POST", "/assist/couples", { a: { name: aName }, b: { name: bName }, first, shortName: shortName.trim() || undefined });
      onSaved(r.couple);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <EditSheet title={couple ? "修改夫妻" : "綁定一對夫妻"} onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      {couple?.a.memberId ? <AppText>第一位：{aName}（會員）</AppText> : <Field label="第一位名字" value={aName} onChange={setA} placeholder="例如 王大明" />}
      {couple?.b.memberId ? <AppText>第二位：{bName}（會員）</AppText> : <Field label="第二位名字" value={bName} onChange={setB} placeholder="例如 林小美" />}
      {couple?.a.memberId || couple?.b.memberId ? <AppText variant="caption" tone="muted">已註冊會員的名字由會員本人在會員中心修改，這裡不能改。</AppText> : null}
      <AppText variant="headline">誰的名字在前面</AppText>
      <SegmentTabs value={first} onChange={setFirst} options={[{ key: "a", label: aName.trim() || "第一位" }, { key: "b", label: bName.trim() || "第二位" }]} />
      <Field label="簡稱（可不填）" value={shortName} onChange={setShort} placeholder="不填就顯示兩人名字用 & 相連" />
      <AppText variant="caption" tone="muted">預覽：{preview || "—"}（實際以會員中心儲存後的為準）</AppText>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md, paddingLeft: space.md },
  main: { flex: 1, paddingVertical: space.sm, gap: 2, minHeight: minTouch, justifyContent: "center" },
  iconBtn: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
});
