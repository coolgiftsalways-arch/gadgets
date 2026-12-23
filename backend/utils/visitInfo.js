// Turns what a browser sends into short labels for Admin → Visitors.

export function deviceOf(ua = "") {
  const os = /iphone|ipad|ipod/i.test(ua)
    ? "iOS"
    : /android/i.test(ua)
      ? "Android"
      : /windows/i.test(ua)
        ? "Windows"
        : /mac os/i.test(ua)
          ? "Mac"
          : /linux|cros/i.test(ua)
            ? "Linux"
            : "Other";
  const device = /ipad|tablet/i.test(ua) || (os === "Android" && !/mobile/i.test(ua))
    ? "Tablet"
    : /mobi|iphone|ipod/i.test(ua)
      ? "Phone"
      : "Computer";
  const browser = /instagram/i.test(ua)
    ? "Instagram app"
    : /fban|fbav|fb_iab/i.test(ua)
      ? "Facebook app"
      : /edg(e|a|ios)?\//i.test(ua)
        ? "Edge"
        : /opr\/|opera/i.test(ua)
          ? "Opera"
          : /samsungbrowser/i.test(ua)
            ? "Samsung Internet"
            : /firefox|fxios/i.test(ua)
              ? "Firefox"
              : /chrome|crios/i.test(ua)
                ? "Chrome"
                : /safari/i.test(ua)
                  ? "Safari"
                  : "Other";
  return { device, os, browser };
}

const SOURCES = [
  [/instagram|^ig$/, "Instagram"],
  [/facebook|^fb$|^fb\.|messenger|^meta$/, "Facebook"],
  [/whatsapp|^wa$|^wa\.me$/, "WhatsApp"],
  [/youtube|youtu\.be/, "YouTube"],
  [/google/, "Google"],
  [/bing/, "Bing"],
  [/duckduckgo/, "DuckDuckGo"],
  [/telegram|^t\.me$/, "Telegram"],
  [/pinterest/, "Pinterest"],
  [/twitter|^x\.com$|^t\.co$/, "X (Twitter)"],
  [/snapchat/, "Snapchat"],
  [/chatgpt|openai/, "ChatGPT"],
];

// utm: utm_source from the link · click: "google" / "meta" when the link had an ad click id
// referrer: only the site's hostname, e.g. "l.instagram.com"
export function sourceOf({ utm = "", click = "", referrer = "" } = {}, ua = "", ownHost = "") {
  const clean = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9._ -]/g, "").trim().slice(0, 60);
  const known = (value) => SOURCES.find(([pattern]) => pattern.test(value))?.[1];

  const tag = clean(utm);
  if (tag) return known(tag) || tag;
  if (/instagram/i.test(ua)) return "Instagram";
  if (/fban|fbav|fb_iab/i.test(ua)) return "Facebook";

  const site = clean(referrer).replace(/^www\./, "");
  // Coming back from the payment page is not a new source.
  const outside = site && site !== ownHost.toLowerCase().replace(/^www\./, "") && !/razorpay|rzp\.io/.test(site);
  if (outside) return known(site) || site;
  if (click === "google") return "Google";
  if (click === "meta") return "Facebook";
  return "";
}

// Only plain page addresses are kept — never anything after "?" (order links are private).
export function cleanPath(value) {
  const path = String(value || "").split(/[?#]/)[0].toLowerCase().replace(/(.)\/+$/, "$1");
  return /^\/(product\/)?[a-z0-9-]{0,100}$/.test(path) ? path : "/other";
}
