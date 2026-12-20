import { Redirect } from "expo-router";

/** App 用 LINE 登入回傳的深層連結（learn://auth/line，串接指令 2026-12-20.1）。登入結果由系統登入視窗直接交回，這裡只負責導回「我的」。 */
export default function AuthLine() {
  return <Redirect href="/me" />;
}
