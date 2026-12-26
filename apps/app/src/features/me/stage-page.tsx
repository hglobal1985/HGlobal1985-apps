/** 上台紀錄（/me/stage）：我上台分享過的，一堂一列，最近的在前面。 */
import { LessonLine } from "@kit/content";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { EmptyState, ErrorView, List, LoginPrompt, Screen, SkeletonRows } from "@kit/ui";
import type { MeStage } from "@shared/walk/me.ts";

export default function StagePage() {
  const { viewer, state } = useSession();
  const { data, fail, reload } = useApi<MeStage>(viewer ? "/me/stage" : null);
  return (
    <Screen title="上台紀錄" subtitle={data?.items.length ? `${data.items.length} 堂` : undefined} up="/me" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後看你的上台紀錄" body="在哪一天、分享了什麼，都會收在這裡。" />
      ) : fail && !data ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : !data ? (
        <SkeletonRows count={5} picture />
      ) : (
        <List
          items={data.items}
          keyOf={(l) => l.id}
          rowHeight={96}
          render={(l) => <LessonLine row={l} where={false} />}
          empty={
            data.person ? (
              <EmptyState icon="mic-outline" title="還沒有上台的影片" body="你的分享上架以後，會自己出現在這裡。" />
            ) : (
              <EmptyState icon="mic-outline" title="還沒有找到你的上台紀錄" body="上過台、影片也上架了，這裡卻是空的，多半是影片上寫的名字還沒有和你的帳號接起來。請跟中心的課務說一聲，接好以後馬上就會出現。" />
            )
          }
        />
      )}
    </Screen>
  );
}
