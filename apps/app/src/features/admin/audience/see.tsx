/** 看得到什麼：①找課的每一區 ②系列卡、品牌卡 ③內容種類 ④額外可看 ⑤排除。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Field, Fold, FormBlock, Icon, lazyPart, Press, Switch, SwitchRow, Text } from "@kit/ui";
import { bandOn, isNewBand, topicVideos, type BookBand } from "@shared/audience.ts";
import { HEADS, HEAD_LABEL, type CourseHead } from "@shared/gate.ts";
import { KIND_LABEL } from "@shared/member.ts";
import { norm } from "@shared/text.ts";
import type { Topic } from "@shared/topics.ts";
import { editRule, type Part } from "./part.ts";
import { Picks } from "./picks.tsx";

const CoursesSheet = lazyPart(() => import("./courses-sheet"));
const TopicSheet = lazyPart(() => import("./topic-sheet"));

export function See(p: Part) {
  const [list, setList] = useState(false);
  return (
    <>
      <Heads {...p} />
      <Bands {...p} />
      <Topics {...p} />
      <Picks {...p} side="extra" />
      <Picks {...p} side="deny" />
      <Button variant="secondary" fullWidth icon="list-outline" label={`${KIND_LABEL[p.kind]}可以看、不能看哪幾堂`} onPress={() => setList(true)} />
      {list ? <CoursesSheet {...p} onClose={() => setList(false)} /> : null}
    </>
  );
}
function Heads(p: Part) {
  const rule = p.doc.audience[p.kind];
  const n = (h: string) => p.book.courses.filter((c) => c.head === h).length;
  return (
    <FormBlock title="找課的每一區" hint="上架的課每個人在找課都看得到標題和封面，這一頁決定的是能不能打開來看。關掉的那一區，找課不會出現，裡面的課也都打不開。相簿還要在「找課的標題列」打開才會出現。">
      <View>
        {HEADS.map((h) => (
          <SwitchRow key={h} label={HEAD_LABEL[h]} sub={n(h) ? `${n(h)} 堂課` : undefined} value={rule.heads[h]} onChange={(v) => editRule(p, (r) => ({ heads: { ...r.heads, [h]: v } }))} />
        ))}
      </View>
    </FormBlock>
  );
}
const GROUP: Record<CourseHead, string> = { courses: `${HEAD_LABEL.courses}的系列`, amway: `${HEAD_LABEL.amway}的系列`, brands: `${HEAD_LABEL.brands}的品牌` };
function Bands(p: Part) {
  const [q, setQ] = useState("");
  const rule = p.doc.audience[p.kind];
  const hit = p.book.bands.filter((b) => norm(b.title).includes(norm(q)));
  const news = p.kind === "partner" ? 0 : p.book.bands.filter((b) => isNewBand(rule, b.key)).length;
  const set = (list: BookBand[], v: boolean) => editRule(p, (r) => ({ bands: { ...r.bands, ...Object.fromEntries(list.map((b) => [b.key, v])) } }));
  return (
    <FormBlock title="系列卡、品牌卡" hint={news ? `有 ${news} 張新的卡片還沒設定過，先當作不能看。` : "一張卡片裡的課，一起決定能不能打開來看。"}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找系列、品牌" />
      <View>
        {(Object.keys(GROUP) as CourseHead[]).map((h) => {
          const list = hit.filter((b) => b.head === h);
          if (!list.length) return null;
          const on = list.filter((b) => bandOn(p.kind, rule, b.key)).length;
          return (
            <Fold key={`${h}${q ? "q" : ""}`} title={GROUP[h]} sub={`可以看 ${on}／${list.length}`} defaultOpen={!!q}>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button size="small" variant="ghost" label={on === list.length ? "全部不能看" : "全部可以看"} onPress={() => set(list, on !== list.length)} />
              </View>
              {list.map((b) => (
                <SwitchRow key={b.key} label={b.title} sub={[`${b.n} 堂課`, p.kind !== "partner" && isNewBand(rule, b.key) ? "新的，還沒設定" : ""].filter(Boolean).join("・")} value={bandOn(p.kind, rule, b.key)} onChange={(v) => set([b], v)} />
              ))}
            </Fold>
          );
        })}
      </View>
    </FormBlock>
  );
}
function Topics(p: Part) {
  const { c, sp, sz } = useTheme();
  const rule = p.doc.audience[p.kind];
  const [open, setOpen] = useState<Topic | "new" | null>(null);
  const n = useMemo(() => topicVideos(p.book, p.doc.topics), [p.book, p.doc.topics]);
  return (
    <FormBlock title="內容種類" hint="用標籤把影片分成幾種。關掉的那一種，不管放在哪一張卡片裡都打不開。">
      <View>
        {p.doc.topics.groups.map((g) => (
          <View key={g.id} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56) }}>
            <Press squeeze="row" label={`修改「${g.name}」`} onPress={() => setOpen(g)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(52) }}>
              <View style={{ width: sz(18), height: sz(18), borderRadius: 6, backgroundColor: g.color }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text bold lines={1} style={{ flexShrink: 1 }}>
                    {g.name}
                  </Text>
                  <Icon name="create-outline" size={16} color={c.textMuted} />
                </View>
                <Text variant="caption" tone="muted">
                  {n.get(g.id) ?? 0} 支影片
                </Text>
              </View>
            </Press>
            <Switch label={g.name} value={rule.topics[g.id] ?? true} onChange={(v) => editRule(p, (r) => ({ topics: { ...r.topics, [g.id]: v } }))} />
          </View>
        ))}
      </View>
      <Button variant="ghost" icon="add" label="新增一種" onPress={() => setOpen("new")} />
      {open ? <TopicSheet {...p} topic={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </FormBlock>
  );
}
