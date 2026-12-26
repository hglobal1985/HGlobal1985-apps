/** 從「我的雲端」挑檔案傳出去：照資料夾看，也可以搜尋。 */
import { useState } from "react";
import { useApi, withQuery } from "@kit/data";
import { Button, EmptyState, ErrorView, Field, List, SkeletonRows } from "@kit/ui";
import { fileIcon } from "../studio/pics.ts";
import { FILE_KINDS } from "@shared/links.ts";
import type { LockerFile, LockerMine, LockerSearch, LockerView } from "@shared/locker.ts";
import { sizeText } from "@shared/text.ts";
import { useLate } from "./late.ts";
import { PickRow, PickSheet } from "./pick-rows.tsx";
import type { Sink } from "./sink.ts";

export default function CloudPick({ to, onClose, onSent }: { to: Sink; onClose: () => void; onSent: () => void }) {
  const [folder, setFolder] = useState("");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<LockerFile[]>([]);
  const q = useLate(text.trim());
  const mine = useApi<LockerMine>("/locker/me", { fresh: 60 });
  const view: LockerView | null | undefined = mine.data?.view;
  const inside = useApi<LockerView>(folder && view ? withQuery(`/locker/of/${view.locker.who.id}`, { folder }) : null, { keep: true });
  const found = useApi<LockerSearch>(q ? withQuery("/locker/search", { q, scope: "mine" }) : null, { keep: true });
  const here = view?.folders.find((f) => f.id === folder);
  const folders = q ? [] : (view?.folders ?? []).filter((f) => f.parent === folder);
  const files = q ? (found.data?.files ?? []) : ((folder ? inside.data?.files : view?.files) ?? []).filter((f) => f.folder === folder);
  const toggle = (f: LockerFile) => setPicked((l) => (l.some((x) => x.id === f.id) ? l.filter((x) => x.id !== f.id) : [...l, f].slice(-20)));
  const send = () => {
    to.cloud(picked);
    onSent();
  };
  const fail = q ? found.fail : (mine.fail ?? inside.fail);
  return (
    <PickSheet title={here ? here.name : "我的雲端"} n={picked.length} word={to.word} onSend={send} onClose={onClose}>
      <Field kind="search" icon="search" placeholder="搜尋我的雲端" value={text} onChange={setText} />
      {here && !q ? <Button variant="ghost" size="small" icon="chevron-back" label="回上一層" onPress={() => setFolder(here.parent)} /> : null}
      {folders.map((f) => (
        <PickRow key={f.id} icon="folder" title={f.name} onPress={() => setFolder(f.id)} />
      ))}
      {!mine.data && fail ? (
        <ErrorView compact fail={fail} onRetry={() => void mine.reload()} />
      ) : mine.loading || (folder && inside.loading) ? (
        <SkeletonRows count={5} />
      ) : (
        <List
          items={files}
          keyOf={(f) => f.id}
          rowHeight={64}
          empty={folders.length ? null : <EmptyState compact icon="cloud-outline" title={q ? `找不到「${q}」` : "這裡還沒有檔案"} />}
          render={(f) => <PickRow title={f.name} sub={[FILE_KINDS[f.kind]?.label, sizeText(f.bytes)].filter(Boolean).join("・")} pic={f.thumb} icon={fileIcon(f.kind)[0]} on={picked.some((x) => x.id === f.id)} onPress={() => toggle(f)} />}
        />
      )}
    </PickSheet>
  );
}
