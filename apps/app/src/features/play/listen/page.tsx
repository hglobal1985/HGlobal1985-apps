/**
 * 聽課模式（/listen）：只聽聲音，關掉螢幕也繼續播；可以排清單、調速度、定時關閉。
 * 別的頁面帶東西來聽：/listen?list=清單、/listen?course=課程&from=教材。
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { clock } from "@shared/time.ts";
import type { Heard } from "@shared/watch/listen.ts";
import { Cover, minutesText } from "@kit/content";
import { go, warmData } from "@kit/layers";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { BottomSheet, Card, EmptyState, Fold, IconButton, lazyPart, ListRow, Menu, Screen, SortList, Text } from "@kit/ui";
import { needNow } from "@/shell/slots.ts";
import { useSearch } from "@/shell/search.ts";
import { NowPlaying } from "./now.tsx";
import { Picks } from "./picks.tsx";
import { check, clear, hearAt, hearFrom, keep, offPhone, queue, takeOff, toPhone } from "./queue.ts";
import { CAN_SAVE, saved } from "./save";
import { darkSay } from "./start.ts";

const SpeechPanel = lazyPart(() => import("@/features/speech/panel"));
export const warm = (): void => void (queue.get().items.length || warmData("/listen/more"));

export default function ListenPage() {
  const { split } = useLayout();
  const { sp } = useTheme();
  const { items, at } = queue.use();
  const [adding, setAdding] = useState(false);
  useComing();
  const { data: may } = useApi<{ on: boolean }>("/speech/may", { fresh: 600 });
  const i = Math.max(0, items.findIndex((x) => x.tile.id === at));
  const h = items[i];
  const now = h ? (
    <>
      <NowPlaying h={h} last={i === items.length - 1} />
      {may?.on ? <Card style={{ padding: sp(12) }}>
        <Fold title="逐字稿" icon="document-text-outline">
          <SpeechPanel kind="lesson" id={h.tile.id} on={h.course} title={h.tile.title} />
        </Fold>
      </Card> : null}
    </>
  ) : null;
  return (
    <Screen title="聽課模式" up="/find" width={split && h ? "wide" : "read"} right={h ? <IconButton icon="add" label="加入要聽的" onPress={() => setAdding(true)} /> : null}>
      {!h ? (
        <>
          <EmptyState compact icon="headset-outline" title="關掉螢幕也能聽課" body="開車、走路、做家事都可以聽。挑一個開始，會自動接著播下一個。" />
          <Picks />
        </>
      ) : split ? (
        <View style={{ flexDirection: "row", gap: sp(18), alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: sp(14) }}>{now}</View>
          <View style={{ flex: 1 }}>
            <Queue at={h.tile.id} />
          </View>
        </View>
      ) : (
        <>
          {now}
          <Queue at={h.tile.id} />
        </>
      )}
      {adding ? (
        <BottomSheet title="加入要聽的" onClose={() => setAdding(false)}>
          <Picks picked={() => setAdding(false)} />
        </BottomSheet>
      ) : null}
    </Screen>
  );
}

/** 打開這一頁：播放器先準備好、清單對一次；網址帶了要聽的就開始聽，網址收乾淨（重新整理才不會又從頭來）。 */
function useComing(): void {
  const q = useSearch();
  useEffect(() => {
    needNow("player");
    const p = new URLSearchParams(q);
    const [list, course, from] = ["list", "course", "from"].map((k) => p.get(k) ?? undefined);
    if (!list && !course) return void check();
    go("/listen", "replace");
    void hearFrom({ list, course, from });
  }, [q]);
}

/** 這一筆要多說的一句。 */
const sayOf = (h: Heard, pct: number | undefined): string | undefined => (pct === 100 ? "存在手機了，沒網路也能聽" : pct !== undefined ? `正在存到手機 ${pct}%` : darkSay(h));
/** 聽課清單：按了就聽，可以拖著排、可以拿掉。 */
function Queue({ at }: { at: string }) {
  const { c, sp, simple } = useTheme();
  const { items } = queue.use();
  const has = saved.use();
  const [rest, done] = [items.filter((h) => h.dark && has[h.tile.id] === undefined), items.filter((h) => has[h.tile.id] === 100)];
  const long = items.slice(items.findIndex((x) => x.tile.id === at)).reduce((n, x) => n + x.tile.seconds, 0);
  return (
    <Card gap={sp(4)} style={{ padding: sp(12) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline">聽課清單</Text>
          <Text variant="caption" tone="muted">
            {[`${items.length} 筆`, long ? `還有 ${minutesText(Math.round(long / 60))}` : ""].filter(Boolean).join("・")}
          </Text>
        </View>
        <Menu
          label="聽課清單的更多動作"
          items={[
            CAN_SAVE && { label: "全部存到手機", sub: "沒有網路也能聽，存的時候會用到流量", icon: "download-outline", why: rest.length ? undefined : "都存好了", onPress: () => void toPhone(rest) },
            CAN_SAVE && { label: "刪掉手機裡存的", sub: "只刪手機裡的檔，清單不會變", icon: "trash-outline", why: done.length ? undefined : "還沒有存過", onPress: () => offPhone(done) },
            { label: "清空清單", icon: "close", why: items.length > 1 ? undefined : "只剩一筆", onPress: clear },
          ]}
        />
      </View>
      <SortList
        items={items}
        keyOf={(h) => h.tile.id}
        label={(h) => h.tile.title}
        disabled={simple}
        onChange={(next) => keep({ items: next })}
        render={(h) => {
          const on = h.tile.id === at;
          return (
            <ListRow
              dense
              title={h.tile.title}
              subtitle={h.tile.seconds ? `${clock(h.tile.seconds)}・${h.tile.sub}` : h.tile.sub}
              note={sayOf(h, has[h.tile.id])}
              highlight={on}
              onPress={() => hearAt(h)}
              leading={
                <View style={{ width: 76 }}>
                  <Cover pic={h.tile.pic} title={h.tile.title} tint={h.tile.tint} w={76} radius={8} progress={h.pct / 100} />
                </View>
              }
              action={
                <Menu
                  label={`「${h.tile.title}」的更多動作`}
                  color={c.textMuted}
                  items={[
                    CAN_SAVE && has[h.tile.id] === undefined && { label: "存到手機", sub: "沒有網路也能聽", icon: "download-outline", why: h.dark ? undefined : "這支影片沒有聲音檔", onPress: () => void toPhone([h]) },
                    has[h.tile.id] === 100 && { label: "刪掉手機裡存的", sub: "清單裡還在", icon: "trash-outline", onPress: () => offPhone([h]) },
                    { label: "從清單拿掉", icon: "close", why: on ? "正在聽這一筆" : undefined, onPress: () => takeOff(h) },
                  ]}
                />
              }
            />
          );
        }}
      />
    </Card>
  );
}
