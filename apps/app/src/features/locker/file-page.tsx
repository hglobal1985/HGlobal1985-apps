/**
 * 單一檔案（/f/編號、/TW1234567/2026-k7m）：上面固定看檔案，下面是名稱、主人、留言、摘要、逐字稿、資訊。
 * 網址後面：?go=1＝一進來就打開、?tab=speech＝先看逐字稿、?p=3＝文件第幾頁、?focus=留言編號。
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api, mutate, refresh, type RequestError, useApi } from "@kit/data";
import { go, openOutside, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { BoxWidth, useLayout, useTheme } from "@kit/theme";
import { Button, Card, copyText, EmptyState, ErrorView, flashText, Icon, IconButton, lazyPart, Lightbox, LoginPrompt, Press, Screen, SegmentTabs, shareIcon, SkeletonRows, Text } from "@kit/ui";
import type { LockerFilePage } from "@shared/locker.ts";
import { count } from "@shared/text.ts";
import { saveUrl } from "../files/save";
import { viewFile } from "../files/view.ts";
import { clock as playClock, player, playing } from "../play/player/store.ts";
import { setLike, useLiked } from "../social/like.ts";
import { Talk } from "../social/talk/talk.tsx";
import { pagePath } from "./acts.ts";
import { filePath, isMedia, lockerPath } from "./core.ts";
import { canEmbed } from "./embed";
import { useFileMenu } from "./file-menu.tsx";
import { type FileTab, mainOf, tabsOf } from "./open.ts";
import { OwnerCard } from "./owner-card.tsx";
import { FileStage, placeOf } from "./stage.tsx";

const Info = lazyPart(() => import("./info.tsx"), <SkeletonRows count={6} />);
const SpeechPanel = lazyPart(() => import("../speech/panel.tsx"), <SkeletonRows count={4} />);
const SpeechSummary = lazyPart(() => import("../speech/summary.tsx"), <SkeletonRows count={3} />);
const DocPages = lazyPart(() => import("../docs/pages.tsx"), <SkeletonRows count={4} />);

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
export default function FilePage() {
  return <FileView id={one(useLocalSearchParams<{ id: string }>().id)} />;
}
/** note＝打開時要先說的一句（從 LINE 傳來、以前就存過了）。 */
export function FileView({ id, note }: { id: string; note?: string }) {
  const path = pagePath(id);
  const { data, fail, reload } = useApi<LockerFilePage>(path, { fresh: 30 });
  // 視頻號、臉書的影片正在下載：每 15 秒看一次，好了自己換成影片。
  useApi<LockerFilePage>(data?.file.grab === "doing" ? path : null, { poll: 15 });
  const to = fail?.code === "moved" ? (fail.more as { to?: string } | undefined)?.to : undefined;
  useEffect(() => {
    if (to) go(to, "replace");
  }, [to]);
  if (data) return <Shown key={id} d={data} note={note} />;
  return (
    <Screen title="雲端檔案" up="/home">
      {fail && !to ? <Closed fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={6} />}
    </Screen>
  );
}
/** 看不到：說原因；沒登入的先登入（登入後可能就看得到）。 */
function Closed({ fail, onRetry }: { fail: RequestError; onRetry: () => void }) {
  const guest = useSession().state === "guest";
  if (fail.code !== "locked") return <ErrorView fail={fail} onRetry={onRetry} />;
  return (
    <>
      <EmptyState icon="lock-closed-outline" title="看不到這個檔案" body={fail.message} />
      {guest ? <LoginPrompt title="登入後也許就看得到" body="主人開放給會員、團隊或中心的夥伴時，登入就能打開。" /> : null}
    </>
  );
}

function Shown({ d, note }: { d: LockerFilePage; note?: string }) {
  const { c, sp } = useTheme();
  const l = useLayout();
  const { state } = useSession();
  const router = useRouter();
  const q = useLocalSearchParams<{ go?: string; tab?: string; p?: string; focus?: string }>();
  const { file: f, who } = d;
  const path = pagePath(f.id);
  const main = mainOf(d, canEmbed);
  const tabs = tabsOf(d);
  const [tab, setTab] = useStay<FileTab>("tab", one(q.tab) === "speech" ? "words" : "talk");
  const [big, setBig] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const up = d.mine ? "/me/space" : lockerPath(who);

  const play = (sec?: number) => {
    if (d.play) player.openFile({ key: placeOf(f.id), title: f.name, sub: who.name, href: filePath(f.id), place: placeOf(f.id), source: d.play, cues: d.captions ? `/locker/files/${encodeURIComponent(f.id)}/captions` : null, pic: f.thumb ? { src: f.thumb } : null, ratio: f.width && f.height ? f.width / f.height : null, sec });
  };
  const open = () => {
    if (main.why) return flashText(main.why);
    if (main.key === "play") return play();
    if (main.key === "embed") return (player.pause(), setEmbedded(true));
    if (main.key === "image") return setBig(true);
    if (main.key === "link") return openOutside(f.link!);
    viewFile({ id: f.id, name: f.name, type: f.kind, size: f.bytes, ask: () => Promise.resolve(fileUrl(d, d.url!)), save: d.download ? () => Promise.resolve(fileUrl(d, d.download!)) : undefined });
  };
  const menu = useFileMenu({ who, edit: d.edit, onOpen: open, onGone: () => go(up, "back") });

  // 每打開一次就算一次觀看。
  useEffect(() => void api("POST", "/view", { kind: "file", id: f.id }).catch(() => undefined), [f.id]);
  const first = useRef(open);
  useEffect(() => {
    if (one(q.go) !== "1") return;
    router.setParams({ go: undefined });
    first.current();
  }, [q.go, router]);

  const canSave = f.link === undefined && !!d.url;
  const save = canSave ? { why: d.download ? undefined : "只有上傳者本人可以下載", onPress: () => (d.download ? void saveUrl(fileUrl(d, d.download)).catch((e: Error) => flashText(e.message, "bad")) : flashText("只有上傳者本人可以下載")) } : null;
  const stage = <FileStage d={d} main={main} up={up} embedded={embedded} onOpen={open} save={save} onLevel={() => menu.show(f, "level")} />;
  const liked = useLiked("file", f.id, d.liked);
  const like = () => {
    if (state === "guest" && !["public", "link"].includes(f.level)) return flashText("登入後就能按讚");
    void setLike("file", f.id, !liked, (on, n) => void mutate<LockerFilePage>(path, (x) => ({ ...x, liked: on, likes: n ?? Math.max(0, x.likes + (on === x.liked ? 0 : on ? 1 : -1)) }), () => Promise.resolve()));
  };
  const head = (
    <View style={{ gap: sp(10) }}>
      {note ? <Card><Text>{note}</Text></Card> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="headline" bold center lines={2} tone="accent" style={{ flex: 1 }} selectable>
          {f.name}
        </Text>
        {d.views ? (
          <View aria-label={`看過 ${d.views} 次`} style={{ alignItems: "center", borderRadius: 10, backgroundColor: c.surfaceMuted, paddingHorizontal: 9, paddingVertical: 4 }}>
            <Icon name="eye-outline" size={16} color={c.textMuted} fixed />
            <Text fixed bold tone="muted" style={{ fontSize: 12.5, lineHeight: 16 }}>
              {count(d.views)}
            </Text>
          </View>
        ) : null}
      </View>
      <OwnerCard who={who} right={<Like on={liked} n={d.likes} onPress={like} />} />
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <Act icon={shareIcon()} label="分享" onPress={() => menu.show(f, "share")} />
        <Act icon="ph-bookmark-simple-bold" label="收藏" onPress={() => menu.show(f, "list")} />
        <Act icon="ellipsis-horizontal" label="更多" onPress={() => menu.show(f)} />
      </View>
      {f.grab ? <Grab d={d} onInfo={() => setTab("info")} /> : null}
    </View>
  );
  const now = tabs.some((t) => t.key === tab && !t.off) ? tab : "talk";
  const body = (
    <View style={{ gap: sp(12) }}>
      <SegmentTabs options={tabs} value={now} onChange={setTab} perRow={tabs.length} />
      {now === "info" ? (
        <Info d={d} onLevel={() => menu.show(f, "level")} onMove={() => menu.show(f, "move")} />
      ) : now === "sum" ? (
        <Summary d={d} />
      ) : now === "words" ? (
        <Words d={d} page={Number(one(q.p)) || 1} onSeek={play} />
      ) : (
        <Talk
          of={{ kind: "file", id: f.id }}
          to={{ kind: "file", id: f.id }}
          focus={one(q.focus) || undefined}
          when={() => (d.play && playing.get().track?.key === placeOf(f.id) ? { raw: playClock.get().time, shown: playClock.get().time } : null)}
          onSeek={(r) => r.sec && play(r.sec.raw)}
          onCount={(n) => void mutate<LockerFilePage>(path, (x) => ({ ...x, comments: n }), () => Promise.resolve())}
        />
      )}
    </View>
  );
  const more = (
    <>
      {menu.node}
      {big && d.url ? <Lightbox items={[{ url: d.url, caption: f.name }]} onClose={() => setBig(false)} /> : null}
    </>
  );
  if (l.split) {
    const side = l.width >= 1240 ? 460 : 400;
    return (
      <Screen title={f.name} bar={false} scroll={false} bare width="full">
        <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
          <Pane>
            {stage}
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: l.gutter, paddingBottom: sp(40) }}>
              {head}
            </ScrollView>
          </Pane>
          <ScrollView style={{ width: side, flexGrow: 0, flexShrink: 0, borderLeftWidth: 1, borderColor: c.border }} contentContainerStyle={{ padding: sp(14), paddingBottom: sp(40) }}>
            <BoxWidth.Provider value={side}>{body}</BoxWidth.Provider>
          </ScrollView>
        </View>
        {more}
      </Screen>
    );
  }
  return (
    <Screen title={f.name} bar={stage} onRefresh={() => refresh(path, "/comments", "/speech/", "/docs/")}>
      {head}
      {body}
      {more}
    </Screen>
  );
}
const fileUrl = (d: LockerFilePage, url: string) => ({ url, name: d.file.name, type: d.mime, size: d.file.bytes });

/** 左邊那一塊：告訴裡面的元件自己只有這麼寬。 */
function Pane({ children }: { children: ReactNode }) {
  const [w, setW] = useState(0);
  return (
    <View style={{ flex: 1, minWidth: 0 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? <BoxWidth.Provider value={w}>{children}</BoxWidth.Provider> : null}
    </View>
  );
}
function Like({ on, n, onPress }: { on: boolean; n: number; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press label={on ? `收回讚，現在 ${n} 個讚` : `按讚，現在 ${n} 個讚`} aria-pressed={on} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, minHeight: 40, minWidth: 52, paddingHorizontal: sp(11), borderRadius: 99, borderWidth: 1.5, borderColor: on ? c.accent : c.border }}>
      <Icon name={on ? "thumbs-up" : "thumbs-up-outline"} size={20} color={on ? c.accentText : c.text} fixed />
      {n ? (
        <Text fixed bold style={{ fontSize: 14, lineHeight: 20, color: on ? c.accentText : c.text }}>
          {count(n)}
        </Text>
      ) : null}
    </Press>
  );
}
function Act({ icon, label, onPress }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press label={label} onPress={onPress} style={{ flex: 1, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(6), borderRadius: 12, backgroundColor: c.accentSoft }}>
      <Icon name={icon} size={20} color={c.accentText} fixed />
      <Text bold tone="accent" lines={1}>
        {label}
      </Text>
    </Press>
  );
}
/** 視頻號、臉書、IG 的影片：正在下載，或沒有下載成功（原因只有主人看得到）。 */
function Grab({ d, onInfo }: { d: LockerFilePage; onInfo: () => void }) {
  if (d.file.grab === "doing")
    return (
      <Card>
        <Text>正在把這支影片下載成影片檔，通常幾分鐘內完成；好了這一頁會自動換成影片，不用重新整理。</Text>
      </Card>
    );
  return (
    <Card gap={8}>
      <Text>{`影片沒有下載成功，先保留連結。${d.grabNote ? `原因：${d.grabNote}` : ""}`}</Text>
      {d.regrab ? <Button size="small" variant="secondary" label="到「資訊」重新下載" onPress={onInfo} /> : null}
    </Card>
  );
}
/** 摘要：影片、聲音是 AI 聽完整理的；視頻號另外有原本的說明。 */
function Summary({ d }: { d: LockerFilePage }) {
  return (
    <View style={{ gap: 14 }}>
      {d.caption ? <Words2 title="原本的說明" text={d.caption} /> : null}
      {isMedia(d.file) ? <SpeechSummary id={d.file.id} /> : null}
    </View>
  );
}
function Words({ d, page, onSeek }: { d: LockerFilePage; page: number; onSeek: (sec: number) => void }) {
  const { file: f } = d;
  if (isMedia(f)) return <SpeechPanel kind="file" id={f.id} title={f.name} track={placeOf(f.id)} onSeek={onSeek} />;
  if (d.text) return <Words2 title="圖片上的字" text={d.text} />;
  return <DocPages at={`/docs/file/${f.id}`} title={f.name} path={filePath(f.id)} first={page} />;
}
/** 一段可以選、可以複製的字。 */
function Words2({ title, text }: { title: string; text: string }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text bold style={{ flex: 1 }}>
          {title}
        </Text>
        <IconButton icon="copy-outline" label={`複製${title}`} onPress={() => void copyText(text, `已複製${title}`)} />
      </View>
      <Text selectable>{text}</Text>
    </View>
  );
}
