/** 挑一支影片傳給他：打幾個字找，或從我看過的裡面挑，只列他也打得開的。用聊天傳，他可以直接回。 */
import { useState } from "react";
import { TileLine } from "@kit/content";
import { useApi, withQuery } from "@kit/data";
import { BottomSheet, EmptyState, ErrorView, Field, IconButton, LoadingRow, SheetScroll, SkeletonRows, Text } from "@kit/ui";
import type { MatePicks, MateWho } from "@shared/walk/team.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { useSettled } from "@/features/find/settled.ts";
import { sendTile, TEAM } from "./team.ts";

export default function SendSheet({ to, onClose }: { to: Pick<MateWho, "id" | "name">; onClose: () => void }) {
  const [text, setText] = useState("");
  const typed = text.trim();
  const q = useSettled(typed, 500);
  const picks = `${TEAM}/${to.id}/picks`;
  const found = useApi<MatePicks>(q ? withQuery(picks, { q }) : null, { keep: true });
  const seen = useApi<MatePicks>(picks, { fresh: 300 });
  const [sent, setSent] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState("");
  const { data, fail } = typed ? found : seen;
  const give = async (t: Tile) => {
    setBusy(t.id);
    if (await sendTile(to, t, "推薦你看這一支：")) setSent((x) => [...x, t.id]);
    setBusy("");
  };
  return (
    <BottomSheet title={`傳影片給${to.name}`} tall onClose={onClose}>
      <Field kind="search" value={text} onChange={setText} placeholder="打幾個字找影片" clearable />
      <SheetScroll>
        {!data ? (
          fail ? <ErrorView fail={fail} compact /> : <SkeletonRows count={5} picture />
        ) : data.items.length ? (
          <>
            {typed ? null : (
              <Text variant="callout" tone="muted">
                你看完的
              </Text>
            )}
            {data.items.map((t) => {
              const done = sent.includes(t.id);
              return (
                <TileLine
                  key={t.id}
                  tile={t}
                  kind={false}
                  href=""
                  onPress={done || busy ? undefined : () => void give(t)}
                  action={
                    busy === t.id ? <LoadingRow size={22} /> : <IconButton icon={done ? "checkmark-circle" : "paper-plane-outline"} label={done ? "已經傳了" : `傳「${t.title}」給他`} disabled={done || !!busy} onPress={() => void give(t)} />
                  }
                />
              );
            })}
          </>
        ) : (
          <EmptyState compact icon="search-outline" title={typed ? "找不到他打得開的影片" : "打幾個字，找一支影片傳給他"} />
        )}
      </SheetScroll>
    </BottomSheet>
  );
}
