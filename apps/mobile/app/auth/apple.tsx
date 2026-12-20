import { Redirect } from "expo-router";

/** App 用 Apple 登入回傳的深層連結（learn://auth/apple，串接指令 2026-12-20.1）。登入結果由系統登入視窗直接交回，這裡只負責導回「我的」。 */
export default function AuthApple() {
  return <Redirect href="/me" />;
}
