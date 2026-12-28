// RTO = "return to origin": the courier couldn't deliver and the parcel is on
// its way back to you, or already back. Read from the latest status saved by
// Shiprocket / Shipway tracking (the order itself stays on "Shipped").

// Shipway uses letters (RTO, RTD), Shiprocket numbers (9 initiated, 10 delivered back, 14 acknowledged).
const RTO_CODES = ["RTO", "RTD", "9", "10", "14"];
const BACK_CODES = ["RTD", "10", "14"];
const RTO_TEXT = /RTO|RETURN(ED|ING)? TO (ORIGIN|SELLER|SHIPPER|YOU)/i;

// Mongo filter for the same thing. Cancelled orders are counted as cancelled, not RTO.
export const RTO_MATCH = {
  status: { $ne: "cancelled" },
  $or: [{ "shipping.statusCode": { $in: RTO_CODES } }, { "shipping.providerStatus": RTO_TEXT }],
};

export const isRtoShipment = (ship) =>
  RTO_CODES.includes(String(ship?.statusCode || "").toUpperCase()) || RTO_TEXT.test(ship?.providerStatus || "");

export const isRto = (order) => order.status !== "cancelled" && isRtoShipment(order.shipping);

// The parcel is already back with you.
export const isRtoBack = (order) =>
  BACK_CODES.includes(String(order.shipping?.statusCode || "").toUpperCase()) ||
  /RTO[ _-]*(DELIVERED|ACKNOWLEDGED)/i.test(order.shipping?.providerStatus || "");
