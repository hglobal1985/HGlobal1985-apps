/** 獎銜一級一列；沒有另外填的跟低一級的一樣，字會淡一點。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Stepper, Text } from "@kit/ui";
import type { AiUse, AiUseRule, AiUseRules, AiUsesView } from "@shared/ai.ts";
import { say, SHORT } from "./part.ts";
import { isOwn, numAt, setAt } from "./rules.ts";

type Col = AiUsesView["uses"][number];
export function Table({ uses, ranks, rules, set }: { uses: Col[]; ranks: AiUsesView["ranks"]; rules: AiUseRules; set: (key: AiUse, next: AiUseRule) => void }) {
  const { sp, sz } = useTheme();
  const COL = sz(170);
  const one = uses.length === 1;
  const cell = (u: Col, name: string, n: number, put: (n: number) => void, soft = false) => <Stepper key={u.key} name={`${name}，${SHORT[u.key]}`} value={n} max={1000} step={u.unit === "分鐘" ? 5 : 1} say={say(u.unit)} soft={soft} onChange={put} />;
  return (
    <Card gap={0}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(12), paddingBottom: sp(8) }}>
        {one ? null : <View style={{ flex: 1, minWidth: 0 }} />}
        {uses.map((u) => (
          <View key={u.key} style={one ? { flex: 1, gap: 2 } : { width: COL, gap: 2 }}>
            <Text variant="headline">{one ? u.label : SHORT[u.key]}</Text>
            <Text variant="caption" tone="muted">
              {u.desc}
            </Text>
            <Text variant="caption" bold tone={u.today ? "accent" : "muted"}>
              {u.today ? `今天用了 ${u.today} ${u.unit}・${u.people} 個人` : "今天還沒有人用"}
            </Text>
          </View>
        ))}
      </View>
      <Head>事業經營者：改了一級，下面更高的獎銜會跟著一樣（淡色的就是跟著的）</Head>
      {ranks.map((r, i) => (
        <Row key={r.code} name={r.name === "無" ? "還沒有獎銜" : r.name} line={i > 0}>
          {uses.map((u) => cell(u, r.name, numAt(rules[u.key], ranks, i), (n) => set(u.key, setAt(rules[u.key], ranks, i, n)), !isOwn(rules[u.key], ranks, i)))}
        </Row>
      ))}
      {uses.some((u) => u.years) ? (
        <Row name="年資每多一年，再多給" line>
          {uses.map((u) => (u.years ? <Stepper key={u.key} name="年資每多一年，再多給" value={rules[u.key].perYear} max={1000} say={(n) => (n ? `${n} ${u.unit}` : "不加")} onChange={(perYear) => set(u.key, { ...rules[u.key], perYear })} /> : <View key={u.key} style={{ width: COL }} />))}
        </Row>
      ) : null}
      <Head>其他人</Head>
      <Row name="消費者、非安麗">{uses.map((u) => cell(u, "消費者、非安麗", rules[u.key].others, (others) => set(u.key, { ...rules[u.key], others })))}</Row>
      <Row name="還沒登入的訪客" line>
        {uses.map((u) => cell(u, "還沒登入的訪客", rules[u.key].guest, (guest) => set(u.key, { ...rules[u.key], guest })))}
      </Row>
    </Card>
  );
}
function Head({ children }: { children: string }) {
  const { c, sp } = useTheme();
  return (
    <Text variant="caption" bold tone="muted" style={{ backgroundColor: c.surfaceMuted, borderRadius: 10, paddingHorizontal: sp(10), paddingVertical: sp(6), marginTop: sp(8) }}>
      {children}
    </Text>
  );
}
function Row({ name, line, children }: { name: string; line?: boolean; children: ReactNode }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(4), borderTopWidth: line ? 1 : 0, borderColor: c.border }}>
      <Text bold style={{ flex: 1, minWidth: 0 }}>
        {name}
      </Text>
      {children}
    </View>
  );
}
