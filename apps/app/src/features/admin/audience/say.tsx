/** 說一句話就能改：「公益多一點」「培訓 10 支」「訪客不要出現事業」。讀懂了先放進草稿，按發布才生效。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { feel } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { Button, Chips, Field, FormBlock, Text } from "@kit/ui";
import { VoiceButton } from "@kit/voice";
import { reelItems, type AudienceDoc } from "@shared/audience.ts";
import { WATCH_LABEL } from "@shared/member.ts";
import { applySay, parseSay, type SayAnswer, type SayChange } from "@shared/topic-say.ts";
import type { Part } from "./part.ts";

type Answer = { changes: SayChange[]; miss: string[]; before: AudienceDoc; /** AI 說它會怎麼改。 */ reply: string } | { lost: string };
const LOST = "這句話看不懂，換個說法試試，例如「公益多一點」「培訓 10 支」「不要出現事業」。";
export function Say({ book, doc, kind, edit, dirty }: Part & { dirty: boolean }) {
  const { c, sp, sz } = useTheme();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  // 前面說過的話：「再多一點」這種接著講的，AI 才知道在說什麼。
  const [said, setSaid] = useState<string[]>([]);
  const names = doc.topics.groups.map((g) => g.name);
  const tips = [names[1] ? `${names[1]}多一點` : "", names[0] ? `${names[0]} 10 支` : "", "全部恢復平常"].filter(Boolean);
  const run = async (words: string) => {
    if (!words.trim() || busy) return;
    let got = parseSay(words, doc.topics, book.tags, kind);
    if (!got) {
      setBusy(true);
      try {
        got = await api<SayAnswer>("POST", "/admin/audience/say", { text: words, who: kind, ...doc, said });
      } catch (e) {
        got = { ops: [], reply: errorText(e) };
      }
      setBusy(false);
    }
    if (!got.ops.length) {
      feel("error");
      return setAnswer({ lost: got.reply || LOST });
    }
    const r = applySay(doc.topics, got.ops, (k) => reelItems(book, doc, k), book.tags);
    edit((d) => ({ ...d, topics: r.doc }));
    setAnswer({ changes: r.changes, miss: r.miss, before: doc, reply: got.reply });
    setSaid([...said, words].slice(-3));
    setText("");
    feel("done");
  };
  return (
    <FormBlock title="說一句話就能改" hint="沒有講是哪一種身分，就改現在這一種。">
      <Field value={text} onChange={setText} placeholder="例如：消費者公益多一點，培訓 10 支" onEnter={() => void run(text)} max={100} right={<VoiceButton onText={setText} onEnd={(t) => void run(t)} />} />
      <Chips options={tips.map((t) => ({ key: t, label: t }))} value={null} onChange={(t) => void run(t)} />
      <Button label={busy ? "想一下…" : "照這句話改"} icon="sparkles" loading={busy} disabled={!text.trim()} onPress={() => void run(text)} />
      {answer && "lost" in answer ? <Text tone="danger">{answer.lost}</Text> : null}
      {answer && !("lost" in answer) && (dirty || !answer.changes.length) ? (
        <View {...({ dataSet: { in: "pop" } } as object)} style={{ gap: sp(8), backgroundColor: c.surfaceMuted, borderRadius: 16, padding: sp(14) }}>
          <Text bold>{answer.changes.length ? "改好了，按「發布」才會生效" : "和現在一樣，沒有東西要改"}</Text>
          {answer.reply ? <Text variant="callout">{answer.reply}</Text> : null}
          {answer.changes.map((x) => (
            <View key={`${x.who}${x.id}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
              <View style={{ width: sz(14), height: sz(14), borderRadius: 5, backgroundColor: x.color }} />
              <Text variant="callout" style={{ flex: 1 }}>
                {WATCH_LABEL[x.who]}「{x.name}」{x.from} 支 → {x.to} 支
              </Text>
            </View>
          ))}
          {answer.miss.length ? (
            <Text variant="caption" tone="danger">
              找不到：{answer.miss.join("、")}
            </Text>
          ) : null}
          {answer.changes.length ? (
            <View style={{ alignItems: "flex-start" }}>
              <Button
                size="small"
                variant="secondary"
                label="復原這一句"
                onPress={() => {
                  edit((d) => ({ ...d, topics: answer.before.topics }));
                  setAnswer(null);
                }}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </FormBlock>
  );
}
