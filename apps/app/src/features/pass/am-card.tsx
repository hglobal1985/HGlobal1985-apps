/** 通行證上的 Am-Card（杜杜龍 2026-12-28）：還沒上傳就在條碼那一格大大地提醒（每次進來都看得到），下面是操作教學和下載連結。訪客（無安麗會員）完全不會出現。 */
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, CropSheet, flashText, Img, ListRow, type Picked, pickFiles, Text, undoBar, type UndoInfo } from "@kit/ui";
import { AM_CARD_APP, type AmCard, amCardWhy, needsAmCard } from "@shared/am-card.ts";
import { cutQr, findQr, textIn } from "./read-qr";

export const AM_CARD = "/members/am-card";
type Saved = AmCard & { undo: UndoInfo };
const fresh = () => refresh(AM_CARD);

/** 給別人掃的那一張：有上傳就用自己的 Am-Card，沒有（或認不出來）才用系統的（一個人只有一張，杜杜龍 2026-12-28）。讀到以前是 undefined。 */
export function useMyCode(): { photo: string | null } | undefined {
  const me = useViewer();
  const amway = !!me && needsAmCard(me.kind);
  const card = useApi<AmCard>(amway ? AM_CARD : null);
  useBind(card.data);
  if (amway && !card.data && !card.error) return undefined;
  return { photo: card.data?.bound ? card.data.img : null };
}
/** 以前只存了圖、還認不出是誰的：手機把裡面的字讀出來補上，圖不動。讀不出來就算了，下次進來再試。 */
export function useBind(card: AmCard | undefined): void {
  const img = card && !card.bound && !card.shared ? card.img : null;
  useEffect(() => {
    if (!img) return;
    void textIn(img)
      .then((text) => (text ? api<AmCard>("PUT", `${AM_CARD}/text`, { text }) : null))
      .then((x) => (x?.bound ? fresh() : undefined))
      .catch(() => undefined);
  }, [img]);
}
const FAILED = "這張圖讀不出來，請換一張截圖";
/** 選截圖 → 在手機上找到條碼在哪裡 → 那一塊原封不動裁下來存。找不到就請他自己框。整張截圖不會上傳。 */
function useUpload(): { busy: boolean; pick: () => void; sheet: ReactNode } {
  const [busy, setBusy] = useState(false);
  const [byHand, setByHand] = useState<Picked | null>(null);
  const save = async (img: string | null, text?: string) => {
    if (!img) return void flashText(FAILED, "bad");
    const read = text ?? (await textIn(img));
    const { undo, bound } = await api<Saved>("PUT", AM_CARD, { img, text: read });
    await fresh();
    undoBar(bound ? undo : { ...undo, label: read ? "放好了，但這一張已經有別人上傳過，別人掃了不會找到你" : "放好了，但讀不出這張條碼，別人掃了找不到你，建議換一張清楚的截圖" }, fresh);
  };
  const work = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const pick = async () => {
    const [shot] = await pickFiles({ accept: "image/*" });
    if (!shot) return;
    await work(async () => {
      const got = await findQr(shot.file);
      if (!got) return setByHand(shot);
      const why = amCardWhy(got.text);
      shot.forget();
      if (why) flashText(why, "bad");
      else await save(await cutQr(shot.file, got.area), got.text);
    });
  };
  const close = () => {
    byHand?.forget();
    setByHand(null);
  };
  const sheet = byHand ? (
    <CropSheet
      title="請框出 QR code"
      uri={byHand.uri}
      ratio={1}
      onDone={({ box }) => void work(async () => save(await cutQr(byHand.file, box))).then(close)}
      onClose={close}
    />
  ) : null;
  return { busy, pick: () => void pick(), sheet };
}
const Logo = ({ size }: { size: number }) => (
  <View style={{ width: size, height: size, flexShrink: 0 }}>
    <Img src="/am-card.webp?v=1" w={size} ratio={1} radius={size * 0.22} fallback="none" alt="Am-Card" />
  </View>
);

/** 條碼那一格：還沒上傳。 */
export function AskCard() {
  const { c, sp, sz } = useTheme();
  const { busy, pick, sheet } = useUpload();
  return (
    <View style={{ alignItems: "center", gap: sp(12), padding: sp(18), borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: c.accent, backgroundColor: c.accentSoft }}>
      <Logo size={sz(64)} />
      <Text variant="title" center>
        請上傳 Am-Card 的 QR code 截圖
      </Text>
      <Text center tone="muted">
        上傳以後，QR code 會自動裁切，顯示在這裡
      </Text>
      <Button fullWidth icon="image-outline" label={busy ? "正在找 QR code" : "上傳截圖"} loading={busy} onPress={pick} />
      {sheet}
    </View>
  );
}
const STEPS = ["打開 Am-Card，用你的直銷商或會員編號登入", "找到你自己的 QR code，讓它完整出現在畫面上，然後截圖", "回到這一頁按「上傳截圖」，選剛剛那一張"];
/** 操作教學、下載連結：只有還沒上傳的人看得到（杜杜龍 2026-12-28：上傳以後全部隱藏）。 */
export function CardHelp() {
  const { c, sp, sz, big } = useTheme();
  return (
    <Card gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Logo size={sz(48)} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline">怎麼放上 Am-Card 的 QR code</Text>
          <Text variant="callout" tone="muted">
            安麗行動卡
          </Text>
        </View>
      </View>
      {STEPS.map((s, i) => (
        <View key={s} style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ width: sz(26), height: sz(26), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: c.accent }}>
            <Text variant="caption" bold style={{ color: c.textOnAccent }}>
              {i + 1}
            </Text>
          </View>
          <Text style={{ flex: 1 }}>{s}</Text>
        </View>
      ))}
      <Text bold>還沒有 Am-Card？</Text>
      <View style={{ flexDirection: big ? "column" : "row", gap: sp(10) }}>
        <View style={{ flex: big ? undefined : 1 }}>
          <Button fullWidth variant="secondary" icon="logo-apple" label="蘋果下載" href={AM_CARD_APP.ios} />
        </View>
        <View style={{ flex: big ? undefined : 1 }}>
          <Button fullWidth variant="secondary" icon="logo-android" label="安卓下載" href={AM_CARD_APP.android} />
        </View>
      </View>
    </Card>
  );
}
/** 上傳過的人：換一張、拿掉。 */
export function CardRows({ shared }: { shared: boolean }) {
  const { busy, pick, sheet } = useUpload();
  const drop = () =>
    void mutate<AmCard, Saved>(AM_CARD, () => ({ img: null, bound: false }), () => api<Saved>("DELETE", AM_CARD)).then(
      (x) => undoBar(x.undo, fresh),
      (e: unknown) => flashText(errorText(e), "bad"),
    );
  return (
    <>
      <ListRow title={busy ? "正在找 QR code" : "換一張 QR code"} subtitle={shared ? "現在用的是另一半上傳的那一張" : "重新選一張截圖"} icon="image-outline" onPress={pick} />
      {shared ? null : <ListRow title="拿掉 QR code" subtitle="拿掉以後這裡就不顯示" icon="trash-outline" onPress={drop} />}
      {sheet}
    </>
  );
}
