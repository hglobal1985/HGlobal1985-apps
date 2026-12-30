/** 系列裡的卡：照會員看到的順序；拖一下就變成「自己排」，放開就生效。整個系列要搬到哪一區也在這裡。 */
import { View } from "react-native";
import { api, mutate, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Check, flashFail, FormBlock, Pill, Press, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CourseHead } from "@shared/gate.ts";
import type { SeriesCard, SeriesEdit } from "@shared/studio-api.ts";
import { dayText } from "@shared/time.ts";
import { HEAD_ASK, UNSORTED } from "@shared/where.ts";
import { WhoMade } from "../../studio/who-made.tsx";

const fresh = (path: string) => refresh(path, "/studio/series", "/find", "/series");
const STATE: Partial<Record<SeriesCard["status"], string>> = { draft: "下架", archived: "封存" };
export function Cards({ data, path }: { data: SeriesEdit; path: string }) {
  const list = data.courses;
  const act = async (now: SeriesEdit, run: () => Promise<{ undo: UndoInfo }>) => {
    try {
      const { undo } = await mutate<SeriesEdit, { undo: UndoInfo }>(path, () => now, run);
      undoBar(undo, () => fresh(path));
    } catch (e) {
      flashFail(e);
    }
    void fresh(path);
  };
  const order = (next: SeriesCard[]) => void act({ ...data, courses: next }, () => api("PUT", `${path}/order`, { ids: next.map((x) => x.id) }));
  const zone = (head: CourseHead) => void act({ ...data, head }, () => api("POST", "/studio/zone", { head, ids: list.slice(0, 1).map((x) => x.id) }));
  const can = data.doc.name !== UNSORTED;
  const rest = list.filter((x) => !x.inherit).map((x) => x.id);
  /** 一次最多 40 張，多的分批送。 */
  const inherit = async (ids: string[], on: boolean) => {
    const parts = Array.from({ length: Math.ceil(ids.length / 40) }, (_, i) => ids.slice(i * 40, i * 40 + 40));
    const now = { ...data, courses: list.map((x) => (ids.includes(x.id) ? { ...x, inherit: on } : x)) };
    try {
      for (const part of parts) {
        const { undo } = await mutate<SeriesEdit, { undo: UndoInfo | null }>(path, () => now, () => api("POST", `${path}/inherit`, { ids: part, on }));
        if (undo) undoBar(undo, () => fresh(path));
      }
    } catch (e) {
      flashFail(e);
    }
    void fresh(path);
  };
  if (!list.length)
    return (
      <FormBlock title="裡面的卡">
        <Text tone="muted">還沒有卡。新增課程時選這個系列，就會放進來。</Text>
      </FormBlock>
    );
  return (
    <FormBlock title={`裡面的卡（${list.length}）`} hint="按住左邊的點可以拖，放開就生效，順序會變成「自己排」。按名稱可以編輯那一張。">
      {can && rest.length ? <Button size="small" variant="secondary" icon="ph-check-square-bold" label={`底下 ${list.length} 張全部繼承系列的設定`} onPress={() => void inherit(rest, true)} /> : null}
      <SortList items={list} keyOf={(x) => x.id} label={(x) => x.title} onChange={order} render={(x) => <Row x={x} onInherit={can ? (on) => void inherit([x.id], on) : undefined} />} />
      <Text variant="callout" bold>
        {HEAD_ASK}
      </Text>
      <WhoMade value={data.head} onChange={(h) => (h === data.head ? undefined : zone(h))} />
    </FormBlock>
  );
}
function Row({ x, onInherit }: { x: SeriesCard; onInherit: ((on: boolean) => void) | undefined }) {
  const { sp, sz } = useTheme();
  const marks = [STATE[x.status], x.hidden ? "系列頁不顯示" : undefined].filter((t): t is string => !!t);
  return (
    <View style={{ paddingVertical: sp(2) }}>
    <Press squeeze="row" label={`編輯「${x.title}」`} onPress={() => go(`/studio/${x.id}`)} style={{ minHeight: sz(48), justifyContent: "center", paddingVertical: sp(6), gap: 2 }}>
      <Text bold lines={2}>
        {x.title}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: sp(6) }}>
        <Text variant="caption" tone="muted">
          {[dayText(x.starts), x.row !== x.title ? `清單上寫「${x.row}」` : "", x.enrolled ? `${x.enrolled} 人報名` : ""].filter(Boolean).join("・") || "沒有日期"}
        </Text>
        {marks.map((t) => (
          <Pill key={t} label={t} tone="muted" />
        ))}
      </View>
    </Press>
    {onInherit ? <Check label="繼承系列卡的設定" value={x.inherit} onChange={onInherit} /> : null}
    </View>
  );
}
