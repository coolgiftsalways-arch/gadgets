// End of Season Sale: any product for ₹X when paid by UPI.
// The server decides whether it is running and works out every charged price
// (backend/config/store.js); these helpers only show the same numbers.
import { useEffect, useState } from "react";
import { loadStoreConfig } from "./storeConfig";

// Shown first in the ad and at the top of the shop page, in this order.
export const BEST_SELLERS = [
  "snake-skeleton-luxury-watch",
  "bike-wings",
  "angelglow-motorcycle-led-angel-wings-projector-kit",
];

// The sale while it is running, otherwise null.
export function saleFrom(config) {
  const sale = config?.payment?.upi?.enabled ? config.seasonSale : null;
  if (!sale?.price) return null;
  return sale.endsAt && Date.now() > new Date(sale.endsAt).getTime() ? null : sale;
}

// UPI price of one piece. The sale price replaces the normal UPI % while it runs;
// a product that already costs less keeps its own price.
export function upiUnitPrice(price, config) {
  const sale = saleFrom(config);
  if (sale) return Math.min(sale.price, price);
  const percent = Number(config?.payment?.upi?.discountPercent) || 0;
  return price - Math.round((price * percent) / 100);
}

// "5 JAN"
export const saleEndLabel = (sale) =>
  sale?.endsAt
    ? new Date(sale.endsAt)
        .toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
        .toUpperCase()
    : "";

// { ready, sale, config } — sale turns null by itself the moment it ends.
export function useSeasonSale() {
  const [config, setConfig] = useState(null);
  const [ready, setReady] = useState(false);
  const [, refresh] = useState(0);

  useEffect(() => {
    let alive = true;
    loadStoreConfig().then((data) => {
      if (!alive) return;
      setConfig(data);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const sale = saleFrom(config);
  const endsAt = sale?.endsAt;
  useEffect(() => {
    if (!endsAt) return undefined;
    const left = new Date(endsAt).getTime() - Date.now() + 500;
    if (left > 2 ** 31 - 1) return undefined; // too far away for a timer
    const timer = setTimeout(() => refresh((n) => n + 1), left);
    return () => clearTimeout(timer);
  }, [endsAt]);

  return { ready, sale, config };
}
