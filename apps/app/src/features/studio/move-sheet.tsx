/** 搬教材：移到這張卡的別的區塊、搬（或複製）到別張卡、挑教材搬進某個區塊、排區塊的順序。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, choiceSheet, Field, flashFail, Icon, IconButton, type IconName, Press, SheetRow, SheetScroll, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { CardPick } from "@shared/studio-api.ts";
import { FULL } from "@shared/studio.ts";
import { act, blockName, moveLessons, toFiles } from "./actions.ts";
import { CardBlocks } from "./block-form.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { addBlock, blockIds, blockOf, fulls, listed, moveTo, shownGroups, shownIn, sortBlocks } from "./order.ts";
import { publish, stale } from "./publish.ts";

// ───────────── 這幾筆要移到哪裡 ─────────────
export function MoveSheet() {
  const desk = useDesk();
  const ids = desk.moving.use();
  const [away, setAway] = useState<"move" | "copy" | null>(null);
  if (!ids?.length) return null;
  const shut = () => (setAway(null), desk.moving.set(null));
  return away ? (
    <BottomSheet title={away === "move" ? "搬到哪一張卡" : "複製到哪一張卡"} tall scroll={false} onClose={shut}>
      <CardBlocks path="/studio/cards" skip={desk.id} onPick={(card, block) => void send(card, block)} />
    </BottomSheet>
  ) : (
    <BottomSheet title={ids.length > 1 ? `${ids.length} 筆移到哪裡` : "移到哪裡"} onClose={() => desk.moving.set(null)}>
      <Blocks ids={ids} onAway={setAway} />
    </BottomSheet>
  );
  async function send(card: CardPick, block: string) {
    if (!ids) return;
    // 別張卡是馬上搬的，要用網站上的那一份：先把這次的修改發布出去。
    if (!(await publish(desk, { quiet: true }))) return;
    const copy = away === "copy";
    shut();
    try {
      const r = await api<{ moved: number; undo: { id: string; label: string } | null }>("POST", "/studio/lessons/move", { ids, from: desk.id, to: { course: card.id, block }, copy });
      desk.picked.set(null);
      await desk.reload();
      stale(card.id);
      if (r.undo) undoBar(`${copy ? "複製" : "搬"}了 ${r.moved} 筆到《${card.title}》`, async () => {
        await api("POST", `/undo/${r.undo!.id}`);
        stale(card.id);
        await desk.reload();
      });
    } catch (e) {
      flashFail(e);
    }
  }
}
function Blocks({ ids, onAway }: { ids: readonly string[]; onAway: (how: "move" | "copy") => void }) {
  const desk = useDesk();
  const close = useSheetDismiss();
  const d = desk.doc;
  const now = new Set(ids.map((id) => blockOf(d.order, id)));
  const same = now.size === 1 ? [...now][0]! : null;
  const go = (block: string) =>
    close(() => {
      moveLessons(desk, ids, block);
      desk.picked.set(null);
    });
  const list = shownGroups(d).filter((g) => g.block !== FULL && (g.block || g.lessons.length || same !== ""));
  const saved = !desk.fresh;
  return (
    <View>
      {list.map((g) => (
        <SheetRow key={g.block} icon="ph-list-bullets-bold" title={g.block ? blockName(d, g.block) : "不放在任何區塊"} count={g.lessons.length || null} why={g.block === same ? "現在就在這裡" : d.blocks[g.block]?.link ? "這個區塊的內容來自別張卡" : undefined} onPress={() => go(g.block)} />
      ))}
      <SheetRow
        icon="ph-plus-bold"
        title="放進新的區塊"
        onPress={() =>
          close(() => {
            act(desk, `${ids.length} 筆放進新的區塊`, (doc) => {
              const made = addBlock(doc);
              return { ...made.doc, order: moveTo(made.doc, ids, made.id) };
            });
            const made = blockIds(desk.doc.order).at(-1);
            desk.picked.set(null);
            if (made) desk.open.set({ on: "block", id: made });
          })
        }
      />
      {saved ? <SheetRow icon="ph-arrow-square-out-bold" title="搬到別張卡" subtitle="馬上生效；讚和留言跟著走" chevron onPress={() => onAway("move")} /> : null}
      {saved ? <SheetRow icon="ph-copy-bold" title="複製到別張卡" subtitle="兩張都有" chevron onPress={() => onAway("copy")} /> : null}
    </View>
  );
}

// ───────────── 挑教材搬進這個區塊 ─────────────
export function GatherSheet() {
  const desk = useDesk();
  const to = desk.gather.use();
  if (to === null) return null;
  return (
    <BottomSheet title={`移到「${blockName(desk.doc, to)}」`} subtitle="勾要移過來的教材，會照原本的先後接在最後面" tall scroll={false} closeLabel={false} onClose={() => desk.gather.set(null)}>
      <Gather to={to} />
    </BottomSheet>
  );
}
function Gather({ to }: { to: string }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const d = desk.doc;
  const [q, setQ] = useState("");
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const word = q.trim().toLowerCase();
  const groups = useMemo(() => shownGroups(d).filter((g) => g.block !== FULL && g.lessons.length).map((g) => ({ ...g, lessons: g.lessons.filter((id) => !word || (d.lessons[id]?.title ?? "").toLowerCase().includes(word)) })).filter((g) => g.lessons.length), [d, word]);
  const flip = (ids: readonly string[]) => {
    const next = new Set(on);
    const all = ids.every((id) => next.has(id));
    for (const id of ids) if (all) next.delete(id);
    else next.add(id);
    setOn(next);
  };
  return (
    <View style={{ flex: 1, minHeight: 0, gap: sp(8), paddingBottom: sp(12) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找教材" />
      <SheetScroll>
        {groups.map((g) => (
          <View key={g.block}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingTop: sp(8) }}>
              <Text bold style={{ flex: 1 }}>
                {blockName(d, g.block)}
              </Text>
              {g.block === to ? null : <Button size="small" variant="ghost" label={g.lessons.every((id) => on.has(id)) ? "全部不選" : `全選（${g.lessons.length}）`} onPress={() => flip(g.lessons)} />}
            </View>
            {g.lessons.map((id) => (
              <SheetRow key={id} title={d.lessons[id]?.title || "沒有標題"} leading={<Icon name={on.has(id) ? "ph-check-square-fill" : "ph-square"} size={26} />} why={g.block === to ? "已經在這裡" : undefined} onPress={() => flip([id])} />
            ))}
          </View>
        ))}
      </SheetScroll>
      <Button fullWidth disabled={!on.size} label={on.size ? `移動 ${on.size} 筆` : "先勾要移動的教材"} onPress={() => close(() => moveLessons(desk, d.order.filter((x) => on.has(x)), to))} />
    </View>
  );
}

// ───────────── 排區塊的順序 ─────────────
export function OrderSheet() {
  const desk = useDesk();
  const on = desk.ordering.use();
  const order = useDoc((d) => d.order);
  const lessons = useDoc((d) => d.lessons);
  const blocks = useDoc((d) => d.blocks);
  if (!on) return null;
  const ids = blockIds(order);
  const n = new Map(shownGroups({ order, lessons }).map((g) => [g.block, g.lessons.length]));
  const move = (i: number, by: number) => {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    desk.sort(sortBlocks(desk.doc, next));
  };
  return (
    <BottomSheet title="調整區塊順序" subtitle="裡面的教材會跟著走" onClose={() => desk.ordering.set(false)}>
      {ids.length ? (
        ids.map((id, i) => (
          <SheetRow
            key={id}
            title={blocks[id]?.title.trim() || "沒有名稱的區塊"}
            subtitle={blocks[id]?.link ? "內容來自別張卡" : `${n.get(id) ?? 0} 筆`}
            right={
              <View style={{ flexDirection: "row" }}>
                <IconButton icon="ph-arrow-up-bold" label="往上移" disabled={i === 0} onPress={() => move(i, -1)} />
                <IconButton icon="ph-arrow-down-bold" label="往下移" disabled={i === ids.length - 1} onPress={() => move(i, 1)} />
              </View>
            }
          />
        ))
      ) : (
        <Text tone="muted">這張卡還沒有區塊。</Text>
      )}
    </BottomSheet>
  );
}

// ───────────── 選取好幾筆 ─────────────
/** 浮在下面的深色長條：選了幾筆，接著要做什麼。 */
export function PickBar({ onDrop }: { onDrop: (ids: readonly string[]) => void }) {
  const desk = useDesk();
  const { c, sp, sz } = useTheme();
  const on = desk.picked.use();
  const order = useDoc((d) => d.order);
  const lessons = useDoc((d) => d.lessons);
  if (!on) return null;
  const ids = order.filter((x) => on.has(x) && lessons[x]);
  const all = [...listed({ order, lessons }), ...fulls({ order, lessons })].filter(shownIn({ order, lessons }, desk.look.use()));
  const each = (patch: object) => act(desk, `改了 ${ids.length} 筆`, (d) => ({ ...d, lessons: Object.fromEntries(Object.entries(d.lessons).map(([id, l]) => [id, on.has(id) ? { ...l, ...patch } : l])) }));
  const more = async () => {
    const pick = await choiceSheet({
      title: `選了 ${ids.length} 筆`,
      options: [
        { key: "short", label: "標成短片", icon: "ph-lightning-fill" },
        { key: "long", label: "標成不是短片", icon: "ph-film-strip-fill" },
        { key: "files", label: "影片只放在「附件」", sub: "列表和縮圖不顯示", icon: "ph-folder-simple-bold" },
        { key: "list", label: "影片放回列表", icon: "ph-list-bullets-bold" },
        { key: "day", label: "日期清掉（跟課程同一天）", icon: "ph-calendar-dots-fill" },
      ],
    });
    if (pick === "short" || pick === "long") each({ short: pick === "short" });
    if (pick === "files" || pick === "list") toFiles(desk, ids, pick === "files");
    if (pick === "day") each({ on: null });
  };
  const white = { color: c.onInk };
  return (
    <View {...({ dataSet: { in: "up" } } as object)} style={{ backgroundColor: c.ink, borderRadius: 22, padding: sp(8), gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: sp(8) }}>
        <Text bold style={[white, { flex: 1 }]}>
          {ids.length ? `選了 ${ids.length} 筆` : "點教材就會選起來"}
        </Text>
        <Press onPress={() => desk.picked.set(new Set(ids.length === all.length ? [] : all))} style={{ minHeight: 44, paddingHorizontal: sp(10), justifyContent: "center" }}>
          <Text bold style={white}>
            {ids.length === all.length ? "全部不選" : "全選"}
          </Text>
        </Press>
        <IconButton icon="ph-x-bold" size={20} color={c.onInk} label="不選了" onPress={() => desk.picked.set(null)} />
      </View>
      <View style={{ flexDirection: "row", gap: 6, minHeight: sz(48) }}>
        <Act icon="ph-arrow-square-out-bold" label="移到" off={!ids.length} onPress={() => desk.moving.set(ids)} />
        <Act icon="ph-dots-three-bold" label="更多" off={!ids.length} onPress={() => void more()} />
        <Act icon="ph-trash-bold" label="刪除" off={!ids.length} onPress={() => (onDrop(ids), desk.picked.set(null))} />
      </View>
    </View>
  );
}
function Act({ icon, label, off, onPress }: { icon: IconName; label: string; off: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press disabled={off} onPress={onPress} style={{ flex: 1, borderRadius: 16, backgroundColor: c.glass, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: off ? 0.4 : 1 }}>
      <Icon name={icon} size={20} color={c.onInk} />
      <Text bold style={{ color: c.onInk }}>
        {label}
      </Text>
    </Press>
  );
}
