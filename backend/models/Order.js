import mongoose from "mongoose";
import {
  INDIAN_STATES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
} from "../config/store.js";
import {
  EMAIL_PATTERN,
  PHONE_PATTERN,
  PINCODE_PATTERN,
} from "../utils/validate.js";

// A copy of the product as it was when bought, so old orders stay correct
// even if the product is later renamed, repriced or deleted.
const itemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: { type: String, required: true },
    sku: String,
    slug: String,
    image: String,
    color: String,
    size: String, // e.g. "IND 8" — empty for products without sizes
    price: { type: Number, required: true, min: 0 }, // rupees, per unit
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const timelineSchema = new mongoose.Schema(
  {
    status: String,
    message: { type: String, required: true },
    location: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const emailLogSchema = new mongoose.Schema(
  {
    type: String, // confirmation, shipped, delivered, cancelled, admin-alert
    to: String,
    ok: Boolean,
    error: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    // What the customer sees and types on the Track Order page.
    orderNumber: { type: String, required: true, unique: true },
    // Long random key for the customer's own order pages (payment screen,
    // "thank you" page). Unlike a database id it cannot be guessed.
    accessToken: { type: String, required: true, unique: true },

    items: {
      type: [itemSchema],
      validate: [(items) => items.length > 0, "Your cart is empty."],
    },

    customer: {
      firstName: {
        type: String,
        required: [true, "Please enter your first name."],
        trim: true,
        maxlength: 60,
      },
      // Optional at checkout (fewer fields = fewer people leaving).
      lastName: {
        type: String,
        trim: true,
        maxlength: 60,
        default: "",
      },
      // Optional: without it the order emails are simply skipped.
      email: {
        type: String,
        trim: true,
        default: "",
        lowercase: true,
        match: [EMAIL_PATTERN, "Please enter a valid email address."],
      },
      phone: {
        type: String,
        required: [true, "Please enter your mobile number."],
        match: [
          PHONE_PATTERN,
          "Please enter a valid 10-digit Indian mobile number.",
        ],
        index: true,
      },
    },

    shippingAddress: {
      line1: {
        type: String,
        required: [true, "Please enter your address."],
        trim: true,
        maxlength: 200,
      },
      line2: { type: String, trim: true, maxlength: 200, default: "" },
      city: {
        type: String,
        required: [true, "Please enter your city."],
        trim: true,
        maxlength: 80,
      },
      state: {
        type: String,
        required: [true, "Please select your state."],
        enum: {
          values: INDIAN_STATES,
          message: "Please select a valid state.",
        },
      },
      pincode: {
        type: String,
        required: [true, "Please enter your PIN code."],
        match: [PINCODE_PATTERN, "Please enter a valid 6-digit PIN code."],
      },
    },

    // All amounts are whole rupees.
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 }, // UPI discount
    // Coupon used at checkout (code is copied so deleting the coupon is safe).
    coupon: {
      code: { type: String, default: "" },
      description: { type: String, default: "" },
    },
    couponDiscount: { type: Number, default: 0, min: 0 },
    shippingFee: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 1 },
    currency: { type: String, default: "INR" },

    payment: {
      method: { type: String, enum: PAYMENT_METHODS, required: true },
      // pending  = UPI not paid yet / COD cash not collected yet
      // paid     = money received (UPI captured, or COD delivered)
      // failed   = never paid (UPI abandoned, or COD order cancelled)
      // refunded = you sent the money back
      status: {
        type: String,
        enum: ["pending", "paid", "failed", "refunded"],
        default: "pending",
      },
      discountPercent: { type: Number, default: 0 },
      seasonSalePrice: Number, // End of Season Sale: "any product at ₹X on UPI" was applied
      // COD only: amount paid online upfront to confirm the order (rest is cash on delivery)
      advance: { type: Number, default: 0 },
      advancePaidAt: Date,
      linkId: { type: String, index: true, sparse: true }, // Razorpay payment link
      linkUrl: String,
      linkExpiresAt: Date,
      paymentId: String, // Razorpay payment id (pay_…)
      paidAt: Date,
      refundedAt: Date,
    },

    delivery: { minDays: Number, maxDays: Number }, // promised at checkout

    status: { type: String, enum: ORDER_STATUSES, required: true, index: true },

    // True while this order is holding units out of product stock.
    stockReserved: { type: Boolean, default: false },
    // Set when something needs a human (e.g. paid after stock ran out).
    attention: { type: String, default: "" },

    placedAt: { type: Date, index: true }, // when it became a real order

    // Prepaid campaign perks promised with this order (surprise gift, voucher for next time).
    offer: {
      gift: Boolean,
      fastDelivery: Boolean, // promised the faster prepaid delivery window — ship it first
      voucherCode: String,
      voucherAmount: Number,
      voucherMinOrder: Number,
    },
    codConfirmedAt: Date, // admin confirmed the order with the customer (call / WhatsApp)
    shipListRemovedAt: Date, // admin removed it from the "COD to ship" page (it stays in Orders)
    seenByAdmin: { type: Boolean, default: true, index: true },

    shipping: {
      courier: { type: String, trim: true, maxlength: 80, default: "" },
      awb: { type: String, trim: true, maxlength: 80, default: "" },
      trackingUrl: { type: String, trim: true, maxlength: 500, default: "" },
      estimatedDelivery: Date,
      shippedAt: Date,
      deliveredAt: Date,

      // Shipway (filled in by "Ship with Shipway" in the admin panel)
      provider: String, // "shipway" or "shiprocket"
      shipwayOrderId: String, // order number in Shipway if different (GAD-XXXX-R1 after a resend)
      // Shiprocket (filled in by the SHIPROCKET section in the admin panel)
      shiprocketOrderNo: String, // order number in Shiprocket if different (GAD-XXXX-R1 after a resend)
      srOrderId: String, // Shiprocket's own order id
      srShipmentId: String, // Shiprocket shipment id (needed to book the courier)
      carrierId: String, // Shipway / Shiprocket courier id
      pushedAt: Date, // when the order was sent to Shipway / Shiprocket
      manifestId: String,
      labelUrl: String,
      pickupDate: String,
      // Parcel sent to Shipway (set in the admin panel; otherwise worked out from the products)
      parcel: {
        weightKg: Number,
        lengthCm: Number,
        breadthCm: Number,
        heightCm: Number,
      },
      providerStatus: String, // latest status text from Shipway, e.g. "In transit"
      statusCode: String, // Shipway status code, e.g. "INT", "DEL"
      etd: String, // courier's expected delivery date
      lastError: String,
      testMode: String, // "mock" / "create_only" while testing
      syncedAt: Date,
      events: {
        type: [{ date: String, status: String, location: String, _id: false }],
        default: undefined,
      },
    },

    timeline: { type: [timelineSchema], default: [] },
    emails: { type: [emailLogSchema], default: [] },

    adminNote: { type: String, trim: true, maxlength: 2000, default: "" },
    cancelReason: { type: String, trim: true, maxlength: 300, default: "" },
    cancelledAt: Date,

    source: { type: String, default: "Website" }, // Website / Mobile website
    // Where this order was placed from, so emails and the "payment done"
    // redirect link back to the right address.
    links: { site: String, api: String },
    // Sent by the browser so a double-click or retry never creates two orders.
    checkoutKey: { type: String, index: { unique: true, sparse: true } },

    // For the Meta Conversions API (matching the order to the ad click). Never shown to customers.
    tracking: {
      ip: String,
      userAgent: String,
      fbp: String, // Meta browser id cookie (_fbp)
      fbc: String, // Meta click id cookie (_fbc)
      pageUrl: String,
      capiClaimedAt: Date,
      capiSentAt: Date, // Purchase sent to Meta
      capiError: String,
    },
  },
  { timestamps: true },
);

orderSchema.index({ status: 1, placedAt: -1 });
orderSchema.index({ "payment.method": 1, status: 1 });
orderSchema.index({ status: 1, "payment.linkExpiresAt": 1 });

// Still has to be handed to a courier service: not sent, booked or shipped by hand yet.
// (A "mock" test send never reached the courier service, so it still counts.)
export const TO_SHIP = {
  status: { $in: ["pending", "processing"] },
  shipListRemovedAt: null,
  $or: [
    { "shipping.pushedAt": null, "shipping.awb": { $in: ["", null] } },
    { "shipping.testMode": "mock" },
  ],
};

orderSchema.virtual("customer.name").get(function customerName() {
  return [this.customer?.firstName, this.customer?.lastName]
    .filter(Boolean)
    .join(" ");
});

orderSchema.virtual("itemCount").get(function itemCount() {
  return this.items.reduce((sum, item) => sum + item.quantity, 0);
});

orderSchema.set("toJSON", { virtuals: true });
orderSchema.set("toObject", { virtuals: true });

export default mongoose.model("Order", orderSchema);
