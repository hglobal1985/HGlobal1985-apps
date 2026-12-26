/** 短片規則：幾分鐘以內的影片自動算短片。改之前先看哪幾支會變，人指定過的不動（要不要一起改自己勾）。 */
import { useEffect, useState } from "react";
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { Button, Check, ErrorView, flashText, Fold, FormBlock, ListRow, SkeletonRows, Stepper, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { ShortRow, ShortsPage } from "@shared/studio-api.ts";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";

const SHORTS = "/studio/shorts";
export default function ShortsRules() {
  const [max, setMax] = useState<number | null>(null);
  const [look, setLook] = useState<number | null>(null);
  // 一直按＋的時候不要每按一次就問一次。
  useEffect(() => {
    const t = setTimeout(() => setLook(max), 350);
    return () => clearTimeout(t);
  }, [max]);
  const { data, fail, reload, busy } = useApi<ShortsPage>(withQuery(SHORTS, { max: look ?? undefined }), { fresh: 0, keep: true });
  return (
    <AdminScreen code="shorts" onRefresh={reload}>
      {data ? <Cols left={<Rule data={data} max={max ?? data.max} setMax={setMax} wait={busy || look !== max} />} right={<Kinds data={data} />} /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />}
    </AdminScreen>
  );
}
type Props = { data: ShortsPage; max: number; setMax: (n: number | null) => void; wait: boolean };
function Rule({ data, max, setMax, wait }: Props) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const { on, off, manual } = data;
  const total = on.length + off.length + (all ? manual.length : 0);
  const same = max === data.max && !total;
  const save = async () => {
    setBusy(true);
    try {
      const { undo, changed } = await api<{ undo: UndoInfo | null; changed: number }>("PUT", SHORTS, { max, ver: data.ver, manual: all });
      const fresh = () => refresh(SHORTS, "/find", "/courses", "/series");
      setMax(null);
      setAll(false);
      await fresh();
      if (undo) undoBar(undo, fresh);
      else flashText(changed ? `改了 ${changed} 支` : "存好了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <>
      <FormBlock title="幾分鐘以內算短片" hint="短片會標上「短片」，在課程頁排在一起。">
        <Stepper label="長度上限" value={max} onChange={setMax} min={1} max={600} unit="分鐘" />
        <Text tone="muted">
          現在一共 {data.now} 支短片，其中 {data.byHand} 支是人指定的。
        </Text>
      </FormBlock>
      <FormBlock title={total ? `存了以後，${total} 支會變` : "和現在一樣，沒有要變的"}>
        <Rows title="會變成短片" list={on} />
        <Rows title="不再是短片" list={off} />
        <Rows title="人指定過，和規則不一樣" list={manual} note="預設不動" />
        {manual.length ? <Check label="人指定過的也照規則改" sub={`${manual.length} 支會跟著改`} value={all} onChange={setAll} /> : null}
        <Button fullWidth label={same ? "已經是最新的" : "存起來"} disabled={same} loading={busy || wait} onPress={() => void save()} />
      </FormBlock>
      <FormBlock title="照這個順序判斷">
        <Text>1. 整張卡設成「短片」：裡面的影片全部算短片。</Text>
        <Text>2. 在編輯頁自己勾過「短片」的：照勾的。</Text>
        <Text>3. 其他的：照上面的分鐘數。</Text>
      </FormBlock>
    </>
  );
}
function Rows({ title, list, note }: { title: string; list: ShortRow[]; note?: string }) {
  if (!list.length) return null;
  return (
    <Fold title={`${title}（${list.length}）`} sub={note}>
      {list.slice(0, 100).map((x) => (
        <ListRow key={x.id} line dense title={x.title} subtitle={x.course} href={x.path} />
      ))}
      {list.length > 100 ? <Text tone="muted">還有 {list.length - 100} 支，不一一列出來。</Text> : null}
    </Fold>
  );
}
function Kinds({ data }: { data: ShortsPage }) {
  const of = (t: "shorts" | "theme") => data.kinds.filter((x) => x.type === t);
  const say = { shorts: "這些卡不看長度，裡面的影片全部算短片。", theme: "這些卡裡面的教材全部算主題。" };
  return (["shorts", "theme"] as const).map((t) => (
    <FormBlock key={t} title={t === "shorts" ? `整張卡都是短片（${of(t).length}）` : `整張卡都是主題（${of(t).length}）`} hint={`${say[t]}要改，按那一張到編輯頁的「清單類型」。`}>
      {of(t).map((x) => (
        <ListRow key={x.id} line dense title={x.title} subtitle={x.series} href={`/studio/${x.id}`} />
      ))}
      {of(t).length ? null : <Text tone="muted">目前沒有。</Text>}
    </FormBlock>
  ));
}
