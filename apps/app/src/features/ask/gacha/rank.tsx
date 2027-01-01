/** 扭蛋連點排行榜（杜杜龍 2027-01-01）：上面那一條寫自己這週點了幾下、第幾名；按了看這一週的前幾名、上週前三名和他們得到的問 AI 次數。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { BottomSheet, Card, EmptyState, ErrorView, Icon, MemberOnly, Press, SkeletonRows, Text } from "@kit/ui";
import { prizeLine, type TapBoard, tapLine, type TapRow } from "@shared/tap-board.ts";
import { PlaceRow } from "../../achieve/place-row.tsx";
import { sendTaps, TAP_BOARD, tally } from "./tally.ts";

/** 扭蛋最上面那一條：自己佔一列，不蓋在蛋上面。 */
export function RankStrip() {
  const { sp } = useTheme();
  const [open, setOpen] = useState(false);
  const member = useSession().viewer;
  const { data: d } = useApi<TapBoard>(member ? TAP_BOARD : null, { keep: true });
  const more = tally.use();
  useEffect(() => () => void sendTaps(), []);
  if (d && !d.on) return null;
  const say = d ? tapLine(d.me, more, d.won) : "登入後點扭蛋，比這週誰點最多";
  return (
    <>
      <Press
        label={`連點排行榜：${say}`}
        onPress={() => (void sendTaps(), setOpen(true))}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: sp(8), paddingHorizontal: sp(14), paddingVertical: 4, backgroundColor: gacha.white, borderBottomWidth: 3, borderColor: gacha.ink }}
      >
        <Icon name="ph-trophy-fill" size={22} color={gacha.caps[0]![1]} />
        <Text bold lines={1} style={{ flex: 1, color: gacha.ink }}>
          {say}
        </Text>
        <Text bold style={{ color: gacha.ink }}>
          排行榜
        </Text>
        <Icon name="chevron-forward" size={18} color={gacha.ink} />
      </Press>
      {open ? <RankSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}
export function RankSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="扭蛋連點排行榜" subtitle="比這一週誰點最多，每週一重新開始" tall onClose={onClose}>
        <MemberOnly title="登入後就能上榜" body="點扭蛋就會開始算。" icon="trophy">
          <Board />
        </MemberOnly>
    </BottomSheet>
  );
}
function Board() {
  const { sp } = useTheme();
  const { data: d, fail, loading, reload } = useApi<TapBoard>(TAP_BOARD, { keep: true });
  // 一打開就拿最新的名次：剛剛點的已經在前一步報上去了。
  const sent = tally.use((n) => !n);
  useEffect(() => {
    if (sent) void reload();
  }, [sent, reload]);
  if (loading) return <SkeletonRows count={6} />;
  if (!d) return <ErrorView fail={fail} onRetry={reload} />;
  if (!d.on) return <EmptyState compact icon="trophy" title="排行榜暫時沒有開放" />;
  return (
    <View style={{ gap: sp(14) }}>
      <Text bold>{tapLine(d.me, 0, d.won)}{d.me.best > 1 ? `；最長連點 ${d.me.best} 下` : ""}</Text>
      {prizeLine(d.prizes) ? <Gift say={`每週${prizeLine(d.prizes)}`} /> : null}
      {d.rows.length ? <Rows list={d.rows} /> : <EmptyState compact icon="trophy" title="這週還沒有人上榜" body="點扭蛋，你就是第一名。" />}
      {d.last.length ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="headline">上週前三名</Text>
          <Rows list={d.last} />
        </View>
      ) : null}
    </View>
  );
}
/** 這週會送什麼：一行，前面一個禮物。 */
function Gift({ say }: { say: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingHorizontal: sp(12), paddingVertical: sp(8), borderRadius: 12, backgroundColor: c.accentSoft }}>
      <Icon name="gift" size={22} color={c.accentText} />
      <Text bold tone="accent" lines={1} style={{ flex: 1 }}>
        {say}
      </Text>
    </View>
  );
}
const Rows = ({ list }: { list: readonly TapRow[] }) => (
  <Card gap={0}>
    {list.map((r) => (
      <PlaceRow key={r.id} r={r} say={r.prize ? `送 ${r.prize} 次` : `${r.n.toLocaleString("en-US")} 下`} />
    ))}
  </Card>
);
