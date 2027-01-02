/** 切頭尾設定：切點往外多留幾秒、AI 先看頭尾幾分鐘、最多用掉多少免費額度。 */
import { FormBlock, Stepper } from "@kit/ui";
import type { TrimRules } from "@shared/trims.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

export default function TrimSettings() {
  return (
    <SettingPage<TrimRules> code="trims.set" group="trims">
      {(v, set) => (
        <Cols
          left={
            <FormBlock title="切在哪裡">
              <Stepper label="切點往外多留" value={v.pad} min={0} max={15} unit="秒" hint="逐字稿的時間會差一兩秒，多留一點才不會切到話。" onChange={(pad) => set({ pad })} />
              <Stepper label="少於這麼多就不切" value={v.least} min={5} max={300} step={5} unit="秒" onChange={(least) => set({ least })} />
            </FormBlock>
          }
          right={
            <FormBlock title="請 AI 看多少">
              <Stepper label="開頭先看" value={v.head} min={10} max={40} unit="分鐘" hint="沒找到才再往後看。看越多，用掉的額度越多。" onChange={(head) => set({ head })} />
              <Stepper label="結尾先看" value={v.tail} min={5} max={30} unit="分鐘" onChange={(tail) => set({ tail })} />
              <Stepper label="每天的免費 AI 額度，最多用到" value={v.share} min={10} max={100} step={5} unit="%" hint="用到這裡就停，隔天再做，不會多花錢。" onChange={(share) => set({ share })} />
            </FormBlock>
          }
        />
      )}
    </SettingPage>
  );
}
