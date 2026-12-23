// Tells the server which page was opened, for Admin → Visitors.
// Uses a random code kept in this browser; no name, phone or email is sent.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { API, getCart } from "../shopApi";
import { getToken } from "../Admin/api";

const VISITOR_KEY = "gadgete_visitor";
let memoryId = "";

function visitorId() {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (/^[a-z0-9]{16,40}$/.test(saved || "")) return saved;
  } catch {
    /* storage blocked: the code lasts until the tab is closed */
  }
  if (!memoryId) {
    memoryId = Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  try {
    localStorage.setItem(VISITOR_KEY, memoryId);
  } catch {
    /* see above */
  }
  return memoryId;
}

// The store owner's own visits don't count.
function isOwner() {
  try {
    return Boolean(getToken());
  } catch {
    return false;
  }
}

// Where this visit came from, read once when the site opens.
const cameFrom = (() => {
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      utm: params.get("utm_source") || "",
      campaign: params.get("utm_campaign") || "",
      click: params.has("gclid") ? "google" : params.has("fbclid") ? "meta" : "",
      referrer: document.referrer ? new URL(document.referrer).hostname : "",
    };
  } catch {
    return {};
  }
})();

function send(path) {
  if (window.location.pathname.startsWith("/admin") || isOwner()) return;
  try {
    fetch(`${API}/store/visit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...cameFrom,
        visitor: visitorId(),
        path,
        bag: getCart().length > 0,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* never let counting break the shop */
  }
}

export default function VisitCounter() {
  const { pathname } = useLocation();

  useEffect(() => send(pathname), [pathname]);

  // Something was put in the bag without opening another page.
  useEffect(() => {
    let hadItems = getCart().length > 0;
    const onCart = () => {
      const hasItems = getCart().length > 0;
      if (hasItems && !hadItems) send("");
      hadItems = hasItems;
    };
    window.addEventListener("gadgete-cart-updated", onCart);
    return () => window.removeEventListener("gadgete-cart-updated", onCart);
  }, []);

  return null;
}
