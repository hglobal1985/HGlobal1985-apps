/**
 * 從短影音按「看完整版」過來的那一刻。課程頁看到是剛剛才按的，就從同一秒接著播，不用再按一次播放。
 * 只記在這一次打開的網頁裡：別人分享的網址、重新整理都不會自己播出聲音。
 */
let pressed = 0;
export const goOn = {
  mark: (): void => void (pressed = Date.now()),
  /** 是不是剛剛按過來的（問過一次就用掉）。 */
  take(): boolean {
    const yes = Date.now() - pressed < 8000;
    pressed = 0;
    return yes;
  },
};
