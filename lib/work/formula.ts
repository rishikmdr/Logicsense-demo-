/** Money kept to paise. Halves go away from zero, and 1234.565 is not lost to the way computers store fractions. */
export const r2 = (n: number) => (Math.sign(n) * Math.round(Math.abs(n) * 100 * (1 + 2 * Number.EPSILON))) / 100 || 0;
/** One written method: margin is a share of the selling price. Price = cost ÷ (1 − margin). */
export const priceFor = (cost: number, marginPct: number) => Math.ceil(cost / (1 - marginPct / 100) / 10) * 10;
export const marginOf = (price: number, cost: number) => (price > 0 ? r2(((price - cost) / price) * 100) : -100);
