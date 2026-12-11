import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import "../Style/OfferPopup.css";

export default function OfferPopup() {
  const [isVisible, setIsVisible] = useState(false);

  const location = useLocation();
  const initialPath = useRef(location.pathname);

  useEffect(() => {
    // Show only when the website initially opens on the homepage.
    if (initialPath.current !== "/") return;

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
            <span>30%</span> OFF!
          </h1>
        </div>

        <p className="ge-offer-description">
          Enjoy <strong>30% OFF</strong> on your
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
