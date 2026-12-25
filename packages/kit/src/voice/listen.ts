/**
 * 用說的：瀏覽器內建的語音辨識（中文・台灣）。這裡只管怎麼聽、什麼時候算說完，和畫面無關，所以可以測。
 * - 開口以後停 4 秒算說完（搜尋用 quick：一句話定稿後 0.8 秒）；一直沒開口等 12 秒。
 * - 安卓的瀏覽器常常自己斷掉：接著重新聽，前面聽到的字留著；一開就斷兩次＝這台不能用，不要一直重試把畫面卡死。
 */
export type Heard = { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> };
export type Recognizer = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: Heard) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
/** 為什麼沒有聽到字：沒開口、不准用麥克風、這台裝置不能用。 */
export type VoiceFail = "silent" | "denied" | "broken";
export type ListenOptions = {
  /** 開口以後停多久算說完（毫秒）。 */
  silence?: number;
  /** 一直沒開口等多久（毫秒）。 */
  first?: number;
  /** 一句話定稿就送出（搜尋用）。 */
  quick?: boolean;
  /** 聽到的字，邊說邊變。 */
  onText: (text: string) => void;
  onEnd: (text: string, fail: VoiceFail | null) => void;
};
export type Listening = { /** 說完了，送出。 */ stop: () => void; /** 不要了，什麼都不送。 */ cancel: () => void };

export function listen(R: new () => Recognizer, { silence = 4000, first = 12_000, quick = false, onText, onEnd }: ListenOptions): Listening {
  let kept = ""; // 斷線以前聽到的
  let sure = ""; // 已經定稿的
  let soft = ""; // 還在變的
  let on = true;
  let done = false;
  let fail: VoiceFail = "silent";
  let short = 0;
  let again = 0;
  let rec: Recognizer;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const text = () => (kept + sure + soft).replace(/[。．.！!？?，,\s]+$/g, "").trim();
  const wait = (ms: number, then: () => void = stop) => {
    clearTimeout(timer);
    timer = setTimeout(then, ms);
  };
  const finish = () => {
    if (done) return;
    done = true;
    on = false;
    clearTimeout(timer);
    onEnd(text(), text() ? null : fail);
  };
  function stop() {
    if (done) return;
    on = false;
    wait(1200, finish); // 有的瀏覽器停下來不會通知
    rec.stop();
  }
  const launch = () => {
    const r = (rec = new R());
    const from = Date.now();
    r.lang = "zh-TW";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      if (done || rec !== r) return;
      // 只看這次變動的：停頓以後瀏覽器會把結果清單重來，整串重接會蓋掉前面的字。
      soft = "";
      let fixed = false;
      for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
        const x = e.results[i]!;
        const t = x[0]?.transcript ?? "";
        if (x.isFinal) {
          sure += t;
          fixed = true;
        } else soft += t;
      }
      onText(text());
      if (on) wait(quick && fixed && !soft ? 800 : silence);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech") return; // 沒聲音：照自己的時間等
      fail = e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied" : "broken";
      on = false;
    };
    r.onend = () => {
      if (done || rec !== r) return;
      short = Date.now() - from < 1500 ? short + 1 : 0;
      if (on && short < 2 && again < 30) {
        again++;
        kept += sure + soft;
        sure = soft = "";
        try {
          return launch();
        } catch {
          fail = "broken";
        }
      } else if (short >= 2) fail = "broken";
      finish();
    };
    r.start();
  };
  launch();
  wait(first);
  return {
    stop,
    cancel: () => {
      done = true;
      on = false;
      clearTimeout(timer);
      rec.abort();
    },
  };
}
