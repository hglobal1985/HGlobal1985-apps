/** 職務：誰是哪個中心的審核員、會長、總編輯…，和「誰能做什麼」的總表。按了馬上生效。會長、總編輯只看得到、只管得到自己中心。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, Chips, EmptyState, ErrorView, FormBlock, List, SegmentTabs, Select, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import type { ProfileRole, RoleHolder } from "@shared/id-api.ts";
import { grantable, isSuper, ROLE_LABEL, type RoleCode } from "@shared/member.ts";
import { canPage, PAGES, ROOMS } from "@shared/pages/index.ts";
import { AdminScreen } from "../../screen.tsx";
import { act, idGet } from "../data.ts";
import { FindMember } from "../find.tsx";
import { MemberLine } from "../member-line.tsx";
import { RoleSheet } from "./role-sheet.tsx";
import { isHqRole, ROLE_LIST, ROLE_SAY } from "./roles.ts";

type Tab = "who" | "what";
type Open = { id: string; name: string; roles: ProfileRole[] };
export default function Roles() {
  const { sp } = useTheme();
  const [tab, setTab] = useStay<Tab>("tab", "who");
  const [role, setRole] = useStay<RoleCode | "" | "missing">("role", "");
  const [find, setFind] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const { data, fail, loading, reload } = useApi<{ list: RoleHolder[]; missing: number; chiefMax: number }>(idGet("roles/list", {}));
  const viewer = useViewer();
  const lacks = (p: RoleHolder): boolean => p.roles.some((r) => !r.unit && !isHqRole(r.role));
  const list = (data?.list ?? []).filter((p) => !role || (role === "missing" ? lacks(p) : p.roles.some((r) => r.role === role)));
  // 面板開著時改了職務：照最新的那一份
  const now = open && { ...open, roles: data?.list.find((p) => p.id === open.id)?.roles ?? [] };
  const count = (r: RoleCode): number => data?.list.filter((p) => p.roles.some((x) => x.role === r)).length ?? 0;
  return (
    <AdminScreen code="roles" count={data?.list.length || undefined} onRefresh={reload}>
      <SegmentTabs<Tab> options={[{ key: "who", label: "誰有職務" }, { key: "what", label: "誰能做什麼" }]} value={tab} onChange={setTab} />
      {tab === "what" ? (
        <What />
      ) : loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <View style={{ gap: sp(12) }}>
          <Button fullWidth icon="add" label="給一位會員職務" onPress={() => setFind(true)} />
          {isSuper(viewer) && data.chiefMax ? (
            <Select label="每個中心最多幾位總編輯" value={String(data.chiefMax)} options={[1, 2, 3, 4, 5, 10].map((n) => ({ key: String(n), label: `${n} 位` }))} onChange={(n) => void act("settings/save", { key: "chief_max", value: Number(n) }, "改好了").then(() => reload())} />
          ) : null}
          {data.missing ? (
            <Card>
              <Text tone="warning" bold>
                有 {data.missing} 個職務沒寫是哪一個中心，那幾位現在管不到任何中心。點他的名字補上。
              </Text>
            </Card>
          ) : null}
          <Chips
            scroll value={role} onChange={(r) => setRole(r)}
            options={[{ key: "" as const, label: "全部" }, ...(data.missing ? [{ key: "missing" as const, label: "沒寫中心", count: data.missing }] : []), ...ROLE_LIST.filter(count).map((r) => ({ key: r, label: ROLE_LABEL[r], count: count(r) }))]}
          />
          <List
            items={list} keyOf={(p) => p.id} rowHeight={76}
            empty={<EmptyState icon="ribbon-outline" title="沒有人" compact />}
            render={(p) => (
              <MemberLine
                m={p} sub={p.roles.map((r) => [r.label, r.unitName ?? (isHqRole(r.role) ? "" : "沒寫中心")].filter(Boolean).join("・")).join("、")} note={p.off ? "帳號停用中" : undefined}
                onPress={() => setOpen({ id: p.id, name: p.name, roles: p.roles })}
              />
            )}
          />
        </View>
      )}
      {find ? (
        <BottomSheet title="給誰職務" tall onClose={() => setFind(false)}>
          <Pick units={grantable(viewer).units ?? undefined} onPick={(p) => setOpen({ ...p, roles: data?.list.find((x) => x.id === p.id)?.roles ?? [] })} />
        </BottomSheet>
      ) : now ? (
        <RoleSheet who={now} roles={now.roles} onClose={() => setOpen(null)} />
      ) : null}
    </AdminScreen>
  );
}
function Pick({ units, onPick }: { units?: string[]; onPick: (p: { id: string; name: string }) => void }) {
  const close = useSheetDismiss();
  return <FindMember autoFocus units={units} onPick={(p) => close(() => onPick({ id: p.id, name: p.name }))} />;
}
/** 選一種職務，看他在管理中心打得開哪幾頁。照網站真正在用的那一份列出來，不會和實際不一樣。 */
function What() {
  const { sp } = useTheme();
  const [role, setRole] = useStay<RoleCode>("what", "reviewer");
  const who = { roles: [{ role, unit: "x" }] };
  return (
    <View style={{ gap: sp(12) }}>
      <Chips<RoleCode> options={ROLE_LIST.map((r) => ({ key: r, label: ROLE_LABEL[r] }))} value={role} onChange={setRole} />
      <Card>
        <Text>{ROLE_SAY[role]}。</Text>
        {isHqRole(role) ? null : <Text tone="muted">只管得到指派給他的那個中心，換中心要重新指派。</Text>}
      </Card>
      {ROOMS.map((room) => {
        const pages = PAGES.filter((p) => p.room === room.key && canPage(who, p.code));
        return pages.length ? (
          <FormBlock key={room.key} title={room.label}>
            {pages.map((p) => (
              <View key={p.code} style={{ gap: 1 }}>
                <Text bold>{p.title}</Text>
                {p.hint ? (
                  <Text variant="callout" tone="muted">
                    {p.hint}
                  </Text>
                ) : null}
              </View>
            ))}
          </FormBlock>
        ) : null;
      })}
      {PAGES.some((p) => canPage(who, p.code)) ? null : <EmptyState icon="lock-closed" title="沒有管理中心的頁" body="他的工作都在前台。" compact />}
    </View>
  );
}
