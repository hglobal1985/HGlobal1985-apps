/** 最上面：用 Claude 還是 Cloudflare。按了整站的 AI 馬上換過去。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, Icon, type IconName, Press, Text } from "@kit/ui";
import { agoText } from "@shared/time.ts";
import { AI_AT, type Part } from "./part.ts";

type Tried = { ok: boolean; text: string; ms: number; by: string };
export function Mode({ v, change, busy }: Part) {
  // 沒有金鑰時，實際上是 Cloudflare 在做。
  const now = v.mode === "claude" && v.claudeReady ? "claude" : "cloudflare";
  const [tried, setTried] = useState<Tried | "busy" | null>(null);
  const tryIt = async () => {
    setTried("busy");
    try {
      setTried(await api<Tried>("POST", `${AI_AT}/test`));
    } catch (e) {
      setTried({ ok: false, text: errorText(e), ms: 0, by: "" });
    }
  };
  return (
    <Card gap={12}>
      {v.offAt ? <Off v={v} /> : null}
      <View role="radiogroup" aria-label="AI 用哪一家" style={{ gap: 10 }}>
        <Pick on={now === "claude"} icon="ph-sparkle-fill" title="Claude" body="看圖、整理文字都最好。用的是 100 美元的免費額度，用完會自動換成 Cloudflare。" why={v.claudeReady ? undefined : "還沒有設定 Claude 的金鑰"} busy={busy} onPress={() => change({ mode: "claude" })} />
        <Pick on={now === "cloudflare"} icon="cloud-outline" title="Cloudflare" body="每天都有免費額度，到了下面設定的上限就停，明天自動繼續。" busy={busy} onPress={() => change({ mode: "cloudflare" })} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Button size="small" variant="secondary" icon="flash-outline" label="試試看通不通" loading={tried === "busy"} onPress={() => void tryIt()} />
        {tried && tried !== "busy" ? (
          <Text variant="callout" bold tone={tried.ok ? "success" : "danger"} aria-live="polite" style={{ flex: 1 }}>
            {tried.ok ? `可以用（${tried.by}，${(tried.ms / 1000).toFixed(1)} 秒）` : tried.text}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
function Off({ v }: Pick<Part, "v">) {
  const { c, sp } = useTheme();
  return (
    <View role="alert" style={{ flexDirection: "row", gap: sp(10), backgroundColor: c.warningSoft, borderRadius: 14, padding: sp(12) }}>
      <Icon name="alert-circle" size={22} color={c.warning} />
      <Text variant="callout" style={{ flex: 1 }}>
        {`${agoText(v.offAt)}自動從 Claude 換成 Cloudflare：${v.offWhy || "Claude 的額度用完了"}。${v.autoReturn ? "每天會自己試一次，恢復了就換回來。" : "恢復以後要自己按上面的 Claude 換回來。"}`}
      </Text>
    </View>
  );
}
function Pick({ on, icon, title, body, why, busy, onPress }: { on: boolean; icon: IconName; title: string; body: string; why?: string; busy: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press
      role="radio"
      aria-checked={on}
      squeeze="row"
      disabled={on || busy || !!why}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(12), borderRadius: 18, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, opacity: why ? 0.55 : 1 }}
    >
      <View style={{ width: sz(44), height: sz(44), borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.surfaceMuted }}>
        <Icon name={icon} size={24} color={on ? c.textOnAccent : c.textMuted} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="headline">
          {title}
          {on ? "（現在用這個）" : ""}
        </Text>
        <Text variant="caption" tone="muted">
          {why ?? body}
        </Text>
      </View>
      {on ? <Icon name="checkmark-circle" size={24} color={c.accent} /> : null}
    </Press>
  );
}
