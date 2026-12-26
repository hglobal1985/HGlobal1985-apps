/** 選日子的欄位：四種重複方式各自要填的。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { DateSelect, Dropdown, Stepper, Text } from "@kit/ui";
import { AROUND_MAX, type When } from "@shared/festival-set.ts";
import { lunarDayName, lunarMonth, NTH, WEEK } from "./say.ts";

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const two = (n: number): string => String(n).padStart(2, "0");
const nums = (n: number, say: (x: number) => string) => Array.from({ length: n }, (_, i) => ({ key: String(i + 1), label: say(i + 1) }));
const MONTHS = nums(12, (n) => `${n} 月`);

function Pair({ label, children }: { label: string; children: [React.ReactNode, React.ReactNode] }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <Text variant="callout" bold>
        {label}
      </Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0 }}>{children[0]}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{children[1]}</View>
      </View>
    </View>
  );
}
function MonthDay({ label, value, onChange }: { label: string; value: string; onChange: (md: string) => void }) {
  const [m, d] = value.split("-").map(Number) as [number, number];
  return (
    <Pair label={label}>
      <Dropdown value={String(m)} options={MONTHS} onChange={(x) => onChange(`${two(Number(x))}-${two(Math.min(d, DAYS[Number(x) - 1]!))}`)} />
      <Dropdown value={String(d)} options={nums(DAYS[m - 1]!, (n) => `${n} 日`)} onChange={(x) => onChange(`${two(m)}-${two(Number(x))}`)} />
    </Pair>
  );
}
export function WhenFields({ when: w, set }: { when: When; set: (w: When) => void }) {
  if (w.how === "solar")
    return (
      <>
        <MonthDay label="從" value={w.from} onChange={(from) => set({ ...w, from })} />
        <MonthDay label="到" value={w.to} onChange={(to) => set({ ...w, to })} />
        {w.to < w.from ? (
          <Text variant="caption" tone="muted">
            結束的日子比較早，會算到隔年。
          </Text>
        ) : null}
      </>
    );
  if (w.how === "once")
    return (
      <>
        <DateSelect label="從" value={w.from} onChange={(x) => x && set({ ...w, from: x, to: w.to < x ? x : w.to })} />
        <DateSelect label="到" value={w.to} min={w.from} onChange={(x) => x && set({ ...w, to: x })} />
      </>
    );
  return (
    <>
      {w.how === "lunar" ? (
        <Pair label="農曆哪一天">
          <Dropdown value={String(w.month)} options={nums(12, lunarMonth)} onChange={(x) => set({ ...w, month: Number(x) })} />
          <Dropdown value={String(w.day)} options={nums(30, lunarDayName)} onChange={(x) => set({ ...w, day: Number(x) })} />
        </Pair>
      ) : (
        <>
          <Dropdown label="哪一個月" value={String(w.month)} options={MONTHS} onChange={(x) => set({ ...w, month: Number(x) })} />
          <Pair label="第幾個星期幾">
            <Dropdown value={String(w.nth)} options={nums(5, (n) => NTH[n]!)} onChange={(x) => set({ ...w, nth: Number(x) })} />
            <Dropdown value={String(w.week)} options={WEEK.map((x, i) => ({ key: String(i), label: `星期${x}` }))} onChange={(x) => set({ ...w, week: Number(x) })} />
          </Pair>
        </>
      )}
      <Pair label="前後多幾天">
        <Stepper name="提早幾天開始" value={w.before} max={AROUND_MAX} say={(n) => `前 ${n} 天`} onChange={(before) => set({ ...w, before })} />
        <Stepper name="延後幾天結束" value={w.after} max={AROUND_MAX} say={(n) => `後 ${n} 天`} onChange={(after) => set({ ...w, after })} />
      </Pair>
    </>
  );
}
