/** 短影音設定：一支播多久、隔幾支插一頁、不要重複、上面那一排分類、推薦怎麼算。 */
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { FormBlock, Fold, ListRow, Stepper, SwitchRow } from "@kit/ui";
import { REEL_LIMITS, type ReelRules } from "@shared/settings/watch.ts";
import { SettingPage } from "../setting/page.tsx";
import { type Group, MAIN, MORE } from "./rules.ts";
import { TabOrder } from "./tab-order.tsx";
import { TopicWords } from "./topic-words.tsx";

type Change = (patch: Partial<ReelRules>) => void;
export default function ReelsSettingPage() {
  return (
    <SettingPage<ReelRules> code="reels-settings">
      {(v, set) => (
        <>
          {MAIN.map((g) => (
            <FormBlock key={g.key} title={g.title} hint={g.sub || undefined}>
              <Nums g={g} v={v} set={set} />
              {g.key === "edm" ? <SwitchRow label="沒有寫日期的海報也可以出現" value={v.edmUndated} onChange={(edmUndated) => set({ edmUndated })} /> : null}
              {g.key === "mix" ? <SwitchRow label="四大專區輪流出現" sub={v.zoneRotate ? "寰宇課程、教育中心、安麗官方、品牌館輪流播" : "不輪流，只照推薦的順序"} value={v.zoneRotate} onChange={(zoneRotate) => set({ zoneRotate })} /> : null}
            </FormBlock>
          ))}
          <TabOrder rows={v.tabs} set={(tabs) => set({ tabs })} />
          <TopicWords value={v.topics} set={(topics) => set({ topics })} />
          <FormBlock title="推薦怎麼算" hint="平常不用動">
            {MORE.map((g) => (
              <Fold key={g.key} title={g.title} sub={g.sub}>
                <Nums g={g} v={v} set={set} />
              </Fold>
            ))}
          </FormBlock>
          <FormBlock title="相關的設定">
            <ListRow icon="ph-film-strip-fill" title="開場短影音" subtitle="每張大卡最多放 10 支代表短片" href="/admin/openers" />
            <ListRow icon="ph-film-strip-fill" title="微信影片分類" subtitle="每一支放在哪一類，可以一次改很多支" href="/admin/reel-films" />
            <ListRow icon="ph-hard-drives-fill" title="NAS 影片庫" subtitle="NAS 好不好、幾秒沒動靜就跳過、斷線怎麼通知" href="/admin/nas" />
            <ListRow icon="people-outline" title="哪種身分多看什麼、少看什麼" subtitle="專區、系列、課程的播放頻率" href="/admin/audience" />
            <ListRow icon="ph-film-slate-fill" title="短影音成效" subtitle="改完看看大家是不是比較不會滑走" href="/admin/reels-stats" />
          </FormBlock>
        </>
      )}
    </SettingPage>
  );
}
function Nums({ g, v, set }: { g: Group; v: ReelRules; set: Change }) {
  const { large } = useLayout();
  const { sp } = useTheme();
  const all = g.rules.map((r) => {
    const [min, max] = REEL_LIMITS[r.key];
    const one = <Stepper key={r.key} label={r.label} hint={r.hint || undefined} value={v[r.key]} min={min} max={max} step={r.step} unit={r.unit} say={r.say && ((n) => r.say!(n) ?? `${n} ${r.unit}`)} onChange={(n) => set({ [r.key]: n })} />;
    return large ? <View key={r.key} style={{ width: "50%", paddingRight: sp(16) }}>{one}</View> : one;
  });
  return large ? <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: sp(14) }}>{all}</View> : all;
}
