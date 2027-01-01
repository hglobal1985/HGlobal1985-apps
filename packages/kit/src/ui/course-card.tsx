/** 課程的三種長相：直的卡片 CourseCard、橫的一列 CompactRow、教材一列 MaterialRow。只管外觀，資料由畫面給。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { shadow, type Tint, video } from "../theme/tokens.ts";
import { Icon, type IconName } from "./icon";
import { Img } from "./img";
import { TextCover } from "./text-cover.tsx";
import { LockMask } from "./lock-mask.tsx";
import { Pill, type PillTone } from "./pill.tsx";
import { Press } from "./press";
import { FaceRing, type FaceRingProps } from "./face-ring.tsx";
import { ProgressBar } from "./progress.tsx";
import { RowEnd } from "./row-end.tsx";
import { ROW_NOTE, TAIL } from "./sizes.ts";
import { Text } from "./text.tsx";

export type Tag = { label: string; tone?: PillTone; icon?: IconName };
export type CourseLook = {
  title: string;
  cover: string | null | undefined;
  /** 第二行（上台的人、系列）。 */
  sub?: string;
  /** 第三行小字（日期、地點、幾堂）。 */
  meta?: string;
  /** 封面左上角的標籤（報名中、直播）。 */
  tag?: Tag;
  /** 封面右下角的字（42 分鐘）。 */
  time?: string;
  /** 看到哪裡 0～1；0 或沒給就不畫。 */
  progress?: number;
  /** 看不到的原因：蓋上半透明的鎖和這句話，但還是可以按進去。 */
  locked?: string | null;
  href?: string;
  onPress?: () => void;
  /** 右上角的按鈕（⋯、加到清單）。 */
  action?: ReactNode;
  focus?: string;
  /** 附件有哪幾種：第三行最後面一種放一個圖示。 */
  files?: readonly FileMark[];
};
export type FileMark = { icon: readonly [IconName, Tint]; label: string };
/** 小字和附件的圖示排同一行：字太長先「…」，圖示一定看得到。 */
function SmallLine({ text, files = [], lines = 1 }: { text?: string | undefined; files?: readonly FileMark[] | undefined; lines?: number }) {
  const { sp, tint } = useTheme();
  if (!text && !files.length) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
      {text ? (
        <Text variant="caption" tone="muted" lines={lines} style={{ ...ROW_NOTE, flexShrink: 1 }}>
          {text}
        </Text>
      ) : null}
      {files.map((f) => (
        <Icon key={f.label} name={f.icon[0]} size={20} color={tint(f.icon[1])} label={f.label} />
      ))}
    </View>
  );
}

const Cover = ({ title, cover, w, ratio, tag, time, locked, focus, progress, radius }: Pick<CourseLook, "title" | "cover" | "tag" | "time" | "locked" | "focus" | "progress"> & { w: number; ratio: number; radius?: number }) => {
  const { c } = useTheme();
  return (
    <Img src={cover} w={w} ratio={ratio} radius={radius} focus={focus} fallback={<TextCover title={title} w={w} h={w / ratio} />}>
      {tag ? (
        <View style={{ position: "absolute", top: 8, left: 8 }}>
          <Pill {...tag} tone={tag.tone ?? "solid"} />
        </View>
      ) : null}
      {time ? (
        <View style={{ position: "absolute", right: 6, bottom: progress ? 10 : 6, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: "rgba(0,0,0,0.72)" }}>
          <Text variant="tiny" fixed style={{ color: c.textOnAccent }}>
            {time}
          </Text>
        </View>
      ) : null}
      {progress ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <ProgressBar value={progress} height={5} color={c.gold} />
        </View>
      ) : null}
      {locked ? <LockMask text={locked} small={w < 200} /> : null}
    </Img>
  );
};

export function CourseCard({ title, sub, meta, files, ring, href, onPress, action, width = 200, ...cover }: CourseLook & { /** 大約多寬（挑圖片大小用）。 */ width?: number; /** 字的左邊放上台的人和看到哪裡（課程頁的縮圖）。 */ ring?: FaceRingProps }) {
  const { c, look, sp } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Press squeeze="row" href={href} onPress={onPress} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, boxShadow: shadow[look.card.shadow], overflow: "hidden" }}>
        <Cover title={title} {...cover} w={width} ratio={16 / 9} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(10), paddingRight: action ? sp(32) : sp(10) }}>
          {ring ? <FaceRing {...ring} /> : null}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text bold lines={2}>
              {title}
            </Text>
            {sub ? (
              <Text variant="caption" tone="muted" lines={1}>
                {sub}
              </Text>
            ) : null}
            <SmallLine text={meta} files={files} />
          </View>
        </View>
      </Press>
      {action ? <View style={{ position: "absolute", right: -TAIL.right, bottom: 2 }}>{action}</View> : null}
    </View>
  );
}

export function CompactRow({ title, sub, meta, href, onPress, action, highlight, ...cover }: CourseLook & { highlight?: boolean }) {
  const { c, sz, sp } = useTheme();
  const w = sz(116);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Press squeeze="row" href={href} onPress={onPress} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(6), borderRadius: 12, backgroundColor: highlight ? c.warningSoft : undefined }}>
        <View style={{ width: w }}>
          <Cover title={title} {...cover} w={w} ratio={16 / 9} radius={10} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2}>
            {title}
          </Text>
          {sub ? (
            <Text variant="caption" tone="muted" lines={1}>
              {sub}
            </Text>
          ) : null}
          {meta ? (
            <Text variant="caption" tone="muted" lines={1} style={ROW_NOTE}>
              {meta}
            </Text>
          ) : null}
        </View>
      </Press>
      <RowEnd>{action}</RowEnd>
    </View>
  );
}

/** 課程路線上的一堂：左邊進度大頭照（FaceRing；沒有上台的人就是圖示）＋標題＋小字。現在這一堂是淡色底。 */
export type MaterialLook = {
  title: string;
  /** 上台的人，排在標題和小字中間：一位一行的 <Text>（可以是會自己換字的小元件）。 */
  who?: ReactNode;
  /** 上台的人的照片，放在左邊的圓圈裡。 */
  faces?: FaceRingProps["people"];
  /** 附件有哪幾種：小字後面一種放一個圖示。 */
  files?: readonly FileMark[] | undefined;
  sub?: string;
  /** 看到哪裡 0～1。 */
  progress?: number;
  done?: boolean;
  /** 現在這一堂。 */
  now?: boolean;
  /** 正在播：圈圈裡換成暫停（再按一次就停）。 */
  going?: boolean;
  /** 不能看：寫原因；true＝只畫鎖（原因已經寫在別的地方）。 */
  locked?: string | boolean | null;
  /** 可以直接播：大頭照中間疊播放／暫停。 */
  play?: boolean;
  /** 縮圖（檔案的第一頁、影片的畫面）：有就放圖，代替圓圈；圖不見了就放圖示。 */
  pic?: string | undefined;
  /** 圖示：影片、聲音、檔案、圖片。 */
  kind?: "play" | "sound" | "file" | "image";
  /** 檔案是哪一種（PDF、簡報…）的圖示和顏色；給了就不用上面那幾個。 */
  icon?: readonly [IconName, Tint] | undefined;
  href?: string;
  onPress?: () => void;
  action?: ReactNode;
  /** 第幾堂。 */
  no?: number;
};
/** 縮圖是影片的：正中間一顆小三角形。 */
function PicMark({ going }: { going: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: 30, height: 30, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: going ? c.accent : video.cover }}>
        <Icon name={going ? "pause" : "play"} size={18} fixed color={c.textOnAccent} />
      </View>
    </View>
  );
}
export function MaterialRow({ title, who, faces, files, sub, progress, done, now, going, locked, play, pic, kind = "play", icon: own, href, onPress, action, no }: MaterialLook) {
  const { c, sp, sz, tint } = useTheme();
  const small = typeof locked === "string" && locked ? locked : sub;
  const icon: IconName = own ? own[0] : ({ play: "play", sound: "headset-outline", file: "document-text-outline", image: "image-outline" } as const)[kind];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 14, backgroundColor: now ? c.accentSoft : undefined }}>
      <Press squeeze="row" href={href} onPress={onPress} aria-current={now ? "true" : undefined} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), padding: sp(8), paddingRight: action ? 0 : sp(8) }}>
        {pic ? (
          <View style={{ width: sz(84), flexShrink: 0 }}>
            <Img src={pic} w={120} ratio={16 / 9} radius={10} focus="50% 0%" fallback={<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={24} color={own ? tint(own[1]) : c.accentText} /></View>}>
              {kind === "play" ? <PicMark going={!!going} /> : null}
            </Img>
          </View>
        ) : (
          <FaceRing people={faces} icon={icon} tint={own?.[1]} progress={progress} done={done} going={going} locked={!!locked} play={play} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2} tone={locked ? "muted" : "default"}>
            {no ? `${no}. ${title}` : title}
          </Text>
          {who}
          <SmallLine text={small} files={files} lines={2} />
        </View>
      </Press>
      <RowEnd>{action}</RowEnd>
    </View>
  );
}
