/** 背景音樂：開關、大小聲、每一款佈景各放哪幾首、順序。試聽當場就播，按「發布」會員才會聽到。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { upload } from "@kit/data";
import { canMusic, useQuiet } from "@kit/feel";
import { music } from "@kit/feel/music";
import { useTheme } from "@kit/theme";
import { Button, Field, flashFail, flashText, FormBlock, Icon, IconButton, pickFiles, SegmentTabs, Slider, SortList, Spinner, Switch, SwitchRow, Text } from "@kit/ui";
import { skinName } from "@shared/festival.ts";
import { lostMusic, MUSIC_MAX, MUSIC_MB, MUSIC_SKINS, MUSIC_TITLE, type MusicItem, type MusicSettings } from "@shared/music.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

type P = { v: MusicSettings; set: (patch: Partial<MusicSettings>) => void };

export default function MusicPage() {
  return (
    <SettingPage<MusicSettings> code="music" why={(v) => ([v.list, ...Object.values(v.more)].flat().some((x) => !x.title.trim()) ? "每一首都要有名字" : undefined)}>
      {(v, set) => <Cols left={<List v={v} set={set} />} right={<How v={v} set={set} />} />}
    </SettingPage>
  );
}
/** 試聽：同一時間只播一首；離開這一頁就停。試聽的時候背景音樂先停，聽完自己回來。 */
function useTry(volume: number) {
  const [now, setNow] = useState<{ id: string; ready: boolean } | null>(null);
  useQuiet(!!now);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const toggle = (x: MusicItem) => {
    stop.current?.();
    stop.current = null;
    if (now?.id === x.id) return setNow(null);
    setNow({ id: x.id, ready: false });
    const mine = music.preview(x, volume, {
      ready: () => setNow((n) => (n?.id === x.id ? { ...n, ready: true } : n)),
      done: (ok) => {
        setNow((n) => (n?.id === x.id ? null : n));
        if (!ok) flashText("這一首放不出來", "bad");
      },
    });
    stop.current = mine;
  };
  return { now, toggle };
}
/** 平常放的一份、節日佈景各自一份，用上面的分頁切換。 */
const LISTS = ["", ...MUSIC_SKINS].map((key) => ({ key, label: key ? skinName(key) : "平常" }));
function List({ v, set: put }: P) {
  const [skin, setSkin] = useState("");
  const list = skin ? (v.more[skin] ?? []) : v.list;
  const set = (next: MusicItem[]) => put(skin ? { more: { ...v.more, [skin]: next } } : { list: next });
  /** 佈景原本帶的歌，刪掉了要記著，不然會自己跑回來。 */
  const lost = lostMusic(skin || "classic", list);
  const drop = (x: MusicItem) => {
    const rest = list.filter((y) => y.id !== x.id);
    put({ ...(skin ? { more: { ...v.more, [skin]: rest } } : { list: rest }), gone: [...(v.gone ?? []), x.id] });
  };
  const back = () => {
    const more = [...list, ...lost].slice(0, MUSIC_MAX);
    put({ ...(skin ? { more: { ...v.more, [skin]: more } } : { list: more }), gone: (v.gone ?? []).filter((id) => !more.some((x) => x.id === id)) });
  };
  const { c, sp, sz } = useTheme();
  const { now, toggle } = useTry(v.volume);
  const [sending, setSending] = useState<number | null>(null);
  const change = (id: string, patch: Partial<MusicItem>) => set(list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const add = async () => {
    const [f] = await pickFiles({ accept: "audio/*,.mp3,.m4a" });
    if (!f) return;
    f.forget();
    if (f.size > MUSIC_MB * 1024 * 1024) return flashText(`檔案太大了，請選 ${MUSIC_MB} MB 以內的`, "bad");
    setSending(0);
    try {
      const { key } = await upload<{ key: string }>("/admin/music/files", f.file, { onProgress: setSending });
      const title = [...f.name.replace(/\.\w+$/, "").trim()].slice(0, MUSIC_TITLE).join("") || "新的音樂";
      set([{ id: key, key, title, on: true }, ...list]);
    } catch (e) {
      flashFail(e);
    } finally {
      setSending(null);
    }
  };
  return (
    <FormBlock title="隨機播這幾首" hint="每一首都放過一次才會重複，每次打開 App 都換一首。順序只影響這一頁怎麼排。" right={<Text variant="caption" tone="muted">{`${list.filter((x) => x.on).length} 首`}</Text>}>
      {LISTS.length > 1 ? <SegmentTabs options={LISTS} value={skin} onChange={setSkin} /> : null}
      <SortList
        items={list}
        keyOf={(x) => x.id}
        label={(x) => x.title}
        onChange={set}
        render={(x) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(60), paddingVertical: sp(6) }}>
            {now?.id === x.id && !now.ready ? (
              <View style={{ width: sz(44), alignItems: "center" }}>
                <Spinner size={22} color={c.accent} />
              </View>
            ) : (
              <IconButton icon={now?.id === x.id ? "stop" : "play"} label={now?.id === x.id ? "停止" : `試聽「${x.title}」`} disabled={!canMusic()} onPress={() => toggle(x)} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Field value={x.title} max={MUSIC_TITLE} onChange={(title) => change(x.id, { title })} />
            </View>
            <IconButton
              icon="trash-outline"
              label={`刪掉「${x.title}」`}
              onPress={() => {
                if (now?.id === x.id) toggle(x);
                drop(x);
              }}
            />
            <Switch label={`播「${x.title}」`} value={x.on} onChange={(on) => change(x.id, { on })} />
          </View>
        )}
      />
      <Button fullWidth variant="secondary" icon="add" loading={sending !== null} disabled={sending !== null || list.length >= MUSIC_MAX} label={sending !== null ? `上傳中 ${Math.round(sending * 100)}%` : "加一首自己的音樂"} onPress={() => void add()} />
      {lost.length ? <Button fullWidth variant="ghost" icon="arrow-undo-outline" disabled={list.length >= MUSIC_MAX} label={`加回原本的歌（${lost.length} 首）`} onPress={back} /> : null}
      <Text variant="caption" tone="muted">
        {`MP3 或 M4A，${MUSIC_MB} MB 以內，最多 ${MUSIC_MAX} 首。請用有授權、可以公開播放的音樂。原本就有的歌刪掉以後，隨時可以加回來；一首都不留就是安靜。${skin ? `換成「${skinName(skin)}」的時候放這一份。` : ""}`}
      </Text>
    </FormBlock>
  );
}
function How({ v, set }: P) {
  const { c, sp } = useTheme();
  return (
    <FormBlock title="怎麼播">
      <SwitchRow icon="musical-notes-outline" label="開啟背景音樂" sub={v.on ? "會員可以在首頁和「我的」自己關掉" : "全站都沒有音樂，會員那邊的開關也會收起來"} value={v.on} onChange={(on) => set({ on })} />
      <View style={{ gap: sp(8), opacity: v.on ? 1 : 0.5 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text bold>大小聲</Text>
          <Text tone="muted">{`${v.volume}%`}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Icon name="volume-low-outline" size={22} color={c.textMuted} />
          <View style={{ flex: 1 }}>
            <Slider label="大小聲" valueText={`${v.volume}%`} value={v.volume / 100} onChange={(x) => set({ volume: Math.round(x * 100) })} />
          </View>
          <Icon name="volume-high-outline" size={22} color={c.textMuted} />
        </View>
        <Text variant="caption" tone="muted">
          這是背景，開到最大也不會蓋過講課的聲音。
        </Text>
      </View>
      <View style={{ gap: sp(4) }}>
        <Text bold>什麼時候會播</Text>
        <Text variant="callout" tone="muted">
          每一頁都會一直播，聊天和管理中心也是；會員第一次碰到畫面以後才輕輕進來。只有短影音、聽課模式不播。播影片、播聲音檔、用說的、錄音的時候自動停，結束再接回來；把網站收到背景也會停。
        </Text>
      </View>
    </FormBlock>
  );
}
