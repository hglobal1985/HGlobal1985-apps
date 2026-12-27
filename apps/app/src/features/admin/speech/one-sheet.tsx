/** 一支影片的逐字稿：開始、先做、停下來、重做、付費馬上轉、從手機給聲音；看內容、看改了哪些、請 Claude 再校。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmAsk, confirmDanger, copyText, flashText, lazyPart, List, ProgressBar, SegmentTabs, SheetRow, SkeletonRows, SwitchRow, Text, useSheetDismiss } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import { MUX_KEY_NOTE, type SpeechDetail, speechBusy, speechParagraphs, type SpeechRow, speechText } from "@shared/speech.ts";
import { clock } from "@shared/time.ts";
import { atSec } from "../fixes/part.ts";
import { Giving, useGive } from "./give.tsx";
import { again, BASE, PAY, start, stateText, stop, type What } from "./part.ts";

const Changes = lazyPart(() => import("./changes"));
export default function OneSheet({ row, noPay, onPay, onClose }: { row: SpeechRow; /** 現在不能付費的原因。 */ noPay?: string; onPay: (w: What) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const at = `${BASE}/one?src=${encodeURIComponent(row.src)}`;
  const { data: d, loading } = useApi<SpeechDetail>(row.state === "none" ? null : at, { fresh: 0, poll: speechBusy(row.state) ? 15 : undefined });
  const [tab, setTab] = useState<"do" | "text" | "edit">("do");
  const r = d?.row ?? row;
  const some = !!d?.lines.length;
  return (
    <BottomSheet title={r.title} subtitle={r.where} tall={some} onClose={onClose}>
      <View style={{ gap: sp(5) }}>
        <Text variant="callout" bold>
          {[stateText(r), r.total ? (r.ready < r.total ? `轉好 ${r.ready}／${r.total} 分鐘` : `${r.total} 分鐘`) : ""].filter(Boolean).join("・")}
        </Text>
        {r.total && r.ready < r.total && r.state !== "none" ? <ProgressBar value={r.ready / r.total} label="轉好幾成" /> : null}
        {r.note && r.state !== "done" ? (
          <Text variant="callout" tone="muted">
            {r.note}
          </Text>
        ) : null}
        {r.note === MUX_KEY_NOTE ? <MuxHelp /> : null}
      </View>
      {some ? (
        <SegmentTabs
          options={[
            { key: "do", label: "要做什麼" },
            { key: "text", label: "內容" },
            { key: "edit", label: d.changes.length ? `改了哪些 ${d.changes.length}` : "改了哪些" },
          ]}
          value={tab}
          onChange={setTab}
        />
      ) : null}
      {loading && row.state !== "none" ? <SkeletonRows count={2} /> : tab === "do" || !some ? <Acts r={r} d={d} noPay={noPay} onPay={onPay} /> : tab === "text" ? <Content d={d} at={at} /> : <Changes d={d} />}
    </BottomSheet>
  );
}

/** Mux 的金鑰只能讀：換一把新的，每一步去哪裡、按什麼。 */
const MUX_STEPS = [
  "打開 dashboard.mux.com/settings/access-tokens，用 Mux 的管理員帳號登入（就是「Settings」設定裡的「Access Tokens」金鑰那一頁）。舊的那一把改不了權限，要產生新的。",
  "按「Generate new token」（產生新的）。「Environment」（環境）選 Production；「Permissions」（權限）找到 Mux Video，把「Read」（讀）和「Write」（寫）兩個都勾起來。",
  "按「Generate token」，會出現兩串字：Token ID 和 Token Secret。後面那一串只出現這一次，先不要關掉那一頁。",
  "另外打開 dash.cloudflare.com，點「Workers & Pages」，再點「learn」，再點「Settings」裡的「Variables and Secrets」（變數和機密）。",
  "找到 MUX_TOKEN_ID，換成新的 Token ID；找到 MUX_TOKEN_SECRET，換成新的 Token Secret；按「Deploy」（生效）。這兩串字不要貼到對話裡。",
  "回到這一頁，按下面的「開始轉」就會繼續。",
] as const;
function MuxHelp() {
  const { c, sp } = useTheme();
  return (
    <View style={{ gap: sp(8), backgroundColor: c.warningSoft, borderRadius: 12, padding: sp(12) }}>
      <Text bold>怎麼修好：Mux 的金鑰只能「讀」，要換一把可以「寫」的</Text>
      {MUX_STEPS.map((t, i) => (
        <View key={t} style={{ flexDirection: "row", gap: sp(8) }}>
          <Text variant="callout" bold>{`${i + 1}.`}</Text>
          <Text variant="callout" style={{ flex: 1 }}>
            {t}
          </Text>
        </View>
      ))}
    </View>
  );
}
function Acts({ r, d, noPay, onPay }: { r: SpeechRow; d: SpeechDetail | undefined; noPay?: string; onPay: (w: What) => void }) {
  const close = useSheetDismiss();
  const give = useGive(r.src, close);
  const what: What = { src: [r.src] };
  const [busy, done] = [speechBusy(r.state), r.state === "done"];
  const does = (run: () => unknown) => () => (void run(), close());
  const redo = async () => {
    const mine = d?.changes.filter((x) => x.by === "person").length ?? 0;
    // 有人親手改過的才問：那些字救不回來。
    if (!mine || (await confirmAsk("從頭再轉一次？", `有 ${mine} 句是人改過的，重做以後會不見。`, "從頭再轉"))) {
      void start(what, { again: true });
      close();
    }
  };
  const drop = async () => {
    if (!(await confirmDanger("刪除這份逐字稿？", "全部的字、改過的錯字都會永久刪除，搜尋也找不到了。影片和聲音不受影響。", "永久刪除"))) return;
    try {
      await api("DELETE", `${BASE}/one?src=${encodeURIComponent(r.src)}`);
      flashText("刪掉了");
      close();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    void again();
  };
  if (give.sent !== null) return <Giving sent={give.sent} />;
  return (
    <View>
      {!busy && !done ? <SheetRow icon="play" title={r.ready ? "接著轉" : "開始轉"} subtitle="照順序排隊，用免費額度" onPress={does(() => start(what))} /> : null}
      {!done ? <SheetRow icon="ph-arrow-up-bold" title="優先轉" subtitle="排到最前面" why={busy && r.first ? "已經在最前面了" : undefined} onPress={does(() => start(what, { first: true }))} /> : null}
      {busy ? <SheetRow icon="pause" title="先停下來" subtitle="轉好的部分會留著" onPress={does(() => stop(what))} /> : null}
      {!done ? <SheetRow icon="cash-outline" title={PAY.title} subtitle={PAY.sub} why={noPay} onPress={() => close(() => onPay(what))} /> : null}
      {!done && r.src.startsWith("yt:") ? give.row : null}
      {r.path ? <SheetRow icon="open-outline" title="打開這一筆" href={r.path} chevron /> : null}
      {done ? <SheetRow icon="refresh-outline" title="從頭再轉一次" subtitle="現在的字會換成新轉出來的" onPress={() => void redo()} /> : null}
      {r.state !== "none" ? <SheetRow icon="trash-outline" title="刪除逐字稿" danger onPress={() => void drop()} /> : null}
    </View>
  );
}

function Content({ d, at }: { d: SpeechDetail; at: string }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const paras = speechParagraphs(d.lines);
  const view = async (raw: boolean) => {
    try {
      put(at, await api<SpeechDetail>("PUT", at.replace("/one?", "/one/view?"), { raw }));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const polish = async () => {
    setBusy(true);
    try {
      flashText((await api<{ note: string }>("POST", at.replace("/one?", "/one/polish?"))).note);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <>
      <SwitchRow label="給大家看原始聽稿" sub={d.raw ? "現在看到的是 AI 剛聽寫出來的，沒有校過" : "平常看的是校過、改過的"} value={d.raw} onChange={(raw) => void view(raw)} />
      <View style={{ gap: sp(6) }}>
        <Text variant="callout" tone="muted">{`Claude 校過 ${d.polish.done}／${d.polish.total} 分鐘${d.polish.usd ? `，花了 ${moneyText(d.polish.usd)}` : ""}`}</Text>
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="sparkles" label="請 Claude 再校" loading={busy} onPress={() => void polish()} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="copy-outline" label="複製全部" onPress={() => void copyText(paras.map(speechText).join("\n\n"), "已複製逐字稿")} />
          </View>
        </View>
      </View>
      <List
        items={paras}
        keyOf={(p) => p[0]![0]}
        rowHeight={130}
        gap={14}
        render={(p) => (
          <Text>
            <Text variant="callout" bold tone="accent">{`${clock(p[0]![0])}　`}</Text>
            {speechText(p)}
          </Text>
        )}
      />
      {d.row.path ? <Button fullWidth variant="ghost" label="到那一頁改錯字" href={atSec(d.row.path, 0)} /> : null}
    </>
  );
}
