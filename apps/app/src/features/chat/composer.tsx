/** 聊天室最下面的輸入列：＋、輸入框（最高長到六行）、用說的、送出。打到一半的字會記著，下次進來還在。 */
import { useEffect, useRef, useState, type Ref } from "react";
import { TextInput, View, type TextInputKeyPressEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout, useTheme } from "@kit/theme";
import { chatMark } from "@kit/theme/tokens.ts";
import { useVisible } from "@kit/theme/visible";
import { Icon, IconButton, Press, Text } from "@kit/ui";
import { useVoice } from "@kit/voice";
import { CHAT_TEXT_MAX, type ChatReply } from "@shared/chat.ts";
import { keepSoon, readKept } from "./keep.ts";
import type { ChatColors } from "./look.ts";

export type ComposerHandle = { focus: () => void };
export function Composer({ ref, room, colors, reply, onDropReply, onSend, onPlus, plusOn }: { ref?: Ref<ComposerHandle>; room: string; colors: ChatColors; reply: ChatReply | null; onDropReply: () => void; onSend: (text: string) => void; onPlus: () => void; plusOn: boolean }) {
  const { fs, sz, sp, c } = useTheme();
  const { desk, gutter } = useLayout();
  const safe = useSafeAreaInsets();
  const { bottom } = useVisible();
  const [text, setText] = useState(() => readKept<string>(`draft:${room}`) ?? "");
  const before = useRef("");
  const box = useRef<React.ComponentRef<typeof TextInput>>(null);
  const change = (t: string) => {
    setText(t);
    keepSoon(`draft:${room}`, () => t.trim() || null);
  };
  const voice = useVoice({ onText: (t) => change((before.current + t).slice(0, CHAT_TEXT_MAX)) });
  useEffect(() => {
    const api: ComposerHandle = { focus: () => box.current?.focus() };
    if (typeof ref === "function") ref(api);
    else if (ref) ref.current = api;
  }, [ref]);
  const can = text.trim().length > 0;
  const send = () => {
    if (!can) return;
    voice.cancel();
    onSend(text.trimEnd());
    change("");
  };
  const size = fs(17);
  const line = Math.round(size * 1.35);
  return (
    <View style={{ backgroundColor: colors.bar, paddingHorizontal: Math.max(6, gutter - 10), paddingTop: 6, paddingBottom: 6 + (bottom ? 0 : safe.bottom), marginBottom: bottom }}>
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
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
        <IconButton icon={plusOn ? "close-circle" : "add-circle"} label={plusOn ? "收起" : "傳照片、影片、檔案"} size={30} color={plusOn ? colors.hint : c.accent} onPress={onPlus} />
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-end", borderRadius: 22, backgroundColor: colors.field, marginVertical: 2 }}>
          <TextInput
            ref={box}
            aria-label="輸入訊息"
            placeholder={voice.on ? "正在聽…" : "輸入訊息"}
            placeholderTextColor={colors.hint}
            value={text}
            onChangeText={change}
            multiline
            maxLength={CHAT_TEXT_MAX}
            enterKeyHint={desk ? "send" : "enter"}
            onKeyPress={(e: TextInputKeyPressEvent) => {
              // 電腦按 Enter 就送出、Shift＋Enter 換行；正在選注音的字時不算。
              const k = e.nativeEvent as unknown as KeyboardEvent;
              if (!desk || k.key !== "Enter" || k.shiftKey || k.isComposing || k.keyCode === 229) return;
              e.preventDefault();
              send();
            }}
            style={[{ flex: 1, minWidth: 0, minHeight: sz(44), maxHeight: line * 6 + 20, paddingHorizontal: 14, paddingVertical: Math.max(6, (sz(44) - line) / 2), color: colors.text, fontSize: size, lineHeight: line }, { fieldSizing: "content", outlineStyle: "none", resize: "none", overflowY: "auto" } as object]}
          />
          <IconButton
            icon={voice.on ? "stop-circle" : "mic-outline"}
            label={voice.on ? "說完了" : "用說的"}
            color={voice.on ? chatMark.bad : colors.hint}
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
