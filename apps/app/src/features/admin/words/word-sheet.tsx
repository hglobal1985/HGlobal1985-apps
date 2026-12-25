/** 一個關鍵字：哪些影片有、換寫法、和別的詞併在一起、把併過的拆開。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, ErrorLine, Field, Icon, IconButton, lazyPart, ListRow, Press, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import { norm } from "@shared/text.ts";
import { cleanWord, type WordLesson, type WordRow } from "@shared/words.ts";
import { decide, WORDS } from "./part.ts";

const LessonSheet = lazyPart(() => import("./lesson-sheet"));

export default function WordSheet({ r, rows, onClose }: { r: WordRow; rows: WordRow[]; onClose: () => void }) {
  const { sp } = useTheme();
  const { data, error, reload } = useApi<{ items: WordLesson[] }>(r.n ? `${WORDS}/lessons?word=${encodeURIComponent(r.word)}` : null, { fresh: 0 });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <BottomSheet tall title={r.word} subtitle={r.n ? `${r.n} 支影片` : "沒有影片在用"} onClose={onClose}>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {r.state === "off" ? null : <Do variant="ghost" label="不要這個詞" act={() => decide({ act: "off", word: r.word })} />}
        {r.state === "on" ? null : <Do label={r.state === "off" ? "加回來" : "留用"} act={() => decide({ act: "on", word: r.word })} />}
      </View>
      {r.eg?.quote ? (
        <Card gap={6}>
          <Text variant="caption" tone="muted">
            AI 從《{r.eg.title}》的這一段看到的
          </Text>
          <Text>「{r.eg.quote}」</Text>
        </Card>
      ) : null}
      {r.also.length ? <Also r={r} /> : null}
      <Merge r={r} rows={rows} />
      {r.n ? (
        <View style={{ gap: sp(4) }}>
          <Text bold>有這個詞的影片</Text>
          {error ? <ErrorLine message={error} onRetry={reload} /> : null}
          {data ? data.items.map((l) => <ListRow key={l.id} dense line title={l.title} subtitle={l.course} onPress={() => setOpen(l.id)} />) : error ? null : <SkeletonRows count={3} />}
        </View>
      ) : null}
      {open ? <LessonSheet id={open} onClose={() => setOpen(null)} /> : null}
    </BottomSheet>
  );
}
/** 做完就關上，下面的清單會跟著變。 */
function Do({ label, variant, act }: { label: string; variant?: "ghost"; act: () => Promise<boolean> }) {
  const close = useSheetDismiss();
  return (
    <View style={{ flex: 1 }}>
      <Button fullWidth variant={variant} label={label} onPress={() => close(() => void act())} />
    </View>
  );
}
function Also({ r }: { r: WordRow }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  return (
    <View style={{ gap: sp(8) }}>
      <Text bold>這些也算「{r.word}」</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
        {r.also.map((w) => (
          <View key={w} style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.surfaceMuted, borderRadius: 12, paddingLeft: sp(12), minHeight: sz(42) }}>
            <Text>{w}</Text>
            <IconButton icon="close" label={`把「${w}」拆開，自己一個`} color={c.textMuted} onPress={() => close(() => void decide({ act: "split", word: w }))} />
          </View>
        ))}
      </View>
    </View>
  );
}
/** 打字：有一樣的就併過去，沒有就是換一個寫法。 */
function Merge({ r, rows }: { r: WordRow; rows: WordRow[] }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const w = cleanWord(q);
  const hit = q ? rows.filter((x) => x.word !== r.word && x.state !== "off" && norm([x.word, ...x.also].join(" ")).includes(norm(q))).slice(0, 12) : [];
  const same = rows.some((x) => x.word === w || x.also.includes(w));
  const into = (to: string) => close(() => void decide({ act: "into", word: r.word, to }));
  return (
    <View style={{ gap: sp(8) }}>
      <Field label="併進別的詞，或換一個寫法" value={q} onChange={setQ} placeholder="例如：淨水" max={24} clearable hint="併過去以後，兩個詞的影片算在一起；之後可以再拆開。" />
      {hit.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
          {hit.map((x) => (
            <Press key={x.word} onPress={() => into(x.word)} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(42), borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: sp(12) }}>
              <Icon name="git-merge-outline" size={16} color={c.textMuted} />
              <Text>{x.word}</Text>
              <Text variant="caption" tone="muted">
                {x.n}
              </Text>
            </Press>
          ))}
        </View>
      ) : null}
      {w && !same && w !== r.word ? <Button size="small" variant="secondary" label={`改成寫「${w}」`} onPress={() => into(w)} /> : null}
    </View>
  );
}
