import { useEffect, useState } from "react";
import { View } from "react-native";
import { type AuthProvider, type Identities, PROVIDER_LABEL, authProviders, lastProvider, linkIdentity, listIdentities, unlinkIdentity } from "@/api/central";
import { confirmSheet } from "@/features/confirm";
import { autoBindLine } from "@/features/login/line-auto-bind";
import { useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Icon, ListRow } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { SheetRow } from "@/ui/sheet-row";

const ICON: Record<AuthProvider, "logo-google" | "chatbubble-ellipses-outline" | "logo-apple"> = { google: "logo-google", line: "chatbubble-ellipses-outline", apple: "logo-apple" };

/**
 * 登入畫面上「Google 以外」的登入按鈕（串接指令 2026-12-20.1，三、30）：每次開登入畫面讀 GET /v1/auth/providers，
 * 只顯示中央有列出的；杜杜龍在 LINE／Apple 後台設定完成之前只有 Google，這裡什麼都不顯示（畫面和以前一樣）。
 * 上次用的那一種排第一並標「上次使用」。App 不自己接 LINE／Apple，一律走會員中心的登入中繼。
 */
export function OtherProviderButtons({ onLogin, busy }: { onLogin: (p: AuthProvider) => void; busy?: boolean }) {
  const [list, setList] = useState<AuthProvider[]>([]);
  useEffect(() => {
    let alive = true;
    void authProviders().then((x) => alive && setList(x));
    return () => {
      alive = false;
    };
  }, []);
  const last = lastProvider();
  const others = list.filter((p) => p !== "google").sort((a, b) => Number(b === last) - Number(a === last));
  if (!others.length) return null;
  return (
    <View style={{ gap: space.sm, alignItems: "center" }}>
      {last === "google" ? <AppText variant="caption" tone="muted">上次使用：Google（按上面的「前往登入」）</AppText> : null}
      {others.map((p) => (
        <Button key={p} variant="secondary" icon={ICON[p]} label={`用 ${PROVIDER_LABEL[p]} 登入${p === last ? "（上次使用）" : ""}`} disabled={busy} onPress={() => onLogin(p)} />
      ))}
    </View>
  );
}

/**
 * 設定頁「帳號」裡的「登入方式」（串接指令 2026-12-20.1，三、30）：看這個帳號連結了哪些登入方式、連結新的、取消連結。
 * 連結：拿一次性連結碼 → 會員中心登入中繼 → 回來重讀；那個帳號已經是別人的＝顯示「請聯絡管理員合併」。
 * 只剩一種登入方式時「取消連結」保持顯示、灰色不能按，並用小字說明（杜杜龍 2026-12-11 不能用的功能不隱藏）。
 * 測試身分、檢視身份時不顯示。
 */
export function IdentitySettingRow() {
  const { member } = useSession();
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  const [data, setData] = useState<Identities | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => listIdentities().then(setData);
  useEffect(() => {
    if (sub) void load();
    else setData(null);
  }, [sub]);
  if (!sub || !data) return null;
  const names = data.identities.map((x) => x.label || PROVIDER_LABEL[x.provider]).join("、");
  const link = async (p: AuthProvider) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await linkIdentity(p, "/me");
      if (r === "ok") {
        const lineBound = p === "line" && sub ? await autoBindLine(sub, true) : false;
        flashText(`已連結 ${PROVIDER_LABEL[p]} 登入${lineBound ? "，LINE 雲頻道也自動綁定好了" : ""}`);
        await load();
      }
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unlink = async (p: AuthProvider) => {
    if (busy || !data.can_unlink) return;
    if (!(await confirmSheet({ title: `取消連結 ${PROVIDER_LABEL[p]}？`, message: `取消後就不能再用 ${PROVIDER_LABEL[p]} 登入這個帳號（其他登入方式不受影響）。之後可以在這裡重新連結。`, confirmLabel: "取消連結", cancelLabel: "先不要" }))) return;
    setBusy(true);
    try {
      await unlinkIdentity(p);
      flashText(`已取消連結 ${PROVIDER_LABEL[p]}`);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
      await load();
    }
  };
  return (
    <>
      <ListRow icon="key-outline" title="登入方式" subtitle={`已連結：${names || "（讀取中）"}${data.available.length ? `｜還可以連結 ${data.available.map((p) => PROVIDER_LABEL[p]).join("、")}` : ""}`} onPress={() => setOpen(true)} />
      {open ? (
        <BottomSheet onClose={() => setOpen(false)}>
          <AppText variant="headline" style={{ fontWeight: "800" }}>登入方式</AppText>
          <AppText variant="caption" tone="muted">連結多種登入方式後，用哪一種登入都是同一個帳號。</AppText>
          <SheetScroll>
            {data.identities.map((x) => (
              <SheetRow
                key={x.provider}
                chevron={false}
                leading={<Icon name={ICON[x.provider]} size={24} />}
                title={`${x.label || PROVIDER_LABEL[x.provider]}（已連結）`}
                subtitle={x.email ?? undefined}
                right={<Button variant="cancel" label="取消連結" disabled={busy || !data.can_unlink} onPress={() => void unlink(x.provider)} />}
              />
            ))}
            {!data.can_unlink ? <AppText variant="caption" tone="muted">這是你唯一的登入方式，不能取消連結；先連結另一種登入方式才能取消。</AppText> : null}
            {data.available.map((p) => (
              <SheetRow key={p} leading={<Icon name={ICON[p]} size={24} />} title={`連結 ${PROVIDER_LABEL[p]}`} subtitle={`之後也可以用 ${PROVIDER_LABEL[p]} 登入這個帳號`} disabled={busy} onPress={() => void link(p)} />
            ))}
            {!data.available.length && data.identities.length <= 1 ? <AppText variant="caption" tone="muted">目前只開放這一種登入方式；開放 LINE 或 Apple 登入後，可以在這裡連結。</AppText> : null}
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </>
  );
}
