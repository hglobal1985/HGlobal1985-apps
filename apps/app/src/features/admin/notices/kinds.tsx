/** 每一種通知：手機怎麼響、要不要寄信。一種一列，按了改。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, FormBlock, Icon, Pill, Press, SheetRow, Text } from "@kit/ui";
import { NOTICE_GROUP_LABEL, type NoticeGroup, type NoticeMail, type NoticePush } from "@shared/notice-types/index.ts";
import type { NoticeRuleRow, NoticeRules } from "@shared/talk.ts";
import { hourSay } from "../schedule-remind/say.ts";
import { Cols } from "../setting/cols.tsx";
import { MAIL_LOOK, PUSH_LOOK, ruleOf, withRule } from "./say.ts";

const LEFT: NoticeGroup[] = ["todo", "course", "me", "comment"];
type Part = { v: NoticeRules; set: (x: Partial<NoticeRules>) => void };
export function Kinds({ rows, v, set }: Part & { rows: NoticeRuleRow[] }) {
  const [open, setOpen] = useState<NoticeRuleRow | null>(null);
  const groups = (Object.keys(NOTICE_GROUP_LABEL) as NoticeGroup[]).filter((g) => rows.some((r) => r.group === g));
  const block = (g: NoticeGroup) => {
    const mine = rows.filter((r) => r.group === g);
    return (
      <FormBlock key={g} title={NOTICE_GROUP_LABEL[g]}>
        <View>
          {mine.map((r, i) => (
            <Row key={r.type} r={r} v={v} line={i < mine.length - 1} onPress={() => setOpen(r)} />
          ))}
        </View>
      </FormBlock>
    );
  };
  return (
    <>
      <Cols left={groups.filter((g) => LEFT.includes(g)).map(block)} right={groups.filter((g) => !LEFT.includes(g)).map(block)} />
      {open ? <RuleSheet r={open} v={v} set={set} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
function Row({ r, v, line, onPress }: { r: NoticeRuleRow; v: NoticeRules; line: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  const now = ruleOf(v, r.type);
  const push = PUSH_LOOK[now.push];
  const mail = MAIL_LOOK[now.mail].short;
  return (
    <Press squeeze="row" label={`${r.label}，${push.label}${mail ? `，${mail}` : ""}`} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(64), paddingVertical: sp(9), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(6) }}>
          <Text bold style={{ marginRight: "auto" }}>
            {r.label}
          </Text>
          <Pill tone={push.tone} icon={now.push === "ring" ? "notifications" : now.push === "none" ? "notifications-off-outline" : "notifications-outline"} label={push.label} />
          {mail ? <Pill tone="gold" icon="mail-outline" label={mail} /> : null}
        </View>
        <Text variant="caption" tone="muted">
          {r.desc}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
function RuleSheet({ r, v, set, onClose }: Part & { r: NoticeRuleRow; onClose: () => void }) {
  const now = ruleOf(v, r.type);
  const pick = (x: { push?: NoticePush; mail?: NoticeMail }) => set(withRule(v, r.type, x));
  const quiet = v.quietFrom === v.quietTo;
  const PUSH: { key: NoticePush; sub: string }[] = [
    { key: "ring", sub: quiet ? "什麼時候都會響" : `${hourSay(v.nightFrom)}到${hourSay(v.quietTo)}不響，其他時間馬上響` },
    { key: "quiet", sub: quiet ? "什麼時候都會響" : `${hourSay(v.quietFrom)}以後收到的，隔天${hourSay(v.quietTo)}一次補送` },
    { key: "none", sub: "只在聊天的 AI助理那裡看得到" },
  ];
  const MAIL: { key: NoticeMail; sub: string }[] = [
    { key: "off", sub: "只有手機和 App 看得到" },
    { key: "now", sub: "很重要的才用：十分鐘內在 App 看過就不寄，一小時最多一封" },
    { key: "daily", sub: `每天${hourSay(v.digestHour)}半，還沒看的合成一封` },
  ];
  return (
    <BottomSheet title={r.label} subtitle={r.desc} closeLabel="好" onClose={onClose}>
      <FormBlock title="手機">
        <View role="group" aria-label="手機">
          {PUSH.map((x) => (
            <SheetRow key={x.key} title={PUSH_LOOK[x.key].label} subtitle={x.sub} selected={now.push === x.key} disabled={now.fixed && x.key !== "none"} why={now.fixed && x.key !== "none" ? "這一種固定不響" : undefined} onPress={() => pick({ push: x.key })} />
          ))}
        </View>
      </FormBlock>
      <FormBlock title="Email" hint="會員在自己的設定關掉「重要通知」的，一律不寄。">
        <View role="group" aria-label="Email">
          {MAIL.map((x) => (
            <SheetRow key={x.key} title={MAIL_LOOK[x.key].label} subtitle={x.sub} selected={now.mail === x.key} onPress={() => pick({ mail: x.key })} />
          ))}
        </View>
      </FormBlock>
    </BottomSheet>
  );
}
