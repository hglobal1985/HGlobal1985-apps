/** 打招呼：首頁工具列（伺服器先畫的和 App 畫的要一樣）。App 的第一包只用得到這一句，所以不和其他時間工具放在一起。 */
export const hello = (hour: number): string => (hour < 5 ? "夜深了" : hour < 11 ? "早安" : hour < 14 ? "午安" : hour < 18 ? "下午好" : "晚安");
