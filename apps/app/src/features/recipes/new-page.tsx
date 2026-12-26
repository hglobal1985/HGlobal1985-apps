/** 新增食譜：先開一筆草稿（照片才有地方放），再進編輯頁。上次開了沒寫的會直接拿來用。 */
import { useEffect, useState } from "react";
import { api, RequestError } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { ErrorView, Loading, LoginPrompt, Screen } from "@kit/ui";

export default function NewRecipePage() {
  const { viewer, state } = useSession();
  const [fail, setFail] = useState<RequestError | null>(null);
  const [again, setAgain] = useState(0);
  const me = viewer?.id;
  useEffect(() => {
    if (!me) return;
    let live = true;
    api<{ id: string }>("POST", "/recipes").then(
      (r) => live && go(`/recipes/${r.id}/edit`, "replace"),
      (e) => live && setFail(e as RequestError),
    );
    return () => {
      live = false;
    };
  }, [me, again]);
  return (
    <Screen title="新增食譜" up="/recipes">
      {state === "guest" ? (
        <LoginPrompt title="登入後就能分享食譜" body="寫下你的拿手菜，總部看過就會上線。" icon="restaurant-outline" />
      ) : fail ? (
        <ErrorView
          fail={fail}
          onRetry={() => {
            setFail(null);
            setAgain(again + 1);
          }}
        />
      ) : (
        <Loading />
      )}
    </Screen>
  );
}
