/** 自動拿的參數：存成什麼檔、音質、多長的影片要拿。改了只影響以後拿的，存好的不變。 */
import { Button, FormBlock, Select, Stepper, SwitchRow } from "@kit/ui";
import type { YtAudioRules } from "@shared/settings/studio.ts";
import { VDA_KBPS, VDA_KEEP, VDA_MIN, type VdaKeep } from "@shared/vda.ts";
import { minText } from "./say.ts";

const sizes: Record<number, string> = { 64: "一小時約 29 MB，講話夠清楚", 128: "一小時約 58 MB，建議", 192: "一小時約 86 MB", 256: "一小時約 115 MB", 320: "一小時約 144 MB，檔案最大" };
export const KBPS = VDA_KBPS.map((n) => ({ key: String(n), label: String(n), sub: sizes[n]! }));

/** 「M4A 48」收起來：杜杜龍 2027-01-02 改成另外壓一份 Opus（opus.tsx），在他的 Mac 上壓，不用轉檔主機。 */
const KEEPS = (Object.keys(VDA_KEEP) as VdaKeep[]).filter((k) => k !== "small");
export function Rules({ v, set }: { v: YtAudioRules; set: (o: Partial<YtAudioRules>) => void }) {
  return (
    <FormBlock title="自動拿的參數" hint="改了只影響以後拿的，已經存好的不會變。">
      <Stepper label="自動只拿多長以上的影片" value={v.aheadMin} min={0} max={180} step={10} say={(n) => (n ? `${minText(n)}以上` : "全部都拿")} hint="比較短的先暫停。要拿哪一支，到「逐字稿」點那一支，按「優先轉」。" onChange={(aheadMin) => set({ aheadMin })} />
      <Select label="檔案格式" value={v.format} options={KEEPS.map((key) => ({ key, label: VDA_KEEP[key] }))} onChange={(format) => set({ format })} hint={v.format === "small" ? "一小時約 22 MB，最小。對方不能直接給這種，所以先拿 M4A，再用轉檔主機壓小；要先到後台「雲端花費」打開轉檔主機。" : "其他格式不能轉文字，要用的話到「自己下載一支」選。"} />
      {v.format === "small" ? <Button fullWidth variant="secondary" label="去「雲端花費」開轉檔主機" href="/admin/cost" /> : null}
      <Select label="音質" value={String(v.kbps)} options={KBPS} disabled={v.format !== "mp3"} onChange={(k) => set({ kbps: Number(k) })} hint={v.format === "mp3" ? "越高檔案越大，每個月的空間費也越多。" : v.format === "small" ? "固定 48。" : "M4A 不能選音質，對方固定給 128。"} />
      <SwitchRow label="超過 3 小時的影片也拿" sub="這種影片至少扣三倍的點數" value={v.long} onChange={(long) => set({ long })} />
      <Stepper label="最長拿多久的影片" value={v.maxMin} min={VDA_MIN.lo} max={VDA_MIN.hi} step={30} say={minText} hint="比這個長的不拿，也不扣點數。" onChange={(maxMin) => set({ maxMin })} />
    </FormBlock>
  );
}
