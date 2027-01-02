/** NAS 一次不見太多影片：多半是 NAS 或同步出問題，先不下架，由他決定。「NAS 影片庫」和「微信影片分類」都看得到。 */
import { api } from "@kit/data";
import { Button, Card, flashFail, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { FilmsGone } from "@shared/reel-films.ts";

export function Gone({ ask, again }: { ask: NonNullable<FilmsGone["ask"]>; again: () => void }) {
  const agree = async () => {
    try {
      undoBar((await api<{ undo: UndoInfo }>("POST", "/admin/nas/gone", { n: ask.n })).undo, again);
      again();
    } catch (e) {
      flashFail(e);
    }
  };
  return (
    <Card>
      <Text bold>{`NAS 一次少了 ${ask.n} 支影片（原本 ${ask.total} 支），先沒有下架`}</Text>
      <Text tone="muted">不是你刪的：請檢查 NAS 和雲端同步，影片回來就沒事了。是你刪的：按「確定下架」。</Text>
      <Button variant="secondary" label={`確定下架 ${ask.n} 支`} onPress={() => void agree()} />
    </Card>
  );
}
