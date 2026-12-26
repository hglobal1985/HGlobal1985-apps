/** 搜尋：試找一次、大家在找什麼、關聯詞、一鍵標籤，和每一個門檻。門檻改了先試，滿意再發布。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Fold, FormBlock, Pill, Press, Stepper, SwitchRow, Text } from "@kit/ui";
import { NEAR_KINDS, type NearKind, type SearchSetting } from "@shared/walk/search.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { Asked } from "./asked.tsx";
import { Groups } from "./groups.tsx";
import { Tags } from "./tags.tsx";
import { TryBox } from "./try-box.tsx";
import { allBest, BEST, GROUPS, isBest, isNum, type Knob, moved, NEAR_NOTE, rangeOf, saySame } from "./words.ts";

type Set = (patch: Partial<SearchSetting>) => void;

export default function SearchSettings() {
  return (
    <SettingPage<SearchSetting> code="search">
      {(v, set) => (
        <Cols
          left={
            <>
              <TryBox set={v} />
              <Asked />
              <Groups />
              <Tags tags={v.tags} onChange={(tags) => set({ tags })} />
            </>
          }
          right={
            <>
              <Kinds v={v} set={set} />
              {GROUPS.map((g) => {
                const n = g.list.filter((x) => moved(v, x)).length;
                return (
                  <FormBlock key={g.title} collapsible title={g.title} hint={[g.hint, n ? `${n} 項和建議值不一樣` : ""].filter(Boolean).join(" ")} icon={g.icon}>
                    {g.list.map((x) => (
                      <One key={x.k} x={x} v={v} set={set} />
                    ))}
                  </FormBlock>
                );
              })}
              <Button fullWidth variant="secondary" icon="refresh" label="門檻全部改回建議值" disabled={isBest(v)} onPress={() => set(allBest(v))} />
            </>
          }
        />
      )}
    </SettingPage>
  );
}
/** 一個開關或數字；和建議值不一樣時，旁邊可以按一下改回去。 */
function One({ x, v, set }: { x: Knob; v: SearchSetting; set: Set }) {
  const { sp } = useTheme();
  const off = moved(v, x);
  return (
    <View style={{ gap: sp(2) }}>
      {isNum(x) ? <Stepper label={x.label} hint={x.hint} value={v[x.k]} {...rangeOf(x.k)} step={x.step} unit={x.unit} onChange={(n) => set({ [x.k]: n })} /> : <SwitchRow label={x.label} sub={x.hint} value={v[x.k] as boolean} onChange={(on) => set({ [x.k]: on })} />}
      {off ? (
        <Press onPress={() => set({ [x.k]: BEST[x.k] })} label={`${x.label}：改回${saySame(x)}`} style={{ alignSelf: "flex-start", minHeight: 36, justifyContent: "center" }}>
          <Text variant="caption" bold tone="accent">
            {saySame(x)}，按一下改回去
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
/** 照意思找哪些資料：一類一個開關，打開以後可以加分、排先後。 */
function Kinds({ v, set }: { v: SearchSetting; set: Set }) {
  const put = (k: NearKind, change: Partial<SearchSetting["near"][NearKind]>) => set({ near: { ...v.near, [k]: { ...v.near[k], ...change } } });
  const order = (Object.keys(NEAR_KINDS) as NearKind[]).sort((a, b) => Number(v.near[b].on) - Number(v.near[a].on) || v.near[a].prio - v.near[b].prio);
  return (
    <FormBlock title="照意思找哪些資料" hint="照現在的先後排。關掉的那一類，字面還是找得到。">
      {order.map((k) => {
        const x = v.near[k];
        return (
          <Fold key={k} title={NEAR_KINDS[k]} sub={x.on ? `第 ${x.prio} 順位${x.boost ? `，加 ${x.boost} 分` : ""}` : NEAR_NOTE[k]} right={<Pill label={x.on ? "有找" : "不找"} tone={x.on ? "accent" : "muted"} />}>
            <SwitchRow label={`找${NEAR_KINDS[k]}`} sub={NEAR_NOTE[k]} value={x.on} onChange={(on) => put(k, { on })} />
            {x.on ? (
              <>
                <Stepper label="第幾順位" hint="數字小的排前面；一樣的話比分數" value={x.prio} min={1} max={9} onChange={(prio) => put(k, { prio })} />
                <Stepper label="加幾分" hint="該找到的卡在門檻下面時，用「試找一次」看差多少，加上去" value={x.boost} min={0} max={0.4} step={0.01} onChange={(boost) => put(k, { boost })} />
              </>
            ) : null}
          </Fold>
        );
      })}
    </FormBlock>
  );
}
