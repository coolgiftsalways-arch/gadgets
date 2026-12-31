// Shop page: the End of Season Sale panel with the big countdown and live visitor numbers.
import { useEffect, useState } from "react";
import { Flame } from "lucide-react";
import { formatPrice } from "../shopApi";
import { saleEndLabel, useSeasonSale } from "../seasonSale";
import GoldStars from "./GoldStars";
import "../Style/ShopSale.css";

const two = (n) => String(n).padStart(2, "0");

function BigCountdown({ endsAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  const parts = [
    ["DAYS", Math.floor(left / 86400)],
    ["HOURS", Math.floor(left / 3600) % 24],
    ["MINUTES", Math.floor(left / 60) % 60],
    ["SECONDS", left % 60],
  ];
  return (
    <div className="shs-clock" role="timer" aria-label="Time left in the sale">
      {parts.map(([label, value]) => (
        <div className="shs-unit" key={label}>
          <div className="shs-tile">
            {/* a new key replays the flip when the number changes */}
            <b key={value}>{two(value)}</b>
          </div>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

// Small numbers don't show a busy shop, so each one only appears from this size up.
const LEAST = { online: 5, today: 25, week: 50 };

function TrafficStrip({ traffic }) {
  const stats = [
    ["online", "shopping right now"],
    ["today", "visitors today"],
    ["week", "visitors in the last 7 days"],
  ].filter(([key]) => traffic?.[key] >= LEAST[key]);
  if (!stats.length) return null;

  return (
    <div className="shs-traffic">
      <strong className="shs-grab">
        <Flame size={26} fill="currentColor" /> SEE HOW MANY PEOPLE ARE VISITING. GRAB FAST!
      </strong>
      <ul>
        {stats.map(([key, label]) => (
          <li key={key}>
            {key === "online" && <i className="shs-live" />}
            <b>{traffic[key].toLocaleString("en-IN")}</b> {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ShopSale({ traffic }) {
  const { sale } = useSeasonSale();
  if (!sale) return null;

  return (
    <section className="shs" aria-label="End of Season Sale">
      <GoldStars />
      <div className="shs-main">
        <div className="shs-offer">
          <span className="shs-ribbon">NEW YEAR SALE</span>
          <h2>
            ANY PRODUCT <em>{formatPrice(sale.price)}</em>
          </h2>
          <p>
            <strong>Only when you pay by UPI.</strong> Applied automatically at checkout. Already
            lower than {formatPrice(sale.price)}? You pay the lower price.
          </p>
        </div>
        {sale.endsAt && (
          <div className="shs-timer">
            <span className="shs-hurry">HURRY! ENDS {saleEndLabel(sale)} MIDNIGHT</span>
            <BigCountdown endsAt={sale.endsAt} />
          </div>
        )}
      </div>
      <TrafficStrip traffic={traffic} />
    </section>
  );
}
