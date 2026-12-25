/** 一份匯入的規則：名稱怎麼取、只加哪些、排在哪裡、多久檢查一次。新增教材貼播放清單、管理中心的「匯入」共用。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, Field, Fold, Press, SegmentTabs, Select, SwitchRow, Text } from "@kit/ui";
import { type FoundItem, SYNC_EVERY, SYNC_TITLE, SYNC_UPLOADED, SYNC_WEEKDAYS, type SyncKind, syncNames, type SyncPlace, type SyncRule, wanted } from "@shared/imports.ts";
import { splitList } from "@shared/text.ts";
import { Group, Hint } from "../parts.tsx";

const MONTH = "{年}年{月}月";
const OWN = "own";
const PIECES = [["標題", SYNC_TITLE], ["年", "{年}年"], ["月", "{月}月"], ["日", "{日}日"], ["主持人", "{主持}"], ["括號裡的字", "{括號}"]] as const;
const PLACES: { key: SyncPlace; label: string }[] = [{ key: "date", label: "照日期" }, { key: "number", label: "照編號" }, { key: "top", label: "最上面" }, { key: "end", label: "最下面" }];
const WHY: Record<SyncPlace, string> = { date: "日期新的在上面", number: "照名稱開頭的數字，1 在最上面", top: "新的都放最上面", end: "新的都放最下面" };

/** 用「、」分開的好幾個字；打到一半的分隔符號不會被吃掉。 */
function Words({ label, hint, placeholder, value, onChange }: { label: string; hint: string; placeholder: string; value: readonly string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(() => value.join("、"));
  return (
    <Field
      label={label}
      hint={hint}
      placeholder={placeholder}
      value={text}
      onChange={(v) => {
        setText(v);
        onChange(splitList(v));
      }}
    />
  );
}
type Props = { kind: SyncKind; rule: SyncRule; onChange: (r: SyncRule) => void; /** 讀到的東西：拿前兩個當例子，改了馬上看得到名稱會變成什麼。 */ items?: readonly FoundItem[]; /** 可以選「每個月開一門課」（只有管理中心）。 */ monthly?: boolean };
export function RuleForm({ kind, rule, onChange, items = [], monthly }: Props) {
  const { c, sz, sp } = useTheme();
  const names = [{ key: SYNC_TITLE, label: kind === "list" ? "照影片標題" : "照檔名" }, ...(kind === "page" ? [] : [{ key: SYNC_UPLOADED, label: "上傳日期" }, { key: MONTH, label: "幾年幾月" }]), { key: OWN, label: "自己訂" }];
  const [own, setOwn] = useState(!names.some((n) => n.key === rule.name));
  const set = (patch: Partial<SyncRule>) => onChange({ ...rule, ...patch });
  const sample = syncNames(rule, wanted(items, rule.only).slice(0, 2));
  const more = [rule.drop.length ? "拿掉幾個字" : "", rule.digits ? "國字改數字" : "", rule.inApp ? "" : "點了開原網站", rule.split ? "自動分區塊" : "", rule.monthly ? "每月一門課" : ""].filter(Boolean).join("、");
  return (
    <>
      <Group title="名稱怎麼取">
        <Chips
          options={names}
          value={own ? OWN : rule.name}
          onChange={(k) => {
            setOwn(k === OWN);
            if (k !== OWN) set({ name: k });
          }}
        />
        {own ? (
          <>
            <Field value={rule.name} onChange={(name) => set({ name })} placeholder="例如：{年}年{月}月 對焦會" hint="大括號裡的會自動換成那一支的；其他的字照打" max={120} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
              {PIECES.map(([label, piece]) => (
                <Press key={piece} label={`加入${label}`} onPress={() => set({ name: rule.name + piece })} style={{ minHeight: sz(44), paddingHorizontal: sp(12), borderRadius: 999, backgroundColor: c.accentSoft, justifyContent: "center" }}>
                  <Text variant="callout" tone="accent" bold>
                    ＋{label}
                  </Text>
                </Press>
              ))}
            </View>
          </>
        ) : null}
        {sample.length ? <Hint>會變成：{sample.map((n) => `「${n}」`).join("")}</Hint> : null}
      </Group>
      <Words label="只加標題有這些字的" hint="有其中一個就算；同一份清單可以分給好幾張卡" placeholder="空白＝全部都加" value={rule.only} onChange={(only) => set({ only })} />
      <Group title="排在哪裡" hint={WHY[rule.place]}>
        <SegmentTabs options={PLACES} value={rule.place} onChange={(place) => set({ place })} />
      </Group>
      <Fold title="其他設定" sub={more || "拿掉幾個字、自動分區塊、播放方式"}>
        <View style={{ gap: sp(16), paddingTop: sp(4) }}>
          <Words label="名稱裡拿掉這些字" hint="例如每一支都有的開頭" placeholder="空白＝不拿掉" value={rule.drop} onChange={(drop) => set({ drop })} />
          <SwitchRow label="開頭的國字改成數字" sub="「二十一：…」變成「21：…」" value={rule.digits} onChange={(digits) => set({ digits })} />
          {kind === "list" ? <SwitchRow label="直接在網站上播" sub="關掉的話，點了會開原本的網站" value={rule.inApp} onChange={(inApp) => set({ inApp })} /> : null}
          <Group title="自動分區塊" hint="照每一支的日期；還沒有那一區就自動新增">
            <SegmentTabs options={[{ key: "", label: "不分" }, { key: "year", label: "每年一區" }, { key: "month", label: "每月一區" }]} value={rule.split} onChange={(split) => set({ split })} />
          </Group>
          {monthly && kind === "list" ? <SwitchRow label="每個月開一門課" sub="照這張卡的設定，每個月自動開一門直接上架，名稱後面加上年月" value={rule.monthly} onChange={(v) => set({ monthly: v })} /> : null}
        </View>
      </Fold>
    </>
  );
}
/** 多久自動檢查一次、固定星期幾。 */
export function WhenForm({ every, weekday, onChange }: { every: number; weekday: number | null; onChange: (every: number, weekday: number | null) => void }) {
  return (
    <Group title="之後有新的，自動加進來">
      <Chips options={SYNC_EVERY.map((e) => ({ key: e.key, label: e.label }))} value={String(every) as (typeof SYNC_EVERY)[number]["key"]} onChange={(k) => onChange(Number(k), Number(k) >= 7 ? weekday : null)} />
      {every >= 7 ? <Select label="固定星期幾" value={weekday === null ? "" : String(weekday)} options={[{ key: "", label: "都可以" }, ...SYNC_WEEKDAYS.map((d, i) => ({ key: String(i), label: `星期${d}` }))]} onChange={(k) => onChange(every, k === "" ? null : Number(k))} /> : null}
      <Hint>{every ? "凌晨自動檢查。清單裡拿掉的，網站上不會跟著刪；你刪掉的，也不會再加回來。" : "只加這一次，之後有新的要自己再加。"}</Hint>
    </Group>
  );
}
