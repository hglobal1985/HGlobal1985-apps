/** 一位會員最上面：照片、名字、現在的身分，和最常按的兩顆：看他的個人頁、用他的身分看。 */
import { View } from "react-native";
import { setViewAs, useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, Icon, NoNameTag, personHref, Pill, Press, Text } from "@kit/ui";
import type { PersonOne } from "@shared/id-api.ts";
import { FOUNDER_LABEL, isSuper, KIND_LABEL, ROLE_LABEL } from "@shared/member.ts";
import { Two } from "../two.tsx";

export function Head({ d, onAvatar }: { d: PersonOne; onAvatar?: () => void }) {
  const { c, sz, sp } = useTheme();
  const viewer = useViewer();
  const { profile: p } = d;
  const say = [KIND_LABEL[p.kind], p.fields.education_center?.text, p.fields.rank?.text].filter(Boolean).join("・");
  const face = <Avatar name={p.name} src={p.avatar} size={84} />;
  return (
    <Card gap={14}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        {onAvatar ? (
          <Press label="換他的大頭照" onPress={onAvatar}>
            {face}
            <View style={{ position: "absolute", right: -2, bottom: -2, width: sz(30), height: sz(30), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accent, borderWidth: 2, borderColor: c.surface }}>
              <Icon name="camera-outline" size={16} color={c.textOnAccent} />
            </View>
          </Press>
        ) : (
          face
        )}
        <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
          <Text variant="title" selectable>
            {p.name}
          </Text>
          {p.noName ? <NoNameTag /> : null}
          <Text tone="muted">{say}</Text>
          {p.code && p.codeShown ? (
            <Text variant="callout" tone="muted" selectable>
              {p.code}
            </Text>
          ) : null}
          {d.nick && d.nick !== p.name ? (
            <Text variant="callout" tone="muted">
              登入帳號上的名字：{d.nick}
            </Text>
          ) : null}
        </View>
      </View>
      {p.roles.length || p.founder ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
          {p.founder ? <Pill tone="gold" label={FOUNDER_LABEL} /> : null}
          {p.roles.map((r) => (
            <Pill key={`${r.role}${r.unit}`} tone="accent" label={[ROLE_LABEL[r.role], r.unitName].filter(Boolean).join("・")} />
          ))}
        </View>
      ) : null}
      {p.registered ? (
        <Two>
          <Button fullWidth size="small" variant="secondary" icon="person-outline" label="他的個人頁" href={personHref(p)} />
          {viewer && isSuper(viewer) && p.state === "ok" ? <Button fullWidth size="small" variant="secondary" icon="eye-outline" label="用他的身分看" onPress={() => setViewAs(`member:${p.id}`)} /> : null}
        </Two>
      ) : (
        <Text variant="callout" tone="muted">
          他還沒註冊，資料在人名簿裡。註冊以後會自動和會員合成一個。
        </Text>
      )}
    </Card>
  );
}
