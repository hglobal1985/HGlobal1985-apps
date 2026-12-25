/** 右上角的分享：傳給朋友、複製網址、當面給他掃行動條碼。每一種可以分享的頁都用它。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, copyText, fullUrl, QrCode, shareIcon, shareLink, Text, TopBarButton } from "@kit/ui";
import { did } from "../achieve/did.ts";

export type ShareWhat = { title: string; /** 站內路徑或整個網址。 */ url: string; text?: string };
export function ShareButton(what: ShareWhat) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TopBarButton icon={shareIcon()} label="分享" onPress={() => setOpen(true)} />
      {open ? <ShareSheet {...what} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
export function ShareSheet({ title, url, text, onClose }: ShareWhat & { onClose: () => void }) {
  const { sp } = useTheme();
  const full = fullUrl(url);
  return (
    <BottomSheet title="分享" subtitle={title} onClose={onClose}>
      <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
        <QrCode text={full} size={216} label={`${title}的行動條碼`} />
        <Text tone="muted" center>
          朋友用手機相機掃一下就會打開
        </Text>
      </View>
      <Button
        icon={shareIcon()}
        label="傳給朋友"
        onPress={() => {
          did("share");
          void shareLink({ title, url: full, text });
        }}
      />
      <Button
        variant="secondary"
        icon="link"
        label="複製網址"
        onPress={() => {
          did("copy_link");
          void copyText(full, "已複製網址");
        }}
      />
    </BottomSheet>
  );
}
