import { useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { captureScreen, collectInfo, currentPage } from "./capture";

/**
 * 畫面整個出錯時的回報（杜杜龍 2026-12-15「有些時候頁面完全出不來，也要讓使用者能回報」）：
 * 放在根錯誤畫面（app/_layout.tsx 的 ErrorBoundary）裡。那時候主題、登入狀態等都已經不在了，所以這裡只用最基本的元件、固定顏色，
 * 直接送回報（類型＝異常回報，說明自動附上錯誤訊息）；沒登入或功能開關關閉時伺服器會拒絕，就顯示「已自動回報」不另外處理。
 */
export function FeedbackFallback({ error }: { error: Error }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const send = async () => {
    setState("busy");
    try {
      const shot = await captureScreen();
      const body = `${text.trim()}${text.trim() ? "\n\n" : ""}（畫面錯誤：${error.message.slice(0, 300)}）`;
      const { id } = await api<{ id: string }>("POST", "/feedback", { kind: "problem", body, page: currentPage(), info: await collectInfo("unknown") });
      if (shot) await api("PUT", `/feedback/${id}/shot`, shot).catch(() => undefined);
      setState("done");
    } catch {
      setState("fail");
    }
  };
  if (state === "done") return <Text style={{ fontSize: 16, color: "#0E6B3F", fontWeight: "700", textAlign: "center" }}>已收到你的回報，謝謝！</Text>;
  if (!open)
    return (
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ minHeight: 48, paddingHorizontal: 24, borderRadius: 12, borderWidth: 2, borderColor: "#0E6B3F", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: "#0E6B3F", fontSize: 17, fontWeight: "700" }}>⚠ 回報這個問題</Text>
      </Pressable>
    );
  return (
    <View style={{ alignSelf: "stretch", gap: 10, maxWidth: 480 }}>
      <TextInput {...NO_AUTOFILL} value={text} onChangeText={setText} multiline maxLength={1000} placeholder="說明（選填）：你剛剛在做什麼？" placeholderTextColor="#8A938E" style={{ minHeight: 88, borderWidth: 1, borderColor: "#C9CFCB", borderRadius: 12, padding: 12, fontSize: 16, color: "#1B2A22", backgroundColor: "#fff", textAlignVertical: "top", ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null) }} />
      <Pressable accessibilityRole="button" disabled={state === "busy"} onPress={() => void send()} style={{ minHeight: 48, borderRadius: 12, backgroundColor: "#0E6B3F", alignItems: "center", justifyContent: "center", opacity: state === "busy" ? 0.6 : 1 }}>
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "700" }}>{state === "busy" ? "送出中…" : "送出回報"}</Text>
      </Pressable>
      {state === "fail" ? <Text style={{ fontSize: 14, color: "#B3261E", textAlign: "center" }}>送不出去（可能還沒登入）。錯誤已經自動回報給我們了，請先按「重新載入」。</Text> : null}
    </View>
  );
}
