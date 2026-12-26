/** 一張大卡的短片：最多 10 格。點短片試播；「⋯」可以改名稱、換掉、收起、換順序、刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { BottomSheet, Button, EditSheet, Field, flashText, Icon, Img, ListRow, Menu, Press, Text, undoBar } from "@kit/ui";
import { HEAD_LABEL } from "@shared/gate.ts";
import { OPENER_MAX, type OpenerCard, type OpenerClip, openerRoom } from "@shared/openers.ts";
import { dayText } from "@shared/time.ts";
import { ClipVideo } from "./clip-video";

const PATH = "/admin/openers";
export const reloadOpeners = (): void => void refresh(PATH, "/reels");
const tell = (run: Promise<unknown>) =>
  void run.then(reloadOpeners, (e: unknown) => {
    flashText(errorText(e), "bad");
    reloadOpeners();
  });
export const kindText = (x: OpenerCard): string => `${x.kind === "brand" ? "品牌" : "系列"}・${HEAD_LABEL[x.head]}`;

export function CardSheet({ card, onPick, onClose }: { card: OpenerCard; /** 選影片（swap＝換掉哪一支）。 */ onPick: (swap?: OpenerClip) => void; onClose: () => void }) {
  const { c, sp } = useTheme();
  const { large } = useLayout();
  const [play, setPlay] = useState<OpenerClip | null>(null);
  const [name, setName] = useState<OpenerClip | null>(null);
  const room = openerRoom(card);
  const remove = (x: OpenerClip) => tell(api<{ undo: { id: string; label: string } }>("DELETE", `${PATH}/${x.id}`).then((r) => undoBar(r.undo, reloadOpeners)));
  const move = (x: OpenerClip, by: number) => {
    const ids = card.clips.map((k) => k.id);
    const at = ids.indexOf(x.id);
    ids.splice(at, 1);
    ids.splice(at + by, 0, x.id);
    tell(api("PUT", `${PATH}/order`, { kind: card.kind, target: card.id, ids }));
  };
  const cells = [...card.clips, ...Array<null>(room).fill(null)];
  const each = `${100 / (large ? 5 : 3)}%` as const;
  return (
    <>
      <BottomSheet title={card.name} subtitle={kindText(card)} tall onClose={onClose} footer={<Button fullWidth icon="ph-plus-bold" label={room ? "從手機或電腦選影片" : `${OPENER_MAX} 支都放好了`} disabled={!room} onPress={() => onPick()} />}>
        <View style={{ gap: sp(14), paddingBottom: sp(8) }}>
          <View style={{ backgroundColor: c.accentSoft, borderRadius: 14, padding: sp(14) }}>
            <Text tone="accent">會員一打開，先播這些短片，每次不一樣。</Text>
            <Text tone="accent">選好影片，就自動隨機截兩段 50 秒放進來；60 秒以內的整支放。</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -sp(5) }}>
            {cells.map((x, i) => (
              <View key={x?.id ?? `empty${i}`} style={{ width: each, padding: sp(5) }}>
                {x ? (
                  <Clip
                    x={x}
                    onPlay={() => setPlay(x)}
                    menu={
                      <Menu
                        color={c.onInk}
                        label={`「${x.title}」更多`}
                        icon="ellipsis-horizontal"
                        items={[
                          { label: "改名稱", icon: "ph-pencil-simple-bold", onPress: () => setName(x) },
                          { label: "換一支影片", icon: "ph-swap-bold", onPress: () => onPick(x) },
                          i > 0 && { label: "往前移", icon: "ph-arrow-left-bold", onPress: () => move(x, -1) },
                          i < card.clips.length - 1 && { label: "往後移", icon: "ph-arrow-right-bold", onPress: () => move(x, 1) },
                          { label: x.hidden ? "放回來" : "先收起來", sub: x.hidden ? "會員又會看到" : "會員暫時看不到，不會刪掉", icon: x.hidden ? "ph-eye-bold" : "ph-eye-slash-bold", onPress: () => tell(api("PUT", `${PATH}/${x.id}`, { hidden: !x.hidden })) },
                          { label: "刪除", icon: "ph-trash-bold", danger: true, onPress: () => remove(x) },
                        ]}
                      />
                    }
                  />
                ) : (
                  <Empty first={i === card.clips.length} onPress={() => onPick()} />
                )}
              </View>
            ))}
          </View>
          <ListRow title={`${card.name} ${card.kind === "brand" ? "品牌頁" : "系列頁"}`} subtitle="按「看這個系列」會打開" href={card.path} />
        </View>
      </BottomSheet>
      {play ? <PlaySheet x={play} onClose={() => setPlay(null)} /> : null}
      {name ? <NameSheet x={name} onClose={() => setName(null)} /> : null}
    </>
  );
}
/** 試播一支。 */
export function PlaySheet({ x, onClose }: { x: OpenerClip; onClose: () => void }) {
  return (
    <BottomSheet title={x.title} subtitle={[`${Math.round(x.seconds)} 秒`, `${dayText(x.at)}放的`, x.source].filter(Boolean).join("・")} onClose={onClose}>
      <ClipVideo auto src={x.src} from={0} to={x.seconds} label={x.title} ratio={x.ratio ?? undefined} tall={560} />
    </BottomSheet>
  );
}
function NameSheet({ x, onClose }: { x: OpenerClip; onClose: () => void }) {
  const [title, setTitle] = useState(x.title);
  return (
    <EditSheet title="改名稱" dirty={title.trim() !== x.title} why={title.trim() ? undefined : "請輸入名稱"} onSave={async () => (await api("PUT", `${PATH}/${x.id}`, { title }), reloadOpeners())} onClose={onClose}>
      <Field label="名稱" value={title} onChange={setTitle} max={60} autoFocus hint="短影音左下角會顯示" />
    </EditSheet>
  );
}
const TALL = 5 / 3;
function Clip({ x, menu, onPlay }: { x: OpenerClip; menu: React.ReactNode; onPlay: () => void }) {
  const { c, sz } = useTheme();
  return (
    <View style={{ width: "100%", aspectRatio: 1 / TALL, borderRadius: 14, overflow: "hidden", backgroundColor: c.ink }}>
      <Press label={`試播「${x.title}」`} onPress={onPlay} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: x.hidden ? 0.4 : 1 }}>
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
            <Img src={x.pic} w={200} fill fallback="none" />
          </View>
          <Icon name="ph-play-fill" size={26} color={c.onInk} fixed />
        </View>
      </Press>
      <View style={{ pointerEvents: "none", position: "absolute", top: 6, left: 6, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 1, backgroundColor: "rgba(0,0,0,0.62)" }}>
        <Text variant="tiny" bold fixed style={{ color: c.onInk }}>
          {x.hidden ? "收起來了" : `${Math.round(x.seconds)} 秒`}
        </Text>
      </View>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingLeft: 9, minHeight: sz(40), backgroundColor: "rgba(0,0,0,0.6)", flexDirection: "row", alignItems: "center" }}>
        <Text variant="caption" bold fixed lines={2} style={{ flex: 1, color: c.onInk }}>
          {x.title}
        </Text>
        {menu}
      </View>
    </View>
  );
}
function Empty({ first, onPress }: { first: boolean; onPress: () => void }) {
  const { c, sp } = useTheme();
  const color = first ? c.accent : c.textMuted;
  return (
    <Press label="選影片" onPress={onPress}>
      <View style={{ width: "100%", aspectRatio: 1 / TALL, borderRadius: 14, borderWidth: 2, borderStyle: "dashed", borderColor: first ? c.accent : c.border, alignItems: "center", justifyContent: "center", gap: sp(6), opacity: first ? 1 : 0.7 }}>
        <Icon name="ph-plus-bold" size={24} color={color} />
        <Text variant="callout" bold style={{ color }}>
          選影片
        </Text>
      </View>
    </Press>
  );
}
