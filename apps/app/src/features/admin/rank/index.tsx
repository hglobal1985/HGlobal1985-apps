/** 排行榜：要不要開、列前幾名、幾人以上的中心才排平均。 */
import { FormBlock, ListRow, Stepper, SwitchRow, Text } from "@kit/ui";
import type { RankSetting } from "@shared/walk/rank.ts";
import { SettingPage } from "../setting/page.tsx";

export default function RankSettingPage() {
  return (
    <SettingPage<RankSetting> code="rank">
      {(v, set) => (
        <>
          <FormBlock>
            <SwitchRow icon="ph-trophy" label="開啟排行榜" sub={v.on ? "首頁有入口，登入的會員都看得到" : "入口收起來，直接打開網址也看不到"} value={v.on} onChange={(on) => set({ on })} />
            <Stepper label="每一張榜列前幾名" value={v.top} min={3} max={100} unit="名" onChange={(top) => set({ top })} />
            <Stepper label="「中心平均」最少要幾個人" hint="人數不到的中心不排平均，免得一兩個人就拿第一" value={v.minPeople} min={1} max={100} unit="人" onChange={(minPeople) => set({ minPeople })} />
          </FormBlock>
          <FormBlock title="怎麼算">
            <Text variant="callout" tone="muted">
              比的是學習時數：影片真的播放過的部分才算，拉到最後面不算，同一段重看也只算一次。
            </Text>
            <Text variant="callout" tone="muted">
              有「本週、本月、累計」三種。先看本週，每個星期一重新開始，新會員也有機會上榜。
            </Text>
            <Text variant="callout" tone="muted">
              有「我的中心、全站、各中心總時數、各中心平均」四張榜。會員自己沒有上榜時，最下面會寫他排第幾、離前一名差多少。
            </Text>
          </FormBlock>
          <FormBlock>
            <ListRow icon="ph-trophy-fill" title="看現在的排行榜" href="/rank" />
          </FormBlock>
        </>
      )}
    </SettingPage>
  );
}
