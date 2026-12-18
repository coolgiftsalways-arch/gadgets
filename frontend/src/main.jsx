import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

// A link like coolgadgetshub.in/product/bike-wings?coupon=CART (sent in the abandoned-cart
// WhatsApp message) remembers the code for this visit, so checkout applies it by itself.
try {
  const code = new URLSearchParams(window.location.search).get("coupon");
  if (code && /^[A-Za-z0-9_-]{3,20}$/.test(code)) sessionStorage.setItem("ge_coupon", code.toUpperCase());
} catch {
  // private mode / storage blocked: the shopper can still type the code
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
