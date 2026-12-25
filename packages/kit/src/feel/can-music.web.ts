/** 這台裝置能不能播背景音樂：有 Web Audio 就可以（現在的手機和電腦都有）。 */
export const canMusic = (): boolean => typeof window !== "undefined" && !!(window.AudioContext ?? (window as { webkitAudioContext?: unknown }).webkitAudioContext);
