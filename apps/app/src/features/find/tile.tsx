/** 找課的一格封面。點：系列、品牌、中心、人物、相簿、檔案分類在原地打開，其他的直接過去。按住（滑鼠按右鍵也可以）：先看裡面三堂。 */
import { memo, useCallback, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import { warm, withQuery } from "@kit/data";
import { fade, isDesk, radius, shadow, useTheme } from "@kit/theme";
import { Cover, useDayTag } from "@kit/content";
import { Icon, Press, Text } from "@kit/ui";
import { fitBlock, lineWidth } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { count } from "@shared/text.ts";
import { type MenuTile, opens } from "@shared/walk/find.ts";
import { pressed } from "./grow";
import { beside, HANG, hasNote, oneLine, UNDER } from "./menu-shape.ts";
import { Jobs, StarCover, StarFace } from "./star.tsx";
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
  /** 標誌卡在深色畫面的底色（安麗品牌照棋盤交錯）。 */
  night?: string;
  style?: StyleProp<ViewStyle>;
};
export const Tile = memo(function Tile({ tile: t, head, w, h, y, x, bare, night, style }: Props) {
  const { c } = useTheme();
  const { peek } = useMenu();
  const cover = useRef<HostInstance>(null);
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tag = useDayTag()(t.on, t.on);
  const inside = opens(t.kind);
  // 人物：往下滑的那一區是圓形，不裁到臉；第一個畫面和其他區一樣是圓角矩形，才整齊（杜杜龍 2026-12-27）。
  const face = t.kind === "person" && !bare ? Math.min(w, h) - HANG : 0;
  const calm = () => clearTimeout(soon.current);
  const open = (by: "finger" | "mouse") => peek({ tile: t, head, by });
  return (
    <View
      style={style}
      {...({ dataSet: { hold: "" }, onContextMenu: (e: { nativeEvent: { pointerType?: string } }) => (e.nativeEvent.pointerType ? e.nativeEvent.pointerType === "mouse" : isDesk()) && open("mouse") } as object)}
    >
      <Press
        squeeze="row"
        href={hrefOf(t)}
        label={[t.title, t.who?.rank, t.note, t.lock, t.followed ? "已訂閱" : ""].filter(Boolean).join("，")}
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
        onLongPress={(e) => open((e as unknown as { pointerType?: string }).pointerType === "mouse" ? "mouse" : "finger")}
      >
        {face ? (
          <View style={{ height: h, alignItems: "center", justifyContent: "flex-start" }}>
            <View ref={cover} style={{ width: face, height: face, borderRadius: face, boxShadow: shadow.card }}>
              <StarFace name={t.title} pic={t.pic} who={t.who} size={face} />
              <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: face, overflow: "hidden", pointerEvents: "none" }}>
                <Shine y={y} x={x} soft={false} />
              </View>
            </View>
          </View>
        ) : (
        <View ref={cover} style={{ borderRadius: bare ? 10 : radius.md, boxShadow: shadow.card }}>
          {t.who && t.pic ? (
            <StarCover pic={t.pic} who={t.who} w={w} h={h} radius={10}>
              <Shine y={y} x={x} soft={false} />
            </StarCover>
          ) : (
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={w} ratio={w / h} radius={bare ? 10 : radius.md} logo={t.logo} logoNight={night} when={bare || tag?.over ? null : tag}>
            {t.lock ? <Locked size={bare ? 11 : 14} /> : null}
            <Shine y={y} x={x} soft={t.logo} />
          </Cover>
          )}
        </View>
        )}
        {bare ? null : <Words t={t} w={w} ink={c.text} />}
      </Press>
    </View>
  );
});
/** 打不開的（LINE頻道的檔案）：左上角一個鎖頭；原因點進去寫。 */
const Locked = ({ size }: { size: number }) => {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", top: 5, left: 5, width: size + 10, height: size + 10, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.6)" }}>
      <Icon name="lock-closed" size={size} fixed color={c.textOnAccent} />
    </View>
  );
};
/** 封面上那道光。平常看不到；標誌是白底的，中間的白光旁邊加一圈淡金色才看得出來。 */
function Shine({ y, x, soft }: { y: number; x: number; soft: boolean }) {
  const { c } = useTheme();
  const { glide } = useMenu();
  const box = useCallback((el: unknown) => (el ? glide.shine(el, y, x) : undefined), [glide, y, x]);
  const white = (n: number) => fade(c.textOnAccent, n);
  const stops = soft ? [fade(c.gold, 0), fade(c.gold, 0.34), white(0.9), fade(c.gold, 0.34), fade(c.gold, 0)] : [white(0), white(0.62), white(0)];
  return <View ref={box as never} aria-hidden {...({ dataSet: { shine: "" } } as object)} style={[{ position: "absolute", top: 0, bottom: 0, left: 0, width: "45%", opacity: 0, pointerEvents: "none" }, { backgroundImage: `linear-gradient(90deg, ${stops.join(", ")})` } as object]} />;
}
/** 封面下面：名稱最多兩行，放不下先縮小（一排都只有一行、都沒有小字的，那幾行不留空位：menu-shape.ts 的 rowTops）；接著是幾門課、幾個人訂閱、看過幾次（放不下就先不寫點閱、再不寫訂閱，不用「…」）。 */
export function Words({ t, w, ink }: { t: MenuTile; w: number; ink: string }) {
  const { c, dark } = useTheme();
  const { shape } = useMenu();
  const { name, size: most, note } = shape.cell;
  const small = note / 1.45;
  // 訂閱一律用字寫（杜杜龍 2026-12-27：看不懂小鈴鐺）。
  const sub = t.followed ? "已訂閱" : t.follows ? `訂閱 ${count(t.follows)}` : "";
  const subbed = sub ? 7 + small * lineWidth(sub) + (t.followed ? 10 : 0) : 0;
  // 人物、中心的「已訂閱」放在名字右邊：第二行只有傳統職業，長短不一也不會把它推來推去（杜杜龍 2026-12-27）。
  const side = beside(t) ? subbed : 0;
  const size = fitBlock(t.title, w - 2 - side, oneLine(shape.cell, t) ? name : name * 2, most, Math.min(most, 11));
  const room = w - lineWidth(t.note) * (note / 1.35);
  const follows = !!sub && !t.who && !side && room > subbed;
  const views = !!t.views && !t.who && room > (follows ? subbed : 0) + 10 + small * (1.1 + lineWidth(count(t.views)));
  return (
    <View style={{ marginTop: UNDER }}>
      <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5 }}>
        <Text fixed bold center lines={size <= 11 ? 3 : 2} style={[{ color: ink, fontSize: size, lineHeight: size * 1.25, flexShrink: 1 }, { textWrap: "balance" } as object]}>
          {t.title}
        </Text>
        {side ? <Subbed text={sub} size={small} /> : null}
      </View>
      {hasNote(t) ? (
        <View style={{ height: note, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 7, overflow: "hidden" }}>
          {t.who ? (
            <Jobs center list={t.who.jobs} room={w - 2} size={note / 1.35} />
          ) : t.note ? (
            <Text fixed lines={1} style={{ color: dark ? c.textMuted : c.text, opacity: dark ? 1 : 0.72, fontSize: note / 1.35, lineHeight: note, flexShrink: 1 }}>
              {t.note}
            </Text>
          ) : null}
          {follows ? (
            t.followed ? (
              <Subbed text={sub} size={small} />
            ) : (
              <Text fixed lines={1} style={{ color: dark ? c.textMuted : c.text, opacity: dark ? 1 : 0.72, fontSize: small, lineHeight: small * 1.35 }}>
                {sub}
              </Text>
            )
          ) : null}
          {views ? <Views n={t.views!} size={small} /> : null}
        </View>
      ) : null}
    </View>
  );
}
/** 「已訂閱」小標籤。 */
function Subbed({ text, size }: { text: string; size: number }) {
  const { c } = useTheme();
  return (
    <View style={{ paddingHorizontal: 5, borderRadius: 999, backgroundColor: c.accentSoft, flexShrink: 0 }}>
      <Text fixed lines={1} bold style={{ color: c.accentText, fontSize: size, lineHeight: size * 1.35 }}>
        {text}
      </Text>
    </View>
  );
}
function Views({ n, size }: { n: number; size: number }) {
  const { c, dark } = useTheme();
  const ink = dark ? c.textMuted : c.text;
  return (
    <View aria-label={`點閱 ${n}`} style={{ flexDirection: "row", alignItems: "center", gap: 2, opacity: dark ? 1 : 0.72 }}>
      <Icon name="eye-outline" size={size + 1} fixed color={ink} />
      <Text fixed style={{ color: ink, fontSize: size, lineHeight: size * 1.35 }}>
        {count(n)}
      </Text>
    </View>
  );
}
