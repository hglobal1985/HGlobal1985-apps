/** YouTube 聲音：先拿好的進度、拿不到的、服務現在能不能用；測一支、自己下載一支、改參數和上限。 */
import { FormBlock, Stepper, SwitchRow } from "@kit/ui";
import type { YtAudioRules } from "@shared/settings/studio.ts";
import { SettingPage } from "../setting/page.tsx";
import { Cols } from "../setting/cols.tsx";
import { Board } from "./board.tsx";
import { Grab } from "./grab.tsx";
import { Rules } from "./rules.tsx";

const times = (n: number): string => `${n} 次`;
export default function YtAudio() {
  return (
    <SettingPage<YtAudioRules> code="yt-audio">
      {(v, set) => (
        <Cols
          left={<Board ahead={v.ahead} onAhead={(ahead) => set({ ahead })} />}
          right={
            <>
              <FormBlock title="怎麼拿">
                <SwitchRow label="自動取得 YouTube 的聲音" sub="關掉就完全不拿，只有存過聲音的影片能轉文字、關螢幕聽" value={v.on} onChange={(on) => set({ on })} />
              </FormBlock>
              <Rules v={v} set={set} />
              <FormBlock title="最多用幾次" hint="一次 0.0002 美元，一千次大約 6 元。到了上限就自己停，超過三小時的影片一支算好幾次。">
                <Stepper label="一天" value={v.vdaDay} min={10} max={1000} step={10} say={times} onChange={(vdaDay) => set({ vdaDay })} />
                <Stepper label="一個月" value={v.vdaMonth} min={100} max={5000} step={100} say={times} onChange={(vdaMonth) => set({ vdaMonth })} />
                <Stepper label="其中「先把聲音拿好」，一天" value={v.aheadDay} min={0} max={1000} step={10} say={(n) => (n ? times(n) : "和上面一樣")} hint="剛按了優先轉、再試的不算在內。" onChange={(aheadDay) => set({ aheadDay })} />
              </FormBlock>
              <Grab />
            </>
          }
        />
      )}
    </SettingPage>
  );
}
