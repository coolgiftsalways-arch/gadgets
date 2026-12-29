// The parcel (weight + box size) sent to Shiprocket / Shipway for an order.
//
// 1. If the admin set it on the order, that wins.
// 2. Otherwise every order uses the same standard parcel below, whatever the
//    products or quantity.
import { badRequest } from "../utils/httpError.js";

export const STANDARD_PARCEL = { weightKg: 0.47, lengthCm: 21, breadthCm: 16, heightCm: 7 };

const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export const volumetricKg = ({ lengthCm, breadthCm, heightCm }) => round((lengthCm * breadthCm * heightCm) / 5000);

function withCharges(parcel, source) {
  const volumetric = volumetricKg(parcel);
  return { ...parcel, volumetricKg: volumetric, chargeableKg: Math.max(parcel.weightKg, volumetric), source };
}

// What to send: the admin's saved parcel, or the standard one.
export async function parcelFor(order) {
  const saved = order.shipping?.parcel;
  if (saved?.weightKg && saved?.lengthCm && saved?.breadthCm && saved?.heightCm) {
    return withCharges(
      { weightKg: saved.weightKg, lengthCm: saved.lengthCm, breadthCm: saved.breadthCm, heightCm: saved.heightCm },
      "order",
    );
  }
  return withCharges(STANDARD_PARCEL, "standard");
}

// Validates a parcel typed in the admin panel.
export function cleanParcel(raw) {
  if (!raw || typeof raw !== "object") return null;
  const num = (value, label, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`${label} must be between ${min} and ${max}.`);
    return round(n, 3);
  };
  return {
    weightKg: num(raw.weightKg, "Parcel weight (kg)", 0.01, 100),
    lengthCm: num(raw.lengthCm, "Box length (cm)", 1, 200),
    breadthCm: num(raw.breadthCm, "Box breadth (cm)", 1, 200),
    heightCm: num(raw.heightCm, "Box height (cm)", 1, 200),
  };
}
