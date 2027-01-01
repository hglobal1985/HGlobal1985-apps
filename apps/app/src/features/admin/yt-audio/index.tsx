/** YouTube 聲音：先拿好的進度、拿不到的、服務現在能不能用；測一支、自己下載一支、改參數和上限。 */
import { FormBlock, Stepper, SwitchRow } from "@kit/ui";
import type { YtAudioRules } from "@shared/settings/studio.ts";
import { keepUnits, VDA_DAY } from "@shared/vda.ts";
import { SettingPage } from "../setting/page.tsx";
import { Cols } from "../setting/cols.tsx";
import { Board } from "./board.tsx";
import { Grab } from "./grab.tsx";
import { OpusCard } from "./opus.tsx";
import { Rules } from "./rules.tsx";

/** 「480 點（大約 120 支）」。 */
const points = (one: number) => (n: number): string => `${n} 點（大約 ${Math.floor(n / one)} 支）`;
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
              <FormBlock title="最多用幾點" hint={`免費方案一天 ${VDA_DAY} 點。到了上限就自己停，隔天接著拿。`}>
                <Stepper label="一天" value={v.rapidDay} min={20} max={VDA_DAY} step={20} say={points(keepUnits(v.format))} onChange={(rapidDay) => set({ rapidDay })} />
                <Stepper label="其中「先把聲音拿好」，一天" value={v.aheadDay} min={0} max={VDA_DAY} step={20} say={(n) => (n ? points(keepUnits(v.format))(n) : "和上面一樣")} hint="剛按了優先轉、再試的不算在內。" onChange={(aheadDay) => set({ aheadDay })} />
              </FormBlock>
              <OpusCard />
              <Grab />
            </>
          }
        />
      )}
    </SettingPage>
  );
}
