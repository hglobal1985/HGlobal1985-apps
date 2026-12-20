import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { deletePasskey, hasPasskey, listPasskeys, passkeyAsked, passkeySupported, registerPasskey, setPasskeyAsked, signInWithPasskey } from "@/api/central";
import { confirmSheet } from "@/features/confirm";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Icon, ListRow } from "@/ui";

/**
 * 登入後的「建立快速登入」全螢幕畫面（通行金鑰：Face ID／指紋／螢幕鎖；串接指令 2026-12-15.6，三、28 (3)，檢查清單 83）。
 * (a) 先判斷這支手機符不符合條件（passkeySupported：瀏覽器支援、手機有設螢幕鎖／指紋／Face ID）；不符合就整個跳過，不顯示任何東西。
 * (b) 符合、這位會員還沒有通行金鑰、這部裝置還沒問過：顯示一次全螢幕畫面，一句說明＋一顆大按鈕，沒有略過；按下去直接叫出系統視窗，成功就進入 App。
 * (c) 沒建立成功（取消或任何錯誤）：不顯示任何錯誤，直接進入 App；不論成功失敗都記下「已經問過」（passkeyAsked），之後永久不再問。
 *     只有會員手動登出（clearCentral("signout") 會清掉記號）後再手動登入才再問一次；App 更新、重新整理、重開都不會。
 * 想用的人可以到設定頁「快速登入」自己建立（PasskeySettingRow）。測試身分、檢視身份時不顯示。放在 app/_layout.tsx。
 */
export function PasskeyGate() {
  const { c } = useTheme();
  const { member } = useSession();
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  const [need, setNeed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setNeed(false);
    if (Platform.OS !== "web" || !sub || passkeyAsked()) return;
    let alive = true;
    void (async () => {
      if (!(await passkeySupported())) return;
      const has = await hasPasskey();
      if (!alive || passkeyAsked()) return;
      if (has === false) setNeed(true);
      else if (has === true) setPasskeyAsked(true); // 已經有了：這部裝置不必再問
    })();
    return () => {
      alive = false;
    };
  }, [sub]);
  if (!need) return null;
  const create = () => {
    // 一定要在這一下點擊裡直接叫出系統視窗（中間不可以再有別的頁面或確認）。
    setBusy(true);
    setPasskeyAsked(true);
    registerPasskey()
      .catch(() => undefined) // 沒建立成功：不顯示任何錯誤，直接進入 App
      .finally(() => {
        setBusy(false);
        setNeed(false);
      });
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.fill, Platform.OS === "web" ? WEB_COVER : null, { backgroundColor: c.background }]} accessibilityViewIsModal>
      <View style={styles.inner}>
        <View style={[styles.badge, { backgroundColor: c.accentSoft }]}>
          <Icon name="finger-print" size={64} color={c.accent} />
        </View>
        <AppText variant="title" style={styles.center}>
          建立快速登入
        </AppText>
        <AppText variant="callout" style={styles.center}>
          以後換瀏覽器或用主畫面 App，刷臉／指紋就能登入。
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="建立快速登入" disabled={busy} onPress={create} style={({ pressed }) => [styles.big, { backgroundColor: c.accent, opacity: busy ? 0.6 : pressed ? 0.85 : 1 }]}>
          <Icon name="finger-print-outline" size={28} color={c.textOnAccent} />
          <AppText variant="headline" style={{ color: c.textOnAccent, fontWeight: "800" }}>
            {busy ? "請依照手機畫面操作…" : "建立快速登入"}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * 設定頁「帳號」裡的「快速登入」（串接指令 2026-12-15.6，三、28 (3)(e)）：符合條件（passkeySupported）才顯示。
 * 還沒有＝按了直接建立；已經有＝按了詢問要不要移除（DELETE /v1/me/passkeys/<id>，移除這個帳號所有的快速登入）。
 */
export function PasskeySettingRow() {
  const { member } = useSession();
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  const [ok, setOk] = useState(false);
  const [keys, setKeys] = useState<{ id: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => void listPasskeys().then(setKeys);
  useEffect(() => {
    if (Platform.OS !== "web" || !sub) return setOk(false);
    let alive = true;
    void passkeySupported().then((yes) => {
      if (!alive) return;
      setOk(yes);
      if (yes) load();
    });
    return () => {
      alive = false;
    };
  }, [sub]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ok || keys === null) return null;
  const has = keys.length > 0;
  const press = async () => {
    if (busy) return;
    if (!has) {
      setBusy(true);
      try {
        await registerPasskey();
        flashText("已建立快速登入");
      } catch {
        flashText("沒有建立成功");
      } finally {
        setBusy(false);
        load();
      }
      return;
    }
    if (!(await confirmSheet({ title: "移除快速登入？", message: "移除後，換瀏覽器或用主畫面 App 要重新用 Google 登入。之後可以在這裡重新建立。", confirmLabel: "移除", cancelLabel: "先不要" }))) return;
    setBusy(true);
    try {
      for (const k of keys) await deletePasskey(k.id);
      flashText("已移除快速登入");
    } catch {
      flashText("移除沒有成功，請稍後再試");
    } finally {
      setBusy(false);
      load();
    }
  };
  return (
    <ListRow
      icon="finger-print-outline"
      title="快速登入"
      subtitle={busy ? "處理中…" : has ? "已建立：刷臉／指紋就能登入（按這裡移除）" : "建立後，換瀏覽器或用主畫面 App 刷臉／指紋就能登入"}
      onPress={() => void press()}
    />
  );
}

/**
 * 登入畫面最上面的「用 Face ID／指紋登入」（還沒登入、瀏覽器支援時才顯示；串接指令 2026-12-15.4 (3)(c)）。
 * 符合條件（passkeySupported）才顯示；失敗或取消就留在登入畫面、不顯示錯誤（下面還有「使用 Google 登入」）。
 */
export function PasskeySignInButton({ onDone, soft }: { onDone?: () => void; /** 和其他登入按鈕排成一疊時用（登入面板 LoginPanel，杜杜龍 2026-12-21）：一般外框按鈕、整排同寬。 */ soft?: boolean }) {
  const { c } = useTheme();
  const { reloadMember } = useSession();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void passkeySupported().then(setOk);
  }, []);
  if (!ok) return null;
  const go = () => {
    setBusy(true);
    signInWithPasskey()
      .then(async (yes) => {
        if (!yes) return; // 失敗或取消：留在登入畫面，不顯示錯誤（串接指令 2026-12-15.5 (d)）
        await reloadMember();
        onDone?.();
      })
      .finally(() => setBusy(false));
  };
  if (soft) return <Button variant="secondary" fullWidth icon="finger-print-outline" label={busy ? "請依照手機畫面操作…" : "用 Face ID／指紋登入"} disabled={busy} onPress={go} />;
  return (
    <View style={{ gap: space.xs }}>
      <Pressable accessibilityRole="button" accessibilityLabel="用 Face ID／指紋登入" disabled={busy} onPress={go} style={({ pressed }) => [styles.big, { backgroundColor: c.accent, opacity: busy ? 0.6 : pressed ? 0.85 : 1 }]}>
        <Icon name="finger-print-outline" size={28} color={c.textOnAccent} />
        <AppText variant="headline" style={{ color: c.textOnAccent, fontWeight: "800" }}>
          {busy ? "請依照手機畫面操作…" : "用 Face ID／指紋登入"}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { zIndex: 100000, alignItems: "center", justifyContent: "center", padding: space.lg },
  inner: { width: "100%", maxWidth: 420, alignItems: "stretch", gap: space.md },
  badge: { alignSelf: "center", width: 120, height: 120, borderRadius: 60, alignItems: "center", justifyContent: "center", marginBottom: space.sm },
  center: { textAlign: "center" },
  big: { minHeight: 60, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, paddingHorizontal: space.lg },
});

// 網頁版：蓋住整個視窗（含底部分頁列），不能點到後面。
const WEB_COVER = { position: "fixed" } as unknown as object;
