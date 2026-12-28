/** 通行證上的 Am-Card（杜杜龍 2026-12-28）：還沒上傳就在條碼那一格大大地提醒（每次進來都看得到），下面是操作教學和下載連結。訪客（無安麗會員）完全不會出現。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Img, pickFiles, Text, undoBar, type UndoInfo } from "@kit/ui";
import { AM_CARD_APP, type AmCard, amCardWhy } from "@shared/am-card.ts";
import { readQr } from "./read-qr";

export const AM_CARD = "/members/am-card";
type Saved = AmCard & { undo: UndoInfo };
const fresh = () => refresh(AM_CARD);

/** 選截圖 → 在手機上認出條碼 → 存起來。截圖本身不上傳。 */
function useUpload(): { busy: boolean; pick: () => void } {
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    const [shot] = await pickFiles({ accept: "image/*" });
    if (!shot) return;
    setBusy(true);
    try {
      const text = (await readQr(shot.file)) ?? "";
      const why = amCardWhy(text);
      if (why) return void flashText(why, "bad");
      const { undo } = await api<Saved>("PUT", AM_CARD, { text });
      await fresh();
      undoBar(undo, fresh);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      shot.forget();
      setBusy(false);
    }
  };
  return { busy, pick: () => void pick() };
}
const Logo = ({ size }: { size: number }) => (
  <View style={{ width: size, height: size, flexShrink: 0 }}>
    <Img src="/am-card.webp?v=1" w={size} ratio={1} radius={size * 0.22} fallback="none" alt="Am-Card" />
  </View>
);

/** 條碼那一格：還沒上傳。 */
export function AskCard() {
  const { c, sp, sz } = useTheme();
  const { busy, pick } = useUpload();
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
    </View>
  );
}
const STEPS = ["打開 Am-Card，用你的直銷商或會員編號登入", "找到你自己的 QR code，讓它完整出現在畫面上，然後截圖", "回到這一頁按「上傳截圖」，選剛剛那一張"];
/** 操作教學、下載連結；已經上傳過的可以換一張、拿掉。 */
export function CardHelp({ has }: { has: boolean }) {
  const { c, sp, sz, big } = useTheme();
  const { busy, pick } = useUpload();
  const drop = () =>
    void mutate<AmCard, Saved>(AM_CARD, () => ({ text: null }), () => api<Saved>("DELETE", AM_CARD)).then(
      (x) => undoBar(x.undo, fresh),
      (e: unknown) => flashText(errorText(e), "bad"),
    );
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
      {has ? (
        <View style={{ flexDirection: big ? "column" : "row", gap: sp(10) }}>
          <Button variant="secondary" icon="image-outline" label={busy ? "正在找 QR code" : "換一張截圖"} loading={busy} onPress={pick} />
          <Button variant="ghost" label="拿掉" onPress={drop} />
        </View>
      ) : null}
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
