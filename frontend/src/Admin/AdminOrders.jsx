import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  IndianRupee,
  Clock3,
  PackageCheck,
  Truck,
  CheckCircle2,
  Download,
  SlidersHorizontal,
  ChevronDown,
  X,
  Eye,
  MapPin,
  CalendarDays,
  CreditCard,
  Phone,
  Mail,
  UserRound,
  Send,
  Save,
  AlertTriangle,
  Trash2,
  Undo2,
  ShieldCheck,
  MessageCircle,
  Pencil,
  Gift,
} from "lucide-react";
import { STATES } from "../data/indianStates";
import {
  STATUS_OPTIONS,
  adminDownload,
  adminFetch,
  customerName,
  formatDate,
  formatDateTime,
  formatTime,
  imageUrl,
  initials,
  money,
  paymentLabel,
  statusClass,
  statusLabel,
} from "./api";
import "../Admincss/AdminOrders.css";

// codToShip: the "COD to ship" page — only COD orders not sent to a courier yet.
// An order leaves that list as soon as it is sent; the Orders page always has them all.
const AdminOrders = ({ codToShip = false }) => {
  const [params, setParams] = useSearchParams();
  const openId = params.get("open");

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [shippingFilter, setShippingFilter] = useState("");
  const [sortBy, setSortBy] = useState(codToShip ? "oldest" : "newest");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  // COD to ship page: showing the orders taken off the list instead.
  const showRemoved = codToShip && statusFilter === "removed";

  const filters = useCallback(() => {
    const qs = new URLSearchParams({ sort: sortBy });
    if (query.trim()) qs.set("q", query.trim());
    if (statusFilter && !showRemoved) qs.set("status", statusFilter);
    const payment = codToShip ? "cod" : paymentFilter;
    const shipping = codToShip ? (showRemoved ? "toship-removed" : "toship") : shippingFilter;
    if (payment) qs.set("payment", payment);
    if (shipping) qs.set("shipping", shipping);
    return qs;
  }, [codToShip, showRemoved, query, statusFilter, paymentFilter, shippingFilter, sortBy]);

  const load = useCallback(() => {
    const qs = filters();
    qs.set("page", page);
    adminFetch(`/orders?${qs}`)
      .then((result) => {
        setData(result);
        setError("");
        // The last order on this page was just shipped: go back a page.
        if (page > result.pages) setPage(result.pages);
      })
      .catch((err) => setError(err.message));
  }, [filters, page]);

  // Small delay while typing in the search box.
  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const openOrder = (id) => setParams(id ? { open: id } : {});

  const setRemoved = async (order, removed) => {
    if (removed && !window.confirm(`Remove ${order.orderNumber} from this list?\n\nIt is only removed from COD to ship. The order stays in Orders and is not cancelled. You can put it back from "Removed from list".`)) return;
    try {
      await adminFetch(`/orders/${order._id}`, { method: "PATCH", body: { removedFromShipList: removed } });
      load();
      window.dispatchEvent(new Event("gadgete-admin-refresh")); // sidebar counts
    } catch (err) {
      setError(err.message);
    }
  };

  const exportOrders = () =>
    adminDownload(`/orders/export.csv?${filters()}`, "gadgete-orders.csv").catch((err) =>
      alert(err.message),
    );

  const summary = data?.summary || {};
  const orders = data?.items || [];

  const statCards = [
    ["TOTAL ORDERS", summary.total, "All received orders", ShoppingBag, ""],
    ["PENDING", summary.pending, "Awaiting confirmation", Clock3, "pending"],
    ["PROCESSING", summary.processing, "Being prepared", PackageCheck, "processing"],
    ["SHIPPED", summary.shipped, "On the way", Truck, "shipped"],
    ["DELIVERED", summary.delivered, "Successfully delivered", CheckCircle2, "delivered"],
    ["PAID REVENUE", money(summary.revenue), "Money received", IndianRupee, "revenue"],
  ];

  return (
    <div className="gad-orders-page">
      <header className="gad-orders-header">
        <div>
          <span className="gad-orders-eyebrow">GADGETÉ / SALES & FULFILMENT</span>
          <h1>{codToShip ? "COD TO SHIP" : "ORDERS"}<span>.</span></h1>
          <p>
            {codToShip
              ? "Cash on Delivery orders waiting to go to Shiprocket. Once sent, they leave this list and stay in Orders."
              : "Every order, every detail — all in one place."}
          </p>
        </div>
        <button type="button" className="gad-orders-export" onClick={exportOrders}>
          <Download size={16} /> EXPORT ORDERS
        </button>
      </header>

      {!codToShip && <section className="gad-orders-stats">
        {statCards.map(([label, value, note, Icon, tone]) => (
          <article className="gad-orders-stat" key={label}>
            <span className={`gad-orders-stat-icon ${tone}`}><Icon size={19} /></span>
            <small>{label}</small>
            <strong>{value ?? "—"}</strong>
            <em>{note}</em>
          </article>
        ))}
      </section>}

      <section className="gad-orders-panel">
        <div className="gad-orders-panel-heading">
          <div>
            <span className="gad-orders-eyebrow">ORDER MANAGEMENT</span>
            <h2>{codToShip ? "WAITING" : "ALL"} <span>{codToShip ? "TO SHIP." : "ORDERS."}</span></h2>
            <p>
              {codToShip
                ? "Open an order, check the parcel, then press SEND TO SHIPROCKET."
                : "Search orders, review customer details and update fulfilment status."}
            </p>
          </div>
          <span className="gad-orders-record-count">
            {String(data?.total ?? 0).padStart(2, "0")} RECORDS
          </span>
        </div>

        <div className="gad-orders-toolbar">
          <label className="gad-orders-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search order no., name, email, phone or city..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </label>

          <label className="gad-orders-filter">
            <SlidersHorizontal size={15} />
            <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
              <option value="">All orders</option>
              {STATUS_OPTIONS.filter(([value]) => !codToShip || ["pending", "processing"].includes(value)).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
              {codToShip && <option value="removed">Removed from list</option>}
              {!codToShip && <option value="unpaid">Unpaid checkouts (UPI / COD advance)</option>}
            </select>
            <ChevronDown size={14} />
          </label>

          {!codToShip && <><label className="gad-orders-filter">
            <select value={paymentFilter} onChange={(event) => { setPaymentFilter(event.target.value); setPage(1); }}>
              <option value="">All payments</option>
              <option value="upi">Online (UPI)</option>
              <option value="cod">Cash on Delivery</option>
            </select>
            <ChevronDown size={14} />
          </label>

          <label className="gad-orders-filter">
            <select value={shippingFilter} onChange={(event) => { setShippingFilter(event.target.value); setPage(1); }}>
              <option value="">All shipping</option>
              <option value="none">Not sent to courier yet</option>
              <option value="shiprocket">In Shiprocket</option>
              <option value="shipway">In Shipway</option>
            </select>
            <ChevronDown size={14} />
          </label></>}

          <label className="gad-orders-filter gad-orders-sort">
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="highest">Highest amount</option>
              <option value="lowest">Lowest amount</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>

        {error && <p className="gad-orders-note"><AlertTriangle size={14} /> {error}</p>}

        <div className="gad-orders-table-wrap">
          <table className="gad-orders-table">
            <thead>
              <tr>
                <th>ORDER ID</th>
                <th>CUSTOMER</th>
                <th>PHONE</th>
                <th>ADDRESS</th>
                <th>PRODUCTS</th>
                <th>DATE & TIME</th>
                <th>TOTAL</th>
                <th>PAYMENT</th>
                <th>STATUS</th>
                <th>DETAILS</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const name = customerName(order.customer);
                const when = order.placedAt || order.createdAt;
                return (
                  <tr key={order._id} onClick={() => openOrder(order._id)} style={{ cursor: "pointer" }}>
                    <td className="gad-order-id-cell">
                      {order.orderNumber}
                      {order.seenByAdmin === false && <b style={{ color: "#c0392b" }}> • NEW</b>}
                    </td>
                    <td className="gad-order-customer-cell">
                      <div className="gad-order-customer">
                        <span>{initials(name)}</span>
                        <div style={{ display: "grid", gap: 5 }}>
                          <strong>{name}</strong>
                          <OrderChips order={order} />
                        </div>
                      </div>
                    </td>
                    <td className="gad-order-phone-cell">
                      <a href={`tel:+91${order.customer.phone}`} onClick={(event) => event.stopPropagation()}>
                        <Phone size={13} /> +91 {order.customer.phone}
                      </a>
                    </td>
                    <td className="gad-order-address-cell">
                      <AddressLines order={order} />
                    </td>
                    <td className="gad-order-products-cell">
                      <ul>
                        {order.items.map((item, index) => (
                          <li key={index}>
                            <strong>{item.name}</strong>
                            <small>
                              × {item.quantity}
                              {item.color ? ` · ${item.color}` : ""}
                            </small>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="gad-order-date-cell">
                      <strong>{formatDate(when)}</strong>
                      <small>{formatTime(when)}</small>
                    </td>
                    <td className="gad-order-total-cell">{money(order.total)}</td>
                    <td className="gad-order-payment-cell">
                      <span className={`gad-order-payment ${order.payment.method === "cod" ? "cod" : "online"}`}>
                        {paymentLabel(order.payment)}
                      </span>
                    </td>
                    <td className="gad-order-status-cell">
                      <span className={`gad-order-status-pill ${statusClass(order.status)}`}>
                        {statusLabel(order.status)}
                      </span>
                      <ShippingTag order={order} />
                    </td>
                    <td className="gad-order-view-cell">
                      <button type="button" className="gad-order-view-button" aria-label={`View ${order.orderNumber}`}>
                        <Eye size={16} />
                      </button>
                      {codToShip && (
                        <button
                          type="button"
                          className={`gad-order-view-button gad-order-list-button ${showRemoved ? "" : "remove"}`}
                          title={showRemoved ? "Put back on this list" : "Remove from this list (stays in Orders)"}
                          aria-label={`${showRemoved ? "Put back" : "Remove from list"} ${order.orderNumber}`}
                          onClick={(event) => {
                            event.stopPropagation(); // don't open the order
                            setRemoved(order, !showRemoved);
                          }}
                        >
                          {showRemoved ? <Undo2 size={16} /> : <Trash2 size={16} />}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data && orders.length === 0 && (
            <div className="gad-orders-empty">
              <ShoppingBag size={28} />
              <strong>{showRemoved ? "Nothing removed" : codToShip ? "No COD orders to ship" : "No orders found"}</strong>
              <span>{showRemoved ? "Orders you remove from this list will appear here." : codToShip ? "New Cash on Delivery orders will appear here." : "Orders placed on the website will appear here."}</span>
            </div>
          )}
          {!data && !error && <div className="gad-orders-empty"><strong>Loading orders…</strong></div>}
        </div>

        <div className="gad-orders-table-footer">
          <span>
            Page <strong>{data?.page ?? 1}</strong> of <strong>{data?.pages ?? 1}</strong> ·{" "}
            <strong>{data?.total ?? 0}</strong> orders
          </span>
          <span style={{ display: "flex", gap: 8 }}>
            <button type="button" className="gad-orders-export" disabled={page <= 1} onClick={() => setPage(page - 1)}>PREV</button>
            <button type="button" className="gad-orders-export" disabled={!data || page >= data.pages} onClick={() => setPage(page + 1)}>NEXT</button>
          </span>
        </div>
      </section>

      {openId && (
        <OrderDrawer
          id={openId}
          onClose={() => openOrder(null)}
          onChanged={() => {
            load();
            window.dispatchEvent(new Event("gadgete-admin-refresh")); // sidebar counts
          }}
        />
      )}
    </div>
  );
};

function OrderDrawer({ id, onClose, onChanged }) {
  const [order, setOrder] = useState(null);
  const [shipping, setShipping] = useState({ courier: "", awb: "", trackingUrl: "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(false);
  const [contact, setContact] = useState(null);
  const [sendConfirmation, setSendConfirmation] = useState(false);

  // Some replies (e.g. Shipway) don't include warnings; keep the last ones.
  const apply = (fresh) => {
    setOrder((prev) => ({ ...fresh, flags: fresh.flags ?? prev?.flags, parcel: fresh.parcel ?? prev?.parcel }));
    setShipping({
      courier: fresh.shipping?.courier || "",
      awb: fresh.shipping?.awb || "",
      trackingUrl: fresh.shipping?.trackingUrl || "",
    });
    setNote(fresh.adminNote || "");
  };

  useEffect(() => {
    adminFetch(`/orders/${id}`)
      .then((result) => {
        apply(result.order);
        window.dispatchEvent(new Event("gadgete-admin-refresh")); // opening marks it as seen
      })
      .catch((err) => setError(err.message));
  }, [id]);

  const save = async (body, success) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await adminFetch(`/orders/${id}`, { method: "PATCH", body });
      apply(result.order);
      setMessage(success);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = (status) => {
    let cancelReason = "";
    if (status === "cancelled") {
      const answer = window.prompt("Cancel this order? Stock goes back and the customer is emailed.\n\nReason (optional):", "");
      if (answer === null) return;
      cancelReason = answer;
    }
    // Shipping details are saved together, so the "shipped" email includes them.
    save({ status, cancelReason, shipping }, `Status changed to ${statusLabel(status)}. Customer emailed.`);
  };

  const resend = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await adminFetch(`/orders/${id}/email`, { method: "POST", body: { type: "confirmation" } });
      apply(result.order);
      setMessage(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    setBusy(true);
    try {
      const result = await adminFetch(`/orders/${id}/recheck-payment`, { method: "POST" });
      apply(result.order);
      setMessage(result.message);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const typed = window.prompt(
      `Delete order ${order.orderNumber} permanently?\n\nThis can't be undone. Reserved stock goes back and the coupon use is freed. The customer is NOT emailed.\n\nType the order number to confirm:`,
      "",
    );
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== order.orderNumber.toUpperCase()) {
      setError("Order number didn't match — nothing was deleted.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await adminFetch(`/orders/${id}`, { method: "DELETE" });
      onChanged();
      window.dispatchEvent(new Event("gadgete-admin-refresh"));
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const startEdit = () => {
    const addr = order.shippingAddress || {};
    setContact({
      email: order.customer.email || "",
      phone: order.customer.phone || "",
      line1: addr.line1 || "",
      line2: addr.line2 || "",
      city: addr.city || "",
      state: addr.state || "",
      pincode: addr.pincode || "",
    });
    // Customer had no email yet: send them the confirmation once it's added.
    setSendConfirmation(!order.customer.email);
    setEditing(true);
  };

  const saveContact = async (event) => {
    event.preventDefault();
    const { phone, email, ...address } = contact;
    const emailTrimmed = email.trim();
    const willSend = sendConfirmation && placed && Boolean(emailTrimmed);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await adminFetch(`/orders/${id}`, {
        method: "PATCH",
        body: { phone, email: emailTrimmed, address, sendConfirmation: willSend },
      });
      apply(result.order);
      setEditing(false);
      setMessage(result.message || "Customer details saved.");
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const a = order?.shippingAddress;
  const placed = order && !["awaiting_payment", "expired"].includes(order.status);

  return (
    <div className="gad-order-drawer-backdrop" onMouseDown={onClose}>
      <aside className="gad-order-drawer" onMouseDown={(event) => event.stopPropagation()}>
        <div className="gad-order-drawer-header">
          <div>
            <span className="gad-orders-eyebrow">ORDER DETAILS</span>
            <h2>{order?.orderNumber || "…"}<span>.</span></h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close order details"><X size={20} /></button>
        </div>

        {!order ? (
          <p>{error || "Loading order…"}</p>
        ) : (
          <>
            <div className="gad-order-drawer-status-row">
              <span className={`gad-order-status-pill ${statusClass(order.status)}`}>{statusLabel(order.status)}</span>
              <span><CalendarDays size={14} /> {formatDateTime(order.placedAt || order.createdAt)}</span>
            </div>

            {order.attention && (
              <p className="gad-orders-note" style={{ color: "#9b1c1c" }}><AlertTriangle size={14} /> {order.attention}</p>
            )}
            {message && <p className="gad-orders-note">{message}</p>}
            {error && <p className="gad-orders-note" style={{ color: "#9b1c1c" }}>{error}</p>}

            {order.flags?.duplicateOf?.length > 0 && (
              <p className="gad-order-warning">
                <AlertTriangle size={15} />
                <span>
                  <strong>Possible duplicate.</strong> Same phone number ordered the same product within 48 hours:{" "}
                  {order.flags.duplicateOf.join(", ")}. Confirm with the customer before shipping both.
                </span>
              </p>
            )}
            {order.flags?.addressIssue && (
              <p className="gad-order-warning">
                <AlertTriangle size={15} />
                <span>
                  <strong>Check the address.</strong> {order.flags.addressIssue}. Ask the customer for the full address and
                  use EDIT below before shipping.
                </span>
              </p>
            )}

            {(order.offer?.gift || order.offer?.voucherCode || order.offer?.fastDelivery) && (
              <p className="gad-order-warning gad-order-offer">
                <Gift size={15} />
                <span>
                  <strong>Prepaid offer order.</strong>
                  {order.offer.fastDelivery && " Express delivery was promised — ship this one first."}
                  {order.offer.gift && " Put the surprise gift in the parcel."}
                  {order.offer.voucherCode &&
                    ` Customer was sent voucher ${order.offer.voucherCode} (₹${Number(order.offer.voucherAmount || 0).toLocaleString("en-IN")} off the next order).`}
                </span>
              </p>
            )}

            {placed && ["pending", "processing"].includes(order.status) && (
              <section className="gad-order-detail-section">
                <h3><ShieldCheck size={16} /> CONFIRM ORDER</h3>
                {order.codConfirmedAt ? (
                  <p className="gad-order-confirmed">
                    <CheckCircle2 size={16} /> Confirmed with the customer on {formatDateTime(order.codConfirmedAt)}.
                  </p>
                ) : (
                  <p style={{ fontSize: 13, opacity: 0.8 }}>
                    {order.payment.method === "cod"
                      ? "Cash on Delivery — confirm the order and address with the customer before shipping. This cuts returned parcels (RTO)."
                      : "Optional: confirm the delivery address with the customer before shipping."}
                  </p>
                )}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <a
                    className="gad-orders-export"
                    href={whatsappLink(order)}
                    target="_blank"
                    rel="noreferrer"
                    style={{ background: "#1f8f4e", borderColor: "#1f8f4e", color: "#fff" }}
                  >
                    <MessageCircle size={15} /> CONFIRM ON WHATSAPP
                  </a>
                  <a className="gad-orders-export" href={`tel:+91${order.customer.phone}`}>
                    <Phone size={15} /> CALL
                  </a>
                  <button
                    type="button"
                    className="gad-orders-export"
                    disabled={busy}
                    onClick={() =>
                      save(
                        { confirmed: !order.codConfirmedAt },
                        order.codConfirmedAt ? "Confirmation removed." : "Marked as confirmed.",
                      )
                    }
                  >
                    <CheckCircle2 size={15} /> {order.codConfirmedAt ? "UNDO CONFIRMED" : "MARK CONFIRMED"}
                  </button>
                </div>
              </section>
            )}

            {placed ? (
              <section className="gad-order-update-section">
                <label htmlFor="gad-order-status-select">UPDATE ORDER STATUS</label>
                <select
                  id="gad-order-status-select"
                  value={order.status}
                  disabled={busy}
                  onChange={(event) => changeStatus(event.target.value)}
                >
                  {STATUS_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <p>The customer gets an email when an order is shipped, out for delivery, delivered or cancelled.</p>
              </section>
            ) : (
              <section className="gad-order-update-section">
                <p>This UPI checkout was never paid, so it isn't a real order yet.</p>
                <button type="button" className="gad-orders-export" disabled={busy} onClick={recheck}>
                  CHECK PAYMENT WITH RAZORPAY
                </button>
              </section>
            )}

            {placed && <CourierSections order={order} onUpdated={(fresh) => { apply(fresh); onChanged(); }} />}

            <section className="gad-order-detail-section">
              <h3><Truck size={16} /> SHIPPING / TRACKING (MANUAL)</h3>
              {[
                ["courier", "Courier (e.g. Delhivery)"],
                ["awb", "Tracking number / AWB"],
                ["trackingUrl", "Tracking link (https://…)"],
              ].map(([key, label]) => (
                <input
                  key={key}
                  placeholder={label}
                  value={shipping[key]}
                  onChange={(event) => setShipping({ ...shipping, [key]: event.target.value })}
                  style={{ width: "100%", height: 42, margin: "4px 0", padding: "0 12px", borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", fontSize: 15 }}
                />
              ))}
              <button type="button" className="gad-orders-export" disabled={busy} onClick={() => save({ shipping }, "Shipping details saved.")}>
                <Save size={15} /> SAVE TRACKING
              </button>
              <p style={{ fontSize: 12, opacity: 0.7 }}>Tip: fill these in first, then set the status to Shipped — the email will include them.</p>
            </section>

            <section className="gad-order-detail-section">
              <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <UserRound size={16} /> CUSTOMER INFORMATION
                {!editing && (
                  <button type="button" className="gad-order-edit-link" onClick={startEdit}>
                    <Pencil size={13} /> EDIT
                  </button>
                )}
              </h3>
              <div className="gad-order-customer-detail"><strong>{customerName(order.customer)}</strong></div>
              {!editing && (order.customer.email ? (
                <p><Mail size={15} /> <a href={`mailto:${order.customer.email}`}>{order.customer.email}</a></p>
              ) : (
                <p>
                  <Mail size={15} /> <span style={{ opacity: 0.7 }}>No email given at checkout.</span>{" "}
                  <button type="button" className="gad-order-edit-link" onClick={startEdit}>
                    <Pencil size={13} /> ADD EMAIL
                  </button>
                </p>
              ))}
              {!editing ? (
                <>
                  <p><Phone size={15} /> <a href={`tel:+91${order.customer.phone}`}>+91 {order.customer.phone}</a></p>
                  <p>
                    <MapPin size={15} /> {a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} – {a.pincode}
                  </p>
                </>
              ) : (
                <form className="gad-order-edit-form" onSubmit={saveContact}>
                  <label>
                    Email (optional, e.g. sent on WhatsApp)
                    <input
                      type="email"
                      value={contact.email}
                      placeholder="customer@example.com"
                      autoComplete="off"
                      onChange={(e) => setContact({ ...contact, email: e.target.value })}
                    />
                  </label>
                  {placed && contact.email.trim() && (
                    <label style={{ display: "flex", alignItems: "center", gap: 8, flexDirection: "row" }}>
                      <input
                        type="checkbox"
                        checked={sendConfirmation}
                        onChange={(e) => setSendConfirmation(e.target.checked)}
                        style={{ width: "auto" }}
                      />
                      Send the order confirmation email to this address now
                    </label>
                  )}
                  <label>
                    Mobile number
                    <input value={contact.phone} inputMode="numeric" onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
                  </label>
                  <label>
                    Address line 1 (house / flat, street)
                    <input value={contact.line1} onChange={(e) => setContact({ ...contact, line1: e.target.value })} />
                  </label>
                  <label>
                    Address line 2 (area, landmark)
                    <input value={contact.line2} onChange={(e) => setContact({ ...contact, line2: e.target.value })} />
                  </label>
                  <div className="gad-order-edit-row">
                    <label>
                      City
                      <input value={contact.city} onChange={(e) => setContact({ ...contact, city: e.target.value })} />
                    </label>
                    <label>
                      PIN code
                      <input value={contact.pincode} inputMode="numeric" maxLength={6} onChange={(e) => setContact({ ...contact, pincode: e.target.value })} />
                    </label>
                  </div>
                  <label>
                    State
                    <select value={contact.state} onChange={(e) => setContact({ ...contact, state: e.target.value })}>
                      {STATES.map((state) => <option key={state} value={state}>{state}</option>)}
                    </select>
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="submit" className="gad-orders-export" disabled={busy}>
                      <Save size={15} /> {sendConfirmation && placed && contact.email.trim() ? "SAVE & SEND EMAIL" : "SAVE"}
                    </button>
                    <button type="button" className="gad-orders-export" disabled={busy} onClick={() => setEditing(false)} style={{ background: "transparent", color: "inherit" }}>
                      CANCEL
                    </button>
                  </div>
                  <p style={{ fontSize: 12, opacity: 0.7 }}>
                    Saving the email also sends the shipped / delivered emails to it later. Address changes don't email the
                    customer; save them before sending the order to Shipway or Shiprocket.
                  </p>
                </form>
              )}
            </section>

            <section className="gad-order-detail-section">
              <h3><ShoppingBag size={16} /> ITEMS ORDERED</h3>
              <div className="gad-order-item-list">
                {order.items.map((item, index) => (
                  <div className="gad-order-item" key={`${item.sku}-${index}`}>
                    {item.image ? <img src={imageUrl(item.image)} alt={item.name} /> : <span />}
                    <div className="gad-order-item-copy">
                      <strong>{item.name}</strong>
                      <span>SKU / {item.sku}{item.color ? ` · ${item.color}` : ""}</span>
                      <small>Qty: {item.quantity} × {money(item.price)}</small>
                    </div>
                    <b>{money(item.price * item.quantity)}</b>
                  </div>
                ))}
              </div>
            </section>

            <section className="gad-order-detail-section">
              <h3><CreditCard size={16} /> PAYMENT & SOURCE</h3>
              <div className="gad-order-meta-row"><span>Payment</span><strong>{paymentLabel(order.payment)}</strong></div>
              {order.payment.paymentId && (
                <div className="gad-order-meta-row"><span>Razorpay ID</span><strong>{order.payment.paymentId}</strong></div>
              )}
              <div className="gad-order-meta-row"><span>Order source</span><strong>{order.source}</strong></div>
              {order.payment.method === "upi" && ["paid", "refunded"].includes(order.payment.status) && (
                <button
                  type="button"
                  className="gad-orders-export"
                  disabled={busy}
                  onClick={() =>
                    save({ refunded: order.payment.status !== "refunded" }, "Refund status updated.")
                  }
                >
                  {order.payment.status === "refunded" ? "UNDO REFUNDED" : "MARK AS REFUNDED"}
                </button>
              )}
            </section>

            <section className="gad-order-total-breakdown">
              <div><span>Subtotal</span><strong>{money(order.subtotal)}</strong></div>
              {order.couponDiscount > 0 && <div><span>Coupon {order.coupon?.code}</span><strong>−{money(order.couponDiscount)}</strong></div>}
              {order.discount > 0 && <div><span>{order.payment?.method === "cod" ? "COD" : order.payment?.seasonSalePrice ? "Season sale" : "UPI"} discount{order.payment?.discountPercent ? ` (${order.payment.discountPercent}%)` : ""}</span><strong>−{money(order.discount)}</strong></div>}
              <div><span>Shipping</span><strong>{order.shippingFee ? money(order.shippingFee) : "FREE"}</strong></div>
              <div className="grand-total"><span>ORDER TOTAL</span><strong>{money(order.total)}</strong></div>
            </section>

            <section className="gad-order-detail-section">
              <h3>INTERNAL NOTE</h3>
              <textarea
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Only visible to you"
                style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", fontSize: 15 }}
              />
              <button type="button" className="gad-orders-export" disabled={busy} onClick={() => save({ adminNote: note }, "Note saved.")}>
                <Save size={15} /> SAVE NOTE
              </button>
            </section>

            {placed && (
              <section className="gad-order-detail-section">
                <h3><Send size={16} /> EMAILS</h3>
                {(order.emails || []).slice(-6).reverse().map((entry, index) => (
                  <div className="gad-order-meta-row" key={index}>
                    <span>{entry.type} · {formatDateTime(entry.at)}</span>
                    <strong style={{ color: entry.ok ? "#1d7a3a" : "#9b1c1c" }}>{entry.ok ? "Sent" : "Failed"}</strong>
                  </div>
                ))}
                {!order.emails?.length && <p>No emails sent yet (is SMTP set up in backend/.env?).</p>}
                <button type="button" className="gad-orders-export" disabled={busy} onClick={resend}>
                  <Send size={15} /> RESEND CONFIRMATION EMAIL
                </button>
              </section>
            )}

            <section className="gad-order-detail-section">
              <h3>HISTORY</h3>
              {[...order.timeline].reverse().map((entry, index) => (
                <div className="gad-order-meta-row" key={index}>
                  <span>{formatDateTime(entry.at)}</span>
                  <strong>{entry.message}</strong>
                </div>
              ))}
            </section>

            <section className="gad-order-detail-section">
              <h3 style={{ color: "#9b1c1c" }}><Trash2 size={16} /> DELETE ORDER</h3>
              <p className="gad-orders-note">Removes this order for good. Use it for test or spam orders. For a real order that won't ship, set the status to Cancelled instead — that keeps the record and emails the customer.</p>
              <button type="button" className="gad-orders-export" disabled={busy} onClick={remove} style={{ background: "#9b1c1c", borderColor: "#9b1c1c", color: "#fff" }}>
                <Trash2 size={15} /> DELETE ORDER
              </button>
            </section>
          </>
        )}
      </aside>
    </div>
  );
}

// Courier services the admin panel can ship with. Same flow for each.
const COURIER_SERVICES = [
  { key: "shipway", name: "Shipway", label: "SHIPWAY", base: "", dashboard: "https://app.shipway.com/", orderNoField: "shipwayOrderId", modeVar: "SHIPWAY_MODE", where: "the Shipway dashboard (New Orders)" },
  { key: "shiprocket", name: "Shiprocket", label: "SHIPROCKET", base: "shiprocket/", dashboard: "https://app.shiprocket.in/seller/orders/new", orderNoField: "shiprocketOrderNo", modeVar: "SHIPROCKET_MODE", where: "the Shiprocket dashboard (Orders → New → Ship Now)" },
];

// Shows a section for each courier service — or, once the order is with one of them, only that one.
function CourierSections({ order, onUpdated }) {
  const ship = order.shipping || {};
  const active = COURIER_SERVICES.some((s) => s.key === ship.provider) && (ship.pushedAt || ship.awb) && ship.testMode !== "mock"
    ? ship.provider
    : null;
  return COURIER_SERVICES.filter((s) => !active || s.key === active).map((service) => (
    <CourierSection key={service.key} order={order} onUpdated={onUpdated} provider={service} />
  ));
}

// One courier service: push order, courier + AWB + label, manifest, pickup, live tracking.
function CourierSection({ order, onUpdated, provider: P }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const ship = order.shipping || {};
  const shippable = ["pending", "processing", "shipped"].includes(order.status);
  const isMine = ship.provider === P.key;
  const otherAwb = Boolean(ship.awb && !isMine);
  const sent = Boolean(isMine && ship.pushedAt && ship.testMode !== "mock");
  const canSend = shippable && !otherAwb && !ship.awb && !sent;
  const waitingForCourier = sent && !ship.awb && shippable;
  // Booked from here but the manifest / pickup step failed: offer to finish it.
  const unfinished = Boolean(isMine && ship.awb && !ship.pickupDate && ship.labelUrl && ship.lastError && shippable);

  // Optional: book the courier from here instead of the courier service's dashboard.
  const [showBooking, setShowBooking] = useState(false);
  const [courierInfo, setCourierInfo] = useState(null);
  const [courierError, setCourierError] = useState("");
  const [loadingCouriers, setLoadingCouriers] = useState(false);
  const [carrierId, setCarrierId] = useState("auto");

  // Parcel (weight + box) sent to the courier service — filled in from the products, editable here.
  const parcelFrom = (p = {}) => ({
    weightKg: p.weightKg ?? "",
    lengthCm: p.lengthCm ?? "",
    breadthCm: p.breadthCm ?? "",
    heightCm: p.heightCm ?? "",
  });
  const [parcel, setParcel] = useState(() => parcelFrom(order.parcel));
  useEffect(() => {
    setParcel(parcelFrom(order.parcel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order._id, order.parcel?.weightKg, order.parcel?.lengthCm, order.parcel?.breadthCm, order.parcel?.heightCm]);
  const parcelReady = ["weightKg", "lengthCm", "breadthCm", "heightCm"].every((key) => Number(parcel[key]) > 0);
  const boxKg = parcelReady ? (parcel.lengthCm * parcel.breadthCm * parcel.heightCm) / 5000 : 0;
  const chargedKg = parcelReady ? Math.max(Number(parcel.weightKg), boxKg) : 0;
  const parcelBody = () => (parcelReady ? {
    weightKg: Number(parcel.weightKg),
    lengthCm: Number(parcel.lengthCm),
    breadthCm: Number(parcel.breadthCm),
    heightCm: Number(parcel.heightCm),
  } : null);

  const call = async (kind, path, body) => {
    setBusy(kind);
    setError("");
    setNote("");
    try {
      const result = await adminFetch(`/orders/${order._id}/${path}`, { method: "POST", ...(body ? { body } : {}) });
      onUpdated(result.order);
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy("");
    }
  };

  const send = () => {
    if (!parcelReady) {
      setError("Please fill in the parcel weight and box size first.");
      return;
    }
    if (!window.confirm(`Send this order to ${P.name}?\n\nParcel: ${parcel.weightKg} kg · ${parcel.lengthCm}×${parcel.breadthCm}×${parcel.heightCm} cm\n\nIt is only ADDED to your ${P.name} account — no courier is booked, nothing is charged and no pickup is scheduled. You can book the courier later in ${P.name}.`)) return;
    call("send", `${P.base}send`, { parcel: parcelBody() });
  };

  // SEND AGAIN: first show the parcel box, then send once the admin confirms.
  const [resending, setResending] = useState(false);
  const sendAgain = async () => {
    if (!parcelReady) {
      setError("Please fill in the parcel weight and box size first.");
      return;
    }
    if (!window.confirm(`Send this order to ${P.name} again?\n\nParcel: ${parcel.weightKg} kg · ${parcel.lengthCm}×${parcel.breadthCm}×${parcel.heightCm} cm\n\nOnly do this if you cancelled or deleted it in ${P.name} — otherwise it may appear there twice.`)) return;
    const result = await call("send", `${P.base}send`, { resend: true, parcel: parcelBody() });
    if (result) {
      setResending(false);
      setNote(`Sent to ${P.name} again.`);
    }
  };

  const sync = async (silent = false) => {
    const result = await call("sync", `${P.base}sync`);
    if (result?.removed) {
      setNote(`This order was cancelled or deleted in ${P.name} — you can send it again.`);
    } else if (result && !silent) {
      setNote(result.linked ? "Tracking number found and linked." : `No courier booked in ${P.name} yet.`);
    }
  };

  // Opening an order that's waiting in the courier service checks whether a courier was booked there.
  useEffect(() => {
    if (waitingForCourier) sync(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order._id]);

  const loadCouriers = useCallback(async () => {
    setLoadingCouriers(true);
    setCourierError("");
    try {
      const p = parcelBody();
      const query = p ? `?${new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)]))}` : "";
      const result = await adminFetch(`/orders/${order._id}/${P.base}couriers${query}`);
      setCourierInfo(result);
      setCarrierId(result.couriers?.[0]?.id || "auto");
    } catch (err) {
      setCourierError(err.message);
    } finally {
      setLoadingCouriers(false);
    }
  }, [order._id, P.base, parcel.weightKg, parcel.lengthCm, parcel.breadthCm, parcel.heightCm]);

  useEffect(() => {
    if (showBooking && !courierInfo) loadCouriers();
  }, [showBooking, courierInfo, loadCouriers]);

  const live = courierInfo?.mode === "live";
  const picked = courierInfo?.couriers?.find((c) => c.id === carrierId);
  const priceText = (c) => (c.charge ? ` — ₹${c.charge}${c.rtoCharge ? ` (RTO ₹${c.rtoCharge})` : ""}` : "");

  const book = () => {
    const courierLine = picked ? `\nCourier: ${picked.name}${priceText(picked)}` : `\nCourier: ${P.name} recommended`;
    if (!window.confirm(`Book the courier from here?${courierLine}\n\nThis charges your ${P.name} wallet, makes the label and schedules a pickup.`)) return;
    call("ship", `${P.base}ship`, { carrierId: live ? carrierId : "", parcel: parcelBody() });
  };

  const row = (label, value) =>
    value ? (
      <div className="gad-order-meta-row">
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    ) : null;

  return (
    <section className="gad-order-detail-section">
      <h3><Truck size={16} /> {P.label}</h3>
      {isMine && ship.testMode && (
        <p className="gad-orders-note">
          {ship.testMode === "mock" ? `TEST — nothing was sent to ${P.name}.` : `TEST — added in ${P.name} only.`}
        </p>
      )}

      {otherAwb && <p>Has a tracking number ({ship.awb}) that wasn't made by {P.name}.</p>}
      {!otherAwb && !sent && !ship.awb && (
        <p>{shippable ? `Not sent to ${P.name} yet.` : `Only Pending, Processing or Shipped orders can be sent to ${P.name}.`}</p>
      )}

      {waitingForCourier && (
        <div className="gad-ship-waiting">
          <strong>✓ In your {P.name} account</strong>
          {ship[P.orderNoField] && <span>{P.name} order no.: <b>{ship[P.orderNoField]}</b></span>}
          <span>
            Book the courier in {P.where}. The tracking number appears here automatically —
            or click CHECK NOW.
          </span>
        </div>
      )}

      {isMine && ship.awb && (
        <>
          {row("Status", ship.providerStatus)}
          {row("Courier", ship.courier)}
          {row("AWB", ship.awb)}
          {row("Pickup", ship.pickupDate)}
          {row("Expected", ship.etd)}
        </>
      )}

      {note && <p className="gad-orders-note">{note}</p>}
      {ship.lastError && !error && (!sent || unfinished) && <p className="gad-orders-note" style={{ color: "#9b1c1c" }}>{ship.lastError}</p>}
      {error && <p className="gad-orders-note" style={{ color: "#9b1c1c" }}>{error}</p>}

      {(canSend || (resending && waitingForCourier) || (showBooking && !ship.awb)) && (
        <div className="gad-ship-parcel">
          <div className="gad-ship-parcel-head">
            <strong>PARCEL</strong>
            <span>
              {order.parcel?.source === "order"
                ? "Saved for this order"
                : "Standard parcel for every order — change it here if this one is different"}
            </span>
          </div>
          <div className="gad-ship-parcel-grid">
            {[
              ["weightKg", "Weight (kg)", "0.01"],
              ["lengthCm", "Length (cm)", "0.5"],
              ["breadthCm", "Breadth (cm)", "0.5"],
              ["heightCm", "Height (cm)", "0.5"],
            ].map(([key, label, step]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min="0"
                  step={step}
                  value={parcel[key]}
                  onChange={(event) => {
                    setParcel({ ...parcel, [key]: event.target.value });
                    setCourierInfo(null);
                  }}
                />
              </label>
            ))}
          </div>
          {parcelReady && (
            <p className="gad-orders-note" style={{ margin: 0 }}>
              Box weight {boxKg.toFixed(2)} kg · courier charges <strong>{chargedKg.toFixed(2)} kg</strong> (the higher of the two)
            </p>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {canSend && (
          <button type="button" className="gad-orders-export" disabled={!!busy} onClick={send}>
            <Truck size={15} /> {busy === "send" ? "SENDING…" : `SEND TO ${P.label}`}
          </button>
        )}
        {waitingForCourier && (
          <>
            <a className="gad-orders-export" href={P.dashboard} target="_blank" rel="noreferrer">
              OPEN {P.label}
            </a>
            <button type="button" className="gad-orders-export" disabled={!!busy} onClick={() => sync(false)}>
              {busy === "sync" ? "CHECKING…" : "CHECK NOW"}
            </button>
            {!resending ? (
              <button type="button" className="gad-orders-export gad-orders-export-outline" disabled={!!busy} onClick={() => setResending(true)}>
                SEND AGAIN
              </button>
            ) : (
              <>
                <button type="button" className="gad-orders-export" disabled={!!busy} onClick={sendAgain}>
                  {busy === "send" ? "SENDING…" : "CONFIRM & SEND AGAIN"}
                </button>
                <button type="button" className="gad-orders-export gad-orders-export-outline" disabled={!!busy} onClick={() => setResending(false)}>
                  CANCEL
                </button>
              </>
            )}
          </>
        )}
        {unfinished && (
          <button type="button" className="gad-orders-export" disabled={!!busy} onClick={() => call("ship", `${P.base}ship`, {})}>
            {busy === "ship" ? "RETRYING…" : "FINISH PICKUP"}
          </button>
        )}
        {ship.awb && ship.testMode !== "mock" && (
          <button type="button" className="gad-orders-export" disabled={!!busy} onClick={() => call("track", "tracking")}>
            {busy === "track" ? "REFRESHING…" : "REFRESH TRACKING"}
          </button>
        )}
        {ship.labelUrl && <a className="gad-orders-export" href={ship.labelUrl} target="_blank" rel="noreferrer">PRINT LABEL</a>}
        {ship.trackingUrl && <a className="gad-orders-export" href={ship.trackingUrl} target="_blank" rel="noreferrer">TRACK</a>}
      </div>

      {/* Optional: book the courier from the admin panel instead */}
      {shippable && !otherAwb && !ship.awb && (
        <div style={{ marginTop: 12 }}>
          {!showBooking ? (
            <button type="button" className="gad-order-edit-link" style={{ marginLeft: 0 }} onClick={() => setShowBooking(true)}>
              OR BOOK THE COURIER FROM HERE
            </button>
          ) : (
            <div className="gad-ship-courier">
              {loadingCouriers && <p className="gad-orders-note">Checking couriers for PIN {order.shippingAddress?.pincode}…</p>}
              {courierError && (
                <p className="gad-orders-note" style={{ color: "#9b1c1c" }}>
                  {courierError}{" "}
                  <button type="button" className="gad-order-edit-link" onClick={loadCouriers}>RETRY</button>
                </p>
              )}
              {courierInfo && !live && (
                <p className="gad-orders-note">Booking a courier works only with {P.modeVar}=live.</p>
              )}
              {live && !loadingCouriers && (
                <>
                  {courierInfo.warehouse && (
                    <p className="gad-orders-note">
                      Pickup from: <strong>{courierInfo.warehouse.title || `Warehouse ${courierInfo.warehouse.id}`}</strong>
                      {courierInfo.warehouse.pincode ? ` · ${courierInfo.warehouse.city} ${courierInfo.warehouse.pincode}` : ""}
                    </p>
                  )}
                  <label className="gad-ship-courier-label" htmlFor={`courier-${P.key}-${order._id}`}>
                    COURIER
                    <button type="button" className="gad-order-edit-link" onClick={loadCouriers}>REFRESH</button>
                  </label>
                  <select id={`courier-${P.key}-${order._id}`} value={carrierId} onChange={(event) => setCarrierId(event.target.value)}>
                    {courierInfo.couriers.map((c, index) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{priceText(c)}{index === 0 && c.charge ? " · cheapest" : ""}
                      </option>
                    ))}
                    <option value="auto">Let {P.name} choose (recommended courier)</option>
                  </select>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="gad-orders-export" disabled={!!busy} onClick={book}>
                      <Truck size={15} /> {busy === "ship" ? "BOOKING…" : "BOOK COURIER + PICKUP"}
                    </button>
                    <button type="button" className="gad-order-edit-link" onClick={() => setShowBooking(false)}>CLOSE</button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {ship.events?.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {ship.events.slice(0, 6).map((event, index) => (
            <div className="gad-order-meta-row" key={index}>
              <span>{event.date}{event.location ? ` · ${event.location}` : ""}</span>
              <strong>{event.status}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// WhatsApp chat with the customer, order details already typed in.
function whatsappLink(order) {
  const a = order.shippingAddress || {};
  const items = order.items.map((item) => `${item.name}${item.quantity > 1 ? ` x${item.quantity}` : ""}`).join(", ");
  const advance = order.payment.advancePaidAt ? order.payment.advance || 0 : 0;
  const pay =
    order.payment.method === "cod"
      ? advance
        ? `${money(order.total)} — ${money(advance)} paid online, ${money(order.total - advance)} Cash on Delivery`
        : `${money(order.total)} Cash on Delivery`
      : `${money(order.total)} (paid online)`;
  const text = [
    `Hi ${order.customer.firstName}, this is GADGETÉ (coolgadgetshub.in).`,
    `Please confirm your order ${order.orderNumber}:`,
    `• ${items}`,
    `• ${pay}`,
    `• Delivery to: ${[a.line1, a.line2, a.city, a.state].filter(Boolean).join(", ")} – ${a.pincode}`,
    ``,
    `Reply YES to confirm, or send the correct full address (house no., street, area, landmark).`,
  ].join("\n");
  return `https://wa.me/91${order.customer.phone}?text=${encodeURIComponent(text)}`;
}

// Address for the list: leaves out lines that are just a phone number
// (the phone has its own column); the CHECK ADDRESS tag still flags them.
function AddressLines({ order }) {
  const a = order.shippingAddress;
  if (!a) return "—";
  const phoneOnly = (value) => /^\+?[\d\s-]{10,15}$/.test(String(value || "").trim());
  const street = [a.line1, a.line2].filter((value) => value && !phoneOnly(value)).join(", ");
  return (
    <>
      {street ? <span>{street}</span> : <span className="gad-order-address-missing">No street address given</span>}
      <small>
        {a.city}, {a.state} – {a.pincode}
      </small>
    </>
  );
}

// Orders list: is this order with Shiprocket / Shipway yet, and is a courier booked?
const SHIP_SERVICES = { shiprocket: "SHIPROCKET", shipway: "SHIPWAY" };
function ShippingTag({ order }) {
  const ship = order.shipping || {};
  const service = SHIP_SERVICES[ship.provider];
  // Courier's short name ("Xpressbees Surface 2kg" -> "Xpressbees"); the AWB is in the tooltip.
  const courier = (ship.courier || "").split(/\s+/)[0];
  const tip = [ship.courier, ship.awb && `AWB ${ship.awb}`, ship.providerStatus].filter(Boolean).join(" · ");
  let label;
  let tone;
  let detail;
  if (service && ship.testMode) {
    [label, tone] = [`${service} TEST`, "muted"];
  } else if (service && ship.awb) {
    [label, tone, detail] = [service, "ok", courier];
  } else if (service && ship.pushedAt) {
    [label, tone, detail] = [`IN ${service}`, "warn", "not booked"];
  } else if (ship.awb) {
    [label, tone, detail] = ["MANUAL", "ok", courier];
  } else if (["pending", "processing", "shipped"].includes(order.status)) {
    [label, tone] = ["NOT SENT", "danger"];
  } else {
    return null;
  }
  return (
    <span className="gad-order-ship" title={tip || "Not sent to Shiprocket or Shipway yet"}>
      <span className={`gad-order-chip ${tone}`}>{label}</span>
      {detail && <small>{detail}</small>}
    </span>
  );
}

// Small tags under the customer name in the orders list.
function OrderChips({ order }) {
  const chips = [];
  if (order.flags?.duplicateOf?.length) chips.push(["DUPLICATE?", "danger", `Also ordered: ${order.flags.duplicateOf.join(", ")}`]);
  if (order.flags?.addressIssue) chips.push(["CHECK ADDRESS", "warn", order.flags.addressIssue]);
  if (order.offer?.fastDelivery && ["pending", "processing"].includes(order.status)) {
    chips.push(["⚡ SHIP FAST", "warn", "Prepaid order promised express delivery — ship it first"]);
  }
  if (order.offer?.gift && !["delivered", "cancelled"].includes(order.status)) {
    chips.push(["🎁 ADD GIFT", "ok", "Prepaid campaign order — put the surprise gift in the parcel"]);
  }
  if (["pending", "processing"].includes(order.status)) {
    if (order.codConfirmedAt) chips.push(["CONFIRMED", "ok", "Confirmed with the customer"]);
    else if (order.payment?.method === "cod") chips.push(["NOT CONFIRMED", "muted", "COD order not confirmed yet"]);
  }
  if (!chips.length) return null;
  return (
    <span className="gad-order-chips">
      {chips.map(([label, tone, title]) => (
        <span key={label} className={`gad-order-chip ${tone}`} title={title}>{label}</span>
      ))}
    </span>
  );
}

export default AdminOrders;
