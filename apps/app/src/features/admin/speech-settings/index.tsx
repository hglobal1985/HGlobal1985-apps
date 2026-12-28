/** 逐字稿設定：一天用多少額度、字幕一行幾個字、要不要請 Claude 校稿。 */
import { Field, FormBlock, Stepper, SwitchRow } from "@kit/ui";
import type { SpeechRules } from "@shared/settings/studio.ts";
import { SettingPage } from "../setting/page.tsx";
import { Cols } from "../setting/cols.tsx";
import { Readers } from "./readers.tsx";

export default function SpeechSettings() {
  return (
    <SettingPage<SpeechRules> code="speech.set" group="speech">
      {(v, set) => (
        <Cols
          left={
            <>
              <FormBlock title="整批轉文字">
                <SwitchRow label="自動照順序轉" sub="關掉就全部暫停；會員自己的檔案照常轉" value={v.on} onChange={(on) => set({ on })} />
                <Stepper label="每天的免費 AI 額度，最多用掉" value={v.share} min={10} max={100} step={5} unit="%" hint="剩下的留給照意思搜尋。問 AI 用的是 Claude，不佔這裡的額度。" onChange={(share) => set({ share })} />
                <Stepper label="白天先用到" value={Math.min(v.dayShare, v.share)} min={0} max={v.share} step={5} unit="%" hint="跟上面一樣＝一早就全部拿來轉。問 AI 改回用 Cloudflare 的話，可以調低，白天留一些給大家問。" onChange={(dayShare) => set({ dayShare })} />
                <Stepper label="同時轉幾段" value={v.parallel} min={1} max={6} hint="多幾段比較快，不會多花錢。" onChange={(parallel) => set({ parallel })} />
              </FormBlock>
              <FormBlock title="先告訴 AI 的詞">
                <Field label="常出現的詞" value={v.words} onChange={(words) => set({ words })} multiline rows={3} max={300} placeholder="寰宇、安麗、紐崔萊" hint="詞庫裡打開「轉文字以前先提醒 AI」的詞也會一起說，不用重複寫。" />
              </FormBlock>
            </>
          }
          right={
            <>
              <Readers />
              <FormBlock title="影片上的字幕">
                <SwitchRow label="有逐字稿的影片自動有字幕" sub="看的人可以自己關掉、調大小" value={v.cc} onChange={(cc) => set({ cc })} />
                <Stepper label="一句最多幾個字" value={v.ccChars} min={10} max={30} say={(n) => `${n} 個字`} hint="照停頓和完整的句子斷，太長才再拆；只影響之後轉的。" onChange={(ccChars) => set({ ccChars })} />
              </FormBlock>
              <FormBlock title="請 Claude 校稿">
                <SwitchRow label="轉好以後自動校稿" sub="改錯字、補標點；AI 剛聽寫出來的原稿永遠留著" value={v.polish} onChange={(polish) => set({ polish })} />
                <Stepper label="每個月最多花" value={v.polishUsd} min={0} max={200} step={5} say={(n) => `${n} 美元`} hint="校一小時大約不到 1 美元。用到上限就停，下個月一號再接著校。" onChange={(polishUsd) => set({ polishUsd })} />
              </FormBlock>
            </>
          }
        />
      )}
    </SettingPage>
  );
}
