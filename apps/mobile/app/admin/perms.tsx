import { router } from "expo-router";
import { useEffect, useState } from "react";
import { confirmDanger } from "@/features/confirm";
import { PERM_KINDS, PERM_PAGES, PERM_ROLES, permBaseOf, permPageOf, type PermKind, type PermLevel, type PermPage, type PermRules } from "@/features/perm/contract";
import { loadRules, openSheet, savePatch, usePermState } from "@/features/perm/store";
import { SETTINGS_GROUPS } from "@/features/settings/menu";
import { isSuperAdmin } from "@/lib/roles";
import { useSession } from "@/state/session";
import { flashText } from "@/ui/flash-notice";
import { AppText, Button, Card, Chips, EmptyState, ErrorView, ListRow, LoadingView, NoticeBox, Screen, Section } from "@/ui";

/**
 * 功能權限設定（杜杜龍 2026-12-10，只有超級管理員）：功能權限模組的總覽頁。
 * 實際的設定在每個設定功能頁右上角的「編輯」；這一頁讓杜杜龍一眼看完「每一頁開放給誰」「哪些元素被藏起來」「某個身分現在看得到什麼」，
 * 也可以直接點進去改、或一次全部清除。規則與判斷都在 features/perm（前端）與 launch 的 contract/perm.ts、core/perm.ts（後端）。
 */
const LV: Record<PermLevel, string> = { view: "只能看", edit: "可以用", none: "關閉" };
const whoName = (rules: PermRules, who: string) => PERM_ROLES.find((r) => r.key === who)?.label ?? rules.members[who.slice(2)] ?? "個別會員";
const HIDE_ID = /^([^#]+)#([a-z]+):(.+)$/s;

/** 這一頁目前的設定寫成一句話（沒有設定＝照預設）。 */
function pageSummary(rules: PermRules, page: PermPage): string {
  if (page.kind === "locked") return "固定只有超級管理員";
  const row = Object.entries(rules.pages[page.route] ?? {});
  const hides = Object.keys(rules.hide).filter((id) => permPageOf(HIDE_ID.exec(id)?.[1] ?? "")?.route === page.route).length;
  const parts = [...row.map(([who, lv]) => `${whoName(rules, who)}：${LV[lv]}`), ...(hides ? [`${hides} 個元素有隱藏設定`] : [])];
  return parts.length ? parts.join("、") : "照預設";
}

/** 全部清除：高度危險動作，要打字輸入 ok。 */
async function resetAll(): Promise<void> {
  if (!(await confirmDanger("清除全部權限設定", "所有頁面與元素的權限設定都會清掉，全部恢復成預設（只有原本內建的身分能用）。這個動作無法復原。", "全部清除"))) return;
  try {
    await savePatch({ reset: true });
    flashText("已全部恢復預設");
  } catch (e) {
    flashText(e instanceof Error ? e.message : "清除失敗，請再試一次");
  }
}

export default function AdminPerms() {
  const { member } = useSession();
  const ok = isSuperAdmin(member);
  const s = usePermState();
  const [who, setWho] = useState<string>(PERM_ROLES[0].key);
  useEffect(() => {
    if (ok) void loadRules();
  }, [ok]);
  if (!ok) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  const { rules, statsRoles } = s;
  const hides = Object.entries(rules.hide)
    .map(([id, h]) => ({ id, h, m: HIDE_ID.exec(id) }))
    .filter((x) => x.m && permPageOf(x.m[1]!));
  const any = Object.keys(rules.pages).length > 0 || hides.length > 0;
  // 依身分檢視：這個身分現在進得了哪些頁（預設＋已設定）。
  const seen = PERM_PAGES.filter((p) => p.kind !== "locked")
    .map((p): { p: PermPage; lv: PermLevel | "base" | null } => ({ p, lv: rules.pages[p.route]?.[who] ?? (permBaseOf(p, statsRoles).includes(who) ? "base" : null) }))
    .filter((x) => x.lv && x.lv !== "none");
  return (
    <Screen header={false}>
      <NoticeBox text="怎麼設定：打開任何一個設定功能頁，按右上角的「編輯」，畫面上會出現橘色鑰匙標記；點標記（或任何按鈕）就能設定誰看得到，上方的「這一頁誰可以用」可以把整頁開放、設成只能看或關閉。超級管理員永遠全部可用。" />
      {s.error ? <ErrorView message={s.error} onRetry={() => void loadRules()} /> : null}
      {s.loading && !any ? <LoadingView /> : null}
      <Section fold title="每一頁開放給誰">
        {SETTINGS_GROUPS.filter((g) => g.items.some((i) => !i.url)).map((g) => (
          <Card key={g.key} style={{ paddingVertical: 0 }}>
            <AppText variant="callout" tone="muted" style={{ fontWeight: "700", paddingTop: 12 }}>
              {g.title}
            </AppText>
            {g.items.map((i) => {
              const page = permPageOf(i.route);
              if (!page) return null;
              return <ListRow key={i.route} icon={page.kind === "locked" ? "lock-closed-outline" : i.icon} title={i.title} subtitle={pageSummary(rules, page)} onPress={() => openSheet({ type: "page", route: page.route })} />;
            })}
          </Card>
        ))}
        <AppText variant="callout" tone="muted">
          點任何一列可以直接設定那一頁誰可以用；要設定頁面裡面的元素，請打開那一頁按右上角「編輯」。
        </AppText>
      </Section>
      <Section fold title={`被隱藏的元素（${hides.length}）`}>
        {!hides.length ? <AppText variant="callout" tone="muted">目前沒有任何元素被隱藏。</AppText> : null}
        {hides.length ? (
          <Card style={{ paddingVertical: 0 }}>
            {hides.map(({ id, h, m }) => {
              const page = permPageOf(m![1]!)!;
              const kind = m![2] as PermKind;
              return (
                <ListRow
                  key={id}
                  icon="eye-off-outline"
                  title={`${page.title}｜${PERM_KINDS[kind] ?? "元素"}「${h.label}」`}
                  subtitle={`看不到的身分：${h.who.map((w) => whoName(rules, w)).join("、")}`}
                  titleLines={2}
                  onPress={() => openSheet({ type: "point", route: m![1]!, point: { id: `${m![2]}:${m![3]}`, kind, label: h.label } })}
                />
              );
            })}
          </Card>
        ) : null}
        {hides.length ? (
          <AppText variant="callout" tone="muted">
            點任何一列可以修改或恢復。頁面改版後如果某個元素改了名字，舊設定會留在這裡，可以點進去按「全部恢復看得到」清掉。
          </AppText>
        ) : null}
      </Section>
      <Section fold title="依身分檢視">
        <Chips title="身分" label="身分" options={PERM_ROLES.map((r) => ({ key: r.key as string, label: r.label }))} value={who} onChange={setWho} />
        {!seen.length ? <AppText variant="callout" tone="muted">這個身分目前沒有任何設定功能頁可以用。</AppText> : null}
        {seen.length ? (
          <Card style={{ paddingVertical: 0 }}>
            {seen.map(({ p, lv }) => {
              const n = hides.filter((x) => permPageOf(x.m![1]!)?.route === p.route && x.h.who.includes(who)).length;
              return <ListRow key={p.route} icon="document-outline" title={p.title} subtitle={`${lv === "base" ? "預設就可以用" : LV[lv!]}${n ? `・有 ${n} 個元素看不到` : ""}`} onPress={() => router.push(`/${p.route.replace(/\/index$/, "")}` as never)} />;
            })}
          </Card>
        ) : null}
        <AppText variant="callout" tone="muted">
          只列「靠這個身分」能進的頁面；個別指定的會員另外算。報名審核這類頁面，看得到的資料範圍仍然跟著身分走。
        </AppText>
      </Section>
      {any ? <Button variant="danger" icon="trash-outline" label="清除全部權限設定" onPress={() => void resetAll()} fullWidth /> : null}
    </Screen>
  );
}
