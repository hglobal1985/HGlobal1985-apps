export type Listen = { /** 要搖多用力、連續幾秒（後台設定）。 */ rule: { hard: number; sec: number }; onShake: () => void; /** 搖到幾成了。 */ onDone: (part: number) => void; onNudge: (power: number, x: number, y: number) => void; onLean: (x: number, y: number) => void };
/** none＝這台沒有感應器（電腦）；ask＝要等他碰一下畫面才能問系統（iPhone）；no＝他說不要；on＝可以搖。 */
export type CanShake = "none" | "ask" | "no" | "on";
