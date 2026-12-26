/** 這台裝置能不能震動：iPhone 的瀏覽器和電腦都不行。 */
export const canBuzz = (): boolean => typeof navigator.vibrate === "function" && navigator.maxTouchPoints > 0;
