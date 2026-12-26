/** 自動回覆：每一段文字什麼時候會傳、現在寫什麼，按了改。沒改過的用原本的。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, Fold, FormBlock, Icon, Pill, Press, Text } from "@kit/ui";
import { fillReply, LINE_REPLY_RULES, type LineAdmin, type LineReplies, type LineReplyKey, REPLY_MAX } from "@shared/line.ts";
import { Bubble } from "../setting/bubble.tsx";
import { Cols } from "../setting/cols.tsx";
import { lostMarks, REPLY_GROUPS, replyDef, SAMPLE, withReply, wrongMarks } from "./say.ts";

type Save = (x: { replies: Partial<LineReplies> }) => Promise<boolean>;
export default function Replies({ x, save }: { x: LineAdmin; save: Save }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState<LineReplyKey | null>(null);
  const block = (i: number) => {
    const g = REPLY_GROUPS[i]!;
    return (
      <FormBlock key={g.title} title={g.title}>
        <View>
          {g.keys.map((key, n) => (
            <Row key={key} k={key} own={x.replies} line={n < g.keys.length - 1} onPress={() => setOpen(key)} />
          ))}
        </View>
      </FormBlock>
    );
  };
  return (
    <>
      <Cols
        left={
          <>
            {block(0)}
            {block(2)}
          </>
        }
        right={
          <>
            {block(1)}
            <Fold title="機器人固定怎麼做" sub="這些不能改，寫給你對照">
              <View style={{ gap: sp(10) }}>
                {LINE_REPLY_RULES.map((r) => (
                  <View key={r.title} style={{ gap: 2 }}>
                    <Text bold>{r.title}</Text>
                    <Text variant="callout" tone="muted">
                      {r.text}
                    </Text>
                  </View>
                ))}
              </View>
            </Fold>
          </>
        }
      />
      {open ? <ReplySheet k={open} own={x.replies} days={x.undoDays} save={save} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
function Row({ k, own, line, onPress }: { k: LineReplyKey; own: Partial<LineReplies>; line: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  const d = replyDef(k);
  return (
    <Press squeeze="row" label={`修改「${d.title}」`} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(64), paddingVertical: sp(9), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(6) }}>
          <Text bold style={{ flexShrink: 1 }}>
            {d.title}
          </Text>
          {own[k] ? <Pill tone="accent" label="改過" /> : null}
        </View>
        <Text variant="callout" tone="muted" lines={2}>
          {fillReply(own[k] ?? d.def, SAMPLE).replace(/\s+/g, " ")}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
function ReplySheet({ k, own, days, save, onClose }: { k: LineReplyKey; own: Partial<LineReplies>; days: number; save: Save; onClose: () => void }) {
  const { sp } = useTheme();
  const d = replyDef(k);
  const was = own[k] ?? d.def;
  const [text, setText] = useState(was);
  const bad = wrongMarks(text, d);
  const lost = lostMarks(text, d);
  const why = !text.trim() ? "不可以是空白的" : lost.length ? `要留著 {${lost[0]}}，不然還沒綁定的人不知道去哪裡綁` : bad.length ? `{${bad[0]}} 不會換成別的字，請${d.vars.length ? "改成下面有的" : "拿掉"}` : undefined;
  return (
    <EditSheet title={d.title} subtitle={d.when} tall dirty={text.trim() !== was.trim()} why={why} onSave={() => save({ replies: withReply(own, k, text) })} onClose={onClose}>
      <Field label="回覆的文字" multiline rows={4} max={REPLY_MAX} value={text} onChange={setText} />
      {d.vars.length ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="callout" tone="muted">
            傳的時候會換成當下的內容。按了加在最後面：
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            {d.vars.map((v) => (
              <Button key={v} size="small" variant="secondary" label={`{${v}}`} onPress={() => setText(`${text}{${v}}`)} />
            ))}
          </View>
        </View>
      ) : null}
      <Bubble label="他在 LINE 收到的樣子" text={fillReply(text, { ...SAMPLE, 收回天數: days })} />
      {d.note ? (
        <Text variant="callout" tone="muted">
          {d.note}
        </Text>
      ) : null}
      {text !== d.def ? <Button fullWidth variant="ghost" icon="refresh" label="換回原本的文字" onPress={() => setText(d.def)} /> : null}
    </EditSheet>
  );
}
