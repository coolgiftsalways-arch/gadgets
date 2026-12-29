import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Package,
  Plus,
  Download,
  SlidersHorizontal,
  ChevronDown,
  X,
  Pencil,
  Trash2,
  Eye,
  ImagePlus,
  Boxes,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Save,
  GripVertical,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { adminFetch, imageUrl, money, uploadPhoto, uploadVideo } from "./api";
import "../Admincss/AdminProducts.css";

// Rows only move up and down while dragging.
const lockToVertical = ({ transform }) => ({ ...transform, x: 0 });

// One draggable table row. children gets the props for the drag handle.
function SortableRow({ id, disabled, children }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled,
  });
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 5 : undefined,
  };
  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={isDragging ? "gad-product-row-dragging" : undefined}
    >
      {children({
        handleRef: setActivatorNodeRef,
        handleProps: { ...attributes, ...listeners },
        isDragging,
      })}
    </tr>
  );
}

const emptyForm = {
  name: "",
  sku: "",
  category: "Other",
  price: "",
  compareAtPrice: "",
  stock: "",
  status: "active",
  images: [],
  videos: [],
  label: "",
  description: "",
  colors: "",
  sizes: "",
  soldOutSizes: "",
  features: "",
  sortOrder: "",
  shipWeight: "",
  shipLength: "",
  shipBreadth: "",
  shipHeight: "",
};

// "IND 6, IND 7, IND 8" -> ["IND 6", "IND 7", "IND 8"] (duplicates removed)
const toList = (text) => [
  ...new Set(
    String(text || "")
      .split(",")
      .map((part) => part.trim().replace(/\s+/g, " "))
      .filter(Boolean),
  ),
];

// One-click size sets for the admin form (Indian sizes).
const SIZE_PRESETS = [
  ["Footwear IND 5–11", "IND 5, IND 6, IND 7, IND 8, IND 9, IND 10, IND 11"],
  ["Footwear IND 6–10", "IND 6, IND 7, IND 8, IND 9, IND 10"],
  ["Clothing XS–XXL", "XS, S, M, L, XL, XXL"],
];

const displayStatus = (product) =>
  product.status === "draft"
    ? "Draft"
    : product.stock === 0
      ? "Out of stock"
      : "Active";

const AdminProducts = () => {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(["Other"]);
  const [threshold, setThreshold] = useState(5);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [statusFilter, setStatusFilter] = useState("All status");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [viewProduct, setViewProduct] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const [videoProgress, setVideoProgress] = useState(null); // null = not uploading

  const load = useCallback(async () => {
    try {
      const data = await adminFetch("/products");
      setProducts(data.products);
      setCategories(data.categories);
      setThreshold(data.lowStockThreshold);
      setPageError("");
    } catch (err) {
      setPageError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totalStock = products.reduce((sum, p) => sum + p.stock, 0);
  const lowStock = products.filter(
    (p) => p.stock > 0 && p.stock <= threshold,
  ).length;
  const outOfStock = products.filter((p) => p.stock === 0).length;
  const inventoryValue = products.reduce(
    (sum, p) => sum + p.price * p.stock,
    0,
  );

  const filteredProducts = useMemo(() => {
    const searchText = query.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch = [product.name, product.sku, product.category]
        .join(" ")
        .toLowerCase()
        .includes(searchText);
      const matchesCategory =
        categoryFilter === "All categories" ||
        product.category === categoryFilter;
      const matchesStatus =
        statusFilter === "All status" ||
        displayStatus(product) === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [products, query, categoryFilter, statusFilter]);

  const openAddModal = () => {
    setEditingId(null);
    setForm({ ...emptyForm, category: "Other" });
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingId(product._id);
    setForm({
      name: product.name,
      sku: product.sku,
      category: product.category,
      price: String(product.price),
      compareAtPrice: product.compareAtPrice
        ? String(product.compareAtPrice)
        : "",
      stock: String(product.stock),
      status: product.status,
      images: product.images || [],
      videos: product.videos || [],
      label: product.label || "",
      description: product.description || "",
      colors: (product.colors || []).join(", "),
      sizes: (product.sizes || []).join(", "),
      soldOutSizes: (product.soldOutSizes || []).join(", "),
      features: (product.features || []).join("\n"),
      sortOrder: String(product.sortOrder ?? ""),
      shipWeight: product.shipping?.weightKg
        ? String(product.shipping.weightKg)
        : "",
      shipLength: product.shipping?.lengthCm
        ? String(product.shipping.lengthCm)
        : "",
      shipBreadth: product.shipping?.breadthCm
        ? String(product.shipping.breadthCm)
        : "",
      shipHeight: product.shipping?.heightCm
        ? String(product.shipping.heightCm)
        : "",
    });
    setFormError("");
    setModalOpen(true);
  };

  // ---------- Sr no: drag and drop / type a position ----------
  // Sr no is the product's place in the shop (1 = shown first).
  const [orderStatus, setOrderStatus] = useState("");
  const orderTimer = useRef(null);
  const reorderLocked =
    Boolean(query.trim()) ||
    categoryFilter !== "All categories" ||
    statusFilter !== "All status";
  const positionOf = useMemo(
    () => new Map(products.map((p, index) => [p._id, index + 1])),
    [products],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 120, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const saveOrder = async (next) => {
    setProducts(next); // show it straight away
    setOrderStatus("Saving order…");
    clearTimeout(orderTimer.current);
    try {
      await adminFetch("/products/order", {
        method: "PUT",
        body: { ids: next.map((p) => p._id) },
      });
      setProducts((current) =>
        current.map((p, index) => ({ ...p, sortOrder: index + 1 })),
      );
      setOrderStatus("✓ Order saved — the shop shows products in this order.");
      orderTimer.current = setTimeout(() => setOrderStatus(""), 3500);
    } catch (err) {
      setOrderStatus("");
      setPageError(`Couldn't save the order: ${err.message}`);
      load();
    }
  };

  useEffect(() => () => clearTimeout(orderTimer.current), []);

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const from = products.findIndex((p) => p._id === active.id);
    const to = products.findIndex((p) => p._id === over.id);
    if (from < 0 || to < 0) return;
    saveOrder(arrayMove(products, from, to));
  };

  // Sr no typed in the table: move the product to that place.
  const savePosition = (product, value) => {
    const wanted = Number.parseInt(value, 10);
    const from = products.findIndex((p) => p._id === product._id);
    if (!Number.isFinite(wanted) || from < 0) return;
    const to = Math.min(Math.max(wanted, 1), products.length) - 1;
    if (to === from) return;
    saveOrder(arrayMove(products, from, to));
  };

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/"))
      return setFormError("Please choose an image file.");

    setUploading(true);
    setFormError("");
    try {
      const url = await uploadPhoto(file, "product.jpg");
      setForm((current) => ({
        ...current,
        images: [...current.images, url].slice(0, 8),
      }));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleVideo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("video/"))
      return setFormError("Please choose a video file (MP4, MOV or WebM).");
    if (file.size > 100 * 1024 * 1024)
      return setFormError(
        "That video is over 100 MB. Please compress it first.",
      );

    setVideoProgress(0);
    setFormError("");
    try {
      const url = await uploadVideo(file, setVideoProgress);
      setForm((current) => ({
        ...current,
        videos: [...current.videos, url].slice(0, 4),
      }));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setVideoProgress(null);
    }
  };

  const removeVideo = (url) =>
    setForm((current) => ({
      ...current,
      videos: current.videos.filter((video) => video !== url),
    }));

  const removeImage = (url) =>
    setForm((current) => ({
      ...current,
      images: current.images.filter((image) => image !== url),
    }));

  const saveProduct = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || form.price === "" || form.stock === "") {
      return setFormError("Please fill in the product name, price and stock.");
    }

    const description = form.description.trim();
    const sizes = toList(form.sizes);
    // Only keep sold-out sizes that are actually in the size list.
    const soldOutSizes = toList(form.soldOutSizes).filter((size) =>
      sizes.includes(size),
    );
    const body = {
      name: form.name.trim(),
      category: form.category,
      price: Number(form.price),
      compareAtPrice:
        form.compareAtPrice === "" ? 0 : Number(form.compareAtPrice),
      stock: Number(form.stock),
      status: form.status,
      ...(form.sortOrder !== "" ? { sortOrder: Number(form.sortOrder) } : {}),
      images: form.images,
      videos: form.videos,
      label: form.label.trim(),
      description,
      shortDescription: description.split("\n")[0].slice(0, 160),
      colors: form.colors,
      sizes,
      soldOutSizes,
      features: form.features,
      shipping: {
        weightKg: form.shipWeight,
        lengthCm: form.shipLength,
        breadthCm: form.shipBreadth,
        heightCm: form.shipHeight,
      },
    };
    if (form.sku.trim()) body.sku = form.sku.trim();

    setSaving(true);
    setFormError("");
    try {
      if (editingId)
        await adminFetch(`/products/${editingId}`, { method: "PATCH", body });
      else await adminFetch("/products", { method: "POST", body });
      setModalOpen(false);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (
      !window.confirm(`Delete "${product.name}"? Past orders are not affected.`)
    )
      return;
    try {
      await adminFetch(`/products/${product._id}`, { method: "DELETE" });
      if (viewProduct?._id === product._id) setViewProduct(null);
      load();
    } catch (err) {
      alert(err.message);
    }
  };

  const exportProducts = () => {
    const rows = [
      [
        "Name",
        "SKU",
        "Category",
        "Price",
        "Compare at price",
        "Stock",
        "Status",
      ],
      ...filteredProducts.map((p) => [
        p.name,
        p.sku,
        p.category,
        p.price,
        p.compareAtPrice,
        p.stock,
        displayStatus(p),
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "gadgete-products.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="gad-products-page">
      <header className="gad-products-header">
        <div>
          <span className="gad-products-eyebrow">
            GADGETÉ / CATALOGUE CONTROL
          </span>
          <h1>
            PRODUCTS<span>.</span>
          </h1>
          <p>
            Add products, manage pricing, update images and keep stock in check.
          </p>
        </div>
        <div className="gad-products-header-actions">
          <button
            type="button"
            className="gad-products-export"
            onClick={exportProducts}
          >
            <Download size={15} /> EXPORT
          </button>
          <button
            type="button"
            className="gad-products-add"
            onClick={openAddModal}
          >
            <Plus size={17} /> ADD PRODUCT
          </button>
        </div>
      </header>

      <section className="gad-products-stats">
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon">
            <Package size={19} />
          </span>
          <small>TOTAL PRODUCTS</small>
          <strong>{products.length}</strong>
          <em>Products in catalogue</em>
        </article>
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon">
            <Boxes size={19} />
          </span>
          <small>TOTAL STOCK UNITS</small>
          <strong>{totalStock.toLocaleString("en-IN")}</strong>
          <em>Units currently in stock</em>
        </article>
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon warning">
            <AlertTriangle size={19} />
          </span>
          <small>LOW STOCK</small>
          <strong>{lowStock}</strong>
          <em>{threshold} units or fewer</em>
        </article>
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon danger">
            <XCircle size={19} />
          </span>
          <small>OUT OF STOCK</small>
          <strong>{outOfStock}</strong>
          <em>Needs restocking</em>
        </article>
      </section>

      <section className="gad-products-panel">
        <div className="gad-products-panel-heading">
          <div>
            <span className="gad-products-eyebrow">YOUR INVENTORY</span>
            <h2>
              ALL <span>PRODUCTS.</span>
            </h2>
            <p>Manage every item available in your GADGETÉ store.</p>
          </div>
          <div className="gad-products-inventory-value">
            <small>INVENTORY VALUE</small>
            <strong>{money(inventoryValue)}</strong>
          </div>
        </div>

        <div className="gad-products-toolbar">
          <label className="gad-products-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search product, SKU or category..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <label className="gad-products-filter">
            <SlidersHorizontal size={14} />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option>All categories</option>
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
          <label className="gad-products-filter">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option>All status</option>
              <option>Active</option>
              <option>Out of stock</option>
              <option>Draft</option>
            </select>
            <ChevronDown size={13} />
          </label>
        </div>

        {pageError && <p className="gad-product-form-error">{pageError}</p>}
        <p className="gad-products-order-hint" role="status">
          {orderStatus ||
            (reorderLocked
              ? "Clear the search and filters to drag products into a new order (typing a Sr no still works)."
              : "Drag ⠿ to change the order products appear in your shop, or type a Sr no.")}
        </p>

        <div className="gad-products-table-wrap">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[lockToVertical]}
            onDragEnd={handleDragEnd}
          >
            <table className="gad-products-table">
              <thead>
                <tr>
                  <th>SR NO · PRODUCT</th>
                  <th>SKU / CATEGORY</th>
                  <th>PRICE</th>
                  <th>STOCK</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <SortableContext
                items={filteredProducts.map((p) => p._id)}
                strategy={verticalListSortingStrategy}
              >
                <tbody>
                  {filteredProducts.map((product) => {
                    const status = displayStatus(product);
                    const position = positionOf.get(product._id);
                    return (
                      <SortableRow
                        key={product._id}
                        id={product._id}
                        disabled={reorderLocked}
                      >
                        {({ handleRef, handleProps }) => (
                          <>
                            <td>
                              <div className="gad-product-name-cell">
                                <button
                                  type="button"
                                  ref={handleRef}
                                  {...handleProps}
                                  className="gad-product-drag"
                                  disabled={reorderLocked}
                                  title={
                                    reorderLocked
                                      ? "Clear search and filters to drag"
                                      : "Drag to reorder"
                                  }
                                  aria-label={`Drag to move ${product.name}`}
                                >
                                  <GripVertical size={16} />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={products.length}
                                  className="gad-product-position"
                                  defaultValue={position}
                                  key={`${product._id}-${position}`}
                                  title="Sr no — 1 shows first in the shop. Type a number and press Enter to move it there."
                                  aria-label={`Sr no of ${product.name}`}
                                  onKeyDown={(event) =>
                                    event.key === "Enter" &&
                                    event.currentTarget.blur()
                                  }
                                  onBlur={(event) =>
                                    savePosition(
                                      product,
                                      event.currentTarget.value,
                                    )
                                  }
                                />
                                {product.images[0] ? (
                                  <img
                                    src={imageUrl(product.images[0])}
                                    alt={product.name}
                                  />
                                ) : (
                                  <span
                                    style={{
                                      width: 46,
                                      height: 46,
                                      display: "grid",
                                      placeItems: "center",
                                    }}
                                  >
                                    <Package size={20} />
                                  </span>
                                )}
                                <span>
                                  <strong>{product.name}</strong>
                                  <small>/{product.slug}</small>
                                </span>
                              </div>
                            </td>
                            <td>
                              <span className="gad-product-sku">
                                {product.sku}
                              </span>
                              <small className="gad-product-category">
                                {product.category}
                              </small>
                            </td>
                            <td>
                              <strong className="gad-product-price">
                                {money(product.price)}
                              </strong>
                              {product.compareAtPrice > product.price && (
                                <small className="gad-product-compare">
                                  {money(product.compareAtPrice)}
                                </small>
                              )}
                            </td>
                            <td>
                              <span
                                className={`gad-product-stock ${product.stock === 0 ? "empty" : product.stock <= threshold ? "low" : ""}`}
                              >
                                {product.stock} units
                              </span>
                            </td>
                            <td>
                              <span
                                className={`gad-product-status ${status.toLowerCase().replaceAll(" ", "-")}`}
                              >
                                {status}
                              </span>
                            </td>
                            <td>
                              <div className="gad-product-actions">
                                <button
                                  type="button"
                                  onClick={() => setViewProduct(product)}
                                  title="View product"
                                  aria-label="View product"
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(product)}
                                  title="Edit product"
                                  aria-label="Edit product"
                                >
                                  <Pencil size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="delete"
                                  onClick={() => deleteProduct(product)}
                                  title="Delete product"
                                  aria-label="Delete product"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </SortableRow>
                    );
                  })}
                </tbody>
              </SortableContext>
            </table>
          </DndContext>
          {!loading && filteredProducts.length === 0 && (
            <div className="gad-products-empty">
              <Package size={28} />
              <strong>No products found</strong>
              <span>Try another search or add a new product.</span>
            </div>
          )}
          {loading && (
            <div className="gad-products-empty">
              <strong>Loading products…</strong>
            </div>
          )}
        </div>
        <footer className="gad-products-table-footer">
          <span>
            Showing <strong>{filteredProducts.length}</strong> of{" "}
            <strong>{products.length}</strong> products
          </span>
          <span>GADGETÉ® PRODUCT CATALOGUE</span>
        </footer>
      </section>

      {(modalOpen || viewProduct) && (
        <div
          className="gad-product-modal-backdrop"
          onMouseDown={() => {
            setModalOpen(false);
            setViewProduct(null);
          }}
        >
          {modalOpen ? (
            <section
              className="gad-product-modal"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <header className="gad-product-modal-header">
                <div>
                  <span className="gad-products-eyebrow">
                    {editingId ? "UPDATE CATALOGUE ITEM" : "NEW CATALOGUE ITEM"}
                  </span>
                  <h2>
                    {editingId ? "EDIT PRODUCT" : "ADD PRODUCT"}
                    <span>.</span>
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </header>

              <form className="gad-product-form" onSubmit={saveProduct}>
                <div className="gad-product-form-grid">
                  <div className="gad-product-image-field">
                    <span>PRODUCT IMAGES ({form.images.length}/8)</span>
                    <button
                      type="button"
                      className="gad-product-image-picker"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {form.images[0] ? (
                        <img
                          src={imageUrl(form.images[0])}
                          alt="Main product"
                        />
                      ) : (
                        <>
                          <ImagePlus size={27} />
                          <b>{uploading ? "UPLOADING…" : "UPLOAD IMAGE"}</b>
                          <small>JPG, PNG or WebP</small>
                        </>
                      )}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImage}
                      hidden
                    />
                    {form.images.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginTop: 8,
                        }}
                      >
                        {form.images.map((url) => (
                          <span key={url} style={{ position: "relative" }}>
                            <img
                              src={imageUrl(url)}
                              alt=""
                              style={{
                                width: 52,
                                height: 52,
                                objectFit: "cover",
                                borderRadius: 6,
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => removeImage(url)}
                              aria-label="Remove image"
                              style={{
                                position: "absolute",
                                top: -6,
                                right: -6,
                                width: 20,
                                height: 20,
                                borderRadius: "50%",
                                border: 0,
                                background: "#c0392b",
                                color: "#fff",
                                fontSize: 12,
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          className="gad-product-remove-image"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {uploading ? "UPLOADING…" : "+ ADD"}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="gad-product-fields">
                    <label>
                      PRODUCT NAME *
                      <input
                        name="name"
                        value={form.name}
                        onChange={updateField}
                        placeholder="e.g. Air Pods Pro"
                      />
                    </label>
                    <label>
                      SKU
                      <input
                        name="sku"
                        value={form.sku}
                        onChange={updateField}
                        placeholder="Leave empty to auto-generate"
                      />
                    </label>
                    <label>
                      CATEGORY
                      <select
                        name="category"
                        value={form.category}
                        onChange={updateField}
                      >
                        {categories.map((category) => (
                          <option key={category}>{category}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      TAGLINE
                      <input
                        name="label"
                        value={form.label}
                        onChange={updateField}
                        placeholder="e.g. SOUND WITHOUT LIMITS"
                      />
                    </label>
                    <label>
                      DESCRIPTION
                      <textarea
                        name="description"
                        value={form.description}
                        onChange={updateField}
                        placeholder="First line is used as the short description"
                        rows="3"
                      />
                    </label>
                  </div>
                </div>

                <div className="gad-product-form-grid three">
                  <label>
                    SELLING PRICE (₹) *
                    <input
                      type="number"
                      min="0"
                      step="1"
                      name="price"
                      value={form.price}
                      onChange={updateField}
                      placeholder="3499"
                    />
                  </label>
                  <label>
                    COMPARE AT PRICE (₹)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      name="compareAtPrice"
                      value={form.compareAtPrice}
                      onChange={updateField}
                      placeholder="4999"
                    />
                  </label>
                  <label>
                    STOCK QUANTITY *
                    <input
                      type="number"
                      min="0"
                      step="1"
                      name="stock"
                      value={form.stock}
                      onChange={updateField}
                      placeholder="25"
                    />
                  </label>
                </div>

                <div className="gad-product-form-grid three">
                  <label>
                    COLOURS
                    <input
                      name="colors"
                      value={form.colors}
                      onChange={updateField}
                      placeholder="Black, White, Blue"
                    />
                  </label>
                  <label>
                    SIZES (comma separated — leave empty if no sizes)
                    <input
                      name="sizes"
                      value={form.sizes}
                      onChange={updateField}
                      placeholder="IND 6, IND 7, IND 8, IND 9, IND 10"
                    />
                    <span
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        marginTop: 6,
                      }}
                    >
                      {SIZE_PRESETS.map(([title, value]) => (
                        <button
                          key={title}
                          type="button"
                          onClick={() =>
                            setForm((current) => ({ ...current, sizes: value }))
                          }
                          style={{
                            padding: "4px 8px",
                            border: "1px solid currentColor",
                            borderRadius: 6,
                            background: "transparent",
                            color: "inherit",
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          + {title}
                        </button>
                      ))}
                      {form.sizes && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              sizes: "",
                              soldOutSizes: "",
                            }))
                          }
                          style={{
                            padding: "4px 8px",
                            border: 0,
                            background: "transparent",
                            color: "#c0392b",
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          CLEAR
                        </button>
                      )}
                    </span>
                  </label>
                  <label>
                    SOLD-OUT SIZES (shown crossed out)
                    <input
                      name="soldOutSizes"
                      value={form.soldOutSizes}
                      onChange={updateField}
                      placeholder="e.g. IND 11"
                    />
                  </label>
                  <label>
                    FEATURES (one per line)
                    <textarea
                      name="features"
                      value={form.features}
                      onChange={updateField}
                      rows="2"
                    />
                  </label>
                  <label>
                    POSITION (SR NO)
                    <input
                      type="number"
                      name="sortOrder"
                      value={form.sortOrder}
                      onChange={updateField}
                      placeholder="e.g. 1 = first in shop"
                    />
                  </label>
                  <label>
                    PRODUCT STATUS
                    <select
                      name="status"
                      value={form.status}
                      onChange={updateField}
                    >
                      <option value="active">Active (shown in shop)</option>
                      <option value="draft">Draft (hidden)</option>
                    </select>
                  </label>
                </div>

                <div className="gad-product-shipping">
                  <div className="gad-product-shipping-head">
                    <strong>SHIPPING (FOR COURIER)</strong>
                    <span>
                      For your reference only. Every order ships with the standard
                      parcel (0.47 kg, 21×16×7 cm); change it on the order if needed.
                    </span>
                  </div>
                  <div className="gad-product-form-grid four">
                    <label>
                      PACKED WEIGHT (KG)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        name="shipWeight"
                        value={form.shipWeight}
                        onChange={updateField}
                        placeholder="0.8"
                      />
                    </label>
                    <label>
                      BOX LENGTH (CM)
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        name="shipLength"
                        value={form.shipLength}
                        onChange={updateField}
                        placeholder="31"
                      />
                    </label>
                    <label>
                      BOX BREADTH (CM)
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        name="shipBreadth"
                        value={form.shipBreadth}
                        onChange={updateField}
                        placeholder="31"
                      />
                    </label>
                    <label>
                      BOX HEIGHT (CM)
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        name="shipHeight"
                        value={form.shipHeight}
                        onChange={updateField}
                        placeholder="10"
                      />
                    </label>
                  </div>
                  {form.shipLength && form.shipBreadth && form.shipHeight && (
                    <p className="gad-product-shipping-hint">
                      Box weight for couriers:{" "}
                      {(
                        (form.shipLength * form.shipBreadth * form.shipHeight) /
                        5000
                      ).toFixed(2)}{" "}
                      kg
                      {form.shipWeight
                        ? ` · charged as ${Math.max(Number(form.shipWeight), (form.shipLength * form.shipBreadth * form.shipHeight) / 5000).toFixed(2)} kg`
                        : ""}
                    </p>
                  )}
                </div>

                <div
                  className="gad-product-image-field"
                  style={{ marginTop: 6 }}
                >
                  <span>
                    PRODUCT VIDEOS ({form.videos.length}/4) — MP4, MOV or WebM,
                    up to 100 MB
                  </span>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 10,
                      marginTop: 8,
                    }}
                  >
                    {form.videos.map((url) => (
                      <span key={url} style={{ position: "relative" }}>
                        <video
                          src={url}
                          muted
                          playsInline
                          preload="metadata"
                          style={{
                            width: 120,
                            height: 80,
                            objectFit: "cover",
                            borderRadius: 8,
                            background: "#000",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => removeVideo(url)}
                          aria-label="Remove video"
                          style={{
                            position: "absolute",
                            top: -6,
                            right: -6,
                            width: 22,
                            height: 22,
                            borderRadius: "50%",
                            border: 0,
                            background: "#c0392b",
                            color: "#fff",
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {form.videos.length < 4 && (
                      <button
                        type="button"
                        className="gad-product-remove-image"
                        disabled={videoProgress !== null}
                        onClick={() => videoInputRef.current?.click()}
                      >
                        {videoProgress !== null
                          ? `UPLOADING… ${videoProgress}%`
                          : "+ ADD VIDEO"}
                      </button>
                    )}
                  </div>
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm"
                    onChange={handleVideo}
                    hidden
                  />
                </div>

                {formError && (
                  <p className="gad-product-form-error">{formError}</p>
                )}
                <div className="gad-product-form-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setModalOpen(false)}
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    className="primary"
                    disabled={saving || uploading || videoProgress !== null}
                  >
                    <Save size={15} />{" "}
                    {saving
                      ? "SAVING…"
                      : editingId
                        ? "SAVE CHANGES"
                        : "ADD PRODUCT"}
                  </button>
                </div>
              </form>
            </section>
          ) : (
            <section
              className="gad-product-view-modal"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="gad-product-view-close"
                onClick={() => setViewProduct(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
              {viewProduct.images[0] ? (
                <img
                  src={imageUrl(viewProduct.images[0])}
                  alt={viewProduct.name}
                />
              ) : (
                <Package size={80} />
              )}
              <div className="gad-product-view-copy">
                <span className="gad-products-eyebrow">
                  {viewProduct.category} / {viewProduct.sku}
                </span>
                <h2>{viewProduct.name}</h2>
                <p>{viewProduct.description}</p>
                <strong>{money(viewProduct.price)}</strong>
                {viewProduct.compareAtPrice > viewProduct.price && (
                  <del>{money(viewProduct.compareAtPrice)}</del>
                )}
                <div className="gad-product-view-meta">
                  {viewProduct.sizes?.length > 0 && (
                    <span>
                      SIZES: <b>{viewProduct.sizes.join(", ")}</b>
                    </span>
                  )}
                  <span>
                    STOCK: <b>{viewProduct.stock}</b>
                  </span>
                  <span>
                    STATUS: <b>{displayStatus(viewProduct)}</b>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setViewProduct(null);
                    openEditModal(viewProduct);
                  }}
                >
                  <Pencil size={15} /> EDIT PRODUCT
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      <div className="gad-products-note">
        <CheckCircle2 size={14} />
        Changes are saved to the database and appear in the shop straight away.
      </div>
    </div>
  );
};

export default AdminProducts;
