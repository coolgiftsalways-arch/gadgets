// Tells the server a page was opened, for the visitor numbers in the admin panel.
// Uses a random code kept in this browser; nothing about the person is sent.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { API } from "../shopApi";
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

export default function VisitCounter() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (pathname.startsWith("/admin") || isOwner()) return;
    try {
      const page = pathname.startsWith("/product/")
        ? "product"
        : pathname === "/checkout"
          ? "checkout"
          : "other";
      fetch(`${API}/store/visit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitor: visitorId(), page }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* never let counting break the shop */
    }
  }, [pathname]);

  return null;
}
