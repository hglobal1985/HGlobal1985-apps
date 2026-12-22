/**
 * 「說一句話就能改」（試用，杜杜龍 2026-12-22）。獨立的附加功能：
 * - 關掉：設定 › 預覽版與功能開關 › reels_rec_say 改成關閉（不用重新部署）。
 * - 永久移除：照 apps/launch/src/contract/reel-say.ts 開頭列的檔案刪掉，再拿掉 skins/*.tsx 裡的 <SayBar /> 那一行。
 * 先用免費的規則讀懂，讀不懂才問 AI；讀懂只是「提議」，按「就這樣改」才放進草稿，再按儲存才生效。
 */
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { api, REC_WHO } from "@/api/client";
import { applySay, changesOf, parseSay, type SayAnswer, type SayChange } from "../../../../../launch/src/contract/reel-say";
import { useVoice } from "@/features/elder/use-voice";
import { useFeature } from "@/features/flags/use-feature";
import { AtRoot, Btn, Ico, Layer, T, usePal } from "@/features/skin/kit";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { flashText } from "@/ui/flash-notice";
import { Swatch } from "../parts";
import type { Studio } from "../use-studio";

type Msg = { me: string } | { reply: string; changes: SayChange[]; doc: Studio["doc"] | null; state: "ask" | "done" | "no" };
const HINTS = ["公益多一點", "消費者不要出現培訓", "寰宇文化改成 20 支", "全部恢復平常"];

/** 首頁最下面那一條；開關關著就完全不顯示。 */
export function SayBar({ s }: { s: Studio }) {
  const on = useFeature("reels_rec_say");
  const p = usePal();
  const [open, setOpen] = useState<"" | "type" | "talk">("");
  // 語音辨識放在這一層：iPhone 一定要在按下麥克風的那一瞬間啟動。
  const heard = useRef<(t: string) => void>(() => undefined);
  const voice = useVoice((t) => heard.current(t), { silenceMs: 1500, endOnFinal: true, noMeter: true });
  useEffect(() => void (voice.error && flashText(voice.error)), [voice.error]);
  const mic = () => {
    if (voice.listening) return voice.stop();
    if (!voice.start()) flashText("請按鍵盤上的麥克風說話");
  };
  if (!on) return null;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 60, borderRadius: 30, backgroundColor: p.ink, paddingLeft: 22, paddingRight: 7 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="說一句話就能改" onPress={() => setOpen("type")} style={{ flex: 1, minHeight: 60, justifyContent: "center" }}>
          <T size={17} color={p.onInk} style={{ opacity: 0.8 }}>說一句話就能改…</T>
        </Pressable>
        <Mic on={voice.listening} onPress={() => (setOpen("talk"), mic())} />
      </View>
      {open ? <AtRoot><SayLayer s={s} talk={open === "talk"} listening={voice.listening} heard={heard} mic={mic} onClose={() => (voice.listening && voice.stop(), setOpen(""))} /></AtRoot> : null}
    </>
  );
}
function Mic({ on, onPress }: { on: boolean; onPress: () => void }) {
  const p = usePal();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={on ? "停止" : "用說的"} onPress={onPress} style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: on ? p.bad : p.mic }}>
      <Ico name={on ? "stop" : "mic"} size={24} color={on ? "#FFFFFF" : "#1B1430"} />
    </Pressable>
  );
}

function SayLayer({ s, talk, listening, heard, mic, onClose }: { s: Studio; talk: boolean; listening: boolean; heard: { current: (t: string) => void }; mic: () => void; onClose: () => void }) {
  const p = usePal();
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const list = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const spoken = useRef("");
  const said = useRef<string[]>([]);
  const down = () => setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60);
  // 上一個提議還沒按就再說一句：以那個提議為底繼續改（「再多一點」）。
  const last = msgs[msgs.length - 1];
  const pending = last && "reply" in last && last.state === "ask" ? last.doc : null;

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText("");
    spoken.current = "";
    const base = pending ?? s.doc;
    setMsgs((m) => [...m, { me: t }]);
    down();
    let a: SayAnswer | null = parseSay(t, base, s.tags, s.who);
    if (!a) {
      setBusy(true);
      a = await api<SayAnswer>("POST", "/admin/reels-say", { text: t, who: s.who, doc: base, said: said.current }).catch((e: Error): SayAnswer => ({ ops: [], reply: e.message }));
      setBusy(false);
    }
    said.current = [...said.current, t].slice(-4);
    const r = applySay(base, a.ops, s.videos, s.tags);
    // 數字和「現在的草稿」比，一次看到全部會變的。
    const changes = r.changes.length ? changesOf(s.doc, r.doc, s.videos) : [];
    const miss = r.miss.length ? `「${r.miss.join("」「")}」目前沒有影片。` : "";
    setMsgs((m) => [
      ...m.map((x) => ("reply" in x && x.state === "ask" ? { ...x, state: "no" as const } : x)),
      changes.length ? { reply: a.reply || "我會這樣改，數字是他滑 100 支會看到幾支：", changes, doc: r.doc, state: "ask" } : { reply: miss || (a.ops.length ? "現在就是這樣了，不用改。" : a.reply), changes: [], doc: null, state: "no" },
    ]);
    down();
  };
  heard.current = (t) => ((spoken.current = t), setText(t));
  // 說完（自動停）就送出。
  const was = useRef(listening);
  useEffect(() => {
    if (was.current && !listening && spoken.current) void send(spoken.current);
    was.current = listening;
  }, [listening]); // eslint-disable-line react-hooks/exhaustive-deps
  const answer = (i: number, yes: boolean) => {
    const m = msgs[i];
    if (!m || !("reply" in m) || !m.doc) return;
    if (yes) {
      s.change(m.doc);
      // 改的是別種身分：畫面跟著切過去，馬上看得到變化。
      if (!m.changes.some((c) => c.who === s.who) && m.changes[0]) s.setWho(m.changes[0].who);
    }
    setMsgs((x) => x.map((y, j) => (j === i ? { ...y, state: yes ? "done" : "no" } : y)) as Msg[]);
    if (yes) flashText("改好了，記得按儲存");
    if (yes) onClose();
  };
  const who = REC_WHO.find((w) => w.key === s.who)!;
  return (
    <Layer title={`改「${who.label}」`} icon="close" bg={p.say} onClose={onClose} scroll={false} foot={
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 62, borderRadius: 31, backgroundColor: p.ink, paddingLeft: 22, paddingRight: 7 }}>
        <TextInput {...NO_AUTOFILL} value={text} onChangeText={setText} onSubmitEditing={() => void send(text)} autoFocus={!talk} placeholder={listening ? "我在聽…" : msgs.length ? "再說一句…" : "例如：公益多一點"} placeholderTextColor={p.faint} accessibilityLabel="說一句話" returnKeyType="send" style={{ flex: 1, minWidth: 0, minHeight: 58, color: p.onInk, fontSize: 18, outlineStyle: "none" } as object} />
        {text.trim() && !listening ? (
          <Pressable accessibilityRole="button" accessibilityLabel="送出" onPress={() => void send(text)} style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: p.go }}>
            <Ico name="arrow-up" size={26} color={p.onGo} />
          </Pressable>
        ) : <Mic on={listening} onPress={mic} />}
      </View>
    }>
      <ScrollView ref={list as never} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingVertical: 8 }}>
        {!msgs.length ? (
          <View style={{ gap: 12 }}>
            <T size={24} w="800" color={p.sayInk}>想怎麼改，直接說</T>
            <T size={16} color={p.sub}>沒說是誰，就是改「{who.short}」。說完會先給你看數字，你答應了才改。</T>
            {HINTS.map((h) => (
              <Pressable key={h} accessibilityRole="button" onPress={() => void send(h)} style={{ alignSelf: "flex-start", backgroundColor: p.card, borderRadius: 22, minHeight: 48, justifyContent: "center", paddingHorizontal: 18 }}>
                <T size={17} w="600">{h}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {msgs.map((m, i) => "me" in m ? (
          <View key={i} style={{ alignSelf: "flex-end", maxWidth: "86%", backgroundColor: p.ink, borderRadius: 24, borderBottomRightRadius: 6, paddingHorizontal: 18, paddingVertical: 12 }}>
            <T size={18} color={p.onInk}>{m.me}</T>
          </View>
        ) : (
          <View key={i} style={{ gap: 8 }}>
            <View style={{ alignSelf: "flex-start", maxWidth: "90%", backgroundColor: p.card, borderRadius: 24, borderBottomLeftRadius: 6, paddingHorizontal: 18, paddingVertical: 12 }}>
              <T size={17}>{m.reply}</T>
            </View>
            {m.changes.length ? (
              <View style={{ backgroundColor: p.card, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 8, opacity: m.state === "no" ? 0.5 : 1 }}>
                {m.changes.map((c, j) => (
                  <View key={`${c.who}${c.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 54, borderTopWidth: j ? 1 : 0, borderColor: p.line }}>
                    <Swatch color={c.color} off={c.to === 0} size={20} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={17} w="700" lines={1}>{c.name}</T>
                      {c.who !== s.who ? <T size={13} color={p.sub}>{REC_WHO.find((w) => w.key === c.who)!.short}</T> : null}
                    </View>
                    <T size={16} color={p.sub}>{c.from}</T>
                    <Ico name="arrow-forward" size={16} color={p.sub} />
                    <T size={26} w="800" right style={{ minWidth: 36 }}>{c.to}</T>
                    <Ico name={c.to > c.from ? "caret-up" : c.to < c.from ? "caret-down" : "remove"} size={16} color={c.to > c.from ? p.good : c.to < c.from ? p.bad : p.faint} />
                  </View>
                ))}
                {m.state === "ask" ? (
                  <View style={{ flexDirection: "row", gap: 10, paddingVertical: 10 }}>
                    <Btn flex={1} kind="soft" label="先不要" onPress={() => answer(i, false)} />
                    <Btn flex={1.3} label="就這樣改" onPress={() => answer(i, true)} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
        {busy ? <T size={16} color={p.sub}>想一下…</T> : null}
      </ScrollView>
    </Layer>
  );
}
