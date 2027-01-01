/** 編輯畫面的「列表、縮圖、附件」，和課程頁同一組分頁（杜杜龍 2027-01-01）：只放在附件的教材，列表和縮圖不會出現。 */
import { memo } from "react";
import { View } from "react-native";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { Icon, Img, Press, SegmentTabs, Text } from "@kit/ui";
import { useDesk, useDoc } from "./desk.ts";
import { useLessonPic } from "./frame-pics.ts";
import { isFull, type Look, LOOKS, shownIn, shownTitle } from "./order.ts";
import { lessonIcon } from "./pics.ts";
import { RowMenu, tapLesson } from "./rows.tsx";

export function LookTabs() {
  const desk = useDesk();
  const { sp } = useTheme();
  const look = desk.look.use();
  const files = useDoc((d) => Object.keys(d.lessons).filter(shownIn(d, "files")).length);
  const pick = (to: Look) => {
    desk.look.set(to);
    // 換分頁以後，看不到的那幾筆不可以還選著。
    if (desk.picked.get()) desk.picked.set(new Set());
  };
  return (
    <View style={{ paddingHorizontal: sp(12), paddingTop: sp(8) }}>
      <SegmentTabs<Look> value={look} onChange={pick} options={(Object.keys(LOOKS) as Look[]).map((key) => ({ key, label: LOOKS[key], count: key === "files" ? files || undefined : undefined }))} />
    </View>
  );
}
/** 一個區塊的縮圖：手機兩欄、寬的三欄。順序在「⋯」裡調，或到「列表」用拖的。 */
export function Grid({ ids }: { ids: readonly string[] }) {
  const { width } = useLayout();
  const cols = width >= 620 ? 3 : 2;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {ids.map((id) => (
        <View key={id} style={{ width: `${100 / cols}%`, padding: 4 }}>
          <Cell id={id} />
        </View>
      ))}
    </View>
  );
}
const Cell = memo(function Cell({ id }: { id: string }) {
  const desk = useDesk();
  const l = useDoc((d) => d.lessons[id]);
  const title = useDoc((d) => (d.lessons[id] ? shownTitle(d, d.lessons[id]) : ""));
  const full = useDoc((d) => isFull(d, id));
  return l ? <Inside key={id} desk={desk} l={l} title={title} full={full} /> : null;
});
function Inside({ desk, l, title, full }: { desk: ReturnType<typeof useDesk>; l: NonNullable<ReturnType<typeof useDesk>["doc"]["lessons"][string]>; title: string; full: boolean }) {
  const { c, sp, tint } = useTheme();
  const m = desk.media.use((x) => (l.media ? x[l.media] : undefined));
  const now = desk.open.use((o) => o?.on === "lesson" && o.id === l.id);
  const bad = desk.problems.use((list) => list.some((p) => p.path.startsWith(`l:${l.id}.`)));
  const picked = desk.picked.use((p) => (p ? p.has(l.id) : null));
  const { pic } = useLessonPic(l, m);
  const [icon, color] = lessonIcon(l, m);
  const ring = bad ? c.danger : now || picked ? c.accent : null;
  const name = title || (l.isSummary ? "總結" : "還沒有標題");
  return (
    <View style={{ borderRadius: 18, backgroundColor: c.surface, overflow: "hidden", boxShadow: ring ? `0px 0px 0px 2.5px ${ring}` : shadow.card }}>
      <Press label={name} role={picked === null ? "button" : "checkbox"} aria-checked={picked ?? undefined} onPress={() => tapLesson(desk, l.id)}>
        <Img src={pic} w={300} ratio={16 / 9} fallback={<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={38} color={tint(color)} /></View>}>
          {picked === null ? null : (
            <View style={{ position: "absolute", top: 6, left: 6, borderRadius: 15, backgroundColor: c.surface }}>
              <Icon name={picked ? "ph-check-circle-fill" : "ph-circle"} size={28} color={picked ? c.accent : c.textMuted} />
            </View>
          )}
        </Img>
      </Press>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: sp(10), minHeight: 58 }}>
        <Press squeeze="row" label={`打開「${name}」的設定`} onPress={() => tapLesson(desk, l.id)} style={{ flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center" }}>
          <Text bold variant="callout" lines={2} tone={title || l.isSummary ? "default" : "danger"}>
            {name}
          </Text>
        </Press>
        {picked === null ? <RowMenu l={l} title={title} full={full} /> : null}
      </View>
    </View>
  );
}
