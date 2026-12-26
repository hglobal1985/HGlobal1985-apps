/** 排行榜：比學習時數。個人（我的中心、全站）、中心（總時數、平均每人）；本週、本月、累計。只列前幾名，自己的名次另外寫在最上面。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Card, Chips, EmptyState, ErrorView, Icon, ListRow, MemberOnly, Screen, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { hoursText, RANK_SPANS, type RankBoard, type RankPage as Page, type RankRow, type RankSpan } from "@shared/walk/rank.ts";

type Board = "mine" | "all" | "total" | "avg";
export default function RankPage() {
  return (
    <Screen title="排行榜" up="/home" crown>
      <MemberOnly title="登入後就能看排行榜" body="看看這個星期誰最用功。" icon="trophy">
        <Boards />
      </MemberOnly>
    </Screen>
  );
}
function Boards() {
  const [span, setSpan] = useState<RankSpan>("week");
  const [board, setBoard] = useState<Board>("mine");
  const { data: d, fail, loading, reload } = useApi<Page>(`/rank?span=${span}`, { keep: true });
  if (loading) return <SkeletonRows count={7} />;
  if (!d) return <ErrorView fail={fail} onRetry={reload} />;
  if (!d.on) return <EmptyState icon="trophy" title="排行榜暫時沒有開放" />;
  // 沒有中心的人直接看全站。
  const now: Board = board === "mine" && !d.people.mine ? "all" : board;
  const list: RankBoard = now === "mine" ? d.people.mine! : now === "all" ? d.people.all : d.centers[now];
  const people = now === "mine" || now === "all";
  return (
    <>
      <SegmentTabs value={span} onChange={setSpan} options={(Object.keys(RANK_SPANS) as RankSpan[]).map((key) => ({ key, label: RANK_SPANS[key] }))} />
      <Chips
        value={now}
        onChange={setBoard}
        options={[...(d.people.mine ? [{ key: "mine" as const, label: d.center?.name ?? "我的中心" }] : []), { key: "all" as const, label: "全站" }, { key: "total" as const, label: "各中心" }, { key: "avg" as const, label: "中心平均" }]}
      />
      <Me board={list} what={people ? "你" : (d.center?.name ?? "你的中心")} />
      {list.rows.length ? (
        <Card gap={0}>
          {list.rows.map((r) => (
            <Row key={r.id} r={r} avg={now === "avg"} />
          ))}
        </Card>
      ) : (
        <EmptyState compact icon="trophy" title="這段時間還沒有人上榜" body="看一支影片就會出現在這裡。" />
      )}
      <Text variant="caption" tone="muted" center>
        {[span === "week" ? "每週一重新開始" : span === "month" ? "每個月一號重新開始" : "從第一天累積到現在", now === "avg" ? `未滿 ${d.minPeople} 人的中心不排平均` : "只算真的播放過的時間"].join("・")}
      </Text>
    </>
  );
}
function Me({ board, what }: { board: RankBoard; what: string }) {
  const { c, sp } = useTheme();
  const me = board.me;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), borderRadius: 16, padding: sp(14), backgroundColor: c.warningSoft, borderWidth: 1, borderColor: c.gold }}>
      <Icon name="ph-trophy-fill" size={36} color={c.gold} />
      <View style={{ flex: 1 }}>
        <Text variant="headline">{me ? `${what}是第 ${me.place} 名` : `${what}還沒有上榜`}</Text>
        <Text variant="callout" tone="muted">
          {!me ? "看一支影片就會開始算" : me.gap > 0 ? `${hoursText(me.seconds)}・離前一名還差 ${hoursText(me.gap)}` : `${hoursText(me.seconds)}・目前第一名`}
        </Text>
      </View>
    </View>
  );
}
/** 前三名是金、銀、銅的獎章，其他的寫數字。 */
function Row({ r, avg }: { r: RankRow; avg: boolean }) {
  const { c, sz, dark } = useTheme();
  const medal = [c.gold, dark ? "#C9CED3" : "#9AA3AB", dark ? "#D49A6A" : "#B4703A"][r.place - 1]; // 規矩例外：銀牌、銅牌只有這裡用
  return (
    <ListRow
      title={r.name}
      subtitle={r.sub}
      highlight={r.me}
      href={r.path ?? undefined}
      leading={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: sz(34), alignItems: "center" }}>
            {medal ? <Icon name="ph-medal-fill" size={30} color={medal} /> : <Text bold tone="muted">{r.place}</Text>}
          </View>
          <Avatar name={r.name} src={r.pic} size={42} />
        </View>
      }
      right={
        <Text bold tone="accent">
          {avg ? `平均 ${hoursText(r.seconds)}` : hoursText(r.seconds)}
        </Text>
      }
    />
  );
}
