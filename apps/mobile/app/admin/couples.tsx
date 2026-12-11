import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, type Couple, type CoupleAwardMismatch, type CoupleSaveResult, type CouplesPage } from "@/api/client";
import { MemberPicker, type PickedPerson } from "@/features/assist/member-picker";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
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
        {c.rankLabel ? <AppText variant="caption">獎銜：{c.rankLabel}（夫妻二人相同）</AppText> : null}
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
  // 配偶之後才註冊（2026-12-11.3）：把會員連結到還沒有帳號的那一方。
  const [link, setLink] = useState<{ a?: PickedPerson; b?: PickedPerson }>({});
  const [picking, setPicking] = useState<"a" | "b" | null>(null);
  // 兩人獎銜不同（409 award_mismatch）：讓超級管理員選一個再重送。
  const [mismatch, setMismatch] = useState<CoupleAwardMismatch | null>(null);
  const dirty = !!link.a || !!link.b || aName !== (couple?.a.name ?? "") || bName !== (couple?.b.name ?? "") || first !== (couple?.first ?? "a") || shortName !== (couple?.shortName ?? "");
  const preview = shortName.trim() || [first === "a" ? aName : bName, first === "a" ? bName : aName].map((x) => x.trim()).filter(Boolean).join("&");

  const save = async (award?: string) => {
    setBusy(true);
    setError(null);
    setMismatch(null);
    try {
      const r = couple
        ? await api<CoupleSaveResult>("PATCH", `/assist/couples/${encodeURIComponent(couple.id)}`, {
            first,
            shortName: shortName.trim() || null,
            ...(aName !== couple.a.name && !couple.a.memberId && !link.a ? { aName } : {}),
            ...(bName !== couple.b.name && !couple.b.memberId && !link.b ? { bName } : {}),
            ...(link.a ? { aMemberId: link.a.memberId } : {}),
            ...(link.b ? { bMemberId: link.b.memberId } : {}),
            ...(award ? { award } : {}),
          })
        : await api<CoupleSaveResult>("POST", "/assist/couples", { a: { name: aName }, b: { name: bName }, first, shortName: shortName.trim() || undefined, ...(award ? { award } : {}) });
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
        const name = k === "a" ? aName : bName;
        if (couple?.[k].memberId) return <AppText key={k}>{label}：{name}（會員）</AppText>;
        if (link[k]) return (
          <View key={k} style={{ gap: space.xs }}>
            <AppText>{label}：連結到會員「{link[k]!.legalName || link[k]!.name}」（儲存後生效）</AppText>
            <Button variant="cancel" label="取消連結" onPress={() => setLink((o) => ({ ...o, [k]: undefined }))} />
          </View>
        );
        return (
          <View key={k} style={{ gap: space.xs }}>
            <Field label={`${label}名字`} value={name} onChange={k === "a" ? setA : setB} placeholder={k === "a" ? "例如 王大明" : "例如 林小美"} />
            {couple ? <Button variant="secondary" label={`${label}已經註冊了：連結會員`} icon="link-outline" onPress={() => setPicking(k)} /> : null}
          </View>
        );
      })}
      {couple?.a.memberId || couple?.b.memberId ? <AppText variant="caption" tone="muted">已註冊會員的名字由會員本人在會員中心修改，這裡不能改。</AppText> : null}
      <AppText variant="headline">誰的名字在前面</AppText>
      <SegmentTabs value={first} onChange={setFirst} options={[{ key: "a", label: aName.trim() || "第一位" }, { key: "b", label: bName.trim() || "第二位" }]} />
      <Field label="簡稱（可不填）" value={shortName} onChange={setShort} placeholder="不填就顯示兩人名字用 & 相連" />
      <AppText variant="caption" tone="muted">預覽：{preview || "—"}（實際以會員中心儲存後的為準）</AppText>
      {couple?.rankLabel ? <AppText variant="caption" tone="muted">夫妻獎銜：{couple.rankLabel}（兩人一律相同，由會員中心同步）</AppText> : null}
      {picking ? <MemberPicker title={`選擇要連結到「${picking === "a" ? "第一位" : "第二位"}」的會員`} onClose={() => setPicking(null)} onPick={(p) => { setLink((o) => ({ ...o, [picking]: p })); setPicking(null); }} /> : null}
      {mismatch ? <AwardPick m={mismatch} onClose={() => setMismatch(null)} onPick={(award) => void save(award)} /> : null}
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.md, paddingLeft: space.md },
  main: { flex: 1, paddingVertical: space.sm, gap: 2, minHeight: minTouch, justifyContent: "center" },
  iconBtn: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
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
