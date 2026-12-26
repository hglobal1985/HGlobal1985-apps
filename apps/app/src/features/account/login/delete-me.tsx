/** 刪除帳號：馬上生效、救不回來，所以要打 ok。平常收起來。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { go } from "@kit/layers";
import { signOut } from "@kit/session";
import { Button, confirmDanger, flashText, FormBlock, Text } from "@kit/ui";

export function DeleteMe() {
  const [busy, setBusy] = useState(false);
  const bye = async () => {
    if (!(await confirmDanger("刪除我的帳號", "會馬上刪掉，救不回來。每一款寰宇 App 裡你的資料都會一起刪掉。", "永久刪除"))) return;
    setBusy(true);
    try {
      await api("POST", "/id/me/delete", { ok: "ok" });
    } catch (e) {
      flashText(errorText(e), "bad");
      return setBusy(false);
    }
    // 帳號已經沒有了：這台的登入也清掉。清不乾淨沒關係，憑證早就失效了
    await signOut().catch(() => undefined);
    go("/", "replace");
    flashText("帳號已經刪除了");
  };
  return (
    <FormBlock title="刪除帳號" collapsible defaultOpen={false}>
      <Text variant="callout">會刪掉你的名字、照片、安麗資料和登入方式，還有你的報名紀錄、看課紀錄、留言、按過的讚、清單、雲端檔案和聊天。繳作業、點餐…每一款寰宇 App 都一起刪。</Text>
      <Text variant="callout" tone="muted">
        只是想安靜一點：通知可以關掉，個人頁上的每一項都可以不公開，不用刪帳號。
      </Text>
      <Button variant="danger" icon="trash-outline" fullWidth label="刪除我的帳號" loading={busy} onPress={() => void bye()} />
    </FormBlock>
  );
}
