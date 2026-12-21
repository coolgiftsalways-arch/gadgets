// Razorpay's pop-up checkout, opened right on our own page (the same flow
// autogadgetsshop.in uses). The shopper's phone/email are passed in filled
// and hidden, so Razorpay doesn't ask for them, and UPI apps are shown first.
const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let loading = null;

export function loadRazorpay() {
  if (typeof window === "undefined") return Promise.reject(new Error("No browser"));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);

  loading ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay failed to load"));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Couldn't load the payment window. Check your internet and try again."));
    };
    document.head.appendChild(script);
  });

  return loading;
}

const OTHER_METHODS = ["card", "netbanking", "wallet", "emi", "cardless_emi", "paylater"];

// checkout = the `checkout` object our server returns with the order.
export async function openRazorpay(checkout, { onPaid, onClose } = {}) {
  const Razorpay = await loadRazorpay();
  const prefill = checkout.prefill || {};
  const hasContact = Boolean(prefill.contact);
  const hasEmail = Boolean(prefill.email);

  const instance = new Razorpay({
    key: checkout.key,
    order_id: checkout.orderId,
    amount: checkout.amount,
    currency: checkout.currency || "INR",
    name: checkout.name,
    description: checkout.description,
    image: "/Images/icon-192.png",
    prefill: {
      name: prefill.name,
      email: prefill.email,
      contact: prefill.contact,
      method: "upi",
    },
    readonly: { contact: hasContact, email: hasEmail, name: Boolean(prefill.name) },
    hidden: { contact: hasContact, email: hasEmail },
    remember_customer: false,
    theme: { color: "#164e74" },
    retry: { enabled: true },
    config: {
      display: {
        blocks: {
          upi: {
            name: "Pay with UPI (Google Pay, PhonePe, Paytm)",
            instruments: [{ method: "upi" }],
          },
        },
        sequence: ["block.upi"],
        preferences: { show_default_blocks: !checkout.upiOnly },
        ...(checkout.upiOnly ? { hide: OTHER_METHODS.map((method) => ({ method })) } : {}),
      },
    },
    modal: { ondismiss: () => onClose?.(), escape: false, backdropclose: false },
    handler: (response) => onPaid?.(response),
  });

  instance.open();
  return instance;
}
