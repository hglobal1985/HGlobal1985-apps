/** 邀請成果：點了幾次、幾位註冊、幾位填好資料；註冊的人、哪些連結被打開過、每一次點擊。 */
import { View } from "react-native";
import type { RequestError } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, EmptyState, ErrorView, Fold, FormBlock, ListRow, personHref, Pill, SkeletonRows, Text } from "@kit/ui";
import type { InvitedOne } from "@shared/id-api.ts";
import { CLICK_LABEL, type ClickKind, type InviteLink, type InviteStats } from "@shared/invite.ts";
import { agoText, dayText, twDay, whenText } from "@shared/time.ts";

export function Results({ data, fail, reload }: { data: InviteStats | undefined; fail: RequestError | null; reload: () => unknown }) {
  if (!data) return <FormBlock title="邀請成果">{fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={3} />}</FormBlock>;
  const { people } = data;
  return (
    <>
      <FormBlock title="邀請成果" hint="你所有帶邀請碼的連結合在一起算。">
        <View style={{ flexDirection: "row" }}>
          <Num n={data.clicks} label="點了幾次" sub={`最近 30 天 ${data.clicks30} 次`} />
          <Num n={people?.total ?? null} label="註冊" />
          <Num n={people?.done ?? null} label="填好資料" />
        </View>
        {people ? people.list.length ? <People list={people.list} /> : <EmptyState compact icon="people-outline" title="還沒有人從你的連結註冊" /> : <Text tone="muted">註冊的人數等一下再看，會員中心忙線中。</Text>}
      </FormBlock>
      {data.links.length ? (
        <FormBlock title="被打開過的連結">
          <View>
            {data.links.map((x, i) => (
              <ListRow key={x.path} title={titleOf(x)} subtitle={kindsOf(x)} note={`最近一次 ${agoText(x.at)}`} href={x.path || undefined} dense line={i < data.links.length - 1} />
            ))}
          </View>
          <Fold title="每一次點擊" count={data.recent.length}>
            <View>
              {data.recent.map((x, i) => (
                <ListRow key={`${x.at}${i}`} title={titleOf(x)} subtitle={`${whenText(x.at)}・${CLICK_LABEL[x.kind]}`} dense line={i < data.recent.length - 1} />
              ))}
            </View>
          </Fold>
        </FormBlock>
      ) : null}
    </>
  );
}
const titleOf = (x: { path: string; title: string }): string => x.title || (x.path.startsWith("/join/") ? "註冊連結" : x.path || "以前的連結");
/** 「12 次：事業經營者 3、還沒登入 9」 */
const kindsOf = (x: InviteLink): string => {
  const list = (Object.entries(x.kinds) as [ClickKind, number][]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${CLICK_LABEL[k]} ${n}`);
  return `${x.clicks} 次：${list.join("、")}`;
};
function Num({ n, label, sub }: { n: number | null; label: string; sub?: string }) {
  const { fs, sp } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", gap: sp(2) }}>
      <Text bold tone="accent" style={{ fontSize: fs(28), lineHeight: fs(36) }}>
        {n ?? "–"}
      </Text>
      <Text variant="callout">{label}</Text>
      {sub ? (
        <Text variant="caption" tone="muted" center>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}
function People({ list }: { list: InvitedOne[] }) {
  return (
    <View>
      {list.map((p, i) => (
        <ListRow
          key={p.id}
          leading={<Avatar name={p.name} src={p.avatar} size={42} />}
          title={p.name}
          subtitle={`${dayText(twDay(Date.parse(p.at)))}註冊`}
          right={<Pill tone={p.done ? "success" : "muted"} label={p.done ? "已填好資料" : "還沒填完"} />}
          href={personHref(p)}
          dense
          line={i < list.length - 1}
        />
      ))}
    </View>
  );
}
