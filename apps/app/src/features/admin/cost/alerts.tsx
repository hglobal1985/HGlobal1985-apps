/** 要馬上知道的事：自動暫停了、查不到用量。平常什麼都沒有。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, flashText, Icon, Text } from "@kit/ui";
import type { CostPage, CostPause } from "@shared/cost.ts";
import { agoText } from "@shared/time.ts";
import { COST } from "./part.ts";

const WHY: Record<Exclude<CostPage["problem"], "">, [string, string]> = {
  key: ["用量金鑰不能用了", "Cloudflare 不接受現在這把金鑰。換一把之前，用量太快不會通知你，也不會自動暫停。到最下面「設定」換一把。"],
  blind: ["暫時查不到用量", "Cloudflare 一直沒有回答，每 5 分鐘會自己再試。下面是最後一次查到的。"],
  none: ["還沒有給用量金鑰", "給一把「只能讀用量」的金鑰，這裡才看得到花多少，也才能自動暫停。到最下面「設定」貼上。"],
  off: ["連不到用量保全", "負責看用量的小程式沒有回答，等一下再看。網站照常使用。"],
};
export function Alerts({ p }: { p: CostPage }) {
  if (!p.problem && !p.paused.length) return null;
  return (
    <>
      {p.paused.map((x) => (
        <Paused key={x.app} x={x} />
      ))}
      {p.problem ? <Strip title={WHY[p.problem][0]} body={WHY[p.problem][1]} /> : null}
    </>
  );
}
function Strip({ title, body, bad, children }: { title: string; body: string; bad?: boolean; children?: ReactNode }) {
  const { c, sp } = useTheme();
  return (
    <View role={bad ? "alert" : undefined} style={{ backgroundColor: bad ? c.dangerSoft : c.warningSoft, borderRadius: 20, padding: sp(16), gap: sp(10) }}>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <Icon name="ph-warning-fill" size={24} color={bad ? c.danger : c.warning} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text bold>{title}</Text>
          <Text variant="callout">{body}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}
function Paused({ x }: { x: CostPause }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `${COST}/resume`, { app: x.app });
      await refresh(COST, "/admin/today", "/admin/health");
      flashText("已經恢復");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <Strip bad title={`「${x.name}」的背景工作自動暫停了`} body={`${agoText(x.at)}暫停的，原因：${x.reason}。會員登入、看課、報名都不受影響。按「恢復」就是同意繼續用，之後的用量從現在重新算。`}>
      <Button fullWidth icon="play" loading={busy} label="恢復" onPress={() => void go()} />
    </Strip>
  );
}
