// The New Year sale with its countdown: the panel on the shop page (default export)
// and the slim strip on the cart and checkout pages (SaleStrip).
import { useEffect, useState } from "react";
import { formatPrice } from "../shopApi";
import { saleEndLabel, useSeasonSale } from "../seasonSale";
import FairyLights from "./FairyLights";
import GoldStars from "./GoldStars";
import "../Style/ShopSale.css";

const two = (n) => String(n).padStart(2, "0");

function Countdown({ endsAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  const parts = [
    ["days", Math.floor(left / 86400)],
    ["hours", Math.floor(left / 3600) % 24],
    ["mins", Math.floor(left / 60) % 60],
    ["secs", left % 60],
  ];
  return (
    <div className="shs-clock" role="timer" aria-label="Time left in the sale">
      {parts.map(([label, value]) => (
        <div key={label}>
          <b>{two(value)}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

export default function ShopSale() {
  const { sale } = useSeasonSale();
  if (!sale) return null;

  return (
    <section className="shs" aria-label="End of Season Sale">
      <GoldStars />
      <FairyLights />
      <div className="shs-main">
        <div className="shs-offer">
          <span className="shs-label">New Year Sale</span>
          <h2>
            Any product <em>{formatPrice(sale.price)}</em>
          </h2>
          <p>
            <strong>Only when you pay by UPI.</strong> Applied automatically at checkout.
          </p>
        </div>
        {sale.endsAt && (
          <div className="shs-timer">
            <span className="shs-hurry">Ends {saleEndLabel(sale).replace("JAN", "Jan")}, midnight</span>
            <Countdown endsAt={sale.endsAt} />
          </div>
        )}
      </div>
      <p className="shs-crowd">
        So many people have visited and ordered. <strong>Grab yours!</strong>
      </p>
    </section>
  );
}

export function SaleStrip() {
  const { sale } = useSeasonSale();
  if (!sale) return null;

  return (
    <section className="shs-strip" aria-label="End of Season Sale">
      <div>
        <span className="shs-label">New Year Sale</span>
        <strong>
          Any product <em>{formatPrice(sale.price)}</em> with UPI
        </strong>
      </div>
      {sale.endsAt && <Countdown endsAt={sale.endsAt} />}
    </section>
  );
}
