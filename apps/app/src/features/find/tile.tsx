/** 找課的一格封面。點：系列、品牌、中心、相簿、檔案分類在原地打開，其他的直接過去。按住（滑鼠按右鍵也可以）：先看裡面三堂。 */
import { memo, useCallback, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import { warm, withQuery } from "@kit/data";
import { fade, isDesk, radius, shadow, useTheme } from "@kit/theme";
import { Cover, useDayTag } from "@kit/content";
import { Icon, type IconName, Press, Text } from "@kit/ui";
import { fitBlock, lineWidth } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { count } from "@shared/text.ts";
import { type MenuTile, opens } from "@shared/walk/find.ts";
import { pressed } from "./grow";
import { from, openHref } from "./memory.ts";
import { useMenu } from "./menu-context.ts";

const HOLD_MS = 420;
/** 按住先看一眼要抓的資料；沒有裡面可以看的（一堂教材、一道食譜、一個檔案）是 null。 */
export const insideUrl = (t: Pick<MenuTile, "kind" | "id">): string | null => (opens(t.kind) || t.kind === "course" ? withQuery("/find/in", { kind: t.kind, id: t.id }) : null);

/** 按下去到哪裡：在原地打開，或它自己的網址。 */
export const hrefOf = (t: Pick<MenuTile, "kind" | "id" | "path">): string => (opens(t.kind) ? openHref({ kind: t.kind, id: t.id }) : t.path);

type Props = {
  tile: MenuTile;
  head: HeadKey;
  /** 封面多寬多高。 */
  w: number;
  h: number;
  /** 封面中間在整條的第幾點、左右的哪裡（反光用）。 */
  y: number;
  x: number;
  /** 只有封面（第一個畫面那一排）。 */
  bare?: boolean;
  style?: StyleProp<ViewStyle>;
};
export const Tile = memo(function Tile({ tile: t, head, w, h, y, x, bare, style }: Props) {
  const { c } = useTheme();
  const { peek } = useMenu();
  const cover = useRef<HostInstance>(null);
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tag = useDayTag()(t.on, t.on);
  const inside = opens(t.kind);
  const link = t.kind === "link";
  const calm = () => clearTimeout(soon.current);
  const open = (by: "finger" | "mouse") => peek({ tile: t, head, by });
  return (
    <View
      style={style}
      {...({ dataSet: { hold: "" }, onContextMenu: (e: { nativeEvent: { pointerType?: string } }) => !link && (e.nativeEvent.pointerType ? e.nativeEvent.pointerType === "mouse" : isDesk()) && open("mouse") } as object)}
    >
      <Press
        squeeze="row"
        href={hrefOf(t)}
        label={[t.title, t.note].filter(Boolean).join("，")}
        delayLongPress={HOLD_MS}
        onPress={() => {
          Object.assign(from, { key: `${t.kind}:${t.id}`, head });
          pressed(inside ? cover.current : null);
        }}
        onPressIn={() => {
          const url = insideUrl(t);
          calm();
          // 按著沒放開才先抓：輕輕點一下、開始捲動的不抓。
          if (url) soon.current = setTimeout(() => void warm(url), 180);
        }}
        onPressOut={calm}
        onLongPress={link ? undefined : (e) => open((e as unknown as { pointerType?: string }).pointerType === "mouse" ? "mouse" : "finger")}
      >
        <View ref={cover} style={{ borderRadius: bare ? 10 : radius.md, boxShadow: shadow.card }}>
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={w} ratio={w / h} radius={bare ? 10 : radius.md} logo={t.logo} when={bare || tag?.over ? null : tag}>
            <Shine y={y} x={x} soft={t.logo} />
          </Cover>
        </View>
        {bare ? null : <Words t={t} w={w} ink={c.text} />}
      </Press>
    </View>
  );
});
/** 封面上那道光。平常看不到；標誌是白底的，中間的白光旁邊加一圈淡金色才看得出來。 */
function Shine({ y, x, soft }: { y: number; x: number; soft: boolean }) {
  const { c } = useTheme();
  const { glide } = useMenu();
  const box = useCallback((el: unknown) => (el ? glide.shine(el, y, x) : undefined), [glide, y, x]);
  const white = (n: number) => fade(c.textOnAccent, n);
  const stops = soft ? [fade(c.gold, 0), fade(c.gold, 0.34), white(0.9), fade(c.gold, 0.34), fade(c.gold, 0)] : [white(0), white(0.62), white(0)];
  return <View ref={box as never} aria-hidden {...({ dataSet: { shine: "" } } as object)} style={[{ position: "absolute", top: 0, bottom: 0, left: 0, width: "45%", opacity: 0, pointerEvents: "none" }, { backgroundImage: `linear-gradient(90deg, ${stops.join(", ")})` } as object]} />;
}
/** 封面下面：名稱最多兩行，放不下先縮小；接著是幾門課、幾個人訂閱、看過幾次（放不下就先不寫點閱、再不寫訂閱，不用「…」）。 */
function Words({ t, w, ink }: { t: MenuTile; w: number; ink: string }) {
  const { c, dark } = useTheme();
  const { shape } = useMenu();
  const { name, size: most, note } = shape.cell;
  const size = fitBlock(t.title, w - 2, name, most, Math.min(most, 11));
  const small = note / 1.45;
  const wide = (n?: number) => (n ? 10 + small * (1.1 + lineWidth(count(n))) : 0);
  const room = w - lineWidth(t.note) * (note / 1.35);
  const follows = !!t.follows && room > wide(t.follows);
  const views = !!t.views && room > (follows ? wide(t.follows) : 0) + wide(t.views);
  return (
    <View style={{ marginTop: 6, gap: 1 }}>
      <Text fixed bold center lines={size <= 11 ? 3 : 2} style={[{ color: ink, fontSize: size, lineHeight: size * 1.25 }, { textWrap: "balance" } as object]}>
        {t.title}
      </Text>
      <View style={{ height: note, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 7, overflow: "hidden" }}>
        {t.note ? (
          <Text fixed lines={1} style={{ color: dark ? c.textMuted : c.text, opacity: dark ? 1 : 0.72, fontSize: note / 1.35, lineHeight: note, flexShrink: 1 }}>
            {t.note}
          </Text>
        ) : null}
        {follows ? <Small icon={t.followed ? "notifications" : "notifications-outline"} n={t.follows!} label="訂閱" size={small} on={t.followed} /> : null}
        {views ? <Small icon="eye-outline" n={t.views!} label="點閱" size={small} /> : null}
      </View>
    </View>
  );
}
function Small({ icon, n, label, size, on }: { icon: IconName; n: number; label: string; size: number; on?: boolean }) {
  const { c, dark } = useTheme();
  const ink = on ? c.accentText : dark ? c.textMuted : c.text;
  return (
    <View aria-label={`${label} ${n}`} style={{ flexDirection: "row", alignItems: "center", gap: 2, opacity: dark || on ? 1 : 0.72 }}>
      <Icon name={icon} size={size + 1} fixed color={ink} />
      <Text fixed style={{ color: ink, fontSize: size, lineHeight: size * 1.35 }}>
        {count(n)}
      </Text>
    </View>
  );
}
