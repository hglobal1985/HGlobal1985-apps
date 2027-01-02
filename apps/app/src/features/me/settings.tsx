/** 我的 → 設定。上面三塊按了馬上生效、存在這支手機；下面是去別頁的入口（settings-menu.ts）。 */
import { useState } from "react";
import { View } from "react-native";

import { canBuzz } from "@kit/feel";
import { useSession, signOut } from "@kit/session";
import { setPrefs, usePrefs } from "@kit/store";
import { festNow, likeFest } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { PLAIN_MAX, SIMPLE_START, SIZE_MAX, SIZE_MIN, SIZE_STEP } from "@kit/theme/fit.ts";
import { AutoFold, Button, Card, flashFail, flashText, FormBlock, ListRow, LoginPrompt, Press, Screen, SegmentTabs, Stepper, SwitchRow, Text } from "@kit/ui";
import { useMusicOn } from "@kit/ui/sound-key.tsx";
import { isTry, skinName } from "@shared/festival.ts";
import { hasRole } from "@shared/member.ts";
import { isAutoCode } from "@shared/pass.ts";
import { InstallCard } from "@/shell/install/card.tsx";
import { SETTING_LINKS } from "./settings-menu.ts";

export default function SettingsPage() {
  const { sp } = useTheme();
  const { state, viewer } = useSession();
  const p = usePrefs();
  const [out, setOut] = useState(false);
  const hasMusic = useMusicOn();
  const leave = async () => {
    setOut(true);
    try {
      await signOut();
      flashText("已經登出這台裝置");
    } catch (e) {
      flashFail(e);
    }
    setOut(false);
  };
  return (
    <Screen title="設定" up="/me">
      <AutoFold>
        <InstallCard />
        {state === "guest" ? (
          <Card>
            <LoginPrompt compact title="登入以後更好用" body="看到哪裡、按過的讚、加的清單，換手機都還在。" />
          </Card>
        ) : null}
        <FormBlock title="字和畫面">
          <Stepper label="字的大小" value={Math.round(p.size * 100)} unit="%" min={SIZE_MIN * 100} max={(p.simple ? SIZE_MAX : PLAIN_MAX) * 100} step={SIZE_STEP * 100} onChange={(v) => setPrefs({ size: v / 100 })} hint={p.simple ? undefined : "想要更大，請打開下面的「簡單畫面」。"} />
          <View>
            <SwitchRow label="簡單畫面" sub="字更大、首頁多一顆大麥克風，不常用的先收起來" value={p.simple} onChange={(simple) => setPrefs({ simple, size: simple ? Math.max(p.size, SIMPLE_START) : 1 })} />
            <SwitchRow label="跟著手機的字體" sub="手機把字調大，這裡也會一起變大" value={p.follow} onChange={(follow) => setPrefs({ follow })} />
            <SwitchRow label="文字加粗" sub="看不清楚時，每一個字都變粗" value={p.bold} onChange={(bold) => setPrefs({ bold })} />
          </View>
          <View style={{ gap: sp(6) }}>
            <Text variant="callout" bold>
              亮度
            </Text>
            <SegmentTabs
              options={[
                { key: "auto", label: "跟著手機" },
                { key: "light", label: "淺色" },
                { key: "dark", label: "深色" },
              ]}
              value={p.mode}
              onChange={(mode) => setPrefs({ mode })}
            />
          </View>
          <SkinPick />
        </FormBlock>
        <FormBlock title="聲音和震動">
          <View>
            {hasMusic ? <SwitchRow icon="musical-notes-outline" label="背景音樂" sub="播影片時會自己停，播完再輕輕接回來" value={p.music} onChange={(music) => setPrefs({ music })} /> : null}
            <SwitchRow icon="volume-medium-outline" label="按鈕的聲音" value={p.sound} onChange={(sound) => setPrefs({ sound })} />
            <SwitchRow icon="phone-portrait-outline" label="震動" value={p.buzz} onChange={(buzz) => setPrefs({ buzz })} why={canBuzz() ? undefined : "這台裝置的瀏覽器不能震動"} />
          </View>
        </FormBlock>
        {SETTING_LINKS.map((g) => {
          const items = g.items.filter((x) => (!x.member || viewer) && (!x.helper || viewer?.helper || hasRole(viewer, "reviewer")));
          return items.length ? (
            <FormBlock key={g.title} title={g.title}>
              <View>
                {items.map((x, i) => (
                  <ListRow key={x.href} title={x.title} subtitle={x.sub} icon={x.icon} href={x.href} line={i < items.length - 1} />
                ))}
              </View>
            </FormBlock>
          ) : null;
        })}
        {viewer ? <Button label="登出這台裝置" icon="log-out-outline" variant="secondary" fullWidth loading={out} onPress={() => void leave()} /> : null}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: sp(18) }}>
          {[
            ["隱私權政策", "/privacy"],
            ["客服與說明", "/support"],
          ].map(([label, href]) => (
            <Press key={href} href={href} style={{ paddingVertical: sp(10) }}>
              <Text variant="callout" tone="muted">
                {label}
              </Text>
            </Press>
          ))}
        </View>
        {viewer?.code && !isAutoCode(viewer.code) ? (
          <Text variant="caption" tone="muted" center selectable>
            會員編號 {viewer.code}
          </Text>
        ) : null}
      </AutoFold>
    </Screen>
  );
}
/** 佈景：節日的那幾天會自動換上，想換回平常的在這裡按。沒有過節時只有一款，放著給人知道有這個地方。 */
function SkinPick() {
  const { sp } = useTheme();
  const { away } = usePrefs();
  const run = festNow.use();
  const on = !!run && !away.includes(run.key);
  return (
    <View style={{ gap: sp(6) }}>
      <Text variant="callout" bold>
        佈景
      </Text>
      {run && !isTry(run) ? (
        <SegmentTabs
          options={[
            { key: "fest", label: skinName(run.skin), icon: "gift" },
            { key: "own", label: skinName("classic"), icon: "leaf-outline" },
          ]}
          value={on ? "fest" : "own"}
          onChange={(x) => likeFest(run, x === "fest")}
        />
      ) : null}
      <Text variant="caption" tone="muted">
        {run && isTry(run) ? `正在試用「${skinName(run.skin)}」，按最上面的「結束試用」就換回來。` : run ? `${run.title}期間自動換上，過完會自己換回來。` : `現在是「${skinName("classic")}」，過節的時候會自動換新的。`}
      </Text>
    </View>
  );
}
