/**
 * 全站同一種長相的內容卡片：直接吃伺服器給的格式（shared 的 content.ts、walk/find.ts、walk/tile.ts），畫面不用自己拼字。
 *   CourseTile 課程（卡片）  CourseLine 課程（橫的一列）  LessonLine 教材（橫的一列）
 *   BigCard 系列／品牌／中心（大卡）  TileLine 任何一種內容（清單、搜尋結果）
 */
import type { ReactNode } from "react";
import { View } from "react-native";
import type { CourseCard, LessonRow } from "../../../shared/src/content.ts";
import type { GateResult } from "../../../shared/src/gate.ts";
import { useSession } from "../session/session.ts";
import type { BigTile } from "../../../shared/src/walk/find.ts";
import { TILE_LABEL, type Tile } from "../../../shared/src/walk/tile.ts";
import { clock } from "../../../shared/src/time.ts";
import { useLayout } from "../theme/layout.ts";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Avatar } from "../ui/avatar.tsx";
import { today } from "../ui/date-core.ts";
import { Icon, type IconName } from "../ui/icon";
import { Press } from "../ui/press";
import { Text } from "../ui/text.tsx";
import { Cover } from "./cover.tsx";
import { count } from "../../../shared/src/text.ts";
import { amountText, courseLines, lessonLines, lessonTime, lockText, stepText } from "./say.ts";
import { useDayTag } from "./tag.ts";

type Common = { href?: string; onPress?: () => void; /** 右邊的按鈕（加到清單、⋯）。 */ action?: ReactNode; progress?: number };

/** 橫的一列左邊封面多寬。字放得很大時封面不跟著放大：位置留給字，才不會一行只剩一個字。 */
const useSide = (): number => {
  const { sz, big } = useTheme();
  return big ? 108 : sz(118);
};
function Words({ title, sub, meta, lines = 3, dim }: { title: string; sub?: string; meta?: string; lines?: number; dim?: boolean }) {
  const { big } = useTheme();
  return (
    <>
      <Text bold lines={big ? 6 : lines} tone={dim ? "muted" : "default"}>
        {title}
      </Text>
      {sub ? (
        <Text variant="callout" tone="muted" lines={big ? 3 : 1}>
          {sub}
        </Text>
      ) : null}
      {meta ? (
        <Text variant="caption" tone="muted" lines={big ? 3 : 1}>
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
function Frame({ href, onPress, onLongPress, label, children, action }: Omit<Common, "progress"> & { label: string; onLongPress?: () => void; children: ReactNode }) {
  const { c, look } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Press squeeze="row" href={href} onPress={onPress} onLongPress={onLongPress} label={label} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, boxShadow: shadow[look.card.shadow], overflow: "hidden" }}>
        {children}
      </Press>
      {action ? <View style={{ position: "absolute", right: 0, bottom: 0 }}>{action}</View> : null}
    </View>
  );
}
/** 橫的一列：左邊封面、中間兩三行字、右邊按鈕。 */
function Line({ href, onPress, action, cover, label, children, highlight }: Omit<Common, "progress"> & { cover: ReactNode; label?: string; children: ReactNode; highlight?: boolean }) {
  const { c, sp } = useTheme();
  const side = useSide();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 12, backgroundColor: highlight ? c.warningSoft : undefined }}>
      <Press squeeze="row" href={href} onPress={onPress} label={label} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(7) }}>
        <View style={{ width: side }}>{cover}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      </Press>
      {action}
    </View>
  );
}

/** ratio 3/4＝直式海報（有海報就用海報）；title＝改用別的名稱（系列頁顯示日期、幾月）。 */
export function CourseTile({ card, width = 200, ratio = 16 / 9, title, brief, href = card.path, ...rest }: Common & { card: CourseCard; width?: number; ratio?: number; title?: string; /** 只要名稱，不要第二、三行。 */ brief?: boolean }) {
  const { sp } = useTheme();
  const { sub, meta } = courseLines(card, today());
  const when = useDayTag()(card.starts, card.ends);
  const name = title || card.title;
  return (
    <Frame href={href} label={name} {...rest}>
      <Cover pic={ratio < 1 ? (card.edm ?? card.pic) : card.pic} title={card.title} tint={card.tint} w={width} ratio={ratio} when={when} time={card.lessons ? `${card.lessons}` : ""} lock={lockText(card.gate)} progress={rest.progress} />
      <View style={{ flex: 1, padding: sp(brief ? 8 : 10), gap: 2, paddingRight: rest.action ? sp(44) : sp(brief ? 8 : 10) }}>
        <Words title={name} sub={brief ? "" : sub} meta={brief ? "" : meta} dim={when?.over} />
      </View>
    </Frame>
  );
}
export function CourseLine({ card, href = card.path, highlight, ...rest }: Common & { card: CourseCard; highlight?: boolean }) {
  const side = useSide();
  const tag = useDayTag();
  return (
    <Line href={href} highlight={highlight} {...rest} cover={<Cover pic={card.pic} title={card.title} tint={card.tint} w={side} radius={10} when={tag(card.starts, card.ends)} lock={lockText(card.gate)} progress={rest.progress} />}>
      <Words title={card.title} {...courseLines(card, today())} />
    </Line>
  );
}
export function LessonLine({ row, href, where, highlight, ...rest }: Common & { row: LessonRow; /** false＝已經在那門課裡，不用再寫課名。 */ where?: boolean; highlight?: boolean }) {
  const side = useSide();
  const { sub, meta } = lessonLines(row, where);
  const lock = lockText(row.gate);
  return (
    <Line href={href ?? (rest.onPress ? undefined : row.no ? `${row.course.path}?${row.no}` : row.course.path)} highlight={highlight} {...rest} cover={<Cover pic={row.pic} title={row.title} w={side} radius={10} time={lessonTime(row)} lock={lock} progress={rest.progress} />}>
      <Words title={row.title} sub={sub} meta={meta} />
      <Step gate={row.gate} />
    </Line>
  );
}

const PLACE: Record<BigTile["kind"], string> = { series: "門課程", course: "", brand: "門課程", center: "門課程" };
/**
 * 系列、只有一門的課、品牌、中心：一張大封面。訂閱和點閱：手機寫在封面左下角；平板、電腦寫在封面下面，
 * 不蓋住圖上的字，教材數也不切掉（杜杜龍 2026-12-27）。整排只有一張、又很寬時改成左圖右字，圖才不會大到佔滿畫面。
 */
export function BigCard({ tile: t, width = 360, eager, foot, ...rest }: Common & { tile: BigTile; width?: number; eager?: boolean; /** 最下面多一行（看過幾門、有新的）。 */ foot?: ReactNode; onLongPress?: () => void }) {
  const { c, sp } = useTheme();
  const { large } = useLayout();
  const tag = useDayTag()(t.on, t.on);
  const wide = width >= 600;
  // 有好幾門課的只寫幾門、幾個教材：手機上一行放不下總時數。
  const sub = PLACE[t.kind] && t.courses ? [`${t.courses} ${PLACE[t.kind]}`, amountText(t.lessons, 0)].filter(Boolean).join("・") : amountText(t.lessons, t.minutes);
  const counts = (ink: string, gold: string) =>
    t.follows || t.views ? (
      <>
        {t.follows ? <Count icon={t.followed ? "notifications" : "notifications-outline"} n={t.follows} ink={t.followed ? gold : ink} label="訂閱" plain={large} /> : null}
        {t.views ? <Count icon="eye-outline" n={t.views} ink={ink} label="點閱" plain={large} /> : null}
      </>
    ) : null;
  const over = large ? null : counts(c.textOnAccent, c.gold);
  return (
    <Frame href={t.path} label={t.title} {...rest}>
      <View style={{ flex: 1, flexDirection: wide ? "row" : "column" }}>
        <View style={wide ? { width: "44%" } : null}>
          <Cover
            pic={t.pic}
            title={t.title}
            tint={t.tint}
            w={wide ? width * 0.44 : width}
            eager={eager}
            logo={t.logo}
            // 大卡裡有很多門課：最近一場過了不代表整個系列結束，只標還沒開始的。
            when={tag?.over ? null : tag}
            stats={over ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: "rgba(0,0,0,0.6)" }}>{over}</View> : null}
          />
        </View>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0, justifyContent: wide ? "center" : undefined, padding: sp(12), gap: 2, paddingRight: rest.action ? sp(46) : sp(12) }}>
          <Text variant="headline" lines={3}>
            {t.title}
          </Text>
          {sub ? (
            <Text variant="caption" tone="muted" lines={large ? 3 : 1}>
              {sub}
            </Text>
          ) : null}
          {large && (t.follows || t.views) ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(12), paddingTop: 2 }}>{counts(c.textMuted, c.accentText)}</View> : null}
          {foot}
        </View>
      </View>
    </Frame>
  );
}
/** plain＝寫在卡片裡（跟著字體放大）；不然是疊在封面上的小字（固定大小）。 */
function Count({ icon, n, ink, label, plain }: { icon: IconName; n: number; ink: string; label: string; plain?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: plain ? 5 : 3 }} aria-label={`${label} ${n}`}>
      <Icon name={icon} size={plain ? 17 : 15} color={ink} />
      <Text variant={plain ? "caption" : "tiny"} fixed={!plain} style={{ color: ink }}>
        {count(n)}
      </Text>
    </View>
  );
}

const KIND_ICON: Partial<Record<Tile["kind"], IconName>> = { person: "person", file: "document-text-outline", photo: "image-outline", recipe: "restaurant-outline", center: "business-outline" };
/** 清單、搜尋結果、最近看過：什麼內容都是這一種長相。 */
export function TileLine({ tile: t, href = t.path, highlight, kind = true, note, ...rest }: Common & { tile: Tile; highlight?: boolean; /** 要不要標「課程、中心…」。 */ kind?: boolean; /** 多一行小字（清單主人寫的備註）。 */ note?: string }) {
  const { c, sz } = useTheme();
  const side = useSide();
  const round = t.kind === "person";
  const tag = useDayTag()(t.on, t.on);
  const lock = lockText(t.gate);
  const label = kind && t.kind !== "lesson" ? TILE_LABEL[t.kind] : "";
  return (
    <Line
      href={href}
      highlight={highlight}
      {...rest}
      cover={
        round ? (
          <View style={{ alignItems: "center" }}>
            <View style={{ width: sz(64) }}>
              {t.pic ? <Cover pic={t.pic} title={t.title.slice(0, 1)} tint={t.tint} w={sz(64)} ratio={1} radius={999} /> : <Avatar name={t.title} src={null} size={64} />}
            </View>
          </View>
        ) : (
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={side} radius={10} time={t.seconds ? clock(t.seconds) : ""} lock={lock} progress={rest.progress} when={t.kind === "course" && !tag?.over ? tag : null} />
        )
      }
    >
      <Words title={t.title} sub={t.sub} />
      {note ? (
        <Text variant="callout" tone="accent" lines={3}>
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
