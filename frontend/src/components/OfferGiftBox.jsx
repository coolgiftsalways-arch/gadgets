// Home page: a gift box that opens as you scroll to it, revealing the prepaid
// (UPI) offer — % off, surprise gift and next-order voucher. Only shown while
// the campaign is switched on in backend/.env (CAMPAIGN_ENABLED=true).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { loadStoreConfig } from "../storeConfig";
import { daysLabel, formatPrice } from "../shopApi";
import { useSeasonSale } from "../seasonSale";
import "../Style/OfferGiftBox.css";

gsap.registerPlugin(ScrollTrigger);

const SPARKS = Array.from({ length: 10 }, (_, i) => i);

export default function OfferGiftBox() {
  const [campaign, setCampaign] = useState(null);
  const { sale } = useSeasonSale();
  // Reduced motion: no animation, the offer is shown already open.
  const [reduceMotion] = useState(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const [opened, setOpened] = useState(reduceMotion);
  const root = useRef(null);
  const timeline = useRef(null);

  useEffect(() => {
    let alive = true;
    loadStoreConfig().then((config) => {
      if (alive) setCampaign(config?.campaign || null);
    });
    return () => {
      alive = false;
    };
  }, []);

  const show = Boolean(campaign && (campaign.gift || campaign.percent > 0 || campaign.voucher || campaign.fastDelivery));

  useLayoutEffect(() => {
    if (!show || reduceMotion || !root.current) return undefined;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        paused: true,
        onComplete: () => setOpened(true),
      });
      tl.to(".ogb-box", { rotation: -4, duration: 0.08, yoyo: true, repeat: 5, ease: "power1.inOut" })
        .to(".ogb-box", { rotation: 0, duration: 0.08 })
        .to(".ogb-lid", { y: -120, rotation: -22, x: -40, duration: 0.55, ease: "back.out(1.6)" })
        .fromTo(
          ".ogb-spark",
          { scale: 0, opacity: 1, x: 0, y: 0 },
          {
            scale: 1,
            opacity: 0,
            x: (i) => Math.cos((i / SPARKS.length) * Math.PI * 2) * 170,
            y: (i) => Math.sin((i / SPARKS.length) * Math.PI * 2) * 130 - 70,
            duration: 0.8,
            ease: "power2.out",
            stagger: 0.02,
          },
          "<",
        )
        .fromTo(".ogb-card", { y: 80, opacity: 0, scale: 0.7 }, { y: 0, opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.4)" }, "<0.1")
        .fromTo(".ogb-perk", { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, stagger: 0.12 }, "-=0.2");
      timeline.current = tl;

      ScrollTrigger.create({
        trigger: root.current,
        start: "top 55%",
        once: true,
        onEnter: () => tl.play(),
      });
    }, root);

    return () => ctx.revert();
  }, [show, reduceMotion]);

  if (!show) return null;

  const open = () => timeline.current && !timeline.current.isActive() && timeline.current.play();

  return (
    <section className={`ogb ${opened ? "is-open" : ""}`} ref={root} aria-label="Prepaid offer">
      <p className="ogb-eyebrow">● SOMETHING&apos;S COMING FOR YOU</p>
      <h2 className="ogb-title">
        A GIFT <span>IN EVERY BOX.</span>
      </h2>

      <div className="ogb-stage">
        <button type="button" className="ogb-box" onClick={open} aria-label="Open the gift box">
          <span className="ogb-lid">
            <span className="ogb-bow" />
          </span>
          <span className="ogb-body" />
          {SPARKS.map((i) => (
            <span key={i} className="ogb-spark" />
          ))}
        </button>

        <div className="ogb-card">
          <span className="ogb-card-tag">FOR UPI / PREPAID ORDERS</span>
          <strong className="ogb-card-head">🎁 SURPRISE GIFT UNLOCKED</strong>
          <ul>
            {campaign.fastDelivery && (
              <li className="ogb-perk">
                <b>Delivered in {daysLabel(campaign.fastDelivery)}</b> — express shipping
              </li>
            )}
            {(sale || campaign.percent > 0) && (
              <li className="ogb-perk">
                {sale ? (
                  <>
                    <b>ANY PRODUCT {formatPrice(sale.price)}</b> or less
                  </>
                ) : (
                  <>
                    <b>FLAT {campaign.percent}% OFF</b> on any item
                  </>
                )}
              </li>
            )}
            {campaign.gift && (
              <li className="ogb-perk">
                <b>FREE surprise gift</b> packed in your parcel
              </li>
            )}
            {campaign.voucher && (
              <li className="ogb-perk">
                <b>₹{campaign.voucher.amount.toLocaleString("en-IN")} voucher</b> for your next order
              </li>
            )}
          </ul>
          <Link to="/shop" className="ogb-cta">
            SHOP THE OFFER <ArrowUpRight size={18} />
          </Link>
          <small>Applied automatically when you pay by UPI. Not on Cash on Delivery.</small>
        </div>
      </div>

      {!opened && <p className="ogb-hint">Scroll or tap the box to open</p>}
    </section>
  );
}
