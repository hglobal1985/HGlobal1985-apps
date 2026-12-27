/** YouTube 聲音：先拿好的進度、拿不到的、服務現在能不能用；測一支、改怎麼拿和每一款的上限。 */
import { Field, FormBlock, Select, Stepper, SwitchRow } from "@kit/ui";
import type { YtAudioRules } from "@shared/settings/studio.ts";
import { YT_WAYS, type YtWay } from "@shared/speech.ts";
import { SettingPage } from "../setting/page.tsx";
import { Cols } from "../setting/cols.tsx";
import { Board } from "./board.tsx";

const times = (n: number): string => (n ? `${n} 次` : "不限制");
const WAYS = Object.entries(YT_WAYS) as [YtWay, string][];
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
                <Select
                  label="用哪一款"
                  value={v.only}
                  options={[{ key: "" as YtWay | "", label: "一款不行就換下一款" }, ...WAYS.map(([key, label]) => ({ key: key as YtWay | "", label: `只用${label}` }))]}
                  onChange={(only) => set({ only })}
                />
              </FormBlock>
              <FormBlock title="最多用幾次" hint="停在免費的次數以內，就不會被收費。調到 0 就是不限制；RapidAPI 說次數用完了，一樣會自己停。">
                <Stepper label="先把聲音拿好，一天" value={v.aheadDay} min={0} max={1000} step={5} say={times} hint="下面每一款加起來最多用幾次；不限制就照每一款自己的次數；剛按了優先轉、再試的不算在內。" onChange={(aheadDay) => set({ aheadDay })} />
                <Stepper label={`${YT_WAYS.catcher}，一天`} value={v.catcherDay} min={0} max={1000} step={5} say={times} onChange={(catcherDay) => set({ catcherDay })} />
                <Stepper label={`${YT_WAYS.mp36}，一個月`} value={v.mp36Month} min={0} max={100_000} step={50} say={(n) => (n ? `${n} 點` : "不限制")} hint="照影片長度算：越長的影片用掉越多點。" onChange={(mp36Month) => set({ mp36Month })} />
                <Stepper label={`${YT_WAYS.gapi}，一天`} value={v.gapiDay} min={0} max={1000} step={5} say={times} onChange={(gapiDay) => set({ gapiDay })} />
                <Stepper label={`${YT_WAYS.gapi}，一個月`} value={v.gapiMonth} min={0} max={100_000} step={10} say={times} onChange={(gapiMonth) => set({ gapiMonth })} />
              </FormBlock>
              <FormBlock title="RapidAPI 的使用者名稱">
                <Field value={v.user} onChange={(user) => set({ user })} max={60} placeholder="空白＝自動從下載網址讀" hint="只有 YouTube MP3 這一款下載時要用。換了 RapidAPI 帳號才需要改。" />
              </FormBlock>
            </>
          }
        />
      )}
    </SettingPage>
  );
}
