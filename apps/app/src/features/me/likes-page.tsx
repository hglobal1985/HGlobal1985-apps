/** 按讚的內容（/me/likes）：影片、短影音、照片、檔案，最近按的在前面；按大拇指收回，可以復原。 */
import { TileLine } from "@kit/content";
import { api, errorText, refresh, useMore } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, flashText, IconButton, List, LoginPrompt, Screen, SkeletonRows, undoBar } from "@kit/ui";
import type { LikedItem } from "@shared/walk/me.ts";

const PATH = "/me/likes";
export default function LikesPage() {
  const { c } = useTheme();
  const { viewer, state } = useSession();
  const { items, first, more, fail, reload } = useMore<LikedItem>(viewer ? PATH : null);
  const set = (x: LikedItem, on: boolean) => api("POST", "/like", { ...x.like, on }).then(() => refresh(PATH));
  const drop = (x: LikedItem) =>
    set(x, false).then(() => undoBar("已經收回讚", () => set(x, true)), (e: unknown) => flashText(errorText(e), "bad"));
  return (
    <Screen title="按讚的內容" up="/me" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後，按過的讚都在這裡" body="想再看一次，不用重新找。" />
      ) : fail && !first ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : !first ? (
        <SkeletonRows count={6} picture />
      ) : (
        <List
          items={items}
          keyOf={(x) => `${x.like.kind}:${x.like.id}`}
          rowHeight={96}
          more={more}
          render={(x) => <TileLine tile={x.tile} kind={x.tile.kind !== "lesson"} action={<IconButton icon="thumbs-up" label={`收回「${x.tile.title}」的讚`} color={c.accentText} onPress={() => void drop(x)} />} />}
          empty={<EmptyState icon="thumbs-up-outline" title="還沒有按過讚" body="看到喜歡的影片、照片，按個讚就會收在這裡。" action={<Button variant="secondary" label="去看短影音" href="/" />} />}
        />
      )}
    </Screen>
  );
}
