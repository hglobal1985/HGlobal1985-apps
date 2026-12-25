/** 一則留言：左邊名字、中心、照片，右邊內容和按鈕；回覆縮排在下面。點人名、時間點先冒出小膠囊，再按才過去。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { count } from "@shared/text.ts";
import { agoText, clock } from "@shared/time.ts";
import type { CommentRow } from "@shared/watch/comments.ts";
import { api, errorText } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Avatar, choiceSheet, flashText, Icon, type IconName, Pill, Press, RankBadge, Text } from "@kit/ui";
import { setLike, useLiked } from "../like.ts";
import { Linked } from "../linked.tsx";
import { TalkInput } from "./input.tsx";
import type { TalkAt, TalkStore } from "./use-talk.ts";

export type RowTools = {
  talk: TalkStore;
  /** 這一則要回覆的話，留在哪裡。 */
  at: (r: CommentRow) => TalkAt;
  /** 去看影片的那一秒；沒有給就不能跳。 */
  onSeek?: (r: CommentRow) => void;
  /** 整門課的留言要標哪一筆教材。 */
  tellLesson: boolean;
  /** 通知點進來的那一則：淡綠底。 */
  focus?: string;
};
const FOLD = 90;
/** 冒出來的小膠囊，三秒後自己收。 */
type Peek = { label: string; icon: IconName; run: () => void };

export function TalkRow({ row: r, tools, child }: { row: CommentRow; tools: RowTools; child?: boolean }) {
  const { c, sp, sz } = useTheme();
  const [all, setAll] = useState(false);
  const [mode, setMode] = useState<"" | "reply" | "edit">("");
  const [peek, setPeek] = useState<Peek | null>(null);
  useEffect(() => {
    if (!peek) return;
    const t = setTimeout(() => setPeek(null), 3000);
    return () => clearTimeout(t);
  }, [peek]);
  const meet = (name: string, href: string) => (href ? setPeek({ label: `認識${name}`, icon: "person-circle", run: () => go(href) }) : undefined);
  const long = r.body.length > FOLD || r.body.split("\n").length > 4;
  const seek = r.sec && r.on && !r.on.gone && tools.onSeek ? () => setPeek({ label: "看影片", icon: "play", run: () => tools.onSeek!(r) }) : undefined;
  return (
    <View id={`talk-${r.id}`} style={{ gap: sp(8) }}>
      <View style={{ flexDirection: "row", gap: sp(10), padding: sp(8), borderRadius: 14, backgroundColor: tools.focus === r.id ? c.accentSoft : undefined }}>
        <Who r={r} small={child} onPress={() => meet(r.who.name, r.who.href ?? "")} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Marks r={r} tell={tools.tellLesson} onSeek={seek} />
          {mode === "edit" ? (
            <TalkInput
              at={tools.at(r)}
              first={r.body}
              placeholder="修改留言"
              autoFocus
              onCancel={() => setMode("")}
              onSend={async (body) => {
                await tools.talk.edit(r.id, body);
                setMode("");
              }}
            />
          ) : (
            <>
              <Linked text={r.body} marks={r.marks} onMark={(m) => meet(m.name, m.href)} lines={long && !all ? 4 : undefined} style={{ fontSize: 17, lineHeight: 25 }} />
              {long ? (
                <Press onPress={() => setAll(!all)} style={{ minHeight: sz(32), justifyContent: "center", alignSelf: "flex-start" }}>
                  <Text variant="callout" bold tone="accent">
                    {all ? "收起" : "…展開"}
                  </Text>
                </Press>
              ) : null}
            </>
          )}
          {peek ? (
            <Press
              onPress={() => {
                setPeek(null);
                peek.run();
              }}
              style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(44), paddingHorizontal: sp(14), borderRadius: 99, backgroundColor: c.accent }}
              {...({ dataSet: { in: "pop" } } as object)}
            >
              <Icon name={peek.icon} size={20} color={c.textOnAccent} />
              <Text variant="callout" bold tone="onAccent">
                {peek.label}
              </Text>
            </Press>
          ) : null}
          <Tools r={r} tools={tools} onReply={() => setMode(mode === "reply" ? "" : "reply")} onEdit={() => setMode("edit")} />
        </View>
      </View>
      {mode === "reply" ? (
        <View style={{ marginLeft: sp(child ? 0 : 24) }}>
          <TalkInput
            at={tools.at(r)}
            first={`@${r.who.name} `}
            placeholder={`回覆${r.who.name}`}
            autoFocus
            onCancel={() => setMode("")}
            onSend={async (body, name) => {
              await tools.talk.send({ ...tools.at(r), parent: r.parent ?? r.id, body, name: name || undefined });
              setMode("");
            }}
          />
        </View>
      ) : null}
      {r.replies.length ? (
        <View style={{ marginLeft: sp(16), paddingLeft: sp(8), borderLeftWidth: 2, borderLeftColor: c.accentSoft, gap: sp(8) }}>
          {r.replies.map((x) => (
            <TalkRow key={x.id} row={x} tools={tools} child />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Who({ r, small, onPress }: { r: CommentRow; small?: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  const { who } = r;
  const w = sz(small ? 56 : 64);
  return (
    <Press onPress={onPress} label={who.name} disabled={!who.href} style={{ width: w, alignItems: "center", gap: 2 }}>
      <Text variant="callout" bold lines={1}>
        {who.name}
      </Text>
      <Text variant="tiny" tone="muted" lines={1} style={{ fontWeight: "500" }}>
        {who.guest ? "（訪客）" : who.center}
      </Text>
      <View>
        <Avatar name={who.name} src={who.avatar} size={small ? 34 : 40} />
        {who.badge ? (
          <View style={{ position: "absolute", top: -6, right: -10 }}>
            <RankBadge badge={who.badge} width={sz(small ? 22 : 26)} />
          </View>
        ) : null}
      </View>
      {who.speaker ? (
        <Text variant="tiny" style={{ color: c.accentText }}>
          分享者
        </Text>
      ) : null}
    </Press>
  );
}
/** 置頂、哪一筆教材、影片的第幾秒。 */
function Marks({ r, tell, onSeek }: { r: CommentRow; tell: boolean; onSeek?: () => void }) {
  const { c, sz } = useTheme();
  const name = r.on && (r.on.gone ? "教材已移除" : tell ? r.on.title : "");
  const time = r.sec ? clock(r.sec.shown) : "";
  if (!r.pinned && !name && !time) return null;
  const line = [name, time].filter(Boolean).join(" ");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      {r.pinned ? <Pill tone="gold" icon="ph-push-pin-fill" label="置頂" /> : null}
      {!line ? null : onSeek ? (
        <Press onPress={onSeek} label={`看影片的 ${time}`} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(32), flexShrink: 1 }}>
          <Icon name="play" size={14} color={c.accentText} />
          <Text variant="caption" bold tone="accent" lines={1} style={{ flexShrink: 1 }}>
            {line}
          </Text>
        </Press>
      ) : (
        <Text variant="caption" tone="muted" lines={1} style={{ flexShrink: 1 }}>
          {line}
        </Text>
      )}
    </View>
  );
}
function Tools({ r, tools, onReply, onEdit }: { r: CommentRow; tools: RowTools; onReply: () => void; onEdit: () => void }) {
  const { c, sz } = useTheme();
  const on = useLiked("comment", r.id, r.liked);
  const { talk } = tools;
  const like = () => void setLike("comment", r.id, !on, (yes, n) => talk.change(r.id, { liked: yes, likes: n ?? Math.max(0, r.likes + (yes ? 1 : -1)) }));
  const act = (icon: IconName, label: string, onPress: () => void, color = c.textMuted, text = "") => (
    <Press key={label} label={label} onPress={onPress} style={{ minWidth: sz(44), minHeight: sz(44), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3 }}>
      <Icon name={icon} size={20} color={color} />
      {text ? (
        <Text variant="caption" bold style={{ color }}>
          {text}
        </Text>
      ) : null}
    </Press>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginLeft: -10 }}>
      {act(on ? "heart" : "heart-outline", on ? "收回讚" : "說讚", like, on ? c.danger : c.textMuted, r.likes ? count(r.likes) : "")}
      {act("ph-chat-circle", "回覆", onReply)}
      {r.can.edit ? act("create-outline", "編輯", onEdit) : null}
      {r.can.remove ? act("trash-outline", "刪除", () => void talk.drop(r)) : null}
      {r.can.pin ? act(r.pinned ? "ph-push-pin-fill" : "ph-push-pin", r.pinned ? "取消置頂" : "置頂", () => void talk.pin(r)) : null}
      <View style={{ flex: 1 }} />
      <Text variant="caption" tone="muted">
        {agoText(r.at)}
        {r.edited ? "・已編輯" : ""}
      </Text>
      {r.can.report ? act("flag-outline", "檢舉或封鎖", () => void warn(r)) : null}
    </View>
  );
}
async function warn(r: CommentRow): Promise<void> {
  const pick = await choiceSheet({
    title: `${r.who.name}的留言`,
    message: "檢舉會交給管理的人看；封鎖以後，你不會再看到這個人的留言。",
    options: [
      { key: "report", label: "檢舉這則留言", tone: "danger" as const },
      ...(r.who.guest ? [] : [{ key: "block", label: `封鎖${r.who.name}`, tone: "danger" as const }]),
    ],
    cancel: "取消",
  });
  if (!pick || pick === "cancel") return;
  try {
    await api("POST", `/comments/${r.id}/${pick}`, pick === "block" ? { on: true } : {});
    flashText(pick === "block" ? "已封鎖，之後看不到這個人的留言" : "已送出檢舉，謝謝你");
  } catch (e) {
    flashText(errorText(e), "bad");
  }
}
/** 通知點進來：那一則捲到畫面中間。 */
export function useFocusRow(focus: string | undefined, ready: boolean): void {
  const done = useRef("");
  useEffect(() => {
    if (!focus || !ready || done.current === focus || typeof document === "undefined") return;
    done.current = focus;
    requestAnimationFrame(() => document.getElementById(`talk-${focus}`)?.scrollIntoView({ block: "center" }));
  }, [focus, ready]);
}
