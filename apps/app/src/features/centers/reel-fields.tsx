/** 封面怎麼放的那幾格：中心自己改、後台改全站的，都是這一份。 */
import { Chips, Stepper, SwitchRow } from "@kit/ui";
import { REEL_FROM, REEL_MOVE, REEL_SEC, type ReelShow } from "@shared/walk/center.ts";

const optionsOf = <K extends string>(x: Record<K, string>) => (Object.keys(x) as K[]).map((key) => ({ key, label: x[key] }));
export function ReelFields({ value: v, onChange }: { value: ReelShow; onChange: (x: Partial<ReelShow>) => void }) {
  return (
    <>
      <Chips label="放什麼" value={v.from} onChange={(from) => onChange({ from })} options={optionsOf(REEL_FROM)} />
      <Stepper label="每一張停幾秒" value={v.sec} min={REEL_SEC[0]} max={REEL_SEC[1]} unit="秒" onChange={(sec) => onChange({ sec })} />
      <Chips label="怎麼換" value={v.move} onChange={(move) => onChange({ move })} options={optionsOf(REEL_MOVE)} />
      <SwitchRow label="也放主辦課程的活動照片和海報" value={v.course} onChange={(course) => onChange({ course })} />
      <SwitchRow label="左下角寫活動名稱和日期" value={v.text} onChange={(text) => onChange({ text })} />
      <SwitchRow label="直式並排時填滿" sub="海報和照片都一樣：不留空白，邊邊可能裁掉一點；關掉就整張放" value={v.fill} onChange={(fill) => onChange({ fill })} />
      <SwitchRow label="橫的照片也整張放進去" sub="不裁邊，旁邊用模糊的同一張墊著；直的看上面那一格" value={v.whole} onChange={(whole) => onChange({ whole })} />
    </>
  );
}
