/**
 * 全站同一種長相的內容卡片：直接吃伺服器給的格式（shared 的 content.ts、walk/find.ts、walk/tile.ts），畫面不用自己拼字。
 *   CourseTile 課程（卡片）  CourseLine 課程（橫的一列）  LessonLine 教材（橫的一列）
 *   TileLine 任何一種內容（清單、搜尋結果）
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import type { CourseCard, LessonRow } from "../../../shared/src/content.ts";
import type { GateResult } from "../../../shared/src/gate.ts";
import { useSession } from "../session/session.ts";
import { TILE_LABEL, type Tile } from "../../../shared/src/walk/tile.ts";
import { clock } from "../../../shared/src/time.ts";
import { useTablet } from "../theme/device";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Avatar } from "../ui/avatar.tsx";
import { today } from "../ui/date-core.ts";
import { Icon, type IconName } from "../ui/icon";
import { Press } from "../ui/press";
import { RowEnd } from "../ui/row-end.tsx";
import { ROW_NOTE, TAIL } from "../ui/sizes.ts";
import { BY_WORD, byWord } from "../ui/words.ts";
import { Text } from "../ui/text.tsx";
import { Cover } from "./cover.tsx";
import { courseLines, lessonLines, lessonTime, lockText, stepText } from "./say.ts";
import { useDayTag } from "./tag.ts";

type Common = { href?: string; onPress?: () => void; /** 右邊的按鈕（加到清單、⋯）。 */ action?: ReactNode; progress?: number };

/** 橫的一列左邊封面多寬。字放得很大時封面不跟著放大：位置留給字，才不會一行只剩一個字（平板本來就寬，不用縮到手機那麼小）。 */
const useSide = (): number => {
  const { sz, big } = useTheme();
  const tablet = useTablet();
  return !big ? sz(118) : tablet ? 140 : 108;
};
function Words({ title, sub, meta, lines = 3, dim }: { title: string; sub?: string; meta?: string; lines?: number; dim?: boolean }) {
  const { big } = useTheme();
  return (
    <>
      <Text bold lines={big ? 6 : lines} tone={dim ? "muted" : "default"} style={BY_WORD}>
        {byWord(title)}
      </Text>
      {sub ? (
        <Text variant="caption" tone="muted" lines={big ? 3 : 1}>
          {sub}
        </Text>
      ) : null}
      {meta ? (
        <Text variant="caption" tone="muted" lines={big ? 3 : 1} style={ROW_NOTE}>
          {meta}
        </Text>
      ) : null}
    </>
  );
}
/** 還差一步就能看的：小鎖頭加一句短的。還不知道是誰的時候不叫他登入。 */
function Step({ gate }: { gate: GateResult | null }) {
  const { c } = useTheme();
  const { state } = useSession();
  const text = state === "unknown" && gate?.why === "login" ? null : stepText(gate);
  return text ? (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      <Icon name="lock-closed" size={13} color={c.textMuted} />
      <Text variant="caption" tone="muted" lines={1}>
        {text}
      </Text>
    </View>
  ) : null;
}
/** 卡片的外框：白底、圓角、陰影照佈景。 */
function Frame({ href, onPress, label, children, action }: Omit<Common, "progress"> & { label: string; children: ReactNode }) {
  const { c, look } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Press squeeze="row" href={href} onPress={onPress} label={label} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, boxShadow: shadow[look.card.shadow], overflow: "hidden" }}>
        {children}
      </Press>
      {action ? <View style={{ position: "absolute", right: -TAIL.right, bottom: 0 }}>{action}</View> : null}
    </View>
  );
}
/** 橫的一列：左邊封面、中間兩三行字、右邊按鈕。 */
function Line({ href, onPress, action, cover, label, children, highlight, side }: Omit<Common, "progress"> & { cover: ReactNode; label?: string; children: ReactNode; highlight?: boolean; side: number }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 12, backgroundColor: highlight ? c.warningSoft : undefined }}>
      <Press squeeze="row" href={href} onPress={onPress} label={label} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(7) }}>
        <View style={{ width: side }}>{cover}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </Press>
      <RowEnd>{action}</RowEnd>
    </View>
  );
}

/** ratio 3/4＝直式海報（有海報就用海報）；title＝改用別的名稱（系列頁顯示日期、幾月）。 */
export function CourseTile({ card, width = 200, ratio = 16 / 9, title, plain, href = card.path, ...rest }: Common & { card: CourseCard; width?: number; ratio?: number; title?: string; /** 只要名稱：不要第二、三行，封面上也不寫幾個教材（找課的各分類，杜杜龍 2026-12-28）。 */ plain?: boolean }) {
  const { sp } = useTheme();
  const { sub, meta } = courseLines(card, today());
  const when = useDayTag()(card.starts, card.ends);
  const name = title || card.title;
  return (
    <Frame href={href} label={name} {...rest}>
      <Cover pic={ratio < 1 ? (card.edm ?? card.pic) : card.pic} title={card.title} tint={card.tint} w={width} ratio={ratio} when={when} time={!plain && card.lessons ? `${card.lessons}` : ""} lock={lockText(card.gate)} progress={rest.progress} />
      <View style={{ flex: 1, padding: sp(plain ? 8 : 10), gap: 2, paddingRight: rest.action ? sp(36) : sp(plain ? 8 : 10) }}>
        <Words title={name} sub={plain ? "" : sub} meta={plain ? "" : meta} dim={when?.over} />
      </View>
    </Frame>
  );
}
export function CourseLine({ card, href = card.path, highlight, plain, ...rest }: Common & { card: CourseCard; highlight?: boolean; plain?: boolean }) {
  const side = useSide();
  const tag = useDayTag();
  return (
    <Line side={side} href={href} highlight={highlight} {...rest} cover={<Cover pic={card.pic} title={card.title} tint={card.tint} w={side} radius={10} when={tag(card.starts, card.ends)} lock={lockText(card.gate)} progress={rest.progress} />}>
      <Words title={card.title} {...(plain ? {} : courseLines(card, today()))} />
    </Line>
  );
}
export function LessonLine({ row, href, where, highlight, ...rest }: Common & { row: LessonRow; /** false＝已經在那門課裡，不用再寫課名。 */ where?: boolean; highlight?: boolean }) {
  const side = useSide();
  const { sub, meta } = lessonLines(row, where);
  const lock = lockText(row.gate);
  return (
    <Line side={side} href={href ?? (rest.onPress ? undefined : row.no ? `${row.course.path}?${row.no}` : row.course.path)} highlight={highlight} {...rest} cover={<Cover pic={row.pic} title={row.title} w={side} radius={10} time={lessonTime(row)} lock={lock} progress={rest.progress} />}>
      <Words title={row.title} sub={sub} meta={meta} />
      <Step gate={row.gate} />
    </Line>
  );
}

const KIND_ICON: Partial<Record<Tile["kind"], IconName>> = { person: "person", file: "document-text-outline", photo: "image-outline", recipe: "restaurant-outline", center: "business-outline" };
/** 清單、搜尋結果、最近看過：什麼內容都是這一種長相。 */
export function TileLine({ tile: t, href = t.path, highlight, kind = true, note, quiet, side: given, ...rest }: Common & { tile: Tile; highlight?: boolean; /** 要不要標「課程、中心…」。 */ kind?: boolean; /** 多一行小字（清單主人寫的備註）。 */ note?: string; /** 那一行小字不用搶眼：灰的。 */ quiet?: boolean; /** 封面多寬；放在窄的那一欄時才給。 */ side?: number }) {
  const { c, sz } = useTheme();
  const usual = useSide();
  const side = given ?? usual;
  const round = t.kind === "person";
  const tag = useDayTag()(t.on, t.on);
  const lock = lockText(t.gate);
  const label = kind && t.kind !== "lesson" ? TILE_LABEL[t.kind] : "";
  return (
    <Line
      side={side}
      href={href}
      highlight={highlight}
      {...rest}
      cover={
        round ? (
          <View style={{ alignItems: "center" }}>
            <View style={{ width: sz(64), maxWidth: "100%" }}>
              {t.pic ? <Cover pic={t.pic} title={t.title.slice(0, 1)} tint={t.tint} w={sz(64)} ratio={1} radius={999} /> : <Avatar shape name={t.title} src={null} size={64} />}
            </View>
          </View>
        ) : (
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={side} radius={10} time={t.seconds ? clock(t.seconds) : ""} lock={lock} progress={rest.progress} when={t.kind === "course" && !tag?.over ? tag : null} />
        )
      }
    >
      <Words title={t.title} sub={t.sub} />
      {note ? (
        <Text variant="callout" tone={quiet ? "muted" : "accent"} lines={3}>
          {note}
        </Text>
      ) : null}
      {label ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {KIND_ICON[t.kind] ? <Icon name={KIND_ICON[t.kind]!} size={13} color={c.textMuted} /> : null}
          <Text variant="caption" tone="muted">
            {label}
          </Text>
        </View>
      ) : null}
      <Step gate={t.gate} />
    </Line>
  );
}
