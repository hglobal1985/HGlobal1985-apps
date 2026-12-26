/** 誰綁了官方 LINE：新的在前，打名字找。解除以後他存過的檔案都還在，只是 LINE 傳來的不會再存進去；按錯了五秒內可以復原。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useMore, withQuery } from "@kit/data";
import { Avatar, Button, Card, EmptyState, ErrorView, Field, flashText, ListRow, Pill, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import type { LineBindRow } from "@shared/line.ts";
import { dayText, twDay } from "@shared/time.ts";
import { whoText } from "../parts/person-pick.tsx";

const AT = "/admin/line/binds";
export default function Binds({ total }: { total: number }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // 打字停一下才去找，不用每打一個字問一次。
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { items, loading, fail, more, loadingMore, reload } = useMore<LineBindRow>(withQuery(AT, { q: q || undefined }), { fresh: 0 });
  const drop = async (x: LineBindRow) => {
    setBusy(x.person.id);
    try {
      const { undo } = await api<{ undo?: UndoInfo }>("DELETE", `${AT}/${x.person.id}`);
      await refresh("/admin/line");
      if (undo) undoBar(undo, () => refresh("/admin/line"));
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Field kind="search" label={`找人（一共 ${total} 個 LINE）`} value={text} onChange={setText} placeholder="名字或 TW 編號" />
      {loading && !items.length ? (
        <SkeletonRows />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState compact icon="chatbubbles-outline" title={q ? `「${q}」還沒有綁 LINE` : "還沒有人綁定"} />
      ) : (
        <Card gap={0}>
          {items.map((x, i) => (
            <ListRow
              key={x.person.id}
              line={i < items.length - 1}
              title={x.person.name}
              subtitle={whoText(x.person)}
              note={`${dayText(twDay(Date.parse(x.at)))}綁的・存了 ${x.files} 個檔案${x.lines > 1 ? `・${x.lines} 個 LINE` : ""}`}
              leading={<Avatar name={x.person.name} src={x.person.avatar} />}
              right={x.locked ? <Pill icon="lock-closed" label="永久不可改" /> : <Button size="small" variant="danger" label="解除" loading={busy === x.person.id} disabled={!!busy} onPress={() => void drop(x)} />}
            />
          ))}
        </Card>
      )}
      {more ? (
        <View style={{ alignItems: "center" }}>
          <Button variant="secondary" label="看更多" loading={loadingMore} onPress={more} />
        </View>
      ) : null}
    </>
  );
}
