/** NAS 影片庫：放微信影片的 NAS 好不好，和全部可以自己調的數字。 */
import { useApi } from "@kit/data";
import { FormBlock, ListRow, Select, Stepper, SwitchRow } from "@kit/ui";
import { NAS_LIMITS, NAS_SEE, type NasPage, type NasRules } from "@shared/nas.ts";
import { downloadPicks } from "@shared/gate-download.ts";
import { SettingPage } from "../setting/page.tsx";
import { useOptions } from "../../studio/parts.tsx";
import { Gone } from "./gone.tsx";
import { Now } from "./now.tsx";

type Num = { key: keyof typeof NAS_LIMITS; label: string; hint?: string; unit: string; step?: number; /** 0 的意思。 */ zero?: string };
const PLAY: Num[] = [
  { key: "waitSec", label: "幾秒沒有動靜就跳下一支", hint: "影片播不出來時，會員看不到任何錯誤，只會安靜換下一支", unit: "秒" },
  { key: "lines", label: "同時最多送幾條", hint: "一個人大約用一到三條。滿了的時候，新來的先看別的影片，免得大家一起卡住", unit: "條", step: 10, zero: "不限" },
];
const SYNC: Num[] = [
  { key: "every", label: "幾分鐘同步一次", hint: "新增、刪掉、改名的影片多久會跟著變", unit: "分鐘", step: 5 },
  { key: "most", label: "最多登記幾支", hint: "先少放一點試試看，沒問題再往上加", unit: "支", step: 50, zero: "先不登記新的" },
  { key: "gonePct", label: "一次不見超過多少，先不下架", hint: "多半是 NAS 或同步出問題，等你確認才下架", unit: "%", step: 5 },
];
const TELL: Num[] = [
  { key: "downTimes", label: "連續幾次沒有回應就通知", hint: "每 5 分鐘看一次；太少會因為網路抖一下就通知", unit: "次" },
  { key: "syncHours", label: "幾小時沒有同步就通知", unit: "小時", zero: "不通知" },
  { key: "freePct", label: "硬碟剩不到多少就通知", unit: "%", step: 5, zero: "不通知" },
];

export default function NasSettingPage() {
  const { data, reload } = useApi<NasPage>("/admin/nas", { fresh: 0, poll: 60 });
  const ranks = useOptions()?.ranks ?? [];
  return (
    <SettingPage<NasRules> code="nas" onRefresh={reload}>
      {(v, set, live) => {
        const nums = (list: Num[]) =>
          list.map((x) => <Stepper key={x.key} label={x.label} hint={x.hint} value={v[x.key]} min={NAS_LIMITS[x.key][0]} max={NAS_LIMITS[x.key][1]} step={x.step} unit={x.unit} say={(n) => (n ? undefined : x.zero)} onChange={(n) => set({ [x.key]: n })} />);
        return (
          <>
            {data?.gone.ask ? <Gone ask={data.gone.ask} again={() => void reload()} /> : null}
            {data ? <Now p={data} rules={live} again={() => void reload()} /> : null}
            <FormBlock title="誰看得到、誰可以下載" hint="單一檔案可以在它的「⋯」另外改">
              <Select label="新的影片資料夾誰看得到" hint="只影響之後新放進來的資料夾；已經有的到檔案庫改" value={v.see} options={NAS_SEE} onChange={(see) => set({ see })} />
              <Select label="NAS 影片誰可以下載" value={v.saveWho} options={downloadPicks(ranks).filter((o): o is { key: NasRules["saveWho"]; label: string } => !!o.key)} onChange={(saveWho) => set({ saveWho })} />
            </FormBlock>
            <FormBlock title="播放">{nums(PLAY)}</FormBlock>
            <FormBlock title="同步">{nums(SYNC)}</FormBlock>
            <FormBlock title="通知你" hint="連不到 NAS 時，站內通知和 Email 都會發">
              {nums(TELL)}
              <SwitchRow label="恢復的時候也說一聲" sub="只有站內通知，會寫斷了多久" value={v.backTell} onChange={(backTell) => set({ backTell })} />
            </FormBlock>
            <FormBlock title="相關的設定">
              <ListRow icon="ph-film-strip-fill" title="微信影片分類" subtitle="每一支在短影音放哪一類" href="/admin/reel-films" />
              <ListRow icon="ph-sliders-horizontal-fill" title="短影音設定" subtitle="一支播多久、推薦怎麼排" href="/admin/reels-settings" />
              <ListRow icon="ph-bell-fill" title="主動提醒" subtitle="哪幾種要通知你，可以一種一種關掉" href="/admin/watches" />
            </FormBlock>
          </>
        );
      }}
    </SettingPage>
  );
}
