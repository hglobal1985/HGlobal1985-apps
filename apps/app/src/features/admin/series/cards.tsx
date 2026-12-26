/** 系列裡的卡：照會員看到的順序；拖一下就變成「自己排」，放開就生效。整個系列要搬到哪一區也在這裡。 */
import { View } from "react-native";
import { api, errorText, mutate, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { flashText, FormBlock, Pill, Press, SegmentTabs, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CourseHead } from "@shared/gate.ts";
import type { SeriesCard, SeriesEdit } from "@shared/studio-api.ts";
import { dayText } from "@shared/time.ts";
import { HEADS } from "./part.ts";

const fresh = (path: string) => refresh(path, "/studio/series", "/find", "/series");
const STATE: Partial<Record<SeriesCard["status"], string>> = { draft: "下架", archived: "封存" };
export function Cards({ data, path }: { data: SeriesEdit; path: string }) {
  const list = data.courses;
  const act = async (now: SeriesEdit, run: () => Promise<{ undo: UndoInfo }>) => {
    try {
      const { undo } = await mutate<SeriesEdit, { undo: UndoInfo }>(path, () => now, run);
      undoBar(undo, () => fresh(path));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    void fresh(path);
  };
  const order = (next: SeriesCard[]) => void act({ ...data, courses: next }, () => api("PUT", `${path}/order`, { ids: next.map((x) => x.id) }));
  const zone = (head: CourseHead) => void act({ ...data, head }, () => api("POST", "/studio/zone", { head, ids: list.slice(0, 1).map((x) => x.id) }));
  if (!list.length)
    return (
      <FormBlock title="裡面的卡">
        <Text tone="muted">還沒有卡。新增課程時選這個系列，就會放進來。</Text>
      </FormBlock>
    );
  return (
    <FormBlock title={`裡面的卡（${list.length}）`} hint="按住左邊的點可以拖，放開就生效，順序會變成「自己排」。按名稱可以編輯那一張。">
      <SortList items={list} keyOf={(x) => x.id} label={(x) => x.title} onChange={order} render={(x) => <Row x={x} />} />
      <Text variant="callout" bold>
        放在找課頁的哪一區
      </Text>
      <SegmentTabs options={(Object.keys(HEADS) as CourseHead[]).map((key) => ({ key, label: HEADS[key] }))} value={data.head} onChange={(h) => h !== data.head && zone(h)} />
    </FormBlock>
  );
}
function Row({ x }: { x: SeriesCard }) {
  const { sp, sz } = useTheme();
  const marks = [STATE[x.status], x.hidden ? "系列頁不顯示" : undefined].filter((t): t is string => !!t);
  return (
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
  );
}
