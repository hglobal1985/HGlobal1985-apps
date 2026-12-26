/** 「標籤」：看勾起來的有哪些標籤、幾個有；點一下全部加上，再點一下全部拿掉。課程和相簿是分類、品牌，影片是關鍵字和短影音。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, EditSheet, Field, FormBlock, Icon, type IconName, LoadingRow, Press, SegmentTabs, SheetRow, SheetScroll, Text, useSheetDismiss } from "@kit/ui";
import type { LibDo, LibTag } from "@shared/library.ts";
import { norm } from "@shared/text.ts";
import { sayLook, type SheetProps, useLook, useOptions } from "./look.ts";

/** 每個標籤要怎麼改：全部加上、全部拿掉；沒寫＝不動。 */
type Plan = Record<string, "add" | "drop">;
type Choice = { key: string; label: string };
const TURN = { keep: "不改", yes: "是", no: "不是", auto: "自動判斷" } as const;

export default function TagSheet({ ids, onDo, onClose }: SheetProps) {
  const { sp } = useTheme();
  const look = useLook(ids);
  const opt = useOptions();
  const [tags, setTags] = useState<Plan>({});
  const [words, setWords] = useState<Plan>({});
  const [short, setShort] = useState<keyof typeof TURN>("keep");
  const pick = (p: Plan, how: "add" | "drop") => Object.keys(p).filter((k) => p[k] === how);
  const dirty = [tags, words].some((p) => Object.keys(p).length) || short !== "keep";
  const save = () => {
    const steps: LibDo[] = [];
    if (Object.keys(tags).length) steps.push({ do: "tags", add: pick(tags, "add"), drop: pick(tags, "drop") });
    if (Object.keys(words).length) steps.push({ do: "words", add: pick(words, "add"), drop: pick(words, "drop") });
    if (short !== "keep") steps.push({ do: "short", short: short === "auto" ? null : short === "yes" });
    onDo(steps, "已改標籤");
    return true;
  };
  const cards = (look?.courses ?? 0) + (look?.albums ?? 0);
  const of = (kind: "cat" | "brand") => look?.tags.filter((t) => t.key.startsWith(`${kind}:`)) ?? [];
  return (
    <EditSheet title="標籤" subtitle={sayLook(look)} saveLabel="套用" dirty={dirty} onSave={save} onClose={onClose}>
      {!look || !opt ? (
        <LoadingRow />
      ) : (
        <View style={{ gap: sp(18) }}>
          <Text variant="callout" tone="muted">
            點一下＝全部加上；再點一下＝全部拿掉；第三下＝不改。
          </Text>
          {cards ? (
            <>
              <Group title="分類" total={cards} now={of("cat")} plan={tags} onPlan={setTags} more={opt.cats.map((x) => ({ key: `cat:${x}`, label: x }))} make={(x) => ({ key: `cat:${x}`, label: x })} />
              <Group title="品牌" total={cards} now={of("brand")} plan={tags} onPlan={setTags} more={opt.brands.map((b) => ({ key: `brand:${b.id}`, label: b.name }))} />
            </>
          ) : null}
          {look.lessons && look.owner ? <Group title="影片的關鍵字" total={look.lessons} now={look.words} plan={words} onPlan={setWords} more={[]} make={(x) => ({ key: x, label: x })} /> : null}
          {look.lessons ? (
            <FormBlock title="是不是短影音" hint={`勾起來的影片裡，現在有 ${look.shorts} 支是短影音。`}>
              <SegmentTabs options={Object.entries(TURN).map(([key, label]) => ({ key: key as keyof typeof TURN, label }))} value={short} onChange={setShort} />
            </FormBlock>
          ) : null}
        </View>
      )}
    </EditSheet>
  );
}
type GroupProps = { title: string; total: number; now: readonly LibTag[]; plan: Plan; onPlan: (p: Plan) => void; more: readonly Choice[]; /** 清單裡沒有的可以直接打新的。 */ make?: (text: string) => Choice };
function Group({ title, total, now, plan, onPlan, more, make }: GroupProps) {
  const { c, sz, sp } = useTheme();
  const [open, setOpen] = useState(false);
  // 新挑的：原本沒有的，名字另外記著。
  const [fresh, setFresh] = useState<Choice[]>([]);
  const set = (key: string, to: "add" | "drop" | null) => {
    const { [key]: _, ...rest } = plan;
    onPlan(to ? { ...rest, [key]: to } : rest);
  };
  const tap = (t: LibTag) => set(t.key, plan[t.key] === "drop" ? null : plan[t.key] === "add" || t.n === total ? "drop" : "add");
  const pill = { minHeight: sz(44), borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: sp(13), borderWidth: 1.5, maxWidth: "100%" } as const;
  const added = fresh.filter((x) => plan[x.key] === "add" && !now.some((t) => t.key === x.key));
  return (
    <FormBlock title={title}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {now.map((t) => {
          const to = plan[t.key];
          const all = to === "add" || (!to && t.n === total);
          const icon: IconName = to === "drop" ? "ph-x-bold" : all ? "ph-check-bold" : "ph-minus-bold";
          return (
            <Press key={t.key} role="checkbox" aria-checked={to === "drop" ? false : all ? true : "mixed"} label={t.label} onPress={() => tap(t)} style={{ ...pill, borderColor: to === "drop" ? c.danger : all ? c.accent : c.border, backgroundColor: to === "drop" ? c.dangerSoft : all ? c.accentSoft : c.surface }}>
              <Icon name={icon} size={16} color={to === "drop" ? c.danger : all ? c.accentText : c.textMuted} />
              <Text lines={1} bold={!!to} style={{ flexShrink: 1, textDecorationLine: to === "drop" ? "line-through" : "none" }}>
                {t.label}
              </Text>
              {all || to ? null : (
                <Text variant="caption" tone="muted">
                  {t.n}／{total}
                </Text>
              )}
            </Press>
          );
        })}
        {added.map((x) => (
          <Press key={x.key} label={`不加「${x.label}」`} onPress={() => set(x.key, null)} style={{ ...pill, borderColor: c.accent, backgroundColor: c.accentSoft }}>
            <Icon name="ph-plus-bold" size={16} color={c.accentText} />
            <Text bold lines={1} style={{ flexShrink: 1 }}>
              {x.label}
            </Text>
          </Press>
        ))}
        <Press label={`加${title}`} onPress={() => setOpen(true)} style={{ ...pill, borderStyle: "dashed", borderColor: c.accent }}>
          <Icon name="ph-plus-bold" size={16} color={c.accentText} />
          <Text bold tone="accent">
            {now.length || added.length ? "再加" : `加${title}`}
          </Text>
        </Press>
      </View>
      {open ? (
        <BottomSheet title={`加${title}`} tall scroll={false} onClose={() => setOpen(false)}>
          <Find list={more.filter((x) => !now.some((t) => t.key === x.key) && !plan[x.key])} make={make} onPick={(x) => (setFresh([...fresh.filter((y) => y.key !== x.key), x]), set(x.key, "add"))} />
        </BottomSheet>
      ) : null}
    </FormBlock>
  );
}
function Find({ list, make, onPick }: { list: readonly Choice[]; make?: (text: string) => Choice; onPick: (x: Choice) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const name = q.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 20);
  const hits = name ? list.filter((x) => norm(x.label).includes(norm(name))) : list;
  return (
    <View style={{ flex: 1, minHeight: 0, gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder={make ? "打幾個字找，沒有就直接新增" : "打幾個字找"} />
      <SheetScroll>
        {make && name && !list.some((x) => norm(x.label) === norm(name)) ? <SheetRow icon="ph-plus-bold" title={`新增「${name}」`} onPress={() => close(() => onPick(make(name)))} /> : null}
        {hits.slice(0, 200).map((x) => (
          <SheetRow key={x.key} title={x.label} onPress={() => close(() => onPick(x))} />
        ))}
        {hits.length || (make && name) ? null : (
          <Text tone="muted" center style={{ padding: 24 }}>
            {name ? `沒有「${name}」` : make ? "打字就可以新增。" : "沒有其他可以加的了。"}
          </Text>
        )}
      </SheetScroll>
    </View>
  );
}
