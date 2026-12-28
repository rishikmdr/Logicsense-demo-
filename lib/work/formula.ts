const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** One written method: margin is a share of the selling price. Price = cost ÷ (1 − margin). */
export const priceFor = (cost: number, marginPct: number) => Math.ceil(cost / (1 - marginPct / 100) / 10) * 10;
export const marginOf = (price: number, cost: number) => (price > 0 ? r2(((price - cost) / price) * 100) : -100);
