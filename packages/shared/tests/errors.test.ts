import assert from "node:assert/strict";
import { test } from "node:test";
import { sayError } from "../src/index.ts";

test("別家服務的英文錯誤換成中文，中文和檔名照舊", () => {
  assert.equal(sayError("Protocol error (Runtime.callFunctionOn): Target closed"), "瀏覽器開到一半被關掉了");
  assert.equal(sayError("這支影片沒辦法自動取得聲音（502：error code: 502 ）"), "這支影片沒辦法自動取得聲音（對方伺服器忙碌，代號 502）");
  assert.equal(sayError("這支影片沒辦法自動取得聲音（200：Not available for live video）"), "這支影片沒辦法自動取得聲音（直播影片沒有聲音檔）");
  assert.equal(sayError("聲音檔下載失敗（試了 9 次，最後一次：502 text/plain; charset=UTF-8｜對方說：error code: 502）"), "聲音檔下載失敗（試了 9 次，最後一次：502｜對方說：對方伺服器忙碌，代號 502）");
  assert.equal(sayError("Something went wrong with the request."), "對方回覆錯誤");
  assert.equal(sayError("翻轉未來、satinique 3分鐘小教室、Amway Home 說明.pdf"), "翻轉未來、satinique 3分鐘小教室、Amway Home 說明.pdf");
});
