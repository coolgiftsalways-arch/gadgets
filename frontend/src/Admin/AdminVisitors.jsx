import { useCallback, useEffect, useState } from "react";
import { Banknote, CalendarDays, CreditCard, Eye, FileText, Radio, Smartphone, Users } from "lucide-react";
import { adminFetch, formatDateTime } from "./api";
import "../Admincss/AdminDashboard.css";

const number = (value) => (value === undefined ? "—" : Number(value).toLocaleString("en-IN"));

const AdminVisitors = () => {
  const [visits, setVisits] = useState(null);
  const [days, setDays] = useState(7);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      adminFetch(`/visitors?days=${days}`)
        .then((data) => {
          setVisits(data);
          setError("");
        })
        .catch((err) => setError(err.message)),
    [days],
  );

  // Load now, then refresh every 20 seconds.
  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const cards = [
    ["TODAY", visits?.today, "Visitors today", CalendarDays],
    ["RIGHT NOW", visits?.online, "Active in the last 5 minutes", Radio],
    [`LAST ${days} DAYS`, visits?.visitors, "Different visitors", Users],
    ["PAGES VIEWED", visits?.views, `In the last ${days} days`, FileText],
  ];

  const steps = [
    ["Visitors", visits?.visitors, Users],
    ["Opened a product", visits?.product, Eye],
    ["Reached checkout", visits?.checkout, CreditCard],
    ["UPI orders", visits?.upiOrders, Smartphone],
    ["Cash on Delivery orders", visits?.codOrders, Banknote],
  ];

  const chart = visits?.chart || [];
  const max = Math.max(1, ...chart.map((day) => day.visitors));
  const share = (count) =>
    visits?.visitors ? `${Math.round((count / visits.visitors) * 1000) / 10}%` : "—";

  return (
    <div className="gad-dashboard">
      <header className="gad-dashboard-header">
        <div className="gad-dashboard-title">
          <span className="gad-dashboard-eyebrow">GADGETÉ / WEBSITE TRAFFIC</span>
          <h1>
            VISITORS<span>.</span>
          </h1>
          <p>How many people visit your shop, and how many go on to order.</p>
        </div>
        <select
          className="gad-panel-period"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
          aria-label="Period"
        >
          <option value={7}>LAST 7 DAYS</option>
          <option value={14}>LAST 14 DAYS</option>
          <option value={30}>LAST 30 DAYS</option>
        </select>
      </header>

      {error && <p role="alert">{error}</p>}

      <section className="gad-dashboard-stats">
        {cards.map(([label, value, note, Icon]) => (
          <article className="gad-stat-card" key={note}>
            <div className="gad-stat-top">
              <span>{label}</span>
              <span className="gad-stat-icon"><Icon size={19} /></span>
            </div>
            <strong className="gad-stat-value">{number(value)}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>

      <section className="gad-dashboard-main-grid">
        <article className="gad-dashboard-panel">
          <div className="gad-panel-heading">
            <div>
              <span className="gad-dashboard-eyebrow">LAST {days} DAYS</span>
              <h2>Visitors per day<span>.</span></h2>
            </div>
          </div>
          <div className="gad-visit-chart" role="img" aria-label={`Visitors per day, last ${days} days`}>
            {chart.map((day, index) => (
              <div key={day.date} title={`${day.date}: ${day.visitors} visitor(s)`}>
                {chart.length === 7 && <b>{number(day.visitors)}</b>}
                <i style={{ height: `${(day.visitors / max) * 200}px` }} />
                <span>
                  {chart.length < 30 || (chart.length - 1 - index) % 5 === 0 ? day.date.slice(8) : "\u00a0"}
                </span>
              </div>
            ))}
          </div>
          <p className="gad-panel-footnote">
            {visits?.since
              ? `Showing visits from ${formatDateTime(visits.since)}.`
              : "No visitors counted yet."}{" "}
            Your own visits and known bots are left out.
          </p>
        </article>

        <article className="gad-dashboard-panel">
          <div className="gad-panel-heading">
            <div>
              <span className="gad-dashboard-eyebrow">LAST {days} DAYS</span>
              <h2>Visit to order<span>.</span></h2>
            </div>
          </div>
          {steps.map(([label, count, Icon], index) => (
            <div className="gad-status-row" key={label}>
              <span className="gad-status-icon processing"><Icon size={17} /></span>
              <span>{label}</span>
              <strong>{number(count)}</strong>
              <small className="gad-visit-share">{index === 0 ? "" : share(count || 0)}</small>
            </div>
          ))}
          <p className="gad-panel-footnote">
            % is out of all visitors. Orders are counted over the same time as the visits.
          </p>
        </article>
      </section>
    </div>
  );
};

export default AdminVisitors;
