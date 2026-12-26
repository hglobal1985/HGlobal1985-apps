/** 上台的人：認成哪一位會員、改名字和其他寫法、人物照、兩種寫法合成一位。教材上的名字、個人頁、問 AI 都看這裡。 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, Chips, confirmDanger, EmptyState, ErrorView, Field, flashText, IconButton, lazyPart, List, ListRow, Section, SkeletonRows, Text } from "@kit/ui";
import type { SpeakerHint, SpeakerList, SpeakerRow } from "@shared/people.ts";
import { AdminScreen } from "../screen.tsx";
import { fresh, PATH, send } from "./act.ts";
import { countText, type Look, linkText, looksOf, pick } from "./say.ts";

const PersonSheet = lazyPart(() => import("./person-sheet"));
/** 建議先列幾位，其他的按「全部列出來」。 */
const HINTS = 5;

export default function Speakers() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data, fail, reload } = useApi<SpeakerList>(PATH, { fresh: 0 });
  const [open, setOpen] = useState<string | null>(id ?? null);
  const [look, setLook] = useState<Look>("all");
  const [q, setQ] = useState("");
  const items = data?.items ?? [];
  const one = items.find((x) => x.id === open);
  return (
    <AdminScreen code="speakers" count={data?.hints.length || undefined} sub={items.length ? `一共 ${items.length} 位` : undefined} width="read" onRefresh={reload}>
      {!data ? (
        fail ? (
          <ErrorView fail={fail} onRetry={reload} />
        ) : (
          <SkeletonRows picture />
        )
      ) : (
        <>
          <Hints list={data} />
          <Field kind="search" value={q} onChange={setQ} placeholder="找名字、其他寫法、會員" />
          <Chips scroll options={looksOf(items)} value={look} onChange={setLook} />
          <List
            items={pick(items, look, q)}
            keyOf={(x) => x.id}
            rowHeight={84}
            empty={<EmptyState compact icon="ph-microphone-stage-fill" title={q ? "找不到這一位" : "這一類沒有人"} body={q ? "換一個字試試，或換成「全部」再找。" : undefined} />}
            render={(x) => <ListRow line title={x.name} subtitle={linkText(x)} note={countText(x)} leading={<Avatar name={x.name} src={x.pic} size={48} />} onPress={() => setOpen(x.id)} />}
          />
        </>
      )}
      {one && data ? <PersonSheet x={one} list={data} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
/** 名字一模一樣、會員裡又只有一位這樣叫的：按「是他」就認好。 */
function Hints({ list }: { list: SpeakerList }) {
  const { sp } = useTheme();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const { hints } = list;
  const rowOf = (h: SpeakerHint): SpeakerRow | undefined => list.items.find((x) => x.id === h.id);
  const yes = async (h: SpeakerHint) => {
    setBusy(h.id);
    await send("PUT", `/${h.id}/member`, { member: h.member.id });
    setBusy("");
  };
  /** 一位一位送：中間有一位不行，前面的照樣算數。 */
  const every = async () => {
    if (!(await confirmDanger(`照建議認 ${hints.length} 位`, "名字一樣的上台的人，會全部認成那一位會員。認錯了，可以打開那一位按「解除」。", "全部照建議認"))) return;
    let done = 0;
    let why = "";
    for (const h of hints) {
      setBusy(h.id);
      try {
        await api("PUT", `${PATH}/${h.id}/member`, { member: h.member.id });
        done += 1;
      } catch (e) {
        why = errorText(e);
        break;
      }
    }
    setBusy("");
    await fresh();
    flashText(why ? `認好了 ${done} 位。${why}` : `認好了 ${done} 位`, why ? "bad" : "good");
  };
  if (list.unsure)
    return (
      <Text variant="callout" tone="muted">
        會員中心暫時沒有回答，「可能是哪一位會員」等一下再看。
      </Text>
    );
  if (!hints.length) return null;
  return (
    <Section title="可能是這位會員" count={hints.length} right={hints.length > 1 ? <Button size="small" variant="secondary" label="全部照建議認" disabled={!!busy} onPress={() => void every()} /> : undefined}>
      <Card>
        {(all ? hints : hints.slice(0, HINTS)).map((h) => (
          <ListRow
            key={h.id}
            title={h.member.name}
            subtitle={[h.member.rankName, h.member.center].filter(Boolean).join("・")}
            note={`上台的「${rowOf(h)?.name ?? ""}」・${rowOf(h) ? countText(rowOf(h)!) : ""}`}
            leading={<Avatar name={h.member.name} src={h.member.avatar} size={44} />}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
                <Button size="small" label="是他" loading={busy === h.id} disabled={!!busy} onPress={() => void yes(h)} />
                <IconButton icon="close" label={`${h.member.name}不是他`} disabled={!!busy} onPress={() => void send("POST", `/${h.id}/skip`, { member: h.member.id })} />
              </View>
            }
          />
        ))}
        {hints.length > HINTS && !all ? <Button variant="ghost" label={`全部列出來（${hints.length} 位）`} onPress={() => setAll(true)} /> : null}
      </Card>
    </Section>
  );
}
