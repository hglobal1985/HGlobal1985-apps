/** 學習成就與徽章：三組篩選、一枚一列，右邊三顆星直接點；按一列打開分四步的面板。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, EmptyState, ErrorView, flashText, Fold, Icon, lazyPart, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { BADGE_GROUPS, badgeKind, badgeLine, type AdminBadge, type BadgeGroup } from "@shared/walk/badge.ts";
import { BadgeMark } from "@/features/achieve/badge-mark";
import { byLevel } from "@/features/achieve/badges";
import { AdminScreen } from "../screen.tsx";
import { LEVEL, REACH, reachOf, type Reach } from "./verbs.ts";

const EditBadge = lazyPart(() => import("./edit-badge"));
const PATH = "/admin/badges";
type Data = { items: AdminBadge[]; people: number };
type Pick3 = { group: BadgeGroup | "all"; level: "all" | "1" | "2" | "3"; reach: Reach | "all" };
const again = () => refresh(PATH, "/badges");

export default function Badges() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<Data>(PATH, { fresh: 0 });
  const [by, setBy] = useStay<Pick3>("badges.by", { group: "all", level: "all", reach: "all" });
  const [open, setOpen] = useState<AdminBadge | "add" | null>(null);
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => data?.items ?? [], [data]);
  const groups = useMemo(() => {
    const hit = items.filter((b) => (by.level === "all" || String(b.level) === by.level) && (by.reach === "all" || reachOf(b.got, data!.people) === by.reach));
    return BADGE_GROUPS.map((g) => ({ ...g, all: items.filter((b) => badgeKind(b.kind)?.group === g.key).length, list: byLevel(hit.filter((b) => badgeKind(b.kind)?.group === g.key)) }));
  }, [items, data, by.level, by.reach]);
  const shown = groups.filter((g) => g.list.length && (by.group === "all" || by.group === g.key));
  const draw = async () => {
    setBusy(true);
    try {
      const r = await api<{ added: number; undo: UndoInfo | null }>("POST", `${PATH}/draw`, {});
      await again();
      if (r.undo) undoBar(r.undo, again);
      else flashText("每一段都已經有了，沒有新增");
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const star = (b: AdminBadge, level: 1 | 2 | 3) => {
    if (b.level !== level) void mutate<Data>(PATH, (old) => ({ ...old, items: old.items.map((x) => (x.id === b.id ? { ...x, level } : x)) }), () => api("PUT", `${PATH}/${b.id}`, { level })).catch((e) => flashText(errorText(e), "bad"));
  };
  const on = items.filter((b) => b.active).length;
  return (
    <AdminScreen code="badges" sub={data ? `一共 ${items.length} 枚・開著 ${on} 枚・拿到 ${items.reduce((n, b) => n + b.got, 0)} 次` : undefined} width="read" onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: sp(10) }}>
            <View style={{ flex: 1 }}>
              <Button fullWidth icon="add" label="新增徽章" onPress={() => setOpen("add")} />
            </View>
            <View style={{ flex: 1 }}>
              <Button fullWidth variant="secondary" icon="ph-shuffle" loading={busy} label="抽選影片徽章" onPress={() => void draw()} />
            </View>
          </View>
          <Text variant="caption" tone="muted">
            抽選：從安麗官方資源、品牌館的每一段隨機挑一兩支影片，看完就拿到。可以重複按，只補還沒有的，不會動到現在的。
          </Text>
          <Chips scroll label="種類" value={by.group} onChange={(group) => setBy({ ...by, group })} options={[{ key: "all", label: "全部", count: items.length }, ...groups.filter((g) => g.all).map((g) => ({ key: g.key, label: g.label, count: g.all }))]} />
          <Chips scroll label="難易度" value={by.level} onChange={(level) => setBy({ ...by, level })} options={[{ key: "all", label: "全部" }, ...([1, 2, 3] as const).map((n) => ({ key: String(n) as "1" | "2" | "3", label: LEVEL[n], count: items.filter((b) => b.level === n).length }))]} />
          <Chips scroll label="多少會員拿到" value={by.reach} onChange={(reach) => setBy({ ...by, reach })} options={[{ key: "all", label: "全部" }, ...(Object.keys(REACH) as Reach[]).map((key) => ({ key, label: REACH[key], count: items.filter((b) => reachOf(b.got, data.people) === key).length }))]} />
          {shown.length ? (
            <Card gap={0}>
              {shown.map((g) => (
                <Fold key={`${g.key}${by.group}`} title={g.label} sub={g.about} count={g.list.length} defaultOpen={shown.length === 1}>
                  <View>
                    {g.list.map((b) => (
                      <Row key={b.id} b={b} people={data.people} onOpen={() => setOpen(b)} onStar={(n) => star(b, n)} />
                    ))}
                  </View>
                </Fold>
              ))}
            </Card>
          ) : (
            <EmptyState compact icon="ribbon" title="沒有符合的徽章" body="換一個篩選看看。" />
          )}
        </>
      )}
      {open ? <EditBadge badge={open === "add" ? null : open} onClose={() => setOpen(null)} onDone={(undo) => (undoBar(undo, again), void again())} /> : null}
    </AdminScreen>
  );
}
function Row({ b, people, onOpen, onStar }: { b: AdminBadge; people: number; onOpen: () => void; onStar: (n: 1 | 2 | 3) => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(60), borderTopWidth: 1, borderTopColor: c.border }}>
      <Press squeeze="row" label={`修改「${b.title}」`} onPress={onOpen} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(7), opacity: b.active ? 1 : 0.5 }}>
        <BadgeMark icon={b.icon} level={b.level} got={b.active} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2}>
            {b.active ? b.title : `${b.title}（停用）`}
          </Text>
          <Text variant="caption" tone="muted" lines={2}>
            {`${badgeLine(b, b.targetName)}・${b.got} 人${people ? `（${Math.round((b.got / people) * 100)}%）` : ""}`}
          </Text>
        </View>
      </Press>
      <Stars name={b.title} value={b.level} onChange={onStar} />
    </View>
  );
}
export function Stars({ name, value, onChange, size = 20 }: { name: string; value: 1 | 2 | 3; onChange: (n: 1 | 2 | 3) => void; size?: number }) {
  const { c, sz } = useTheme();
  return (
    <View role="radiogroup" aria-label={`${name}的難易度`} style={{ flexDirection: "row" }}>
      {([1, 2, 3] as const).map((n) => (
        <Press key={n} role="radio" aria-checked={value === n} label={LEVEL[n]} onPress={() => onChange(n)} style={{ width: sz(size + 9), height: sz(44), alignItems: "center", justifyContent: "center" }}>
          <Icon name={n <= value ? "star" : "star-outline"} size={size} color={n <= value ? c.gold : c.border} />
        </Press>
      ))}
    </View>
  );
}
