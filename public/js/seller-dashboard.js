/* Seller Studio dashboard. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const SECTIONS = {
    overview: { title: "Overview", sub: "Your store at a glance — sales, balances and recent activity." },
    products: { title: "My products", sub: "Manage listings, approval status and stock." },
    "product-form": { title: "Add product", sub: "Publish a digital product to the marketplace." },
    orders: { title: "Orders", sub: "Deliver orders and keep buyers updated." },
    earnings: { title: "Earnings", sub: "Escrow, commission and available balance." },
    withdrawals: { title: "Withdrawals", sub: "Request payouts from available earnings." },
    analytics: { title: "Sales analytics", sub: "Understand what sells and when." },
    disputes: { title: "Disputes", sub: "Respond to buyer disputes with evidence." },
    profile: { title: "Seller profile", sub: "Your public storefront and payout preferences." },
  };

  const state = {
    section: "overview",
    products: [],
    productFilter: "all",
    orders: [],
    orderFilter: "all",
    analyticsDays: 30,
    methods: [],
    payoutMinCents: 500,
    availableCents: 0,
    pendingCents: 0,
    images: [],
    editingId: null,
    profile: null,
    totals: null,
  };

  const moneyNum = (value) => Number(String(value || 0).replace(/[^0-9.-]/g, "")) || 0;

  function empty(icon, title, text, action) {
    return `<div class="mkt-empty"><span class="glyph">${icon}</span><strong>${esc(title)}</strong>
      ${esc(text || "")}${action || ""}</div>`;
  }

  function productThumb(product) {
    return product.image
      ? `<span class="thumb"><img src="${esc(product.image)}" alt="" /></span>`
      : `<span class="thumb">${esc(product.emoji || "📦")}</span>`;
  }

  function productStatusPill(product) {
    return mktPill(product.status, MKT_PRODUCT_STATUS);
  }

  /* ------------------------------------------------------------- nav */
  function showSection(name) {
    if (!SECTIONS[name]) name = "overview";
    state.section = name;
    $$("[id^='panel-']").forEach((section) => {
      section.hidden = section.id !== `panel-${name}`;
    });
    $$(".side-link[data-section]").forEach((button) => {
      button.classList.toggle("active", button.dataset.section === name);
    });
    $("#topbarTitle").textContent = SECTIONS[name].title;
    $("#pageTitle").textContent = SECTIONS[name].title;
    $("#pageSub").textContent = SECTIONS[name].sub;
    if (location.hash.slice(1) !== name) history.replaceState(null, "", `#${name}`);
    if (name === "overview") loadOverview();
    else if (name === "products") loadProducts();
    else if (name === "product-form") openProductForm(null);
    else if (name === "orders") loadOrders();
    else if (name === "earnings") loadEarnings();
    else if (name === "withdrawals") loadWithdrawals();
    else if (name === "analytics") loadAnalytics();
    else if (name === "disputes") loadDisputes();
    else if (name === "profile") loadProfile();
  }

  function handleApiError(error) {
    if (error.status === 401) {
      window.location.href = `/login.html?next=${encodeURIComponent("/seller.html")}`;
      return true;
    }
    if (error.status === 403) {
      window.location.href = "/seller-apply.html";
      return true;
    }
    return false;
  }

  /* --------------------------------------------------------- overview */
  async function loadOverview() {
    try {
      const data = await api.get("/api/seller/overview");
      const o = data.overview;
      state.profile = o.profile;
      state.totals = o.totals;
      const t = o.totals;
      const p = o.products;
      const net = Math.max(0, t.totalSalesCents - t.commissionCents);
      const metrics = [
        ["Total products", p.total, `${p.active} active`, ""],
        ["Active listings", p.active, "publicly visible", "ok"],
        ["Pending approval", p.pending, "waiting for admin", p.pending ? "warn" : ""],
        ["Total sales", fmtMoney(t.totalSales), `${t.orderCount} order${t.orderCount === 1 ? "" : "s"}`, ""],
        ["Net earnings", fmtMoney(net / 100), "after commission", "ok"],
        ["Platform fees", fmtMoney(t.commission), "commission", ""],
        ["Available balance", fmtMoney(t.available), "ready to withdraw", "ok"],
        ["Pending balance", fmtMoney(t.pending), "held in escrow", "warn"],
      ];
      $("#overviewMetrics").innerHTML = metrics.map(([label, value, sub, tone]) =>
        `<div class="mkt-metric"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>
         <div class="sub ${tone}">${esc(sub)}</div></div>`).join("");

      setOrdersBadge(t.pendingOrders);
      const recent = o.recentOrders || [];
      $("#overviewOrders").innerHTML = recent.length
        ? recent.map((order) => `
          <button type="button" class="mkt-product-row" data-order="${esc(order.id)}" style="width:100%;text-align:left;cursor:pointer">
            <span class="thumb">${order.product && order.product.image ? `<img src="${esc(order.product.image)}" alt="" />` : "📦"}</span>
            <span class="info"><strong>${esc((order.product && order.product.name) || "Order")}</strong>
              <span class="meta">${esc(order.id)} · ${esc(order.buyerName || "Buyer")} · ${timeAgo(order.createdAt)}</span></span>
            <span class="price">${fmtMoney(order.total)}</span>
            ${mktPill(order.status)}
          </button>`).join("")
        : empty("🧾", "No orders yet", "Share your storefront to get your first sale.");

      $("#overviewOrders").querySelectorAll("[data-order]").forEach((button) => {
        button.addEventListener("click", () => openOrderDetail(button.dataset.order));
      });

      $("#overviewProfile").innerHTML = `
        <div class="mkt-spec">
          <div class="mkt-spec-row"><span>Store</span><strong>${esc(o.profile.displayName || "Seller")}</strong></div>
          <div class="mkt-spec-row"><span>Status</span><strong>${mktPill(o.profile.status, { active: "Active", suspended: "Suspended", revoked: "Revoked" })}</strong></div>
          <div class="mkt-spec-row"><span>Rating</span><strong>${mktStars(o.profile.rating && o.profile.rating.average, o.profile.rating && o.profile.rating.count)}</strong></div>
          <div class="mkt-spec-row"><span>Approved</span><strong>${esc(today(o.profile.approvedAt))}</strong></div>
        </div>
        <div class="mkt-note" style="margin-top:0.8rem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>
          <span>You are a verified seller. Payouts unlock as buyers confirm delivery.</span>
        </div>`;
    } catch (error) {
      if (handleApiError(error)) return;
      $("#overviewMetrics").innerHTML = empty("⚠️", "Could not load overview", error.message);
    }
  }

  function setOrdersBadge(count) {
    const badge = $("#ordersBadge");
    if (!badge) return;
    badge.hidden = !count;
    badge.textContent = count > 99 ? "99+" : String(count);
  }

  /* --------------------------------------------------------- products */
  function productFilterChips() {
    const statuses = ["all", "approved", "pending", "rejected", "draft", "suspended", "out_of_stock"];
    const labels = { all: "All" };
    $("#productFilters").innerHTML = statuses.map((status) => {
      const count = status === "all"
        ? state.products.length
        : state.products.filter((p) => p.status === status).length;
      return `<button class="mkt-chip" type="button" data-filter="${status}" aria-pressed="${state.productFilter === status}">
        ${esc(labels[status] || MKT_PRODUCT_STATUS[status] || status)}<span class="count">${count}</span></button>`;
    }).join("");
    $$("#productFilters [data-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        state.productFilter = button.dataset.filter;
        renderProducts();
      });
    });
  }

  function renderProducts() {
    productFilterChips();
    const list = state.products.filter((p) => state.productFilter === "all" || p.status === state.productFilter);
    const root = $("#productsRoot");
    if (!list.length) {
      root.innerHTML = empty("📦", "Nothing here yet",
        state.productFilter === "all" ? "Create your first listing to start selling." : "No listings with this status.",
        `<button class="btn btn-primary btn-sm mkt-mt" style="display:inline-flex" type="button" data-new>+ Add product</button>`);
      const newButton = root.querySelector("[data-new]");
      if (newButton) newButton.addEventListener("click", () => { showSection("product-form"); openProductForm(null); });
      return;
    }
    root.innerHTML = list.map((p) => {
      const actions = [];
      actions.push(`<button class="btn btn-ghost btn-sm" type="button" data-edit="${esc(p.id)}">Edit</button>`);
      if (["draft", "rejected"].includes(p.status)) {
        actions.push(`<button class="btn btn-primary btn-sm" type="button" data-submit="${esc(p.id)}">Submit</button>`);
      }
      if (p.status === "approved") {
        actions.push(`<a class="btn btn-ghost btn-sm" href="/product.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">View</a>`);
      }
      if (p.status !== "approved" || !p.active) {
        actions.push(`<button class="btn btn-danger btn-sm" type="button" data-archive="${esc(p.id)}">Archive</button>`);
      }
      return `<div class="mkt-product-row">
        ${productThumb(p)}
        <div class="info">
          <strong>${esc(p.name)}</strong>
          <div class="meta">${esc(p.category)} · ${p.stock === null ? "Unlimited" : `${p.stock} in stock`} · ${fmtMoney(p.price)}</div>
          ${p.rejectionReason ? `<div class="meta" style="color:var(--danger)">Admin: ${esc(p.rejectionReason)}</div>` : ""}
          ${p.adminNote && p.status !== "rejected" ? `<div class="meta" style="color:var(--warn)">Note: ${esc(p.adminNote)}</div>` : ""}
        </div>
        <div class="price">${fmtMoney(p.price)}</div>
        ${productStatusPill(p)}
        <div class="row" style="gap:0.35rem">${actions.join("")}</div>
      </div>`;
    }).join("");

    root.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
      showSection("product-form");
      openProductForm(b.dataset.edit);
    }));
    root.querySelectorAll("[data-submit]").forEach((b) => b.addEventListener("click", () => submitExisting(b.dataset.submit)));
    root.querySelectorAll("[data-archive]").forEach((b) => b.addEventListener("click", () => archiveProduct(b.dataset.archive)));
  }

  async function loadProducts() {
    try {
      const data = await api.get("/api/seller/products");
      state.products = data.products || [];
      renderProducts();
    } catch (error) {
      if (handleApiError(error)) return;
      $("#productsRoot").innerHTML = empty("⚠️", "Could not load products", error.message);
    }
  }

  async function submitExisting(productId) {
    try {
      await api.post(`/api/seller/products/${encodeURIComponent(productId)}/submit`, {});
      toast("Submitted for approval", "success", "An admin will review it shortly.");
      loadProducts();
    } catch (error) {
      toast("Could not submit", "error", error.message);
    }
  }

  async function archiveProduct(productId) {
    const ok = await mktConfirm("Archive this listing? It will be hidden from buyers. Past orders are kept.", {
      title: "Archive listing", confirmLabel: "Archive", danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/seller/products/${encodeURIComponent(productId)}`);
      toast("Listing archived", "success");
      loadProducts();
    } catch (error) {
      toast("Could not archive", "error", error.message);
    }
  }

  /* ----------------------------------------------------- product form */
  function fillSelect(select, options, selected) {
    select.innerHTML = options.map((opt) => `<option value="${esc(opt.value)}" ${String(opt.value) === String(selected) ? "selected" : ""}>${esc(opt.label)}</option>`).join("");
  }

  function renderImages() {
    const root = $("#imageList");
    root.innerHTML = state.images.map((image, index) => `
      <div class="item"><img src="${esc(image.url)}" alt="" />
        <button type="button" data-remove-image="${index}" aria-label="Remove image">×</button></div>`).join("");
    root.querySelectorAll("[data-remove-image]").forEach((button) => {
      button.addEventListener("click", () => {
        state.images.splice(Number(button.dataset.removeImage), 1);
        renderImages();
      });
    });
  }

  async function openProductForm(productId) {
    state.editingId = productId || null;
    state.images = [];
    state.productFilter = state.productFilter || "all";
    $("#formNotice").innerHTML = "";
    $("#formTitle").textContent = productId ? "Edit listing" : "Add a new listing";
    $("#submitProductBtn").textContent = productId ? "Save & submit for approval" : "Submit for approval";

    const categories = (window.MKT_CATEGORIES || []).map((c) => ({ value: c.name, label: c.name }));
    fillSelect($("#pCategory"), categories);
    const types = window.MKT_DELIVERY_TYPES || [];
    fillSelect($("#pDeliveryType"), types.map((t) => ({ value: t.id, label: t.label })));

    $("#productForm").reset();
    $("#productId").value = productId || "";

    if (productId) {
      try {
        const data = await api.get(`/api/seller/products/${encodeURIComponent(productId)}`);
        const p = data.product;
        $("#pName").value = p.name || "";
        $("#pDescription").value = p.description || "";
        $("#pPrice").value = (Number(p.priceCents) / 100).toFixed(2);
        $("#pStock").value = p.stock === null ? "" : p.stock;
        $("#pDelivery").value = p.deliveryInstructions || "";
        $("#pExtra").value = p.extraInfo || "";
        fillSelect($("#pCategory"), categories, p.category);
        fillSelect($("#pDeliveryType"), types.map((t) => ({ value: t.id, label: t.label })), p.deliveryType);
        state.images = (p.imageFileIds || []).map((id, index) => ({
          id, url: (p.images && p.images[index]) || `/api/market/files/${id}`,
        }));
        renderImages();
        if (p.rejectionReason || p.adminNote) {
          $("#formNotice").innerHTML = `<div class="mkt-hint-box" style="margin-bottom:1rem">
            ${p.rejectionReason ? `<strong>Admin feedback:</strong> ${esc(p.rejectionReason)}<br />` : ""}
            ${p.adminNote ? `<strong>Internal note:</strong> ${esc(p.adminNote)}` : ""}</div>`;
        }
      } catch (error) {
        if (handleApiError(error)) return;
        toast("Could not load listing", "error", error.message);
      }
    }
    updateCommissionPreview();
  }

  let commissionTimer;
  function updateCommissionPreview() {
    clearTimeout(commissionTimer);
    commissionTimer = setTimeout(async () => {
      const price = Number($("#pPrice").value || 0);
      if (!price) {
        $("#commissionPreview").innerHTML = `<div class="line"><span>Enter a price to preview commission</span><strong>—</strong></div>`;
        return;
      }
      try {
        const query = new URLSearchParams({ price: String(price) });
        if ($("#pCategory").value) query.set("category", $("#pCategory").value);
        const data = await api.get(`/api/seller/commission?${query.toString()}`);
        const q = data.quote;
        $("#commissionPreview").innerHTML = `
          <div class="line"><span>Buyer pays</span><strong>${fmtMoney(q.price)}</strong></div>
          <div class="line"><span>Commission (${q.commissionPercent}% · ${esc(q.source)})</span><strong>−${fmtMoney(q.commission)}</strong></div>
          <div class="line total highlight"><span>You receive</span><strong>${fmtMoney(q.sellerNet)}</strong></div>`;
      } catch {
        /* keep the last preview */
      }
    }, 220);
  }

  function productPayload(status) {
    const price = Number($("#pPrice").value || 0);
    const stockRaw = $("#pStock").value;
    const deliveryType = $("#pDeliveryType").value || "manual";
    const productType = ["account", "license", "service", "subscription", "file"].includes(deliveryType)
      ? deliveryType : "digital";
    return {
      name: $("#pName").value.trim(),
      description: $("#pDescription").value.trim(),
      category: $("#pCategory").value,
      price,
      stock: stockRaw === "" ? null : Number(stockRaw),
      deliveryType,
      productType,
      deliveryInstructions: $("#pDelivery").value.trim(),
      extraInfo: $("#pExtra").value.trim(),
      status,
      fileIds: state.images.map((image) => image.id),
    };
  }

  async function saveProduct(status) {
    const payload = productPayload(status);
    if (!payload.name || payload.name.length < 3) return toast("Title required", "error", "Give the listing a title.");
    if (!payload.description || payload.description.length < 20) return toast("Description required", "error", "Write at least 20 characters.");
    if (!payload.category) return toast("Choose a category", "error");
    if (!(payload.price > 0)) return toast("Price required", "error");
    const button = status === "draft" ? $("#saveDraftBtn") : $("#submitProductBtn");
    const original = button.textContent;
    button.disabled = true;
    button.innerHTML = '<span class="mkt-inline-loading"></span> Saving…';
    try {
      if (state.editingId) {
        await api.patch(`/api/seller/products/${encodeURIComponent(state.editingId)}`, payload);
      } else {
        await api.post("/api/seller/products", payload);
      }
      toast(status === "draft" ? "Draft saved" : "Listing submitted", "success",
        status === "draft" ? "Finish and submit whenever you're ready." : "An admin will review your listing.");
      showSection("products");
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      toast("Could not save listing", "error", error.message);
    }
  }

  /* ----------------------------------------------------------- orders */
  function orderFilterChips() {
    const statuses = [
      ["all", "All"], ["awaiting_delivery", "To deliver"], ["delivered", "Delivered"],
      ["completed", "Completed"], ["disputed", "Disputed"], ["refunded", "Refunded"],
    ];
    $("#orderFilters").innerHTML = statuses.map(([value, label]) =>
      `<button class="mkt-chip" type="button" data-ofilter="${value}" aria-pressed="${state.orderFilter === value}">${label}</button>`).join("");
    $$("#orderFilters [data-ofilter]").forEach((button) => {
      button.addEventListener("click", () => {
        state.orderFilter = button.dataset.ofilter;
        loadOrders();
      });
    });
  }

  function renderOrders() {
    orderFilterChips();
    const root = $("#ordersRoot");
    if (!state.orders.length) {
      root.innerHTML = empty("🧾", "No orders yet", "New orders will appear here as soon as buyers purchase your listings.");
      return;
    }
    root.innerHTML = state.orders.map((order) => `
      <div class="mkt-order-card">
        <div class="mkt-order-head">
          <span class="oid">${esc(order.id)}</span>${mktPill(order.status)}
          <span class="spacer"></span>
          <span class="mkt-small mkt-muted">${timeAgo(order.createdAt)}</span>
          <span class="mkt-price">${fmtMoney(order.total)}</span>
        </div>
        <div class="mkt-order-body">
          <div class="mkt-order-grid">
            <div class="mkt-kv"><div class="k">Product</div><div class="v">${esc((order.product && order.product.name) || "Product")}</div></div>
            <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(order.buyerName || "Buyer")}</div></div>
            <div class="mkt-kv"><div class="k">You earn</div><div class="v">${fmtMoney(order.sellerNet)}</div></div>
            <div class="mkt-kv"><div class="k">Commission</div><div class="v">${fmtMoney(order.commission)}</div></div>
            <div class="mkt-kv"><div class="k">Release</div><div class="v">${esc(order.releaseDate ? today(order.releaseDate) : "After confirmation")}</div></div>
          </div>
          ${order.deliveryNotes ? `<div class="mkt-order-note"><strong>Your delivery note:</strong> ${esc(order.deliveryNotes)}</div>` : ""}
          <div class="mkt-order-actions">
            ${["paid", "awaiting_delivery"].includes(order.status)
              ? `<button class="btn btn-primary btn-sm" type="button" data-deliver="${esc(order.id)}">Deliver order</button>` : ""}
            <button class="btn btn-ghost btn-sm" type="button" data-odetail="${esc(order.id)}">View details</button>
            ${order.status === "disputed" ? `<button class="btn btn-danger btn-sm" type="button" data-odispute>Respond to dispute</button>` : ""}
          </div>
        </div>
      </div>`).join("");

    root.querySelectorAll("[data-deliver]").forEach((b) => b.addEventListener("click", () => openDeliver(b.dataset.deliver)));
    root.querySelectorAll("[data-odetail]").forEach((b) => b.addEventListener("click", () => openOrderDetail(b.dataset.odetail)));
    root.querySelectorAll("[data-odispute]").forEach((b) => b.addEventListener("click", () => showSection("disputes")));
  }

  async function loadOrders() {
    try {
      const query = state.orderFilter === "all" ? "" : `?status=${encodeURIComponent(state.orderFilter)}`;
      const data = await api.get(`/api/seller/orders${query}`);
      state.orders = data.orders || [];
      renderOrders();
    } catch (error) {
      if (handleApiError(error)) return;
      $("#ordersRoot").innerHTML = empty("⚠️", "Could not load orders", error.message);
    }
  }

  function openDeliver(orderId) {
    const modal = mktModal({
      title: "Deliver this order",
      sub: "The buyer will see these notes and the delivered content immediately.",
      body: `<form class="mkt-form" id="deliverForm">
        <div><label for="dNotes">Delivery note</label>
          <textarea id="dNotes" maxlength="2000" placeholder="Explain what you delivered and how to use it."></textarea></div>
        <div><label for="dContent">Delivered content</label>
          <textarea id="dContent" maxlength="8000" placeholder="Account credentials, license key, download link or service instructions."></textarea>
          <div class="help">Only the buyer (and admins) can see this content.</div></div>
        <div class="actions" style="justify-content:flex-end">
          <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-primary">Mark as delivered</button>
        </div>
      </form>`,
    });
    modal.body.querySelector("[data-cancel]").addEventListener("click", modal.close);
    modal.body.querySelector("#deliverForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.target.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.innerHTML = '<span class="mkt-inline-loading"></span> Delivering…';
      try {
        await api.post(`/api/seller/orders/${encodeURIComponent(orderId)}/deliver`, {
          notes: modal.body.querySelector("#dNotes").value.trim(),
          content: modal.body.querySelector("#dContent").value.trim(),
        });
        modal.close();
        toast("Order delivered", "success", "The buyer has been notified.");
        loadOrders();
      } catch (error) {
        submit.disabled = false;
        submit.textContent = "Mark as delivered";
        toast("Could not deliver", "error", error.message);
      }
    });
  }

  async function openOrderDetail(orderId) {
    const modal = mktModal({ title: "Order details", wide: true, body: `<div class="mkt-skel" style="height:150px"></div>` });
    try {
      const data = await api.get(`/api/seller/orders/${encodeURIComponent(orderId)}`);
      const order = data.order;
      const timeline = [];
      if (order.paidAt) timeline.push(["Paid", order.paidAt]);
      if (order.deliveredAt) timeline.push(["Delivered", order.deliveredAt]);
      if (order.confirmedAt) timeline.push(["Buyer confirmed", order.confirmedAt]);
      if (order.completedAt) timeline.push(["Completed", order.completedAt]);
      if (order.earningsReleasedAt) timeline.push(["Earnings released", order.earningsReleasedAt]);
      modal.body.innerHTML = `
        <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
          <span class="oid">${esc(order.id)}</span>${mktPill(order.status)}
          <span class="spacer"></span><span class="mkt-price">${fmtMoney(order.total)}</span>
        </div>
        <div class="mkt-order-body" style="padding:0.9rem 0">
          <div class="mkt-order-grid">
            <div class="mkt-kv"><div class="k">Product</div><div class="v">${esc((order.product && order.product.name) || "Product")}</div></div>
            <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(order.buyerName || "Buyer")}</div></div>
            <div class="mkt-kv"><div class="k">Gross</div><div class="v">${fmtMoney(order.total)}</div></div>
            <div class="mkt-kv"><div class="k">Commission</div><div class="v">−${fmtMoney(order.commission)}</div></div>
            <div class="mkt-kv"><div class="k">You earn</div><div class="v">${fmtMoney(order.sellerNet)}</div></div>
            <div class="mkt-kv"><div class="k">Placed</div><div class="v">${today(order.createdAt)}</div></div>
          </div>
          ${order.deliveryNotes ? `<div class="mkt-order-note"><strong>Delivery note:</strong> ${esc(order.deliveryNotes)}</div>` : ""}
          ${order.deliveryContent ? `<div><div class="mkt-kv"><div class="k">Delivered content</div></div><div class="mkt-code mkt-mt">${esc(order.deliveryContent)}</div></div>` : ""}
          ${timeline.length ? `<div><div class="mkt-kv"><div class="k">Progress</div></div><div class="mkt-spec mkt-mt">
            ${timeline.map(([label, when]) => `<div class="mkt-spec-row"><span>${esc(label)}</span><strong>${esc(today(when))}</strong></div>`).join("")}
          </div></div>` : ""}
          ${order.dispute ? `<div class="mkt-hint-box mkt-mt"><strong>Dispute ${esc(order.dispute.id)}:</strong> ${esc(order.dispute.reason)} — ${esc(MKT_DISPUTE_STATUS[order.dispute.status] || order.dispute.status)}</div>` : ""}
          <div class="mkt-order-actions">
            ${["paid", "awaiting_delivery"].includes(order.status)
              ? `<button class="btn btn-primary btn-sm" type="button" data-deliver>Deliver order</button>` : ""}
          </div>
        </div>`;
      const deliver = modal.body.querySelector("[data-deliver]");
      if (deliver) deliver.addEventListener("click", () => { modal.close(); openDeliver(order.id); });
    } catch (error) {
      modal.body.innerHTML = empty("⚠️", "Could not load order", error.message);
    }
  }

  /* --------------------------------------------------------- earnings */
  async function loadEarnings() {
    try {
      const data = await api.get("/api/seller/earnings");
      applyEarnings(data);
      const t = data.totals;
      $("#earningsMetrics").innerHTML = [
        ["Total sales", fmtMoney(t.totalSales), `${t.orderCount} orders`, ""],
        ["Commission paid", fmtMoney(t.commission), "platform fees", ""],
        ["Pending earnings", fmtMoney(t.pending), "in escrow", "warn"],
        ["Available", fmtMoney(t.available), "ready to withdraw", "ok"],
        ["Withdrawn", fmtMoney(t.withdrawn), "completed payouts", ""],
      ].map(([label, value, sub, tone]) =>
        `<div class="mkt-metric"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>
         <div class="sub ${tone}">${esc(sub)}</div></div>`).join("");

      $("#earningsLedger").innerHTML = data.ledger.length
        ? `<table class="data-table"><thead><tr><th>Date</th><th>Activity</th><th class="num">Pending</th><th class="num">Available</th><th>Note</th></tr></thead><tbody>
          ${data.ledger.map((row) => `<tr>
            <td class="mono">${esc(today(row.createdAt))}</td>
            <td>${esc(row.label)}${row.orderId ? `<div class="mkt-small mkt-muted">${esc(row.orderId)}</div>` : ""}</td>
            <td class="num">${row.pendingDelta}</td>
            <td class="num">${row.availableDelta}</td>
            <td class="mkt-small mkt-muted">${esc(row.note || "—")}</td>
          </tr>`).join("")}</tbody></table>`
        : empty("💰", "No earnings yet", "Completed sales appear here as they enter escrow.");

      $("#earningsWithdrawals").innerHTML = data.withdrawals.length
        ? data.withdrawals.map(withdrawalRow).join("")
        : empty("🏦", "No payouts yet", "Request a payout once you have available earnings.");
    } catch (error) {
      if (handleApiError(error)) return;
      $("#earningsMetrics").innerHTML = empty("⚠️", "Could not load earnings", error.message);
    }
  }

  function applyEarnings(data) {
    state.methods = data.methods || [];
    state.payoutMinCents = (data.settings && data.settings.payoutMinCents) || 500;
    state.availableCents = data.totals.availableCents;
    state.pendingCents = data.totals.pendingCents;
    state.totals = data.totals;
  }

  function withdrawalRow(item) {
    return `<div class="mkt-product-row" style="align-items:flex-start">
      <div class="info">
        <strong>${fmtMoney(item.amount)} · ${esc(item.methodLabel)}</strong>
        <div class="meta">${esc(item.id)} · ${timeAgo(item.createdAt)}</div>
        ${item.adminNote ? `<div class="meta">Note: ${esc(item.adminNote)}</div>` : ""}
      </div>
      ${mktPill(item.status)}
    </div>`;
  }

  /* ------------------------------------------------------ withdrawals */
  async function loadWithdrawals() {
    try {
      const data = await api.get("/api/seller/earnings");
      applyEarnings(data);
      const t = data.totals;
      $("#withdrawBalance").innerHTML = `
        <div class="line"><span>Available</span><strong>${fmtMoney(t.available)}</strong></div>
        <div class="line"><span>Pending in escrow</span><strong>${fmtMoney(t.pending)}</strong></div>
        <div class="line total"><span>Minimum payout</span><strong>${fmtMoney(state.payoutMinCents / 100)}</strong></div>`;
      const select = $("#wMethod");
      select.innerHTML = state.methods.length
        ? state.methods.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join("")
        : `<option value="">No payout methods configured</option>`;
      $("#withdrawHelp").textContent = `Only available earnings can be withdrawn. Minimum ${fmtMoney(state.payoutMinCents / 100)}.`;
      $("#wAmount").max = (t.availableCents / 100).toFixed(2);
      $("#wAmount").placeholder = (t.availableCents / 100).toFixed(2);

      $("#withdrawalsRoot").innerHTML = data.withdrawals.length
        ? data.withdrawals.map(withdrawalRow).join("")
        : empty("🏦", "No payout requests", "Your requests and their status appear here.");
    } catch (error) {
      if (handleApiError(error)) return;
      $("#withdrawalsRoot").innerHTML = empty("⚠️", "Could not load payouts", error.message);
    }
  }

  /* --------------------------------------------------------- analytics */
  function paintAnalytics(data) {
    const a = data.analytics;
    const t = a.totals;
    const orderTotal = a.series.reduce((sum, row) => sum + Number(row.orders || 0), 0);
    $("#analyticsSummary").textContent = `${orderTotal} orders in the last ${state.analyticsDays} days`;
    $("#analyticsMetrics").innerHTML = [
      ["Gross sales", fmtMoney(t.totalSales), "all time", ""],
      ["Commission", fmtMoney(t.commission), "platform fees", ""],
      ["Pending", fmtMoney(t.pending), "in escrow", "warn"],
      ["Available", fmtMoney(t.available), "withdrawable", "ok"],
      ["Withdrawn", fmtMoney(t.withdrawn), "paid out", ""],
    ].map(([label, value, sub, tone]) =>
      `<div class="mkt-metric"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>
       <div class="sub ${tone}">${esc(sub)}</div></div>`).join("");

    const values = a.series.map((row) => moneyNum(row.sales));
    mktDrawChart($("#salesChart"), values, {
      labels: a.series.map((row) => row.label),
      label: "Sales",
    });

    $("#topProducts").innerHTML = a.topProducts.length
      ? a.topProducts.map((p) => `<div class="mkt-spec-row"><span>${esc(p.name)} <span class="mkt-small mkt-muted">· ${p.orders} orders</span></span><strong>${esc(p.sales)}</strong></div>`).join("")
      : empty("📈", "No sales in this period", "Try a longer range or publish more listings.");

    const statuses = Object.entries(a.statuses || {});
    $("#statusBreakdown").innerHTML = statuses.length
      ? statuses.map(([status, count]) => `<div class="mkt-spec-row"><span>${mktPill(status)}</span><strong>${count}</strong></div>`).join("")
      : empty("📊", "No orders yet", "Order statuses appear here after your first sale.");
  }

  async function loadAnalytics() {
    try {
      const data = await api.get(`/api/seller/analytics?days=${state.analyticsDays}`);
      paintAnalytics(data);
      $$("#analyticsRange [data-days]").forEach((button) => {
        button.setAttribute("aria-pressed", Number(button.dataset.days) === state.analyticsDays ? "true" : "false");
      });
    } catch (error) {
      if (handleApiError(error)) return;
      $("#salesChart").replaceWith(Object.assign(document.createElement("div"), {
        className: "mkt-empty", textContent: error.message,
      }));
    }
  }

  /* ---------------------------------------------------------- disputes */
  async function loadDisputes() {
    try {
      const data = await api.get("/api/seller/disputes");
      const root = $("#disputesRoot");
      if (!data.disputes.length) {
        root.innerHTML = empty("🛡️", "No disputes", "Great — no buyers have opened a dispute against your orders.");
        return;
      }
      root.innerHTML = data.disputes.map((d) => `
        <div class="mkt-order-card">
          <div class="mkt-order-head">
            <span class="oid">${esc(d.id)}</span>${mktPill(d.status, MKT_DISPUTE_STATUS)}
            <span class="spacer"></span>
            <span class="mkt-small mkt-muted">${timeAgo(d.createdAt)}</span>
            ${d.order ? `<span class="mkt-price">${fmtMoney(d.order.total)}</span>` : ""}
          </div>
          <div class="mkt-order-body">
            <div class="mkt-order-note"><strong>${esc(d.reason)}</strong><br />${esc(d.description)}</div>
            ${d.order ? `<div class="mkt-order-grid">
              <div class="mkt-kv"><div class="k">Order</div><div class="v mkt-mono">${esc(d.order.id)}</div></div>
              <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(d.order.buyerName || "Buyer")}</div></div>
              <div class="mkt-kv"><div class="k">Status</div><div class="v">${esc(MKT_ORDER_STATUS[d.order.status] || d.order.status)}</div></div>
            </div>` : ""}
            ${d.resolutionNote ? `<div class="mkt-hint-box"><strong>Admin decision:</strong> ${esc(d.resolutionNote)}${d.refundCents ? ` · refunded ${fmtMoney(d.refund)}` : ""}</div>` : ""}
            ${d.evidence && d.evidence.length ? `<div class="mkt-files">${d.evidence.map((e) => `
              <div class="mkt-file"><span class="pill pill-customer">${esc(e.role)}</span>
                <span class="name">${esc(e.note || (e.file && e.file.name) || "Evidence")}</span>
                ${e.file ? `<a href="${esc(e.file.url)}" target="_blank" rel="noopener" style="color:var(--accent-2)">Open</a>` : ""}
              </div>`).join("")}</div>` : ""}
            <div class="mkt-order-actions">
              ${String(d.status).startsWith("resolved") || d.status === "cancelled"
                ? ""
                : `<button class="btn btn-primary btn-sm" type="button" data-respond="${esc(d.id)}">Respond with evidence</button>`}
            </div>
          </div>
        </div>`).join("");
      root.querySelectorAll("[data-respond]").forEach((button) => {
        button.addEventListener("click", () => openDisputeResponse(button.dataset.respond));
      });
    } catch (error) {
      if (handleApiError(error)) return;
      $("#disputesRoot").innerHTML = empty("⚠️", "Could not load disputes", error.message);
    }
  }

  function openDisputeResponse(disputeId) {
    const files = [];
    const modal = mktModal({
      title: "Respond to the dispute",
      sub: "Explain your side and attach proof. Admins use this evidence to decide the outcome.",
      body: `<form class="mkt-form" id="respondForm">
        <div><label for="responseNote">Your response</label>
          <textarea id="responseNote" maxlength="2000" placeholder="What happened, what you delivered, and how the issue can be resolved."></textarea></div>
        <div><label>Evidence <span class="mkt-muted">(optional)</span></label>
          <div class="mkt-drop" id="respDrop"><strong>Upload files</strong><span>Images or PDFs · up to 6</span>
            <input id="respFile" type="file" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf" multiple hidden /></div>
          <div class="mkt-files" id="respFiles"></div></div>
        <div class="actions" style="justify-content:flex-end">
          <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-primary">Send response</button>
        </div>
      </form>`,
      onMount(body) {
        const drop = body.querySelector("#respDrop");
        const input = body.querySelector("#respFile");
        const list = body.querySelector("#respFiles");
        drop.addEventListener("click", () => input.click());
        input.addEventListener("change", async () => {
          for (const file of Array.from(input.files || [])) {
            if (files.length >= 6) break;
            if (!/\.(png|jpe?g|gif|webp|pdf)$/i.test(file.name)) {
              toast("Unsupported file", "error", "Use an image or PDF.");
              continue;
            }
            try {
              const saved = await mktUpload(file, "dispute_evidence");
              files.push({ id: saved.id, name: saved.name, size: saved.size });
              list.innerHTML = files.map((f, i) => `<div class="mkt-file"><span class="name">${esc(f.name)}</span>
                <span class="size">${mktFormatSize(f.size)}</span><button type="button" data-rm="${i}">×</button></div>`).join("");
              list.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => {
                files.splice(Number(b.dataset.rm), 1);
                b.closest(".mkt-file").remove();
              }));
            } catch (error) {
              toast("Upload failed", "error", error.message);
            }
          }
          input.value = "";
        });
      },
    });
    modal.body.querySelector("[data-cancel]").addEventListener("click", modal.close);
    modal.body.querySelector("#respondForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.target.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.innerHTML = '<span class="mkt-inline-loading"></span> Sending…';
      try {
        await api.post(`/api/seller/disputes/${encodeURIComponent(disputeId)}/respond`, {
          note: modal.body.querySelector("#responseNote").value.trim(),
          fileIds: files.map((f) => f.id),
        });
        modal.close();
        toast("Response sent", "success", "The buyer and admin have been notified.");
        loadDisputes();
      } catch (error) {
        submit.disabled = false;
        submit.textContent = "Send response";
        toast("Could not send response", "error", error.message);
      }
    });
  }

  /* ----------------------------------------------------------- profile */
  async function loadProfile() {
    try {
      const [data, earnings] = await Promise.all([
        api.get("/api/seller/profile"),
        api.get("/api/seller/earnings"),
      ]);
      applyEarnings(earnings);
      const p = data.profile;
      state.profile = p;
      $("#sDisplay").value = p.displayName || "";
      $("#sBio").value = p.bio || "";
      fillSelect($("#sMethod"), state.methods.map((m) => ({ value: m.id, label: m.label })), data.payout && data.payout.method);
      $("#sDetails").value = (data.payout && data.payout.details) || "";

      $("#profileAccount").innerHTML = `
        <div class="mkt-spec">
          <div class="mkt-spec-row"><span>Name</span><strong>${esc(data.user.name || "—")}</strong></div>
          <div class="mkt-spec-row"><span>Email</span><strong>${esc(data.user.email)}</strong></div>
          <div class="mkt-spec-row"><span>Member since</span><strong>${esc(today(data.user.joined))}</strong></div>
          <div class="mkt-spec-row"><span>Seller status</span><strong>${mktPill(p.status, { active: "Active", suspended: "Suspended", revoked: "Revoked" })}</strong></div>
          <div class="mkt-spec-row"><span>Rating</span><strong>${mktStars(p.rating && p.rating.average, p.rating && p.rating.count)}</strong></div>
        </div>`;

      $("#profileCommission").innerHTML = p.commissionBps === null || p.commissionBps === undefined
        ? `<p class="mkt-small mkt-muted">You are on the standard platform commission. The exact rate is shown before you publish each listing.</p>`
        : `<div class="mkt-quote"><div class="line total"><span>Your seller rate</span><strong>${(Number(p.commissionBps) / 100).toFixed(2)}%</strong></div></div>`;
    } catch (error) {
      if (handleApiError(error)) return;
      toast("Could not load profile", "error", error.message);
    }
  }

  /* -------------------------------------------------------------- init */
  async function init() {
    const user = await mktSetupNav();
    if (!user) {
      window.location.href = `/login.html?next=${encodeURIComponent("/seller.html")}`;
      return;
    }
    $("#sellerBadge").innerHTML = `${avatarHTML(user, 36)}<div class="who"><strong>${esc(user.name || user.email.split("@")[0])}</strong><span>${esc(user.email)}</span></div>`;

    // Chrome.
    $$("[data-section]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.section === "product-form") openProductForm(null);
        showSection(button.dataset.section);
        $("#side").classList.remove("open");
      });
    });
    $$("[data-goto]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.goto === "product-form") openProductForm(null);
        showSection(button.dataset.goto);
      });
    });
    $("#topAddBtn").addEventListener("click", () => { showSection("product-form"); openProductForm(null); });
    $("#signOutBtn").addEventListener("click", signOut);
    $("#sideToggle").addEventListener("click", () => $("#side").classList.toggle("open"));
    $("#sideScrim").addEventListener("click", () => $("#side").classList.remove("open"));
    $("#refreshOrders").addEventListener("click", loadOrders);

    // Load categories + delivery types once.
    try {
      const [config, home] = await Promise.all([
        api.get("/api/market/config"),
        api.get("/api/market/home"),
      ]);
      window.MKT_CATEGORIES = home.categories || [];
      window.MKT_DELIVERY_TYPES = config.deliveryTypes || [];
    } catch {
      window.MKT_CATEGORIES = [];
      window.MKT_DELIVERY_TYPES = [];
    }

    // Product form.
    $("#pPrice").addEventListener("input", updateCommissionPreview);
    $("#pCategory").addEventListener("change", updateCommissionPreview);
    $("#submitProductBtn").addEventListener("click", (event) => { event.preventDefault(); saveProduct("pending"); });
    $("#saveDraftBtn").addEventListener("click", () => saveProduct("draft"));
    $("#productForm").addEventListener("submit", (event) => { event.preventDefault(); saveProduct("pending"); });

    const imageDrop = $("#imageDrop");
    const imageInput = $("#imageInput");
    imageDrop.addEventListener("click", () => imageInput.click());
    imageDrop.addEventListener("dragover", (event) => { event.preventDefault(); imageDrop.classList.add("over"); });
    imageDrop.addEventListener("dragleave", () => imageDrop.classList.remove("over"));
    imageDrop.addEventListener("drop", (event) => {
      event.preventDefault();
      imageDrop.classList.remove("over");
      uploadImages(event.dataTransfer.files);
    });
    imageInput.addEventListener("change", () => {
      uploadImages(imageInput.files);
      imageInput.value = "";
    });

    async function uploadImages(list) {
      for (const file of Array.from(list || [])) {
        if (state.images.length >= 8) {
          toast("Image limit", "error", "You can add up to 8 images.");
          break;
        }
        if (!/\.(png|jpe?g|gif|webp)$/i.test(file.name)) {
          toast("Unsupported image", "error", "Use PNG, JPG, GIF or WebP.");
          continue;
        }
        imageDrop.querySelector("strong").textContent = `Uploading ${file.name}…`;
        try {
          const saved = await mktUpload(file, "product_image");
          state.images.push({ id: saved.id, url: saved.url });
          renderImages();
        } catch (error) {
          toast("Upload failed", "error", error.message);
        }
        imageDrop.querySelector("strong").textContent = "Drop images here or click to upload";
      }
    }

    // Withdrawals.
    $("#withdrawForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $("#withdrawBtn");
      button.disabled = true;
      button.innerHTML = '<span class="mkt-inline-loading"></span> Requesting…';
      try {
        await api.post("/api/seller/withdrawals", {
          amount: $("#wAmount").value,
          method: $("#wMethod").value,
          details: $("#wDetails").value.trim(),
        });
        toast("Payout requested", "success", "An admin will review it shortly.");
        $("#withdrawForm").reset();
        loadWithdrawals();
      } catch (error) {
        toast("Could not request payout", "error", error.message);
      } finally {
        button.disabled = false;
        button.textContent = "Request payout";
      }
    });

    // Analytics range.
    $$("#analyticsRange [data-days]").forEach((button) => {
      button.addEventListener("click", () => {
        state.analyticsDays = Number(button.dataset.days);
        loadAnalytics();
      });
    });

    // Profile form.
    $("#profileForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $("#saveProfileBtn");
      button.disabled = true;
      try {
        await api.patch("/api/seller/profile", {
          displayName: $("#sDisplay").value.trim(),
          bio: $("#sBio").value.trim(),
          payoutMethod: $("#sMethod").value,
          payoutDetails: $("#sDetails").value.trim(),
        });
        toast("Profile saved", "success");
        loadProfile();
      } catch (error) {
        toast("Could not save profile", "error", error.message);
      } finally {
        button.disabled = false;
      }
    });

    window.addEventListener("hashchange", () => {
      const name = location.hash.slice(1);
      if (name && name !== state.section) showSection(name);
    });

    showSection(location.hash.slice(1) || "overview");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
