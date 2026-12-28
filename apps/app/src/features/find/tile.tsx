/** 找課的一格封面。點：系列、品牌、中心、人物、相簿、檔案分類在原地打開，其他的直接過去。按住（滑鼠按右鍵也可以）：先看裡面三堂。 */
import { memo, useCallback, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import { warm, withQuery } from "@kit/data";
import { fade, isDesk, radius, shadow, useTheme } from "@kit/theme";
import { Cover, useDayTag } from "@kit/content";
import { Icon, Press, Text } from "@kit/ui";
import { fitBlock, fitLine } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { type MenuTile, opens } from "@shared/walk/find.ts";
import { pressed } from "./grow";
import { centerName, HANG, hasNote, oneLine, twoLines, UNDER } from "./menu-shape.ts";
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
        label={[t.title, t.who?.rank, t.lock].filter(Boolean).join("，")}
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
          <Cover pic={t.pic} turns={t.pics?.slice(1)} title={t.title} tint={t.tint} w={w} ratio={w / h} radius={bare ? 10 : radius.md} logo={t.logo} logoNight={night} when={bare || tag?.over ? null : tag}>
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
/** 封面下面：名稱最多兩行，放不下先縮小（一排都只有一行、都沒有小字的，那幾行不留空位：menu-shape.ts 的 rowTops）。數量、點閱、訂閱一律不寫（杜杜龍 2026-12-28）。sub＝搜尋結果的那一行小字（哪一門課）。 */
export function Words({ t, w, ink, sub }: { t: MenuTile; w: number; ink: string; sub?: string }) {
  const { c, dark } = useTheme();
  const { shape } = useMenu();
  const { name, size: most, note } = shape.cell;
  // 中心名稱固定一行：放不下先拿掉「中心」，再放不下才縮小（杜杜龍 2026-12-28）。
  const center = t.kind === "center";
  const title = center ? centerName(shape.cell, t.title) : t.title;
  const size = center ? fitLine(title, w - 4, most, 9) : fitBlock(title, w - 2, oneLine(shape.cell, t) ? name : name * 2, most, Math.min(most, 11));
  // 安麗品牌：中文一行、英文一行，各自放不下才縮小。
  const two = twoLines(t);
  return (
    <View style={{ marginTop: UNDER }}>
      {two ? (
        two.map((line) => {
          const fit = fitLine(line, w - 4, most, 9);
          return (
            <Text key={line} fixed bold center lines={1} style={{ color: ink, fontSize: fit, lineHeight: name }}>
              {line}
            </Text>
          );
        })
      ) : (
        <Text fixed bold center lines={center ? 1 : size <= 11 ? 3 : 2} style={[{ color: ink, fontSize: size, lineHeight: size * 1.25 }, { textWrap: "balance" } as object]}>
          {title}
        </Text>
      )}
      {hasNote(t) || sub ? (
        <View style={{ height: note, flexDirection: "row", justifyContent: "center", alignItems: "center", overflow: "hidden" }}>
          {t.who ? (
            <Jobs center list={t.who.jobs} room={w - 2} size={note / 1.35} />
          ) : (
            <Text fixed lines={1} style={{ color: dark ? c.textMuted : c.text, opacity: dark ? 1 : 0.72, fontSize: note / 1.35, lineHeight: note, flexShrink: 1 }}>
              {sub}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
