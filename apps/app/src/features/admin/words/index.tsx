/** 影片的關鍵字：新的詞留用、不要、併在一起。不看也照樣用，所以沒有「一定要處理」的壓力。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, Field, flashText, Icon, lazyPart, Press, ProgressBar, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { norm } from "@shared/text.ts";
import { nearWord, type WordRow, type WordsPage, type WordsRead, type WordState } from "@shared/words.ts";
import { AdminScreen } from "../screen.tsx";
import { decide, WORDS } from "./part.ts";

const WordSheet = lazyPart(() => import("./word-sheet"));
const TABS: { key: WordState; label: string; none: string; body: string }[] = [
  { key: "new", label: "還沒看過", none: "都看過了", body: "AI 讀到新的詞，會先放在這裡；不看也照樣會用。" },
  { key: "on", label: "留用", none: "還沒有留用的詞", body: "在「還沒看過」按「留用」，或自己幫影片加一個詞。" },
  { key: "off", label: "不要", none: "沒有不要的詞", body: "不要的詞不會再拿來推薦短影音，之後隨時可以加回來。" },
];

export default function Words() {
  const { data, fail, loading, reload } = useApi<WordsPage>(WORDS, { fresh: 0, poll: 60 });
  const [tab, setTab] = useState<WordState>("new");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rows = data?.rows ?? [];
  const mine = rows.filter((r) => (q ? norm([r.word, ...r.also].join(" ")).includes(norm(q)) : r.state === tab));
  const now = TABS.find((t) => t.key === tab)!;
  const picked = rows.find((r) => r.word === open);
  return (
    <AdminScreen code="words" onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Read r={data.read} />
          <Field kind="search" value={q} onChange={setQ} placeholder="找關鍵字" />
          {q ? null : <SegmentTabs options={TABS.map((t) => ({ key: t.key, label: `${t.label} ${rows.filter((r) => r.state === t.key).length}` }))} value={tab} onChange={setTab} />}
          {!q && tab === "new" && mine.length > 1 ? <Button fullWidth variant="secondary" icon="checkmark-done" label={`這 ${mine.length} 個全部留用`} onPress={() => void decide({ act: "all" })} /> : null}
          {mine.length ? (
            <CardGrid min={280} max={3}>
              {mine.map((r) => (
                <Word key={r.word} r={r} rows={rows} onOpen={() => setOpen(r.word)} />
              ))}
            </CardGrid>
          ) : (
            <EmptyState icon="pricetags-outline" title={q ? `沒有「${q}」這個詞` : now.none} body={q ? "換個說法找找看。" : now.body} />
          )}
        </>
      )}
      {picked ? <WordSheet r={picked} rows={rows} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
/** 讀到哪裡了。 */
function Read({ r }: { r: WordsRead }) {
  const { sp } = useTheme();
  const { width } = useLayout();
  const [busy, setBusy] = useState(false);
  const rest = r.left + r.stuck;
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `${WORDS}/read`);
      flashText("開始讀了，幾分鐘後回來看");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
    void refresh(WORDS);
  };
  return (
    <Card gap={10}>
      <View style={{ flexDirection: width >= 520 ? "row" : "column", alignItems: width >= 520 ? "center" : "stretch", gap: sp(12) }}>
        <View style={{ flex: width >= 520 ? 1 : undefined, gap: sp(4) }}>
          <Text bold>{rest ? `讀好 ${r.all - rest} 支，還有 ${rest} 支` : `${r.all} 支影片都讀過了`}</Text>
          <Text variant="caption" tone="muted">
            {[r.tr ? `其中 ${r.tr} 支看過逐字稿再讀一次，比較準` : "目前都是看標題讀的，逐字稿做好後會自動再讀一次", r.stuck ? `${r.stuck} 支試了三次讀不出來` : "", rest ? "每半小時自動接著讀，用免費額度" : ""].filter(Boolean).join("；")}
          </Text>
        </View>
        {rest ? <Button size="small" variant="secondary" icon="sparkles" label="現在就讀" loading={busy} onPress={() => void go()} /> : null}
      </View>
      {rest ? <ProgressBar value={r.all ? (r.all - rest) / r.all : 0} label="讀好幾成" /> : null}
    </Card>
  );
}
/** 一個詞：幾支影片、例子；還沒看過的直接按「留用」「不要」。 */
function Word({ r, rows, onOpen }: { r: WordRow; rows: WordRow[]; onOpen: () => void }) {
  const { c, sp } = useTheme();
  const near = useMemo(() => nearWord(rows, r), [rows, r]);
  const fresh = r.state === "new";
  return (
    <Card bare>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), paddingRight: sp(12) }}>
        <Press squeeze="row" label={`${r.word}，${r.n} 支影片`} onPress={onOpen} style={{ flex: 1, minWidth: 0, paddingLeft: sp(16), paddingVertical: sp(12) }}>
          <Text variant="headline" lines={1}>
            {r.word}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {[r.n ? `${r.n} 支影片` : "沒有影片在用", r.also.length ? `也算：${r.also.join("、")}` : r.eg ? r.eg.title : ""].filter(Boolean).join("・")}
          </Text>
        </Press>
        {fresh ? (
          <>
            <Button size="small" variant="ghost" label="不要" onPress={() => void decide({ act: "off", word: r.word })} />
            <Button size="small" label="留用" onPress={() => void decide({ act: "on", word: r.word })} />
          </>
        ) : (
          <Icon name="chevron-forward" size={18} color={c.textMuted} />
        )}
      </View>
      {fresh && near ? (
        <View style={{ paddingHorizontal: sp(12), paddingBottom: sp(12) }}>
          <Button fullWidth size="small" variant="secondary" icon="git-merge-outline" label={`和「${near}」很像，併在一起`} onPress={() => void decide({ act: "into", word: r.word, to: near })} />
        </View>
      ) : null}
    </Card>
  );
}
