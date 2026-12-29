/** 聊天室最下面的輸入列：＋、輸入框（最高長到六行）、用說的、送出。打到一半的字會記著，下次進來還在。 */
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { View, type TextInput, type TextInputKeyPressEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout, useTheme } from "@kit/theme";
import { chatMark } from "@kit/theme/tokens.ts";
import { useVisible } from "@kit/theme/visible";
import { Icon, IconButton, Press, Text } from "@kit/ui";
import { GrowInput } from "@kit/ui/grow-input.tsx";
import { useVoice } from "@kit/voice";
import { CHAT_TEXT_MAX, type ChatReply } from "@shared/chat.ts";
import { keepSoon, readKept } from "./keep.ts";
import type { ChatColors } from "./look.ts";

/** 問 AI 用同一條輸入列：字放在外面（關掉再回來還在）、字數不一樣、不能傳檔案；off＝現在不能問，原因寫在 note。 */
export type AskLine = { text: string; change: (t: string) => void; max: number; hint: string; note: string; off: boolean; /** 按了也要有反應（還沒登入的帶他去登入）。 */ press?: () => void; /** 最高幾行（不寫＝六行）。 */ rows?: number; /** 最左邊放什麼（問 AI 不能傳檔案，沒有「＋」）。 */ left: ReactNode };
export type ComposerHandle = { focus: () => void };
export function Composer({ ref, room, colors, reply, onDropReply, onSend, onPlus, plusOn, ask }: { ask?: AskLine; ref?: Ref<ComposerHandle>; room: string; colors: ChatColors; reply: ChatReply | null; onDropReply: () => void; onSend: (text: string) => void; onPlus?: () => void; plusOn?: boolean }) {
  const { sz, sp, c } = useTheme();
  const { desk, gutter } = useLayout();
  const safe = useSafeAreaInsets();
  const { bottom, typing } = useVisible();
  const [own, setText] = useState(() => (ask ? "" : (readKept<string>(`draft:${room}`) ?? "")));
  const text = ask?.text ?? own;
  const max = ask?.max ?? CHAT_TEXT_MAX;
  const before = useRef("");
  const box = useRef<React.ComponentRef<typeof TextInput>>(null);
  const change = (t: string) => {
    if (ask) return ask.change(t);
    setText(t);
    keepSoon(`draft:${room}`, () => t.trim() || null);
  };
  const voice = useVoice({ onText: (t) => change((before.current + t).slice(0, max)) });
  useEffect(() => {
    const api: ComposerHandle = { focus: () => box.current?.focus() };
    if (typeof ref === "function") ref(api);
    else if (ref) ref.current = api;
  }, [ref]);
  const can = ask?.press ? true : text.trim().length > 0 && !ask?.off;
  const send = () => {
    if (!can) return;
    if (ask?.press) return ask.press();
    voice.cancel();
    onSend(text.trimEnd());
    change("");
  };
  return (
    <View style={{ backgroundColor: colors.bar, paddingHorizontal: Math.max(6, gutter - 10), paddingTop: 6, paddingBottom: 6 + (bottom || typing ? 0 : safe.bottom), marginBottom: bottom }}>
      {reply ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingBottom: 6 }}>
          <View style={{ flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: chatMark.ok, paddingLeft: 8 }}>
            <Text variant="caption" bold lines={1} style={{ color: colors.text }}>{`回覆 ${reply.name}`}</Text>
            <Text variant="caption" lines={1} style={{ color: colors.hint }}>
              {reply.text}
            </Text>
          </View>
          <IconButton icon="close" label="不回覆了" color={colors.hint} onPress={onDropReply} />
        </View>
      ) : null}
      {ask?.note ? (
        <Text variant="caption" center style={{ color: colors.text, paddingBottom: 4 }}>
          {ask.note}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
        {ask ? ask.left : <IconButton icon={plusOn ? "close-circle" : "add-circle"} label={plusOn ? "收起" : "傳照片、影片、檔案"} size={30} color={plusOn ? colors.hint : c.accent} onPress={onPlus} />}
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-end", borderRadius: 22, backgroundColor: colors.field, marginVertical: 2 }}>
          <GrowInput
            ref={box}
            aria-label="輸入訊息"
            placeholder={voice.on ? "正在聽…" : (ask?.hint ?? "輸入訊息")}
            placeholderTextColor={colors.hint}
            value={text}
            onChangeText={change}
            maxLength={max}
            editable={!ask?.off}
            enterKeyHint={desk ? "send" : "enter"}
            onKeyPress={(e: TextInputKeyPressEvent) => {
              // 電腦按 Enter 就送出、Shift＋Enter 換行；正在選注音的字時不算。
              const k = e.nativeEvent as unknown as KeyboardEvent;
              if (!desk || k.key !== "Enter" || k.shiftKey || k.isComposing || k.keyCode === 229) return;
              e.preventDefault();
              send();
            }}
            size={17}
            rows={ask?.rows}
            color={colors.text}
          />
          <IconButton
            icon={voice.on ? "stop-circle" : "mic-outline"}
            label={voice.on ? "說完了" : "用說的"}
            color={voice.on ? chatMark.bad : colors.hint}
            disabled={ask?.off}
            onPress={() => {
              before.current = text ? `${text.trimEnd()} ` : "";
              voice.toggle();
            }}
          />
        </View>
        <Press
          label="送出"
          disabled={!can}
          onPress={send}
          // 按送出時輸入框不可以失去焦點，不然手機鍵盤會收起來又彈出來。
          {...({ onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } as object)}
          style={{ width: sz(46), height: sz(46), marginLeft: sp(2), borderRadius: sz(23), alignItems: "center", justifyContent: "center", backgroundColor: can ? chatMark.send : colors.field }}
        >
          <Icon name="send" size={22} color={can ? c.textOnAccent : colors.hint} />
        </Press>
      </View>
    </View>
  );
}
