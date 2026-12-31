// Storefront helpers for talking to the backend.
import { getProductById } from "./data/products";

export const API = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
export const CART_KEY = "gadgete_cart";

export async function api(path, { body, method } = {}) {
  const response = await fetch(`${API}${path}`, {
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data.message || "Something went wrong. Please try again.",
    );
    error.code = data.code;
    error.status = response.status;
    throw error;
  }
  return data;
}

export const getCart = () => {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
};

export const clearCart = () => {
  localStorage.setItem(CART_KEY, "[]");
  window.dispatchEvent(new CustomEvent("gadgete-cart-updated", { detail: [] }));
};

// Cart items saved by the older pages only have id "01"; the backend wants the slug.
export const cartToApiItems = (cart) =>
  cart.map((item, index) => ({
    key: String(index),
    slug: item.slug || getProductById(item.id)?.slug || "",
    productId: /^[0-9a-f]{24}$/i.test(String(item.id)) ? item.id : undefined,
    quantity: Number(item.quantity) || 1,
    color: item.color || "",
    // Chosen size (e.g. "IND 8"); empty for products without sizes.
    size: item.size || "",
  }));

export function imageUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  if (/^https?:\/\//i.test(API)) return `${new URL(API).origin}${path}`;
  return path;
}

// A smaller copy of an uploaded photo (widths: 160, 480, 800, 1200).
// Photos stored anywhere else are returned unchanged.
export const photoUrl = (src, width) =>
  /\/api\/media\/[0-9a-f]{24}$/.test(src || "") ? `${src}?w=${width}` : src;

export const photoSrcSet = (src) =>
  photoUrl(src, 480) === src
    ? undefined
    : [480, 800, 1200].map((w) => `${photoUrl(src, w)} ${w}w`).join(", ");

// Taglines are limited to 160 letters, so a long one can stop mid-sentence.
// Keep only the finished sentences.
export const wholeSentences = (text) => {
  const clean = String(text || "").trim();
  if (clean.length < 150 || /[.!?…]$/.test(clean)) return clean;
  return /^.{40,}[.!?](?=\s)/s.exec(clean)?.[0] || clean;
};

export const formatPrice = (price) =>
  `₹${Number(price || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const shortDate = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });

// "16 Nov – 18 Nov"
// "2 days" / "2–3 days"
export function daysLabel({ minDays, maxDays }) {
  const range = minDays === maxDays ? `${maxDays}` : `${minDays}–${maxDays}`;
  return `${range} ${maxDays === 1 ? "day" : "days"}`;
}

export function deliveryWindow({ minDays, maxDays }, from = new Date()) {
  const add = (days) => new Date(new Date(from).getTime() + days * 86400000);
  const first = shortDate(add(minDays));
  const last = shortDate(add(maxDays));
  return first === last ? last : `${first} – ${last}`;
}
