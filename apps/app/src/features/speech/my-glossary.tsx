/** 我的 → 設定 → 我的關鍵字：只用在自己的雲端檔案。 */
import { useSession } from "@kit/session";
import { LoginPrompt, Screen, Text } from "@kit/ui";
import { Glossary } from "./glossary.tsx";

export default function MyGlossary() {
  const { state } = useSession();
  return (
    <Screen title="我的關鍵字" up="/me/settings" width="wide">
      {state === "guest" ? (
        <LoginPrompt title="登入後就能存自己的關鍵字" />
      ) : (
        <>
          <Text tone="muted">你的檔案轉成逐字稿時，常聽錯的人名、團隊名寫在這裡，會自動換成正確的。品牌和產品名全站都有了，不用再加。</Text>
          <Glossary path="/me/glossary" />
        </>
      )}
    </Screen>
  );
}
