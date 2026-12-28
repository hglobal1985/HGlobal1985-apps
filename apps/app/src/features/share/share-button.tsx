/**
 * 右上角的分享：傳給朋友、複製網址、當面給他掃行動條碼。每一種可以分享的頁都用它。
 * 傳出去的文字照後台「分享文字」的格式；中心、食譜有自己的格式，用 say 給。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { ActKey } from "@kit/content";
import { frontStore, useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, copyText, fullUrl, QrCode, shareIcon, shareLink, Text, TopBarButton } from "@kit/ui";
import { inviteCodeOf, withInvite } from "@shared/invite.ts";
import { DEFAULT_SHARE, shareText, type ShareTexts } from "@shared/share.ts";
import { did } from "../achieve/did.ts";
import { BindTick } from "../account/invite/bind-tick.tsx";

export type ShareWhat = {
  title: string;
  /** 站內路徑或整個網址。 */
  url: string;
  say?: (t: ShareTexts, url: string) => string;
  /** 真的分享或複製了（清單的成效要算）。 */
  onShare?: () => void;
};
/** inRow＝放在名稱下面那一排（有字的那一顆）；不給就是上面工具列的圖示。 */
export function ShareButton({ inRow, ...what }: ShareWhat & { inRow?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {inRow ? <ActKey icon={shareIcon()} label="分享" onPress={() => setOpen(true)} /> : <TopBarButton icon={shareIcon()} label="分享" onPress={() => setOpen(true)} />}
      {open ? <ShareSheet {...what} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
/** children 放在最下面（邀請卡：誰用過、停用）。 */
export function ShareSheet({ onClose, children, ...what }: ShareWhat & { onClose: () => void; children?: ReactNode }) {
  const [bind, setBind] = useState(false);
  const code = inviteCodeOf(useViewer());
  // 邀請連結本來就會綁定，不用再勾
  const own = /\/join\//.test(what.url);
  return (
    <BottomSheet title="分享" subtitle={what.title} onClose={onClose}>
      <ShareBody {...what} url={own || !bind ? what.url : withInvite(fullUrl(what.url), code)} />
      {own ? null : <BindTick value={bind} onChange={setBind} />}
      {children}
    </BottomSheet>
  );
}
/** 行動條碼和兩顆按鈕；「邀請夥伴」那一頁直接放在畫面上。 */
export function ShareBody({ title, url, say, onShare }: ShareWhat) {
  const { sp } = useTheme();
  const full = fullUrl(url);
  const words = () => (say ?? ((t: ShareTexts, u: string) => shareText(t, u, [title])))(frontStore.get().share ?? DEFAULT_SHARE, full);
  return (
    <>
      <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
        <QrCode text={full} size={216} label={`${title}的行動條碼`} />
        <Text tone="muted" center>
          朋友用手機相機掃一下就會打開
        </Text>
      </View>
      <Button
        icon={shareIcon()}
        label="傳給朋友"
        fullWidth
        onPress={() => {
          did("share");
          onShare?.();
          // 分享選單會自己把網址接在後面，文字最後那一行網址先拿掉。
          void shareLink({ title, url: full, text: words().replace(full, "").trimEnd() });
        }}
      />
      <Button
        variant="secondary"
        icon="link"
        label="複製網址"
        fullWidth
        onPress={() => {
          did("copy_link");
          onShare?.();
          void copyText(full, "已複製網址");
        }}
      />
    </>
  );
}
