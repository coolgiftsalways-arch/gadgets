import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { loadStoreConfig } from "../storeConfig";
import { daysLabel } from "../shopApi";
import "../Style/OfferPopup.css";

// Shown at most once per visit, and not again for a day after it was closed,
// so shoppers (almost all on phones) are not blocked every time they come back
// to the home page.
const SEEN_KEY = "ge_offer_popup_seen";
const CLOSED_KEY = "ge_offer_popup_closed_at";
const QUIET_MS = 24 * 60 * 60 * 1000;
const DELAY_MS = 4000;

function alreadyShown() {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return true;
    const closedAt = Number(localStorage.getItem(CLOSED_KEY)) || 0;
    return Date.now() - closedAt < QUIET_MS;
  } catch {
    return false;
  }
}

function rememberShown() {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* private mode */
  }
}

export default function OfferPopup() {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [store, setStore] = useState(null);

  useEffect(() => {
    let alive = true;
    loadStoreConfig().then((config) => alive && setStore(config));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (location.pathname !== "/" || alreadyShown()) {
      setIsOpen(false);
      return;
    }

    const timer = setTimeout(() => {
      rememberShown();
      setIsOpen(true);
    }, DELAY_MS);

    return () => clearTimeout(timer);
  }, [location.pathname]);

  const close = () => {
    setIsOpen(false);
    try {
      localStorage.setItem(CLOSED_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        close();
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const upi = store?.payment?.upi;
  const upiPercent = upi?.enabled ? Number(upi.discountPercent) || 0 : 0;
  const fastDelivery = store?.campaign?.fastDelivery
    ? daysLabel(store.campaign.fastDelivery)
    : "";

  const snowflakes = Array.from({ length: 35 });

  return (
    <div className="ge-offer-overlay" onClick={close}>
      <section
        className="ge-offer-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-offer-title"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Background effects */}
        <div className="ge-offer-texture" />
        <div className="ge-offer-light" />

        {/* Snowfall */}
        <div className="ge-offer-snow" aria-hidden="true">
          {snowflakes.map((_, index) => (
            <span
              key={index}
              style={{
                left: `${(index * 29 + 5) % 100}%`,
                animationDelay: `${(index % 8) * 0.7}s`,
                animationDuration: `${5 + (index % 6)}s`,
              }}
            >
              ❄
            </span>
          ))}
        </div>

        {/* Header */}
        <header className="ge-offer-header">
          <div className="ge-offer-logo">
            GADGET<span>É</span>
          </div>

          <div className="ge-offer-edition">
            <i />
            FESTIVE EDITION / 2026
          </div>

          <button
            className="ge-offer-close"
            type="button"
            onClick={close}
            aria-label="Close offer"
          >
            ×
          </button>
        </header>

        {/* Main content */}
        <main className="ge-offer-main">
          {/* LEFT CONTENT */}
          <div className="ge-offer-left">
            <div className="ge-offer-eyebrow">
              <span>01</span>
              <i />
              THE CHRISTMAS COLLECTION
            </div>

            <h1 id="ge-offer-title">
              THE ART
              <br />
              OF <span>GIFTING.</span>
            </h1>

            <p className="ge-offer-description">
              {upiPercent > 0
                ? `Pay by UPI and get an extra ${upiPercent}% off${
                    fastDelivery ? ` with delivery in ${fastDelivery}` : ""
                  }. Cash on Delivery also available.`
                : "Good things come in unexpected packages. This Christmas, make room for something extraordinary."}
            </p>

            <Link to="/shop" className="ge-offer-cta" onClick={close}>
              SHOP THE SALE
              <span>↗</span>
            </Link>

            <div className="ge-offer-note">
              <span>✦</span>A LITTLE SOMETHING FOR YOURSELF.
            </div>
          </div>

          {/* RIGHT VISUAL */}
          <div className="ge-offer-right">
            <div className="ge-offer-sale-label">THE HOLIDAY SALE</div>

            {/* Decorative circles */}
            <div className="ge-offer-orbit orbit-one" />
            <div className="ge-offer-orbit orbit-two" />
            <div className="ge-offer-orbit orbit-three" />

            {/* Discount — the live UPI discount from Admin → Settings */}
            {upiPercent > 0 && (
              <div className="ge-offer-discount">
                <span className="ge-offer-up-to">EXTRA</span>

                <div className="ge-offer-number">
                  {upiPercent}
                  <span>%</span>
                </div>

                <div className="ge-offer-off">OFF ON UPI</div>
              </div>
            )}

            {/* Christmas gift PNG */}
            <div className="ge-offer-gift-image">
              <img
                src="/christmas-gift.webp"
                alt="Christmas gift decorated with a red ribbon, snowy pine branches and ornaments"
              />
            </div>

            {/* Right bottom labels */}
            <div className="ge-offer-right-footer">
              <span>GADGETÉ</span>
              <span>EST. COOLNESS.</span>
            </div>
          </div>
        </main>

        {/* Footer */}
        <footer className="ge-offer-footer">
          <div className="ge-offer-footer-message">
            <span>✦</span>
            MAKE THIS SEASON DIFFERENT.
          </div>

          <div className="ge-offer-footer-right">
            <span>LIMITED-TIME CHRISTMAS OFFER</span>
            <span>© GADGETÉ 2026</span>
          </div>
        </footer>
      </section>
    </div>
  );
}
