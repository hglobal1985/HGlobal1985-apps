/** 標籤（品牌＋課程的分類）：每一個的圖、圖示、短網址；上面是別人申請的新標籤。 */
import { useState } from "react";
import { View } from "react-native";
import { refresh, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, EmptyState, ErrorView, Field, Fold, lazyPart, ListRow, Section, SkeletonRows, Text } from "@kit/ui";
import type { DepotAdmin, DepotAsk, DepotTag, DepotTagEdit } from "@shared/depot.ts";
import { bytesText } from "@shared/locker.ts";
import { isSuper } from "@shared/member.ts";
import { norm } from "@shared/text.ts";
import { agoText } from "@shared/time.ts";
import { DEPOT_API, KIND_WORD, times, TOUCHED } from "./part.ts";
import { TagPic } from "./pics.tsx";
import { act } from "./twins.tsx";

const TagSheet = lazyPart(() => import("./tag-sheet"));
const AddSheet = lazyPart(() => import("./tag-add"));
type Kind = DepotTag["kind"];
/** 標籤多的時候先列這麼多，其他的按一下再出來。 */
const FEW = 40;

export function Tags({ d, first }: { d: DepotAdmin; first: number }) {
  const { sp } = useTheme();
  const boss = isSuper(useViewer());
  const { data, fail, loading, reload } = useApi<{ items: DepotTagEdit[] }>(`${DEPOT_API}/tags`, { fresh: 0 });
  const [kind, setKind] = useState<Kind | "all">("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(first);
  const [add, setAdd] = useState(false);
  if (loading) return <SkeletonRows />;
  if (!data) return <ErrorView fail={fail!} onRetry={reload} />;
  const nums = new Map(d.tags.map((t) => [t.no, t]));
  const words = norm(q);
  const list = data.items.filter((t) => (kind === "all" || t.kind === kind) && (!words || [t.name, t.slug ?? "", t.emoji].some((x) => x && norm(x).includes(words))));
  const now = data.items.find((t) => t.no === open);
  const count = (k: Kind) => data.items.filter((t) => t.kind === k).length;
  return (
    <View style={{ gap: sp(16) }}>
      <Asks boss={boss} />
      <View style={{ gap: sp(10) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Field kind="search" value={q} onChange={setQ} placeholder="找名字或短網址" />
          </View>
          <Button variant="secondary" icon="add" label="新增" disabled={!boss} onPress={() => setAdd(true)} />
        </View>
        {boss ? null : (
          <Text variant="caption" tone="muted">
            只有超級管理員可以新增標籤；在前台整理檔案時可以申請。
          </Text>
        )}
        <Chips value={kind} onChange={setKind} options={[{ key: "all", label: "全部", count: data.items.length }, { key: "brand", label: "品牌", count: count("brand") }, { key: "cat", label: "分類", count: count("cat") }]} />
      </View>
      {list.length ? (
        (["brand", "cat"] as const).map((k) => <Group key={k} kind={k} all={!!words} list={list.filter((t) => t.kind === k)} nums={nums} open={setOpen} />)
      ) : (
        <EmptyState icon="ph-tag-bold" title={q ? `沒有「${q}」` : "還沒有標籤"} body={q ? "換個說法找找看。" : "課程寫了品牌或分類，就會自動變成標籤。"} />
      )}
      {now ? <TagSheet key={now.no} t={now} onClose={() => setOpen(0)} /> : null}
      {add ? <AddSheet onDone={(no) => void refresh(DEPOT_API).then(() => setOpen(no))} onClose={() => setAdd(false)} /> : null}
    </View>
  );
}
type Nums = Map<number, DepotAdmin["tags"][number]>;
function Group({ kind, list, nums, all, open }: { kind: Kind; list: DepotTagEdit[]; nums: Nums; all: boolean; open: (no: number) => void }) {
  const [more, setMore] = useState(false);
  if (!list.length) return null;
  // 品牌照後台排的順序；分類很多，檔案多的排前面。
  const rows = kind === "brand" ? list : [...list].sort((a, z) => z.n - a.n);
  const shown = all || more ? rows : rows.slice(0, FEW);
  return (
    <Section title={KIND_WORD[kind]} count={list.length} look="plain">
      <Card gap={0}>
        {shown.map((t, i) => {
          const x = nums.get(t.no);
          return (
            <ListRow
              key={t.no}
              line={i < shown.length - 1}
              leading={<TagPic t={t} />}
              title={[t.name, t.emoji].filter(Boolean).join(" ")}
              subtitle={t.slug ? `/tag/${t.slug}` : `/tag/${t.no}（還沒有短網址）`}
              note={x ? [`${times(t.n)} 個檔案`, x.bytes ? bytesText(x.bytes) : "", x.downloads ? `下載 ${times(x.downloads)} 次` : "", x.subs ? `${times(x.subs)} 人訂閱` : ""].filter(Boolean).join("・") : "還沒有檔案用到"}
              onPress={() => open(t.no)}
            />
          );
        })}
        {shown.length < rows.length ? <Button variant="ghost" size="small" label={`看全部 ${rows.length} 個`} onPress={() => setMore(true)} /> : null}
      </Card>
    </Section>
  );
}
/** 管理員整理檔案時想要的新標籤：等超級管理員決定。 */
function Asks({ boss }: { boss: boolean }) {
  const { data } = useApi<{ items: DepotAsk[] }>(`${DEPOT_API}/asks`, { fresh: 0 });
  const wait = data?.items.filter((x) => x.state === "wait") ?? [];
  const done = data?.items.filter((x) => x.state !== "wait") ?? [];
  if (!wait.length && !done.length) return null;
  return (
    <>
      {wait.length ? (
        <Section title="有人想要新的標籤" count={wait.length} look="plain">
          <Card gap={0}>
            {wait.map((x, i) => (
              <Ask key={x.id} x={x} boss={boss} line={i < wait.length - 1} />
            ))}
          </Card>
        </Section>
      ) : null}
      {done.length ? (
        <Fold title="決定過的申請" count={done.length}>
          {done.map((x) => (
            <ListRow key={x.id} dense title={`${KIND_WORD[x.kind]}「${x.name}」`} subtitle={`${x.by.name}・${agoText(x.at)}`} right={<Text variant="callout" tone={x.state === "ok" ? "success" : "muted"}>{x.state === "ok" ? "新增了" : "沒有新增"}</Text>} />
          ))}
        </Fold>
      ) : null}
    </>
  );
}
function Ask({ x, boss, line }: { x: DepotAsk; boss: boolean; line: boolean }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState("");
  const say = async (ok: boolean) => {
    setBusy(ok ? "ok" : "no");
    await act(`${DEPOT_API}/asks/${encodeURIComponent(x.id)}`, { ok });
    setBusy("");
    void refresh(...TOUCHED);
  };
  return (
    <View style={{ gap: sp(8), paddingVertical: sp(10), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View>
        <Text bold>
          {KIND_WORD[x.kind]}「{x.name}」
        </Text>
        <Text variant="callout" tone="muted">
          {[x.by.name, x.file ? `要貼在「${x.file.name}」` : "", agoText(x.at)].filter(Boolean).join("・")}
        </Text>
      </View>
      {boss ? (
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" label="不用" loading={busy === "no"} disabled={!!busy} onPress={() => void say(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" label="新增" loading={busy === "ok"} disabled={!!busy} onPress={() => void say(true)} />
          </View>
        </View>
      ) : (
        <Text variant="caption" tone="muted">
          等超級管理員決定
        </Text>
      )}
    </View>
  );
}
