/** 寫留言的框：送出鈕在左邊；打「@」跳出可以提到的人；訪客可以寫稱呼。寫到一半要離開會先問。 */
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { type TextInputInstance, View } from "react-native";
import { COMMENT_MAX, GUEST_NAME_MAX, type MarkHint } from "@shared/watch/comments.ts";
import { errorText, useApi, withQuery } from "@kit/data";
import { askUnsaved, type Unsaved, useUnsaved } from "@kit/layers";
import { useSession } from "@kit/session";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Avatar, Field, flashText, Icon, IconButton, Press, Spinner, Text } from "@kit/ui";
import { GrowInput } from "@kit/ui/grow-input.tsx";
import { LeaveGuard } from "./guard.ts";
import type { TalkAt } from "./use-talk.ts";

const NAME_KEY = "hglobal:learn:guest-name";
export type TalkInputProps = {
  /** 留在哪裡（找可以 @ 的人用）。 */
  at: TalkAt;
  /** 框裡先放好的字（回覆時「@對方 」、編輯時原本的內容）。 */
  first?: string;
  placeholder: string;
  autoFocus?: boolean;
  /** 開始打字的那一刻（記影片在第幾秒）。 */
  onStart?: () => void;
  onSend: (body: string, name: string) => Promise<unknown>;
  /** 給了就有「取消」。 */
  onCancel?: () => void;
  /** 上面放一排常用的表情，按一下放到游標那裡。 */
  faces?: boolean;
};
const FACES = ["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂"];
export function TalkInput({ at, first = "", placeholder, autoFocus, onStart, onSend, onCancel, faces }: TalkInputProps) {
  const { c, sz, sp } = useTheme();
  const { state } = useSession();
  const [text, setText] = useState(first);
  const [caret, setCaret] = useState(first.length);
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);
  const [name, setName] = useState(() => kv.get(NAME_KEY) ?? "");
  const box = useRef<TextInputInstance>(null);
  const body = text.trim();
  const dirty = !!body && body !== first.trim();

  const send = useCallback(async (): Promise<boolean> => {
    if (!body || busy) return false;
    if (body.length > COMMENT_MAX) return flashText(`最多 ${COMMENT_MAX} 個字，現在 ${body.length} 個`, "bad"), false;
    setBusy(true);
    try {
      kv.set(NAME_KEY, name.trim());
      await onSend(body, name.trim());
      setText("");
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    } finally {
      setBusy(false);
    }
  }, [body, busy, name, onSend]);
  const id = useId();
  const guard = useContext(LeaveGuard);
  const how: Unsaved = { save: send, discard: () => setText(first), saveLabel: "送出" };
  useEffect(() => guard?.(id, dirty && !busy ? () => askUnsaved(how) : null));
  useEffect(() => () => guard?.(id, null), [guard, id]);

  /** 游標前面正在打的「@某某」。 */
  const typing = /[@＠]([^\s@＠]{0,12})$/.exec(text.slice(0, caret))?.[1];
  const put = (n: string) => {
    const from = caret - (typing?.length ?? 0);
    const next = `${text.slice(0, from)}${n} ${text.slice(caret)}`;
    setText(next);
    setCaret(from + n.length + 1);
    box.current?.focus();
  };
  const face = (x: string) => {
    if (!text) onStart?.();
    setText(text.slice(0, caret) + x + text.slice(caret));
    setCaret(caret + x.length);
  };
  return (
    <View style={{ gap: sp(6) }}>
      {guard ? null : <AskLeave dirty={dirty && !busy} how={how} />}
      {faces ? (
        <View style={{ flexDirection: "row" }}>
          {FACES.map((x) => (
            <Press key={x} label={`放入 ${x}`} onPress={() => face(x)} style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Text fixed style={{ fontSize: 24, lineHeight: 30 }}>
                {x}
              </Text>
            </Press>
          ))}
        </View>
      ) : null}
      {typing !== undefined ? <Hints at={at} typing={typing} onPick={put} /> : null}
      {state === "guest" && (on || dirty) ? <Field value={name} onChange={setName} placeholder={`你的稱呼（可以不寫，最多 ${GUEST_NAME_MAX} 個字）`} max={GUEST_NAME_MAX} icon="person-circle" /> : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(6) }}>
        <Press label="送出留言" disabled={!body || busy} onPress={() => void send()} style={{ width: sz(48), height: sz(48), borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: body ? c.accent : c.surfaceMuted }}>
          {busy ? <Spinner color={c.textOnAccent} /> : <Icon name="send" size={22} color={body ? c.textOnAccent : c.textMuted} />}
        </Press>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", borderRadius: 14, borderWidth: on ? 2 : 1, margin: on ? 0 : 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface }}>
          <GrowInput
            ref={box}
            value={text}
            onChangeText={(v) => {
              if (!text) onStart?.();
              setText(v);
            }}
            onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
            onFocus={() => setOn(true)}
            onBlur={() => setOn(false)}
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-label={placeholder}
            minHeight={46}
            pad={sp(12)}
          />
        </View>
        {onCancel ? <IconButton icon="close" label="取消" color={c.textMuted} onPress={onCancel} /> : null}
      </View>
      {text.length > COMMENT_MAX * 0.8 ? (
        <Text variant="caption" tone={text.length > COMMENT_MAX ? "danger" : "muted"}>
          {text.length}/{COMMENT_MAX}
        </Text>
      ) : null}
    </View>
  );
}

/** 在一般的頁面上：離開這一頁之前先問。 */
function AskLeave({ dirty, how }: { dirty: boolean; how: Unsaved }) {
  useUnsaved(dirty, how);
  return null;
}
function Hints({ at, typing, onPick }: { at: TalkAt; typing: string; onPick: (name: string) => void }) {
  const { c, sz, sp } = useTheme();
  const { data } = useApi<{ items: MarkHint[] }>(withQuery("/comments/names", { kind: at.kind, id: at.id, lesson: at.lesson || undefined }), { fresh: 120 });
  const list = (data?.items ?? []).filter((x) => x.name.includes(typing)).slice(0, 8);
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
      {list.map((x) => (
        <Press key={x.name} label={`提到${x.name}`} onPress={() => onPick(x.name)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(44), paddingLeft: 5, paddingRight: sp(12), borderRadius: 99, backgroundColor: c.accentSoft }}>
          <Avatar name={x.name} src={x.avatar} size={32} />
          <Text variant="callout" bold tone="accent">
            {x.name}
          </Text>
        </Press>
      ))}
    </View>
  );
}
/** 開始打字那一刻記一次；送出或清空以後再打再記。 */
export function useStart<T>(when: (() => T | null) | undefined): { at: T | null; start: () => void; clear: () => void } {
  const [at, setAt] = useState<T | null>(null);
  const get = useRef(when);
  useEffect(() => {
    get.current = when;
  }, [when]);
  const start = useCallback(() => setAt(get.current?.() ?? null), []);
  const clear = useCallback(() => setAt(null), []);
  return { at, start, clear };
}
