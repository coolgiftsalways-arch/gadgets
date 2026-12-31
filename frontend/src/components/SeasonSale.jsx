// End of Season Sale ad: the popup, the big banner (home + shop) and the countdown.
// Everything here disappears by itself when the sale ends.
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, X } from "lucide-react";
import { api, formatPrice, imageUrl } from "../shopApi";
import { saleEndLabel, upiUnitPrice, useSeasonSale } from "../seasonSale";
import Fireworks from "./Fireworks";
import OfferPopup from "./OfferPopup";
import "../Style/SeasonSale.css";

export function SaleCountdown({ endsAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!endsAt) return null;

  const left = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  const parts = [
    [Math.floor(left / 86400), "DAYS"],
    [Math.floor(left / 3600) % 24, "HRS"],
    [Math.floor(left / 60) % 60, "MIN"],
    [left % 60, "SEC"],
  ];
  return (
    <div className="ss-clock" role="timer" aria-label="Time left in the sale">
      {parts.map(([value, label]) => (
        <span key={label}>
          <b>{String(value).padStart(2, "0")}</b>
          <small>{label}</small>
        </span>
      ))}
    </div>
  );
}

// Shown first in the ad, in this order.
const BEST_SELLERS = [
  "snake-skeleton-luxury-watch",
  "bike-wings",
  "angelglow-motorcycle-led-angel-wings-projector-kit",
];

// The best sellers, then the products that drop the most.
let dealsRequest = null;
function loadDeals() {
  if (!dealsRequest) {
    dealsRequest = api("/products")
      .then((data) => {
        const all = (data.products || []).filter((p) => p.inStock && p.images?.[0]);
        const best = BEST_SELLERS.map((slug) => all.find((p) => p.slug === slug)).filter(Boolean);
        const rest = all
          .filter((p) => !best.includes(p))
          .sort((a, b) => b.price - a.price);
        return [...best.map((p) => ({ ...p, best: true })), ...rest].slice(0, 6);
      })
      .catch(() => {
        dealsRequest = null;
        return [];
      });
  }
  return dealsRequest;
}

function useDeals(active) {
  const [deals, setDeals] = useState([]);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    loadDeals().then((list) => alive && setDeals(list));
    return () => {
      alive = false;
    };
  }, [active]);
  return deals;
}

function Deals({ deals, config, onClick }) {
  if (!deals.length) return null;
  return (
    <div className="ss-deals">
      {deals.map((product) => (
        <Link key={product.slug} to={`/product/${product.slug}`} className="ss-deal" onClick={onClick}>
          <img src={imageUrl(product.images[0])} alt={product.name} loading="lazy" />
          {product.best && (
            <span className="ss-best">
              ★ BEST<i> SELLER</i>
            </span>
          )}
          <span className="ss-deal-price">
            <s>{formatPrice(product.price)}</s>
            <b>{formatPrice(upiUnitPrice(product.price, config))}</b>
          </span>
        </Link>
      ))}
    </div>
  );
}

// Home and shop pages. On the shop page the products are right below, so no tiles.
export function SeasonBanner({ compact = false }) {
  const { sale, config } = useSeasonSale();
  const deals = useDeals(Boolean(sale) && !compact);
  if (!sale) return null;

  return (
    <section className={`ss-banner ${compact ? "is-compact" : ""}`} aria-label="End of Season Sale">
      <div className="ss-copy">
        <span className="ss-tag">END OF SEASON SALE</span>
        <h2>
          ANY PRODUCT <em>{formatPrice(sale.price)}</em>
        </h2>
        <p>
          <strong>Only when you pay by UPI.</strong> Applied automatically at checkout. Already
          lower than {formatPrice(sale.price)}? You pay the lower price.
        </p>
      </div>
      <div className="ss-side">
        {sale.endsAt && <span className="ss-ends">ENDS {saleEndLabel(sale)} MIDNIGHT</span>}
        <SaleCountdown endsAt={sale.endsAt} />
        {!compact && (
          <Link to="/shop" className="ss-cta">
            SHOP EVERYTHING AT {formatPrice(sale.price)} <ArrowUpRight size={20} />
          </Link>
        )}
      </div>
      <Deals deals={deals} config={config} />
    </section>
  );
}

const SEEN_KEY = "ge_season_popup_seen";
const CLOSED_KEY = "ge_season_popup_closed_at";
const QUIET_MS = 24 * 60 * 60 * 1000;
const DELAY_MS = 3000;

function shownRecently() {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return true;
    return Date.now() - (Number(localStorage.getItem(CLOSED_KEY)) || 0) < QUIET_MS;
  } catch {
    return false;
  }
}

// Home page, once per visit and not again for a day after it was closed.
function SeasonPopup({ sale, config }) {
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const deals = useDeals(true);

  useEffect(() => {
    if (pathname !== "/" || shownRecently()) return undefined;
    const timer = setTimeout(() => {
      try {
        sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        /* private mode */
      }
      setIsOpen(true);
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      setIsOpen(false);
    };
  }, [pathname]);

  const close = () => {
    setIsOpen(false);
    try {
      localStorage.setItem(CLOSED_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="ss-overlay" onClick={close} data-lenis-prevent>
      <Fireworks className="ss-fireworks" />
      <section
        className="ss-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ss-popup-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="ss-close" onClick={close} aria-label="Close offer">
          <X size={22} />
        </button>
        <span className="ss-tag">NEW YEAR · END OF SEASON SALE</span>
        <h2 id="ss-popup-title">
          <span>ANY PRODUCT</span>
          <em>{formatPrice(sale.price)}</em>
        </h2>
        <span className="ss-upi">ON UPI PAYMENTS ONLY</span>
        <Deals deals={deals} config={config} onClick={close} />
        {sale.endsAt && <span className="ss-ends">ENDS {saleEndLabel(sale)} MIDNIGHT</span>}
        <SaleCountdown endsAt={sale.endsAt} />
        <Link to="/shop" className="ss-cta" onClick={close}>
          SHOP THE SALE <ArrowUpRight size={20} />
        </Link>
      </section>
    </div>
  );
}

// The sale popup while it runs, otherwise the usual offer popup.
export function SitePopup() {
  const { ready, sale, config } = useSeasonSale();
  if (!ready) return null;
  return sale ? <SeasonPopup sale={sale} config={config} /> : <OfferPopup />;
}
