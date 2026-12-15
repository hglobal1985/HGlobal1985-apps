import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { hasPasskey, passkeyErrorText, passkeySupported, registerPasskey, signInWithPasskey } from "@/api/central";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";

/** 這次開 App 已經按過「先進入 App」：下次重新打開 App 才再請他建立（串接指令 2026-12-15.4）。 */
let skippedThisRun = false;

/**
 * 登入後一定要建立快速登入（通行金鑰：Face ID／指紋／螢幕鎖；串接指令 2026-12-15.4，三、28 (3)，檢查清單 83）。
 * 已登入、這位會員還沒有通行金鑰、而且這個瀏覽器支援時，蓋一個全螢幕畫面：一句說明＋一顆大按鈕「建立快速登入」，
 * 按下去直接叫出系統的 Face ID／指紋視窗；成功就自動進入 App。沒有「略過」。
 * 失敗（取消、沒設螢幕鎖、沒開 iCloud 鑰匙圈、LINE 等內建瀏覽器）顯示白話原因＋「再試一次」＋「先進入 App」——絕不把會員擋在外面或登出；
 * 下次打開 App 還是沒有就再請他建立。不支援的瀏覽器不顯示。測試身分、檢視身份時不顯示。放在 app/_layout.tsx。
 */
export function PasskeyGate() {
  const { c } = useTheme();
  const { member } = useSession();
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  const [need, setNeed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setNeed(false);
    setError(null);
    if (Platform.OS !== "web" || !sub || skippedThisRun) return;
    let alive = true;
    void (async () => {
      if (!(await passkeySupported())) return;
      const has = await hasPasskey();
      if (alive && has === false) setNeed(true);
    })();
    return () => {
      alive = false;
    };
  }, [sub]);
  if (!need) return null;
  const create = () => {
    // 一定要在這一下點擊裡直接叫出系統視窗（中間不可以再有別的頁面或確認）。
    setBusy(true);
    setError(null);
    registerPasskey()
      .then(() => setNeed(false))
      .catch((e: unknown) => setError(passkeyErrorText(e)))
      .finally(() => setBusy(false));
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
            {busy ? "請依照手機畫面操作…" : error ? "再試一次" : "建立快速登入"}
          </AppText>
        </Pressable>
        {error ? (
          <>
            <AppText tone="danger" style={styles.center}>
              {error}
            </AppText>
            <Pressable accessibilityRole="button" onPress={() => ((skippedThisRun = true), setNeed(false))} style={[styles.later, { borderColor: c.border }]}>
              <AppText variant="headline" tone="muted">
                先進入 App
              </AppText>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

/**
 * 登入畫面最上面的「用 Face ID／指紋登入」（還沒登入、瀏覽器支援時才顯示；串接指令 2026-12-15.4 (3)(c)）。
 * 失敗或取消就留在登入畫面（下面還有「使用 Google 登入」）。
 */
export function PasskeySignInButton({ onDone }: { onDone?: () => void }) {
  const { c } = useTheme();
  const { reloadMember } = useSession();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void passkeySupported().then(setOk);
  }, []);
  if (!ok) return null;
  const go = () => {
    setBusy(true);
    setFailed(false);
    signInWithPasskey()
      .then(async (yes) => {
        if (!yes) return setFailed(true);
        await reloadMember();
        onDone?.();
      })
      .finally(() => setBusy(false));
  };
  return (
    <View style={{ gap: space.xs }}>
      <Pressable accessibilityRole="button" accessibilityLabel="用 Face ID／指紋登入" disabled={busy} onPress={go} style={({ pressed }) => [styles.big, { backgroundColor: c.accent, opacity: busy ? 0.6 : pressed ? 0.85 : 1 }]}>
        <Icon name="finger-print-outline" size={28} color={c.textOnAccent} />
        <AppText variant="headline" style={{ color: c.textOnAccent, fontWeight: "800" }}>
          {busy ? "請依照手機畫面操作…" : "用 Face ID／指紋登入"}
        </AppText>
      </Pressable>
      {failed ? <AppText variant="caption" tone="muted" style={styles.center}>沒有登入成功。第一次使用請按下面的「使用 Google 登入」。</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { zIndex: 100000, alignItems: "center", justifyContent: "center", padding: space.lg },
  inner: { width: "100%", maxWidth: 420, alignItems: "stretch", gap: space.md },
  badge: { alignSelf: "center", width: 120, height: 120, borderRadius: 60, alignItems: "center", justifyContent: "center", marginBottom: space.sm },
  center: { textAlign: "center" },
  big: { minHeight: 60, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, paddingHorizontal: space.lg },
  later: { minHeight: 52, borderRadius: radius.lg, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});

// 網頁版：蓋住整個視窗（含底部分頁列），不能點到後面。
const WEB_COVER = { position: "fixed" } as unknown as object;
