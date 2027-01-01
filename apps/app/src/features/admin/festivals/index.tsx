/** 節日佈景：哪一天到哪一天，全網自動換成哪一款佈景。日子到了自己換上去、過完自己換回來；會員自己切回去的照他的。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { festNow } from "@kit/skin/fest.ts";
import { festivalStore } from "@kit/session/session.ts";
import { Button, Dropdown, Field, Fold, FormBlock, Icon, Pill, SegmentTabs, Switch, Text } from "@kit/ui";
import { useTheme } from "@kit/theme";
import { isTry, runNow, SKIN_LIST, type SkinId, skinName } from "@shared/festival.ts";
import { FESTIVAL_MAX, FESTIVAL_TITLE, type Festival, type FestivalSettings, type How, type When } from "@shared/festival-set.ts";
import { nextSpan, runsOf } from "@shared/festival-when.ts";
import { twDay } from "@shared/time.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { HOWS, repeatText, spanText, startWhen } from "./say.ts";
import { TryOn } from "./try-on.tsx";
import { WhenFields } from "./when-fields.tsx";

const HOLIDAYS = SKIN_LIST.filter((x) => x.kind === "holiday").map((x) => ({ key: x.id as SkinId, label: x.name }));

export default function FestivalsPage() {
  const why = (v: FestivalSettings) => (v.list.some((x) => !x.title.trim()) ? "每一檔都要有名字" : undefined);
  return (
    <SettingPage<FestivalSettings> code="festivals" why={why}>
      {(v, set, live) => <Page v={v} live={live} set={set} />}
    </SettingPage>
  );
}
type P = { v: FestivalSettings; live: FestivalSettings; set: (patch: Partial<FestivalSettings>) => void };

function Page({ v, live, set }: P) {
  const { sp } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  // 一發布，自己這支手機馬上照新的日子換，不用重新打開；正在試用別款就先不動。
  const key = JSON.stringify(live.list);
  useEffect(() => {
    if (!isTry(festNow.get())) festivalStore.set(runsOf(JSON.parse(key) as Festival[], Date.now()));
  }, [key]);
  const change = (id: string, patch: Partial<Festival>) => set({ list: v.list.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const add = () => {
    const id = `f${Date.now().toString(36)}`;
    set({ list: [...v.list, { id, title: "新的節日", skin: HOLIDAYS[0]!.key, on: true, when: startWhen("solar") }] });
    setOpen(id);
  };
  return (
    <Cols
      left={
        <View style={{ gap: sp(14) }}>
          <TryOn />
          {v.list.map((x) => (
            <One key={x.id} x={x} open={open === x.id} onOpen={(on) => setOpen(on ? x.id : null)} set={(patch) => change(x.id, patch)} remove={() => set({ list: v.list.filter((y) => y.id !== x.id) })} />
          ))}
          <Button fullWidth variant="secondary" icon="add" label="加一個節日" disabled={v.list.length >= FESTIVAL_MAX} onPress={add} />
        </View>
      }
      right={<Now list={v.list} />}
    />
  );
}
function One({ x, open, onOpen, set, remove }: { x: Festival; open: boolean; onOpen: (on: boolean) => void; set: (patch: Partial<Festival>) => void; remove: () => void }) {
  const { sp } = useTheme();
  const next = nextSpan(x.when, Date.now());
  return (
    <FormBlock>
      <Fold title={x.title.trim() || "還沒有名字"} sub={`${skinName(x.skin)}・${repeatText(x.when)}`} open={open} onOpen={onOpen} right={<Switch label={`開啟「${x.title}」`} value={x.on} onChange={(on) => set({ on })} />}>
        <View style={{ gap: sp(14), paddingTop: sp(4) }}>
          <Field label="節日名稱" value={x.title} max={FESTIVAL_TITLE} onChange={(title) => set({ title })} />
          <Dropdown label="換成哪一款佈景" value={x.skin} options={HOLIDAYS} onChange={(skin) => set({ skin })} />
          <View style={{ gap: sp(6) }}>
            <Text variant="callout" bold>
              什麼時候
            </Text>
            <SegmentTabs<How> perRow={2} options={HOWS} value={x.when.how} onChange={(how) => how !== x.when.how && set({ when: startWhen(how) })} />
          </View>
          <WhenFields when={x.when} set={(when: When) => set({ when })} />
          <Button variant="secondary" icon="trash-outline" label="拿掉這個節日" onPress={remove} />
        </View>
      </Fold>
      <Text variant="callout" tone={x.on ? "success" : "muted"}>
        {!x.on ? "沒有開啟，不會換" : next ? `${next[0] <= twDay() ? "正在用" : "下一次"}：${spanText(next)}` : "日子已經過了，不會再換"}
      </Text>
    </FormBlock>
  );
}
/** 今天是什麼樣子、接下來輪到誰。 */
function Now({ list }: { list: Festival[] }) {
  const { c, sp, sz } = useTheme();
  const now = Date.now();
  const runs = runsOf(list, now, 400);
  const run = runNow(runs, now);
  const later = runs.filter((r) => r !== run && r.from > now).slice(0, 6);
  return (
    <>
      <FormBlock title="現在">
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Icon name={run ? "gift" : "leaf-outline"} size={26} color={c.accentText} />
          <Text variant="headline" style={{ flex: 1 }}>
            {run ? `${run.title}・${skinName(run.skin)}` : skinName("classic")}
          </Text>
          {run ? <Pill tone="success" label="節日中" /> : null}
        </View>
        {later.length ? (
          <View style={{ gap: sp(4) }}>
            <Text bold>接下來</Text>
            {later.map((r) => (
              <View key={r.key} style={{ flexDirection: "row", gap: sp(8), minHeight: sz(32), alignItems: "center" }}>
                <Text style={{ flex: 1 }}>{r.title}</Text>
                <Text tone="muted">{spanText([day(r.from), day(r.to - 1)])}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </FormBlock>
      <FormBlock title="怎麼換">
        <Text variant="callout" tone="muted">
          開始那天的半夜十二點，全網每一個人自動換上；結束那天過完，自動換回原本的。
        </Text>
        <Text variant="callout" tone="muted">
          會員可以在「我的 › 設定」自己換回經典校園，只算這一次，下一個節日還是會換。
        </Text>
        <Text variant="callout" tone="muted">
          兩個節日的日子重疊時，比較晚開始的先。這一款佈景的音樂在「背景音樂」調整。
        </Text>
      </FormBlock>
    </>
  );
}
const day = (ms: number): string => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
