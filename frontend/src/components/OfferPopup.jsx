import { useEffect, useState } from "react";
import "../Style/OfferPopup.css";

const OFFER_SESSION_KEY = "gadgeteOfferShown";

export default function OfferPopup() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Check whether the popup has already appeared in this session.
    const alreadyShown = sessionStorage.getItem(OFFER_SESSION_KEY);

    if (alreadyShown) return;

    // Mark as shown immediately to prevent it appearing again
    // when the user navigates back to the homepage.
    sessionStorage.setItem(OFFER_SESSION_KEY, "true");

    const timer = setTimeout(() => {
      setIsVisible(true);
    }, 700);

    return () => clearTimeout(timer);
  }, []);

  const closePopup = () => {
    setIsVisible(false);
  };

  useEffect(() => {
    if (!isVisible) return;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closePopup();
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div className="ge-offer-overlay">
      <div
        className="ge-offer-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-offer-title"
      >
        <div className="ge-offer-corner ge-offer-corner-top" />
        <div className="ge-offer-corner ge-offer-corner-bottom" />

        <button
          className="ge-offer-close"
          onClick={closePopup}
          aria-label="Close offer"
        >
          ×
        </button>

        <div className="ge-offer-brand">
          <h2>GADGETÉ</h2>
          <span>by Cool Gadgets Hub</span>
        </div>

        <div className="ge-offer-megaphone">📣</div>

        <div className="ge-offer-heading">
          <span className="ge-offer-get">GET</span>

          <h1 id="ge-offer-title">
            <span>50%</span> OFF!
          </h1>
        </div>

        <p className="ge-offer-description">
          Enjoy <strong>50% OFF</strong> on your
          <br />
          first online payment.
        </p>

        <div className="ge-offer-benefits">
          <div className="ge-offer-benefit">
            <div className="ge-offer-icon">🎁</div>
            <p>
              Valid on your
              <br />
              first online
              <br />
              payment
            </p>
          </div>

          <div className="ge-offer-benefit">
            <div className="ge-offer-icon ge-upi-icon">
              UPI<span>▶</span>
            </div>
            <p>
              Offer applies
              <br />
              to UPI
              <br />
              payments
            </p>
          </div>

          <div className="ge-offer-benefit">
            <div className="ge-offer-icon">⚡</div>
            <p>
              Pay online
              <br />
              and save
              <br />
              more!
            </p>
          </div>
        </div>

        <div className="ge-offer-bottom-strip" />
      </div>
    </div>
  );
}
