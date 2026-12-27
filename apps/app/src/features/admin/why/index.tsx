/**
 * 為什麼看不到：會員說「我看不到、打不開」時，選這個人、選那一堂課（或貼上他傳來的網址），一關一關告訴你差在哪，並帶你去改的地方。
 * 別的頁可以先帶好：/admin/why?who=會員編號&course=課程編號&lesson=教材編號
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { attempt, go } from "@kit/layers";
import { setViewAs, useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, Field, FormBlock, Icon, Img, ListRow, SkeletonRows, Text } from "@kit/ui";
import type { WhyItem, WhyPage } from "@shared/admin.ts";
import type { WhyKey } from "@shared/gate-why.ts";
import { isSuper, KIND_LABEL } from "@shared/member.ts";
import { PersonLine, PersonPick } from "../parts/person-pick.tsx";
import { AdminScreen } from "../screen.tsx";

const WHY = "/admin/why";
type Query = { who?: string; course?: string; lesson?: string };

export default function Why() {
  const start = useLocalSearchParams<Query>();
  const [ask, setAsk] = useState<Query>({ who: start.who, course: start.course, lesson: start.lesson });
  const ready = !!ask.who && !!ask.course;
  const { data, fail, loading, reload } = useApi<WhyPage>(ready ? withQuery(WHY, ask) : null, { fresh: 0, keep: true });
  // 選好的樣子：先用按到的那一列，結果回來就用結果的
  const [who, setWho] = useState<WhyPage["who"]>(null);
  const [item, setItem] = useState<WhyItem | null>(null);
  const shownWho = who ?? data?.who ?? null;
  const shownItem = item ?? data?.item ?? null;
  return (
    <AdminScreen code="why" width="read" onRefresh={ready ? reload : undefined}>
      <FormBlock title="誰">
        {ask.who === "guest" ? (
          <ListRow title="還沒登入的人" subtitle={`和「${KIND_LABEL.outsider}」看到的一樣`} leading={<Icon name="person-circle-outline" size={44} />} right={<Change />} onPress={() => setAsk((a) => ({ ...a, who: undefined }))} />
        ) : ask.who && shownWho ? (
          <PersonLine p={shownWho} onChange={() => (setWho(null), setAsk((a) => ({ ...a, who: undefined })))} />
        ) : ask.who && loading ? (
          <SkeletonRows />
        ) : (
          <>
            <PersonPick path={`${WHY}/people`} onPick={(p) => (setWho(p), setAsk((a) => ({ ...a, who: p.id })))} />
            <View style={{ alignItems: "flex-start" }}>
              <Button size="small" variant="ghost" icon="person-circle-outline" label="還沒登入的人" onPress={() => (setWho(null), setAsk((a) => ({ ...a, who: "guest" })))} />
            </View>
          </>
        )}
      </FormBlock>
      <FormBlock title="哪一堂課、哪一支影片">
        {ask.course && shownItem ? (
          <ItemRow x={shownItem} right={<Change />} onPress={() => (setItem(null), setAsk((a) => ({ who: a.who })))} />
        ) : ask.course && loading ? (
          <SkeletonRows />
        ) : (
          <ItemPick onPick={(x) => (setItem(x), setAsk((a) => ({ ...a, course: x.course, lesson: x.lesson ?? undefined })))} />
        )}
      </FormBlock>
      {!ready ? null : fail ? <ErrorView fail={fail} onRetry={() => void reload()} /> : data && !loading ? <Result data={data} who={ask.who!} /> : <SkeletonRows />}
    </AdminScreen>
  );
}
const Change = () => (
  <Text variant="callout" bold tone="accent">
    換一個
  </Text>
);
function ItemRow({ x, right, onPress }: { x: WhyItem; right?: ReactNode; onPress: () => void }) {
  const { sz } = useTheme();
  return <ListRow title={x.title} subtitle={x.sub} leading={<Img src={x.pic?.src} w={96} ratio={16 / 9} radius={8} style={{ width: sz(72) }} />} right={right} onPress={onPress} />;
}
function ItemPick({ onPick }: { onPick: (x: WhyItem) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data, loading } = useApi<{ items: WhyItem[] }>(q ? withQuery(`${WHY}/items`, { q }) : null, { keep: true });
  return (
    <View style={{ gap: 8 }}>
      <Field kind="search" label="課名、影片名，或貼上他傳來的網址" value={text} onChange={setText} placeholder="打幾個字，或貼上網址" paste />
      {q && data ? data.items.map((x) => <ItemRow key={`${x.course}${x.lesson}`} x={x} onPress={() => onPick(x)} />) : null}
      {q && data && !data.items.length && !loading ? (
        <Text variant="callout" tone="muted">
          找不到，換幾個字，或直接貼上網址試試。
        </Text>
      ) : null}
    </View>
  );
}

/** 去哪裡改：每一關各自的地方；沒有權限去的就不出現。 */
function fixOf(key: WhyKey, d: WhyPage, boss: boolean): { label: string; href: string } | null {
  if (key === "audience") return boss ? { label: "去改這種身分看得到什麼", href: `/admin/audience?kind=${d.who?.kind ?? "outsider"}` } : null;
  if (key === "enroll") return { label: "看報名和待辦", href: "/admin" };
  return d.edit && key !== "free" ? { label: "去改這一堂的設定", href: `/studio/${d.edit}` } : null;
}
function Result({ data: d, who }: { data: WhyPage; who: string }) {
  const { c, sp } = useTheme();
  const boss = isSuper(useViewer());
  const head = d.open ? (d.see ? "看得到，也打得開" : "清單裡找不到，但是從連結打得開") : d.see ? "看得到，但是打不開" : "看不到，也打不開";
  const name = d.who?.name ?? "還沒登入的人";
  return (
    <>
      <Card style={{ gap: sp(6), borderWidth: 2, borderColor: d.open ? c.success : c.danger, backgroundColor: d.open ? c.successSoft : c.dangerSoft }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Icon name={d.open ? "checkmark-circle" : "close-circle"} size={34} color={d.open ? c.success : c.danger} />
          <Text variant="headline" style={{ flex: 1 }}>{`${name}${head}`}</Text>
        </View>
        {d.text ? <Text variant="callout">{`他打開時，畫面上寫：「${d.text}」`}</Text> : null}
        {d.note ? <Text variant="callout" bold>{d.note}</Text> : null}
      </Card>
      <Card style={{ gap: sp(14) }}>
        {d.rows.map((r) => {
          const fix = r.ok ? null : fixOf(r.key, d, boss);
          return (
            <View key={r.key + r.title} style={{ flexDirection: "row", gap: sp(10) }}>
              <Icon name={r.ok ? "checkmark-circle" : "close-circle"} size={24} color={r.ok ? c.success : c.danger} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text bold>{r.title}</Text>
                <Text variant="callout" tone={r.ok ? "muted" : undefined}>
                  {r.say}
                </Text>
                {fix ? (
                  <View style={{ alignItems: "flex-start" }}>
                    <Button size="small" variant="secondary" label={fix.label} onPress={() => go(fix.href)} />
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </Card>
      {boss ? (
        <View style={{ alignItems: "flex-start" }}>
          <Button
            variant="secondary"
            icon="eye-outline"
            label={`用${d.who ? "他的" : "還沒登入的"}身分打開看看`}
            onPress={() =>
              attempt(() => {
                setViewAs(who === "guest" ? "kind:guest" : `member:${who}`);
                go(d.item.path);
              })
            }
          />
        </View>
      ) : null}
    </>
  );
}
