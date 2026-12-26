/**
 * 我的：個人資訊卡、四格大的、一列一列的入口、接著看。每一種身分的格子順序在後台「我的」的格子」排。
 * 名片用登入時拿到的資料，一打開就在；數字等 /me 回來再填。
 * 開了「簡單畫面」：只留通行證、報名紀錄、我的最愛、學習紀錄、設定，其他收進「更多」。
 */
import { useRef, useState } from "react";
import { View, type ScrollViewInstance } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useLayout, useTheme } from "@kit/theme";
import { CardRow, Cover } from "@kit/content";
import { Card, ErrorView, Fold, lazyPart, LoginPrompt, OutlinePill, Press, Screen, Section, Skeleton, Text } from "@kit/ui";
import { canAdmin } from "@shared/pages/index.ts";
import { isSuper } from "@shared/member.ts";
import { clock } from "@shared/time.ts";
import { centerTitle } from "@shared/walk/center.ts";
import type { HomeResume } from "@shared/walk/home.ts";
import { ME_BIG, ME_SIMPLE, type MePage as Page } from "@shared/walk/me.ts";
import { useAgain, useAway } from "@/shell/again.ts";
import { still } from "@/shell/still.ts";
import { MeRight } from "@/shell/tab-right.tsx";
import { PersonCard } from "./person-card.tsx";
import { BigTiles, Row, TileRows } from "./tiles.tsx";

const AvatarSheet = lazyPart(() => import("@/features/account/avatar-sheet"));
const FansSheet = lazyPart(() => import("./fans-sheet"));
const LookSheet = lazyPart(() => import("./look-sheet"));

export default still(function MePage() {
  const { state, viewer } = useSession();
  const { simple, sp } = useTheme();
  const { split } = useLayout();
  const { data, fail, reload } = useApi<Page>("/me");
  const todo = useApi<{ n: number }>(viewer && canAdmin(viewer) ? "/todos" : null, { fresh: 60 });
  const box = useRef<ScrollViewInstance>(null);
  const [far, setFar] = useState(false);
  useAway("me", far);
  useAgain("me", () => box.current?.scrollTo({ y: 0, animated: true }));
  const [sheet, setSheet] = useState<"face" | "fans" | "look" | null>(null);

  const guest = state === "guest";
  const keys = data?.tiles ?? [];
  const front = simple ? keys.filter((k) => ME_SIMPLE.includes(k)) : keys.slice(0, ME_BIG);
  const look = { off: data?.off ?? {}, notes: data?.notes ?? {}, guest };
  const waiting = todo.data?.n ?? 0;
  const rows = (
    <View style={{ gap: sp(12) }}>
      {viewer && canAdmin(viewer) ? (
        <Card bare gap={0}>
          <Row icon="grid-outline" title="管理中心" note={waiting ? `${waiting} 件待處理` : undefined} href="/admin" line={false} />
          {isSuper(viewer) ? <Row icon="eye-outline" title="用別人的眼光看" onPress={() => setSheet("look")} /> : null}
        </Card>
      ) : null}
      <TileRows keys={keys.filter((k) => !front.includes(k))} {...look} />
    </View>
  );
  const top = (
    <>
      {viewer ? (
        <PersonCard who={viewer} learn={data?.learn ?? null} camera={!viewer.avatar} onAvatar={() => setSheet("face")} onName={() => go("/me/settings/profile")}>
          <OutlinePill icon="people-outline" text={`${data?.fans ?? 0} 位訂閱者`} onPress={() => setSheet("fans")} />
          <OutlinePill icon="person-circle-outline" text="我的個人頁" href={`/people/${viewer.code ?? viewer.id}`} />
        </PersonCard>
      ) : guest ? (
        <Card>
          <LoginPrompt compact title="登入後，這裡都是你的" body="看到哪裡、收藏的清單、徽章、通行證，換手機都還在。" />
        </Card>
      ) : (
        <Skeleton height={120} radius={16} />
      )}
      {data ? <BigTiles keys={front} {...look} /> : fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <Skeleton height={84} radius={14} />}
      {simple ? (
        <Card bare gap={0}>
          <Row icon="settings-outline" title="設定" href="/me/settings" line={false} />
        </Card>
      ) : null}
      {data?.resume.length && !simple ? <Resume list={data.resume} column={split} /> : null}
    </>
  );
  return (
    <Screen root title="我的" subtitle={viewer?.center ? centerTitle(viewer.center.name) : undefined} right={<MeRight />} width={split ? "wide" : "read"} onRefresh={reload} scrollRef={box} onScroll={(y) => setFar(y > 600)}>
      {split && !simple ? (
        <View style={{ flexDirection: "row", gap: sp(28), alignItems: "flex-start" }}>
          <View style={{ flex: 1, minWidth: 0, gap: sp(16) }}>{top}</View>
          <View style={{ width: 380 }}>{data ? rows : <Skeleton height={500} radius={16} />}</View>
        </View>
      ) : (
        <>
          {top}
          {!data ? <Skeleton height={400} radius={16} /> : simple ? <Fold title="更多">{rows}</Fold> : rows}
        </>
      )}
      {sheet === "face" && viewer ? <AvatarSheet who={viewer} onClose={() => setSheet(null)} /> : null}
      {sheet === "fans" && viewer ? <FansSheet id={viewer.id} onClose={() => setSheet(null)} /> : null}
      {sheet === "look" ? <LookSheet onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
});
/** 接著看：左右滑，按了從上次停的地方繼續。 */
function Resume({ list, column }: { list: HomeResume[]; column: boolean }) {
  const { sp } = useTheme();
  return (
    <Section title="接著看" look="plain" gap={6} more="全部" href="/me/history">
      <CardRow width={168} column={column}>
        {list.map(({ tile, pct }) => (
          <Press key={tile.id} href={tile.path} label={`${tile.title}，看了 ${pct}%`} style={{ gap: sp(6) }}>
            <Cover pic={tile.pic} title={tile.title} tint={tile.tint} w={168} radius={12} time={tile.seconds ? clock(tile.seconds) : ""} progress={pct / 100} />
            <Text variant="callout" bold lines={2}>
              {tile.title}
            </Text>
          </Press>
        ))}
      </CardRow>
    </Section>
  );
}
