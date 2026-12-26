/** 操作紀錄：誰在什麼時候改了什麼。可以挑分類、挑人、找字；越往下越舊，捲到底自己接著載。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, Chips, EmptyState, ErrorView, Field, Icon, List, ListRow, Press, SegmentTabs, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import type { PersonRow } from "@shared/admin.ts";
import { LOG_GROUPS, type LogGroup, type LogRow } from "@shared/log.ts";
import { dateLine, twDay, twStamp } from "@shared/time.ts";
import { PersonPick } from "../parts/person-pick.tsx";
import { AdminScreen } from "../screen.tsx";

const LOG = "/admin/log";
type By = "people" | "auto";
/** 清單裡的一列：日期標題，或一筆紀錄。 */
type Line = { key: string; day?: string; row?: LogRow };

export default function Log() {
  const { sp } = useTheme();
  const [by, setBy] = useState<By>("people");
  const [group, setGroup] = useState<LogGroup | "">("");
  const [who, setWho] = useState<PersonRow | null>(null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const { items, fail, loading, more, loadingMore, reload } = useMore<LogRow>(withQuery(LOG, { by, group: group || undefined, who: by === "people" ? who?.id : undefined, q: q || undefined }), { fresh: 0 });
  const lines = byDay(items);
  return (
    <AdminScreen code="log" width="read" onRefresh={reload}>
      <SegmentTabs options={[{ key: "people", label: "有人改的" }, { key: "auto", label: "系統自動做的" }]} value={by} onChange={setBy} />
      <Chips scroll options={[{ key: "", label: "全部" }, ...LOG_GROUPS]} value={group} onChange={setGroup} />
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Field kind="search" label="找字" value={text} onChange={setText} placeholder="課名、名字、改了什麼" clearable />
        </View>
        {by === "people" ? <Who who={who} open={() => setPick(true)} clear={() => setWho(null)} /> : null}
      </View>
      {fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <List
          items={lines}
          keyOf={(x) => x.key}
          rowHeight={84}
          render={(x) => (x.row ? <Row r={x.row} /> : <Day day={x.day!} />)}
          more={more}
          footer={loadingMore ? <SkeletonRows /> : null}
          empty={<EmptyState icon="ph-clock-counter-clockwise-bold" title="沒有紀錄" body={q || group || who ? "換個條件試試。" : "有人改了東西，這裡就看得到。"} />}
        />
      )}
      <ListRow dense icon="ph-users-fill" title="會員資料是誰改的" subtitle="中心、獎銜、職務、夫妻、停用，在「會員資料的紀錄」" href="/admin/changes" />
      {pick ? <WhoSheet onPick={setWho} onClose={() => setPick(false)} /> : null}
    </AdminScreen>
  );
}
function byDay(items: readonly LogRow[]): Line[] {
  const out: Line[] = [];
  let last = "";
  for (const r of items) {
    const day = twDay(Date.parse(r.at));
    if (day !== last) out.push({ key: `d${day}`, day });
    last = day;
    out.push({ key: String(r.id), row: r });
  }
  return out;
}
function Day({ day }: { day: string }) {
  const { sp } = useTheme();
  const name = day === twDay() ? "今天" : day === twDay(Date.now() - 86_400_000) ? "昨天" : dateLine(Date.parse(`${day}T04:00:00Z`));
  return (
    <View style={{ paddingTop: sp(14), paddingBottom: sp(2) }}>
      <Text variant="headline">{name}</Text>
    </View>
  );
}
function Row({ r }: { r: LogRow }) {
  const { c, sz, sp } = useTheme();
  const inner = (
    <>
      {r.by ? (
        <Avatar name={r.by.name} src={r.by.avatar} size={40} />
      ) : (
        <View style={{ width: sz(40), height: sz(40), borderRadius: 999, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
          <Icon name="ph-gear-fill" size={22} color={c.textMuted} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", gap: sp(8), alignItems: "baseline" }}>
          <Text variant="callout" tone="muted" lines={1} style={{ flex: 1 }}>
            {r.by ? `${r.by.name}・${r.say}` : r.say}
          </Text>
          <Text variant="caption" tone="muted">
            {twStamp(r.at).slice(11)}
          </Text>
        </View>
        {r.target ? (
          <Text bold lines={2}>
            {r.target}
          </Text>
        ) : null}
        {r.detail ? (
          <Text variant={r.target ? "callout" : "body"} lines={4}>
            {r.detail}
          </Text>
        ) : null}
      </View>
    </>
  );
  const style = { flexDirection: "row", alignItems: "flex-start", gap: sp(12), paddingVertical: sp(12), borderBottomWidth: 1, borderBottomColor: c.border } as const;
  return r.href ? (
    <Press squeeze="row" label={`${r.say} ${r.target}`} onPress={() => go(r.href)} style={style}>
      {inner}
    </Press>
  ) : (
    <View style={style}>{inner}</View>
  );
}
/** 只看某一位：還沒選是「找人」，選了就寫名字，再按一次拿掉。 */
function Who({ who, open, clear }: { who: PersonRow | null; open: () => void; clear: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press label={who ? `只看${who.name}，按一下看全部的人` : "只看某一位"} onPress={who ? clear : open} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(50), paddingHorizontal: sp(14), borderRadius: 14, borderWidth: 1, borderColor: who ? c.accent : c.border, backgroundColor: who ? c.accentSoft : c.surface }}>
      <Icon name={who ? "close" : "person-outline"} size={20} color={c.accentText} />
      <Text variant="callout" bold lines={1} style={{ maxWidth: sz(110) }}>
        {who?.name ?? "找人"}
      </Text>
    </Press>
  );
}
function WhoSheet({ onPick, onClose }: { onPick: (p: PersonRow) => void; onClose: () => void }) {
  return (
    <BottomSheet tall title="只看某一位做的" onClose={onClose}>
      <WhoList onPick={onPick} />
    </BottomSheet>
  );
}
function WhoList({ onPick }: { onPick: (p: PersonRow) => void }) {
  const close = useSheetDismiss();
  return (
    <PersonPick
      autoFocus
      onPick={(p) => {
        onPick(p);
        close();
      }}
    />
  );
}
