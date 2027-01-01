/** 自動拿的參數：存成什麼檔、音質、語言、多長的影片要拿。改了只影響以後拿的，存好的不變。 */
import { FormBlock, Select, Stepper, SwitchRow } from "@kit/ui";
import type { YtAudioRules } from "@shared/settings/studio.ts";
import { VDA_KBPS, VDA_KEEP, VDA_LANGS, VDA_MIN, type VdaKeep } from "@shared/vda.ts";

const sizes: Record<number, string> = { 64: "一小時約 29 MB，講話夠清楚", 128: "一小時約 58 MB，建議", 192: "一小時約 86 MB", 256: "一小時約 115 MB", 320: "一小時約 144 MB，檔案最大" };
export const KBPS = VDA_KBPS.map((n) => ({ key: String(n), label: String(n), sub: sizes[n]! }));
export const LANGS = [{ key: "", label: "原本的聲音" }, ...Object.entries(VDA_LANGS).map(([key, label]) => ({ key, label }))];
export const minText = (n: number): string => (n % 60 ? `${n} 分鐘` : `${n / 60} 小時`);

export function Rules({ v, set }: { v: YtAudioRules; set: (o: Partial<YtAudioRules>) => void }) {
  return (
    <FormBlock title="自動拿的參數" hint="改了只影響以後拿的，已經存好的不會變。">
      <Select label="檔案格式" value={v.format} options={(Object.keys(VDA_KEEP) as VdaKeep[]).map((key) => ({ key, label: VDA_KEEP[key] }))} onChange={(format) => set({ format })} hint="其他格式不能轉文字，要用的話到「自己下載一支」選。" />
      <Select label="音質" value={String(v.kbps)} options={KBPS} onChange={(k) => set({ kbps: Number(k) })} hint="越高檔案越大，每個月的空間費也越多。" />
      <Select label="聲音的語言" value={v.lang} options={LANGS} onChange={(lang) => set({ lang })} hint="影片有好幾種語言才有用；沒有這一種，就拿原本的聲音。" />
      <SwitchRow label="超過 3 小時的影片也拿" sub="這種影片至少扣三倍的錢" value={v.long} onChange={(long) => set({ long })} />
      <Stepper label="最長拿多久的影片" value={v.maxMin} min={VDA_MIN.lo} max={VDA_MIN.hi} step={30} say={minText} hint="比這個長的不拿，也不扣錢。" onChange={(maxMin) => set({ maxMin })} />
      <Stepper label="每次最多等對方" value={v.wait} min={0} max={30} step={5} unit=" 秒" hint="對方建議 25 秒；時間到還沒好，會自己接著問。" onChange={(wait) => set({ wait })} />
    </FormBlock>
  );
}
