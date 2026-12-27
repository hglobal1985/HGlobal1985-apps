/** 沒有搬過去的資料：同一種、同一個原因的放一張卡片，處理好一筆按一下打勾。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Fold, Icon, ListRow, Press, Section, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type AfterPage, type LeftGroup, leftCount } from "@shared/after.ts";
import { AFTER, OLD_SITE } from "./part.ts";

const SHOW = 8;
/** 標示處理好（或還沒）：畫面先換，伺服器說不行再換回來。 */
async function mark(ids: number[], done: boolean): Promise<void> {
  const hit = new Set(ids);
  try {
    let undo: UndoInfo | undefined;
    await mutate<AfterPage>(
      AFTER,
      (p) => ({ ...p, todo: p.todo.map((g) => ({ ...g, items: g.items.map((x) => (hit.has(x.id) ? { ...x, done } : x)) })) }),
      async () => void (undo = (await api<{ undo: UndoInfo }>("POST", `${AFTER}/left`, { ids, done })).undo),
    );
    if (undo) undoBar(undo, () => void refresh(AFTER));
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}
export function Left({ p }: { p: AfterPage }) {
  const { sp } = useTheme();
  const n = leftCount(p);
  const open = p.todo.filter((g) => g.items.some((x) => !x.done));
  const done = p.todo.filter((g) => g.items.every((x) => x.done));
  return (
    <View style={{ gap: sp(14) }}>
      <Section title="沒有搬過去的資料" look="plain" count={n || null}>
        {open.length ? (
          open.map((g) => <Group key={g.key} g={g} />)
        ) : (
          <Card>
            <Text variant="callout" tone="muted">
              {p.at ? "都處理好了，沒有要重新設定的。" : "搬家以後，沒有搬過去的資料會列在這裡。"}
            </Text>
          </Card>
        )}
      </Section>
      {done.length ? (
        <Fold title="處理好了" count={done.length}>
          {done.map((g) => (
            <Group key={g.key} g={g} />
          ))}
        </Fold>
      ) : null}
      {p.fine.length ? (
        <Fold title="不用處理的" count={p.fine.reduce((a, g) => a + g.items.length, 0)} sub="帳號、課程已經不在了，搬過去也用不到">
          {p.fine.map((g) => (
            <Line key={g.key} head={`${g.what} ${g.items.length} 筆`} body={g.why} />
          ))}
        </Fold>
      ) : null}
      {p.gone.length ? (
        <Fold title="整份不搬的舊資料" count={p.gone.length} sub="舊的資料庫整份留著，要找還找得到">
          {p.gone.map((g) => (
            <Line key={g.name} body={g.why} />
          ))}
        </Fold>
      ) : null}
      <Card gap={0}>
        <ListRow title="舊版封存" subtitle="舊網站每一頁的樣子，想把舊的功能加回來時看" icon="ph-clock-counter-clockwise" href={OLD_SITE} />
      </Card>
      {p.notes.length ? (
        <Fold title="搬家時的備註" count={p.notes.length}>
          {p.notes.map((t) => (
            <Line key={t} body={t} />
          ))}
        </Fold>
      ) : null}
    </View>
  );
}
function Line({ head, body }: { head?: string; body: string }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(2), paddingVertical: sp(6) }}>
      {head ? (
        <Text variant="callout" bold>
          {head}
        </Text>
      ) : null}
      <Text variant="caption" tone="muted">
        {body}
      </Text>
    </View>
  );
}
function Group({ g }: { g: LeftGroup }) {
  const { sp } = useTheme();
  const [all, setAll] = useState(false);
  const left = g.items.filter((x) => !x.done);
  const list = all ? g.items : g.items.slice(0, SHOW);
  return (
    <Card gap={sp(8)}>
      <View style={{ gap: sp(3) }}>
        <Text variant="headline">{`${g.what}・${left.length ? `還有 ${left.length} 筆` : `${g.items.length} 筆都好了`}`}</Text>
        <Text variant="callout" tone="muted">{`為什麼沒搬：${g.why}`}</Text>
        <Text variant="callout" bold tone="accent">{`怎麼補：${g.redo}`}</Text>
      </View>
      <View>
        {list.map((x) => (
          <Tick key={x.id} name={x.name} done={x.done} onPress={() => void mark([x.id], !x.done)} />
        ))}
        {g.items.length > SHOW && !all ? <Button variant="ghost" fullWidth label={`看全部 ${g.items.length} 筆`} onPress={() => setAll(true)} /> : null}
      </View>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {left.length > 1 ? (
          <View style={{ flex: 1 }}>
            <Button variant="secondary" fullWidth label="全部處理好了" onPress={() => void mark(left.map((x) => x.id), true)} />
          </View>
        ) : null}
        {g.path ? (
          <View style={{ flex: 1 }}>
            <Button fullWidth label="去那一頁" href={g.path} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
function Tick({ name, done, onPress }: { name: string; done: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press label={`${name}，${done ? "處理好了" : "還沒處理"}`} squeeze="row" onPress={onPress}>
      <View style={{ minHeight: sz(48), flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Icon name={done ? "ph-check-circle-fill" : "ph-circle"} size={26} color={done ? c.success : c.textMuted} />
        <Text style={{ flex: 1, textDecorationLine: done ? "line-through" : "none" }} tone={done ? "muted" : undefined}>
          {name}
        </Text>
      </View>
    </Press>
  );
}
