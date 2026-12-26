/** 每週學習報告：星期幾幾點寄、寄得怎麼樣、信長什麼樣子（用自己的資料做一封看看）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, flashText, FormBlock, LoadingRow, SegmentTabs, Stepper, SwitchRow, Text } from "@kit/ui";
import { KIND_LABEL, KINDS, type MemberKind } from "@shared/member.ts";
import type { WeeklyState, NoticeRules } from "@shared/talk.ts";
import { addDays, twHour, twStamp } from "@shared/time.ts";
import { hourSay } from "../schedule-remind/say.ts";
import { Cols } from "../setting/cols.tsx";
import { MailView } from "./mail-view";

const AT = "/admin/notices/weekly";
type Weekly = NoticeRules["weekly"];
export default function Report({ v, set, x }: { v: Weekly; set: (x: Partial<Weekly>) => void; x: WeeklyState }) {
  return (
    <Cols
      left={
        <>
          <FormBlock title="每週一封" hint="給會員看自己上週學了多少、本站有什麼新的、接下來推薦看什麼。內容都是數字算出來的，不用 AI、不用錢。會員隨時可以自己關掉。">
            <SwitchRow icon="mail-outline" label="每週寄學習報告" value={v.on} onChange={(on) => set({ on })} />
            <Stepper label="星期幾寄" hint="寄到前一天為止的七天" value={v.day} min={1} max={7} say={(n) => `星期${"一二三四五六日"[n - 1]}`} onChange={(day) => set({ day })} />
            <Stepper label="幾點開始寄" hint="一分鐘 20 封，慢慢寄完" value={v.hour} min={9} max={20} say={hourSay} onChange={(hour) => set({ hour })} />
            <Stepper label="一天最多寄幾封" hint="Cloudflare 每天讓我們寄的封數有限（2026 年 12 月是 200 封，會慢慢放寬），要留一些給報名、審核的信。沒寄完的隔天早上接著寄，最多寄三天。" value={v.perDay} min={20} max={2000} step={10} say={(n) => `${n} 封`} onChange={(perDay) => set({ perDay })} />
          </FormBlock>
          <State x={x} />
        </>
      }
      right={<Look />}
    />
  );
}
const dayMd = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8, 10))} 日`;
function State({ x }: { x: WeeklyState }) {
  const lines = x.week
    ? [
        [`${dayMd(x.week)}～${dayMd(addDays(x.week, 6))} 的報告寄出`, `${x.sent} 封`],
        ["從信裡點回來看的", `${x.back} 位`],
        ["還在排隊", x.wait ? `${x.wait} 封` : ""],
        ["沒有信箱、自己關掉的", x.skip ? `${x.skip} 位` : ""],
        ["寄不出去", x.fail ? `${x.fail} 封` : ""],
      ]
    : [["還沒有寄過", ""]];
  const next = x.nextAt ? `${dayMd(twStamp(x.nextAt))}${hourSay(twHour(Date.parse(x.nextAt)))}` : "";
  return (
    <FormBlock title="寄得怎麼樣" hint={[next ? `下一次：${next}。` : "現在關著，不會寄。", x.off ? `有 ${x.off} 位自己關掉了這封信。` : ""].join("")}>
      <View>
        {lines.map(([a, b]) => (a && (b || lines.length === 1) ? <Line key={a} a={a} b={b ?? ""} /> : null))}
      </View>
    </FormBlock>
  );
}
function Line({ a, b }: { a: string; b: string }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: sp(10), paddingVertical: sp(5) }}>
      <Text style={{ flexShrink: 1 }}>{a}</Text>
      <Text bold>{b}</Text>
    </View>
  );
}
/** 用自己的資料做一封：可以假裝是別種身分，看推薦的內容有什麼不同。 */
function Look() {
  const [kind, setKind] = useState<MemberKind>("partner");
  const [busy, setBusy] = useState(false);
  const url = withQuery(AT, { kind });
  const { data, fail, reload } = useApi<{ subject: string; html: string }>(url, { fresh: 300, keep: true });
  const mail = async () => {
    setBusy(true);
    try {
      await api("POST", url);
      flashText("寄到你的信箱了");
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormBlock title="信長這樣" hint="用你自己最近七天的資料做的；三種身分推薦的內容不一樣。">
      <SegmentTabs options={KINDS.map((key) => ({ key, label: KIND_LABEL[key] }))} value={kind} onChange={setKind} />
      {data ? (
        <>
          <Text bold>{`主旨：${data.subject}`}</Text>
          <MailView html={data.html} title={data.subject} />
        </>
      ) : fail ? (
        <ErrorView fail={fail} onRetry={reload} compact />
      ) : (
        <LoadingRow />
      )}
      <Button fullWidth variant="secondary" icon="paper-plane-outline" label="寄一封給我看" loading={busy} onPress={() => void mail()} />
    </FormBlock>
  );
}
