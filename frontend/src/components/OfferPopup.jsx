import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import "../Style/OfferPopup.css";

export default function OfferPopup() {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (location.pathname !== "/") {
      setIsOpen(false);
      return;
    }

    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 800);

    return () => clearTimeout(timer);
  }, [location.pathname]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const snowflakes = Array.from({ length: 35 });

  return (
    <div className="ge-offer-overlay" onClick={() => setIsOpen(false)}>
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
            onClick={() => setIsOpen(false)}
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
              Good things come in unexpected packages. This Christmas, make room
              for something extraordinary.
            </p>

            <Link
              to="/"
              className="ge-offer-cta"
              onClick={() => setIsOpen(false)}
            >
              DISCOVER THE COLLECTION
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

            {/* Discount */}
            <div className="ge-offer-discount">
              <span className="ge-offer-up-to">UP TO</span>

              <div className="ge-offer-number">
                30<span>%</span>
              </div>

              <div className="ge-offer-off">OFF</div>
            </div>

            {/* Christmas gift PNG */}
            <div className="ge-offer-gift-image">
              <img
                src="/christmas-gift.png"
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
