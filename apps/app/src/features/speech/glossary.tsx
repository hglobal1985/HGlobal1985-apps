/** 詞庫：正確寫法、常聽錯成什麼。後台的（全站）和我自己的共用這一套，只差網址。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { refresh, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, Field, Icon, lazyPart, List, Pill, Press, SkeletonRows, Text } from "@kit/ui";
import { type SpeechWord, WORD_KIND, type WordKind } from "@shared/speech.ts";
import { norm } from "@shared/text.ts";

const WordSheet = lazyPart(() => import("./word-sheet"));
const PasteSheet = lazyPart(() => import("./paste-sheet"));
const TrySheet = lazyPart(() => import("./try-sheet"));
export type GlossaryPath = "/admin/glossary" | "/me/glossary";
type Got = { items: SpeechWord[]; max: number };

export function Glossary({ path }: { path: GlossaryPath }) {
  const { sp } = useTheme();
  const { width } = useLayout();
  const { data, fail, loading, reload } = useApi<Got>(path, { fresh: 0 });
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<WordKind | "all">("all");
  const [open, setOpen] = useState<SpeechWord | "add" | "paste" | "try" | null>(null);
  const items = useMemo(() => data?.items ?? [], [data]);
  const site = path === "/admin/glossary";
  const hit = useMemo(() => {
    const want = norm(q);
    return items.filter((w) => (kind === "all" || w.kind === kind) && (!want || norm([w.term, w.note, ...w.wrongs].join(" ")).includes(want)));
  }, [items, q, kind]);
  const kinds = useMemo(() => (Object.keys(WORD_KIND) as WordKind[]).map((k) => ({ key: k, label: WORD_KIND[k], count: items.filter((w) => w.kind === k).length })).filter((k) => k.count), [items]);
  if (loading && !data) return <SkeletonRows />;
  if (!data) return <ErrorView fail={fail!} onRetry={reload} />;
  return (
    <View style={{ gap: sp(12) }}>
      <Button fullWidth icon="add" label="新增一個詞" onPress={() => setOpen("add")} />
      {site ? (
        <View style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth variant="secondary" icon="ph-list-plus-bold" label="整批貼上" onPress={() => setOpen("paste")} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth variant="secondary" icon="ph-swap-bold" label="試試看" onPress={() => setOpen("try")} />
          </View>
        </View>
      ) : null}
      {items.length > 8 || q ? <Field kind="search" value={q} onChange={setQ} placeholder="找正確寫法、錯字" /> : null}
      {kinds.length > 1 ? <Chips scroll options={[{ key: "all" as const, label: "全部", count: items.length }, ...kinds]} value={kind} onChange={setKind} /> : null}
      <List
        items={hit}
        keyOf={(w) => w.id}
        rowHeight={74}
        gap={8}
        columns={width >= 1100 ? 3 : width >= 720 ? 2 : 1}
        render={(w) => <Row w={w} onPress={() => setOpen(w)} />}
        empty={
          q || kind !== "all" ? (
            <EmptyState compact icon="ph-book-open-text" title="沒有找到" body="換個說法，或按上面的「新增一個詞」。" />
          ) : (
            <EmptyState icon="ph-book-open-text" title="還沒有任何詞" body="例如正確寫法「紐崔萊」，常聽錯成「牛催來」。加了以後，以前轉好的也會一起換。" />
          )
        }
      />
      {open === "add" || (open && typeof open === "object") ? <WordSheet path={path} word={open === "add" ? null : open} onClose={() => setOpen(null)} /> : null}
      {open === "paste" ? <PasteSheet onDone={() => void refresh(path)} onClose={() => setOpen(null)} /> : null}
      {open === "try" ? <TrySheet onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function Row({ w, onPress }: { w: SpeechWord; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press squeeze="row" onPress={onPress} label={`${w.term}，${WORD_KIND[w.kind]}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: sp(14), paddingVertical: sp(11), minHeight: sp(66) }}>
      <View style={{ flex: 1, minWidth: 0, gap: sp(2) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Text variant="headline" lines={1} style={{ flexShrink: 1 }}>
            {w.term}
          </Text>
          <Pill label={WORD_KIND[w.kind]} />
        </View>
        <Text variant="callout" tone="muted" lines={1}>
          {w.wrongs.length ? `常聽錯：${w.wrongs.join("、")}` : w.hint ? "還沒有聽錯的寫法，轉文字前會先提醒 AI" : "還沒有聽錯的寫法"}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
