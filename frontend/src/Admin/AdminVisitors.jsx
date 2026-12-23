import { useCallback, useEffect, useState } from "react";
import { Banknote, CalendarDays, CreditCard, Eye, FileText, Radio, RotateCcw, ShoppingBag, Smartphone, Users } from "lucide-react";
import { adminFetch, formatDate, formatDateTime, formatTime } from "./api";
import "../Admincss/AdminDashboard.css";
import "../Admincss/AdminVisitors.css";

const number = (value) => (value === undefined ? "—" : Number(value).toLocaleString("en-IN"));
const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? "am" : "pm"}`;

const PAGE_NAMES = {
  "/": "Home",
  "/shop": "Shop",
  "/cart": "Bag",
  "/checkout": "Checkout",
  "/order-success": "Order placed",
  "/order-failed": "Payment not completed",
  "/other": "Other page",
};

const FILTERS = [
  ["", "Everyone"],
  ["bag", "Added to bag"],
  ["checkout", "Reached checkout"],
  ["ordered", "Ordered"],
];

// "2026-12-23" for today (0) or an earlier day, in India time.
const dateKey = (daysAgo) =>
  new Date(Date.now() - daysAgo * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function ago(date) {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  return formatDateTime(date);
}

const stepOf = (visitor) =>
  visitor.ordered
    ? ["ordered", "Ordered"]
    : visitor.checkout
      ? ["checkout", "Reached checkout"]
      : visitor.bag
        ? ["bag", "Added to bag"]
        : visitor.product
          ? ["", "Viewed products"]
          : ["", "Browsing"];

// A list with a bar per row: name, visitors and a second number.
function RankPanel({ eyebrow, title, rows, empty, extra }) {
  const max = Math.max(1, ...(rows || []).map((row) => row.visitors));
  return (
    <article className="gad-dashboard-panel">
      <div className="gad-panel-heading">
        <div>
          <span className="gad-dashboard-eyebrow">{eyebrow}</span>
          <h2>{title}<span>.</span></h2>
        </div>
      </div>
      {rows?.length ? (
        rows.map((row) => (
          <div className="gad-rank-row" key={row.name}>
            <div>
              <span>{row.name}</span>
              <strong>{number(row.visitors)}</strong>
              <small>{extra(row)}</small>
            </div>
            <i style={{ width: `${(row.visitors / max) * 100}%` }} />
          </div>
        ))
      ) : (
        <p className="gad-panel-footnote">{empty}</p>
      )}
    </article>
  );
}

const AdminVisitors = () => {
  const [visits, setVisits] = useState(null);
  const [days, setDays] = useState(10);
  const [day, setDay] = useState(""); // "" = the whole period
  const [step, setStep] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(
    () => adminFetch(`/visitors?days=${days}&day=${day}&step=${step}`),
    [days, day, step],
  );

  // Load now, then refresh every 20 seconds.
  useEffect(() => {
    let alive = true;
    const refresh = () =>
      load()
        .then((data) => {
          if (!alive) return;
          setVisits(data);
          setError("");
        })
        .catch((err) => alive && setError(err.message));
    refresh();
    const timer = setInterval(refresh, 20000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [load]);

  const dayName = day ? formatDate(`${day}T12:00:00+05:30`) : "";
  const period = day ? dayName.toUpperCase() : `LAST ${days} DAYS`;
  const pageName = (path) =>
    path.startsWith("/product/")
      ? visits?.productNames?.[path.slice(9)] || path.slice(9)
      : PAGE_NAMES[path] || path.slice(1).replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const share = (count) =>
    visits?.visitors ? `${Math.round((count / visits.visitors) * 1000) / 10}%` : "—";

  const cards = [
    ["TODAY", visits?.today, "Visitors today", CalendarDays],
    ["RIGHT NOW", visits?.online, "Active in the last 5 minutes", Radio],
    [period, visits?.visitors, "Different visitors", Users],
    ["CAME BACK", visits?.returning, day ? "Had visited on an earlier day" : `${share(visits?.returning || 0)} came on more than one day`, RotateCcw],
    ["PAGES VIEWED", visits?.views, day ? `On ${dayName}` : `In the last ${days} days`, FileText],
    ["LEFT AFTER 1 PAGE", visits?.onePage, `${share(visits?.onePage || 0)} of visitors`, Eye],
  ];

  const steps = [
    ["Visitors", visits?.visitors, Users],
    ["Opened a product", visits?.product, Eye],
    ["Added to bag", visits?.bag, ShoppingBag],
    ["Reached checkout", visits?.checkout, CreditCard],
    ["UPI orders", visits?.upiOrders, Smartphone],
    ["Cash on Delivery orders", visits?.codOrders, Banknote],
  ];

  const chart = visits?.chart || [];
  const max = Math.max(1, ...chart.map((item) => item.visitors));
  const hours = visits?.hours || [];
  const maxHour = Math.max(1, ...hours);
  const busiest = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : -1;

  const orders = (row) => `${row.orders} ordered`;
  const views = (row) => `${number(row.views)} views`;
  const named = (rows, unknown) => rows?.map((row) => ({ ...row, name: row.name || unknown }));
  const paths = (rows) => rows?.map((row) => ({ ...row, name: pageName(row.path) }));

  return (
    <div className="gad-dashboard">
      <header className="gad-dashboard-header">
        <div className="gad-dashboard-title">
          <span className="gad-dashboard-eyebrow">GADGETÉ / WEBSITE TRAFFIC</span>
          <h1>
            VISITORS<span>.</span>
          </h1>
          <p>Who visits your shop, what they look at, and how many go on to order.</p>
        </div>
        <div className="gad-visit-when">
          <select
            className="gad-panel-period"
            value={day ? "" : days}
            onChange={(event) => {
              setDays(Number(event.target.value));
              setDay("");
            }}
            aria-label="Period"
          >
            {day && <option value="" disabled>ONE DAY</option>}
            <option value={7}>LAST 7 DAYS</option>
            <option value={10}>LAST 10 DAYS</option>
            <option value={14}>LAST 14 DAYS</option>
            <option value={30}>LAST 30 DAYS</option>
          </select>
          <label>
            Check a day
            <input
              type="date"
              value={day}
              min={dateKey(89) /* records are kept for 90 days */}
              max={dateKey(0)}
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
        </div>
      </header>

      {day && (
        <p className="gad-visit-day">
          Showing only <strong>{dayName}</strong>
          <button type="button" onClick={() => setDay("")}>Show last {days} days</button>
        </p>
      )}

      {error && <p role="alert">{error}</p>}

      <section className="gad-dashboard-stats gad-visit-cards">
        {cards.map(([label, value, note, Icon]) => (
          <article className="gad-stat-card" key={label}>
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
              <span className="gad-dashboard-eyebrow">TAP A DAY TO SEE ONLY THAT DAY</span>
              <h2>Visitors per day<span>.</span></h2>
            </div>
          </div>
          <div className="gad-visit-chart" role="group" aria-label="Visitors per day">
            {chart.map((item, index) => (
              <button
                type="button"
                key={item.date}
                title={`${formatDate(`${item.date}T12:00:00+05:30`)}: ${item.visitors} visitor(s)`}
                aria-label={`${formatDate(`${item.date}T12:00:00+05:30`)}: ${item.visitors} visitors`}
                aria-pressed={item.date === day}
                className={day && item.date !== day ? "dim" : ""}
                onClick={() => setDay(item.date === day ? "" : item.date)}
              >
                {chart.length <= 14 && <b>{number(item.visitors)}</b>}
                <i style={{ height: `${(item.visitors / max) * 220}px` }} />
                <span>
                  {chart.length < 30 || (chart.length - 1 - index) % 5 === 0 ? item.date.slice(8) : "\u00a0"}
                </span>
              </button>
            ))}
          </div>
          <p className="gad-panel-footnote">
            {visits?.since
              ? `Showing visits from ${formatDateTime(visits.since)}.`
              : day ? `No visitors counted on ${dayName}.` : "No visitors counted yet."}{" "}
            Your own visits and known bots are left out.
          </p>
        </article>

        <article className="gad-dashboard-panel">
          <div className="gad-panel-heading">
            <div>
              <span className="gad-dashboard-eyebrow">{period}</span>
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

      <section className="gad-dashboard-panel gad-visit-recent">
        <div className="gad-panel-heading">
          <div>
            <span className="gad-dashboard-eyebrow">LATEST 100 · TAP ONE TO SEE EVERY PAGE</span>
            <h2>Recent visitors<span>.</span></h2>
          </div>
        </div>
        <div className="gad-visit-filters">
          {FILTERS.map(([key, label]) => (
            <button type="button" key={label} aria-pressed={step === key} onClick={() => setStep(key)}>
              {label}
            </button>
          ))}
        </div>

        <div className="gad-visit-list">
          {(visits?.recent || []).map((visitor) => {
            const [tone, stepName] = stepOf(visitor);
            const seen = [...new Set(visitor.pages.filter((p) => p.path.startsWith("/product/")).map((p) => pageName(p.path)))];
            return (
              <details key={visitor.id + visitor.firstSeenAt}>
                <summary>
                  <span>
                    <strong>Visitor {visitor.id}</strong>
                    <small>{visitor.returning ? "Came back" : "New"} · {ago(visitor.lastSeenAt)}</small>
                  </span>
                  <span>
                    <b>{visitor.source || "Direct / unknown"}</b>
                    <small>{visitor.device} · {visitor.os}</small>
                  </span>
                  <span className="gad-visit-seen">
                    {seen.length ? seen.slice(0, 2).join(", ") : "No product opened"}
                    {seen.length > 2 && ` +${seen.length - 2} more`}
                  </span>
                  <em className={tone}>{stepName}</em>
                </summary>
                <dl>
                  <div><dt>First seen</dt><dd>{formatDateTime(visitor.firstSeenAt)}</dd></div>
                  <div><dt>Last seen</dt><dd>{formatDateTime(visitor.lastSeenAt)}</dd></div>
                  <div><dt>Browser</dt><dd>{visitor.browser}</dd></div>
                  <div><dt>Ad campaign</dt><dd>{visitor.campaign || "—"}</dd></div>
                  <div><dt>Days visited</dt><dd>{visitor.days}</dd></div>
                  <div><dt>Pages viewed</dt><dd>{visitor.views}</dd></div>
                </dl>
                <ol>
                  {visitor.pages.map((page, index) => (
                    <li key={index}>
                      <time>{visitor.days > 1 ? formatDateTime(page.at) : formatTime(page.at)}</time>
                      {pageName(page.path)}
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
          {visits && !visits.recent.length && <p className="gad-panel-footnote">No visitors to show.</p>}
        </div>
      </section>

      <section className="gad-visit-panels">
        <RankPanel eyebrow="TRAFFIC" title="Where they came from" rows={named(visits?.sources, "Direct / unknown")} extra={orders} empty="Nothing yet." />
        <RankPanel eyebrow="INTEREST" title="Most viewed products" rows={paths(visits?.products)} extra={views} empty="No product opened yet." />
        <RankPanel eyebrow="ADS" title="Ad campaigns" rows={visits?.campaigns} extra={orders} empty="Add ?utm_source=instagram&utm_campaign=your-ad-name to the link in your ad to see it here." />
        <RankPanel eyebrow="PAGES" title="Other pages" rows={paths(visits?.pages)} extra={views} empty="Nothing yet." />
        <RankPanel eyebrow="DEVICE" title="Phone or computer" rows={named(visits?.devices, "Unknown")} extra={orders} empty="Nothing yet." />
        <RankPanel eyebrow="SYSTEM" title="Android, iPhone, Windows" rows={named(visits?.systems, "Unknown")} extra={orders} empty="Nothing yet." />
        <RankPanel eyebrow="BROWSER" title="Browser or app" rows={named(visits?.browsers, "Unknown")} extra={orders} empty="Nothing yet." />
        <article className="gad-dashboard-panel">
          <div className="gad-panel-heading">
            <div>
              <span className="gad-dashboard-eyebrow">TIME OF DAY</span>
              <h2>Busiest hours<span>.</span></h2>
            </div>
          </div>
          <div className="gad-visit-chart" role="img" aria-label="Pages viewed by hour of the day">
            {hours.map((count, hour) => (
              <div key={hour} title={`${hourName(hour)}: ${count} page view(s)`}>
                <i style={{ height: `${(count / maxHour) * 130}px` }} />
                <span>{hour % 6 === 0 ? hourName(hour) : "\u00a0"}</span>
              </div>
            ))}
          </div>
          <p className="gad-panel-footnote">
            {busiest >= 0 ? `Most pages are viewed between ${hourName(busiest)} and ${hourName((busiest + 1) % 24)}.` : "Nothing yet."}
          </p>
        </article>
      </section>
    </div>
  );
};

export default AdminVisitors;
