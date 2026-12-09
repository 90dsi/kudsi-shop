/* ============================================================
   Admin marketplace management.
   Loaded after admin.js + market.js. Every loader is exposed
   globally so admin.js switchTab() can call it.
   ============================================================ */

const maState = {
  applications: [],
  appStatus: "",
  appQuery: "",
  sellers: [],
  sellerStatus: "",
  sellerQuery: "",
  listings: [],
  listingStatus: "",
  listingQuery: "",
  orders: [],
  orderStatus: "",
  orderQuery: "",
  disputes: [],
  disputeStatus: "",
  reviews: [],
  reviewStatus: "",
  settings: null,
};

const MA_SELLER_STATUS = { active: "Active", suspended: "Suspended", revoked: "Revoked" };

const MA_EVENT_LABELS = {
  market_application: "New seller applications",
  market_seller: "Seller approvals / suspensions",
  market_product: "Listing approval / rejection",
  market_order: "New marketplace orders",
  market_complete: "Order completion",
  market_withdrawal: "Seller withdrawal requests / decisions",
  market_dispute: "Marketplace disputes",
  market_refund: "Marketplace refunds",
};

const MA_DELIVERY_TYPES = [
  ["manual", "Manual delivery"],
  ["instant", "Instant / automatic"],
  ["license", "Software license"],
  ["account", "Game account"],
  ["service", "Digital service"],
  ["subscription", "Subscription"],
  ["file", "Digital file"],
];

const ma$ = (selector) => document.querySelector(selector);
const ma$$ = (selector) => Array.from(document.querySelectorAll(selector));

/* ------------------------------------------------------------ helpers */
function maBadge(id, count) {
  const el = ma$(id);
  if (!el) return;
  el.hidden = !count;
  el.textContent = count > 99 ? "99+" : String(count);
}

function maCell(message) {
  return `<p class="empty-row">${esc(message)}</p>`;
}

function maMoney(value) {
  return fmtMoney(value);
}

function maNum(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function maDebounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function maSymbol() {
  return (window.SITE && window.SITE.wallet && window.SITE.wallet.symbol) || "$";
}

function maBindTabs(container, key, onChange) {
  const box = ma$(container);
  if (!box) return;
  box.querySelectorAll("[data-" + key + "]").forEach((button) => {
    button.addEventListener("click", () => {
      box.querySelectorAll("[data-" + key + "]").forEach((b) => {
        b.setAttribute("aria-selected", b === button ? "true" : "false");
      });
      onChange(button.dataset[key]);
    });
  });
}

/* ------------------------------------------------------------ overview */
async function loadMarketOverview() {
  const root = ma$("#maOverviewMetrics");
  if (root) root.innerHTML = `<div class="mkt-skel" style="height:100px"></div>`;
  try {
    const data = await api.get("/api/admin/market/overview");
    const o = data.overview;
    const f = o.financial;
    const pendingApps =
      (o.applications.pending || 0) + (o.applications.under_review || 0) + (o.applications.more_info || 0);

    const metrics = [
      ["Gross volume", f.gmv, "all-time order value", ""],
      ["Platform revenue", f.revenue, "commission earned", "ok"],
      ["Pending commission", f.pendingCommission, "held in escrow", "warn"],
      ["Active sellers", String(o.sellers.active || 0), "approved stores", ""],
      ["Pending applications", String(pendingApps), "awaiting review", pendingApps ? "warn" : ""],
      ["Pending listings", String(o.products.pending || 0), "need approval", o.products.pending ? "warn" : ""],
      ["Open disputes", String(o.disputes.open || 0), "needs attention", o.disputes.open ? "warn" : ""],
      ["Pending payouts", String(f.pendingPayouts || 0), "seller withdrawals", f.pendingPayouts ? "warn" : ""],
    ];
    if (root) {
      root.innerHTML = metrics
        .map(
          ([label, value, sub, tone]) => `
            <div class="mkt-metric">
              <div class="label">${esc(label)}</div>
              <div class="value">${esc(value)}</div>
              <div class="sub ${tone}">${esc(sub)}</div>
            </div>`
        )
        .join("");
    }

    maBadge("#appBadge", pendingApps);
    maBadge("#listingBadge", o.products.pending || 0);
    maBadge("#disputeBadge", o.disputes.open || 0);

    const ordersBox = ma$("#maRecentOrders");
    if (ordersBox) {
      const recent = o.recentOrders || [];
      ordersBox.innerHTML = recent.length
        ? recent
            .map(
              (order) => `
              <button class="mkt-product-row" type="button" data-ma-order="${esc(order.id)}">
                <span class="thumb">${
                  order.product && order.product.image
                    ? `<img src="${esc(order.product.image)}" alt="" />`
                    : "🛒"
                }</span>
                <span class="info">
                  <strong>${esc((order.product && order.product.name) || "Order")}</strong>
                  <span class="meta">${esc(order.id)} · ${esc(order.buyerName || "Buyer")} · ${timeAgo(
                order.createdAt
              )}</span>
                </span>
                <span class="price">${maMoney(order.total)}</span>
                ${mktPill(order.status)}
              </button>`
            )
            .join("")
        : maCell("No marketplace orders yet.");
      ordersBox.querySelectorAll("[data-ma-order]").forEach((button) => {
        button.addEventListener("click", () => openMarketOrder(button.dataset.maOrder));
      });
    }

    const appsBox = ma$("#maRecentApplications");
    if (appsBox) {
      const recent = o.recentApplications || [];
      appsBox.innerHTML = recent.length
        ? recent
            .map(
              (app) => `
              <button class="mkt-product-row" type="button" data-ma-app="${esc(app.id)}">
                <span class="thumb">📝</span>
                <span class="info">
                  <strong>${esc(app.applicant)}</strong>
                  <span class="meta">${esc(app.sellIntent || "Seller application")} · ${timeAgo(
                app.createdAt
              )}</span>
                </span>
                ${mktPill(app.status, MKT_APPLICATION_STATUS)}
              </button>`
            )
            .join("")
        : maCell("No seller applications yet.");
      appsBox.querySelectorAll("[data-ma-app]").forEach((button) => {
        button.addEventListener("click", () => openApplication(button.dataset.maApp));
      });
    }
  } catch (error) {
    if (root) root.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load marketplace</strong>${esc(error.message)}</div>`;
  }
}

/* -------------------------------------------------------- applications */
async function loadMarketApplications() {
  const body = ma$("#maApplicationsBody");
  if (body) body.innerHTML = `<tr><td colspan="6"><div class="skeleton skeleton-row"></div></td></tr>`;
  try {
    const params = new URLSearchParams();
    if (maState.appStatus) params.set("status", maState.appStatus);
    if (maState.appQuery) params.set("q", maState.appQuery);
    const data = await api.get(`/api/admin/market/applications?${params}`);
    maState.applications = data.applications || [];
    renderMarketApplications();
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="6">${maCell(error.message)}</td></tr>`;
  }
}

function renderMarketApplications() {
  const body = ma$("#maApplicationsBody");
  const count = ma$("#maAppCount");
  if (count) count.textContent = `${maState.applications.length} application${maState.applications.length === 1 ? "" : "s"}`;
  if (!body) return;
  if (!maState.applications.length) {
    body.innerHTML = `<tr><td colspan="6">${maCell("No applications match this filter.")}</td></tr>`;
    return;
  }
  body.innerHTML = maState.applications
    .map(
      (app) => `
      <tr>
        <td><span class="mkt-mono">${esc(app.id)}</span></td>
        <td>
          <strong>${esc(app.applicant)}</strong>
          <div class="small muted">${esc(app.email || "")}</div>
        </td>
        <td class="hide-sm">${esc(app.sellIntent || "—")}</td>
        <td>${mktPill(app.status, MKT_APPLICATION_STATUS)}</td>
        <td class="hide-md">${esc(today(app.createdAt))}</td>
        <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-app-review="${esc(app.id)}">Review</button></td>
      </tr>`
    )
    .join("");
  body.querySelectorAll("[data-app-review]").forEach((button) => {
    button.addEventListener("click", () => openApplication(button.dataset.appReview));
  });
}

function maDocList(docs) {
  if (!docs || !docs.length) return "";
  return `<div class="mkt-files">${docs
    .map(
      (file) => `
      <div class="mkt-file">
        <span class="name">${esc(file.name)}</span>
        <span class="size">${mktFormatSize(file.size)}</span>
        <a href="${esc(file.url)}" target="_blank" rel="noopener" style="color:var(--accent-2)">Open</a>
      </div>`
    )
    .join("")}</div>`;
}

async function openApplication(applicationId) {
  const modal = mktModal({
    title: "Seller application",
    wide: true,
    body: `<div class="mkt-skel" style="height:200px"></div>`,
  });
  try {
    const data = await api.get(`/api/admin/market/applications/${encodeURIComponent(applicationId)}`);
    const app = data.application;
    const final = ["approved", "rejected"].includes(app.status);
    const timeline = data.timeline || [];
    modal.body.innerHTML = `
      <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
        <span class="oid">${esc(app.id)}</span>
        ${mktPill(app.status, MKT_APPLICATION_STATUS)}
        <span class="spacer"></span>
        <span class="mkt-small mkt-muted">Submitted ${esc(today(app.createdAt))}</span>
      </div>
      <div class="mkt-order-body" style="padding:0.9rem 0">
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Applicant</div><div class="v">${esc(app.applicant)}</div></div>
          <div class="mkt-kv"><div class="k">Email</div><div class="v">${esc(app.email || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Discord</div><div class="v">${esc(app.discord || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Telegram</div><div class="v">${esc(app.telegram || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Customer since</div><div class="v">${esc(today(app.customerSince))}</div></div>
          <div class="mkt-kv"><div class="k">Seller profile</div><div class="v">${app.seller ? mktPill(app.seller.status, MA_SELLER_STATUS) : "Not created"}</div></div>
        </div>
        <div class="mkt-order-note"><strong>Wants to sell:</strong> ${esc(app.sellIntent || "—")}</div>
        <div class="mkt-order-note"><strong>Business description:</strong><br />${esc(app.businessDescription || "—")}</div>
        ${app.experience ? `<div class="mkt-order-note"><strong>Experience:</strong><br />${esc(app.experience)}</div>` : ""}
        ${app.portfolio ? `<div class="mkt-order-note"><strong>Portfolio / links:</strong><br />${esc(app.portfolio)}</div>` : ""}
        ${app.additionalInfo ? `<div class="mkt-order-note"><strong>Additional info:</strong><br />${esc(app.additionalInfo)}</div>` : ""}
        ${maDocList(app.documents)}
        ${app.adminNotes ? `<div class="mkt-hint-box"><strong>Private notes:</strong> ${esc(app.adminNotes)}</div>` : ""}
        ${app.decisionNote ? `<div class="mkt-hint-box"><strong>Last note to applicant:</strong> ${esc(app.decisionNote)}</div>` : ""}
        ${
          timeline.length
            ? `<div><div class="mkt-kv"><div class="k">History</div></div><div class="mkt-spec mkt-mt">
                 ${timeline
                   .map(
                     (event) => `<div class="mkt-spec-row"><span>${esc(event.action.replace(/_/g, " "))}</span><strong>${esc(today(event.created_at))}</strong></div>`
                   )
                   .join("")}
               </div></div>`
            : ""
        }
        <div class="mkt-form mkt-mt" id="maAppActions">
          <div>
            <label for="maAppNote">Note to applicant</label>
            <textarea id="maAppNote" maxlength="2000" placeholder="Shared with the applicant when you decide or request more info."></textarea>
          </div>
          <div>
            <label for="maAppPrivate">Private note (admins only)</label>
            <textarea id="maAppPrivate" maxlength="4000" placeholder="Internal context for the team.">${esc(app.adminNotes || "")}</textarea>
          </div>
          <div class="actions" style="flex-wrap:wrap">
            ${
              final
                ? ""
                : `<button class="btn btn-ghost" type="button" data-app-act="under_review">Mark under review</button>
                   <button class="btn btn-ghost" type="button" data-app-act="more_info">Request more info</button>
                   <button class="btn btn-primary" type="button" data-app-act="approve">Approve</button>
                   <button class="btn btn-danger" type="button" data-app-act="reject">Reject</button>`
            }
            <button class="btn btn-ghost" type="button" data-app-act="note">Save private note</button>
          </div>
        </div>
      </div>`;

    modal.body.querySelectorAll("[data-app-act]").forEach((button) => {
      button.addEventListener("click", () =>
        submitApplicationAction(app.id, button.dataset.appAct, button, modal)
      );
    });
  } catch (error) {
    modal.body.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load application</strong>${esc(error.message)}</div>`;
  }
}

async function submitApplicationAction(appId, action, button, modal) {
  const note = (ma$("#maAppNote")?.value || "").trim();
  const privateNote = (ma$("#maAppPrivate")?.value || "").trim();
  if (["more_info", "reject"].includes(action) && !note) {
    return toast("Add a note", "error", "Tell the applicant what you need or why it was rejected.");
  }
  const original = button.textContent;
  button.disabled = true;
  button.innerHTML = '<span class="mkt-inline-loading"></span>';
  try {
    if (action === "note") {
      await api.patch(`/api/admin/market/applications/${encodeURIComponent(appId)}/notes`, {
        privateNote,
      });
      toast("Private note saved", "success");
    } else {
      await api.post(`/api/admin/market/applications/${encodeURIComponent(appId)}/decide`, {
        action,
        note,
        privateNote,
      });
      toast("Application updated", "success", MKT_APPLICATION_STATUS[{
        under_review: "under_review",
        more_info: "more_info",
        approve: "approved",
        reject: "rejected",
      }[action]]);
    }
    modal.close();
    await loadMarketApplications();
    await loadMarketOverview();
  } catch (error) {
    toast("Could not update application", "error", error.message);
    button.disabled = false;
    button.textContent = original;
  }
}

/* ------------------------------------------------------------- sellers */
async function loadMarketSellers() {
  const body = ma$("#maSellersBody");
  if (body) body.innerHTML = `<tr><td colspan="7"><div class="skeleton skeleton-row"></div></td></tr>`;
  try {
    const params = new URLSearchParams();
    if (maState.sellerStatus) params.set("status", maState.sellerStatus);
    if (maState.sellerQuery) params.set("q", maState.sellerQuery);
    const data = await api.get(`/api/admin/market/sellers?${params}`);
    maState.sellers = data.sellers || [];
    const count = ma$("#maSellerCount");
    if (count) count.textContent = `${maState.sellers.length} seller${maState.sellers.length === 1 ? "" : "s"}`;
    renderMarketSellers();
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="7">${maCell(error.message)}</td></tr>`;
  }
}

function renderMarketSellers() {
  const body = ma$("#maSellersBody");
  if (!body) return;
  if (!maState.sellers.length) {
    body.innerHTML = `<tr><td colspan="7">${maCell("No sellers match this filter.")}</td></tr>`;
    return;
  }
  body.innerHTML = maState.sellers
    .map(
      (seller) => `
      <tr>
        <td>
          <strong>${esc(seller.displayName)}</strong>
          <div class="small muted">Seller #${esc(String(seller.userId))}</div>
        </td>
        <td class="hide-sm">${esc(seller.email || "—")}<div class="small muted">${esc(seller.name || "")}</div></td>
        <td class="num hide-md">${seller.products}</td>
        <td class="num hide-md">${seller.completed}</td>
        <td class="num">${maMoney(seller.available)}</td>
        <td>${mktPill(seller.status, MA_SELLER_STATUS)}</td>
        <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-seller-manage="${esc(String(seller.userId))}">Manage</button></td>
      </tr>`
    )
    .join("");
  body.querySelectorAll("[data-seller-manage]").forEach((button) => {
    button.addEventListener("click", () => openSeller(Number(button.dataset.sellerManage)));
  });
}

async function openSeller(userId) {
  const modal = mktModal({ title: "Seller", wide: true, body: `<div class="mkt-skel" style="height:200px"></div>` });
  try {
    const data = await api.get(`/api/admin/market/sellers/${encodeURIComponent(userId)}`);
    const seller = data.seller;
    const totals = data.totals || {};
    const rate = seller.commissionBps === null || seller.commissionBps === undefined
      ? ""
      : (Number(seller.commissionBps) / 100).toFixed(2);
    const recentOrders = (data.orders || []).slice(0, 5);
    const products = data.products || [];

    modal.body.innerHTML = `
      <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
        <span class="oid">${esc(seller.displayName)}</span>
        ${mktPill(seller.status, MA_SELLER_STATUS)}
        <span class="spacer"></span>
        <span class="mkt-small mkt-muted">Since ${esc(today(seller.createdAt))}</span>
      </div>
      <div class="mkt-order-body" style="padding:0.9rem 0">
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Email</div><div class="v">${esc(seller.email || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Rating</div><div class="v">${mktStars(seller.rating && seller.rating.average, seller.rating && seller.rating.count)}</div></div>
          <div class="mkt-kv"><div class="k">Total sales</div><div class="v">${maMoney(totals.totalSales)}</div></div>
          <div class="mkt-kv"><div class="k">Available</div><div class="v">${maMoney(totals.available)}</div></div>
          <div class="mkt-kv"><div class="k">Pending</div><div class="v">${maMoney(totals.pending)}</div></div>
          <div class="mkt-kv"><div class="k">Withdrawn</div><div class="v">${maMoney(totals.withdrawn)}</div></div>
        </div>
        <div class="mkt-order-note"><strong>Bio:</strong> ${esc(seller.bio || "—")}</div>
        ${seller.suspendedReason ? `<div class="mkt-hint-box"><strong>Status reason:</strong> ${esc(seller.suspendedReason)}</div>` : ""}
        ${
          products.length
            ? `<div><div class="mkt-kv"><div class="k">Listings</div></div><div class="mkt-spec mkt-mt">
                 ${products
                   .map(
                     (p) => `<div class="mkt-spec-row"><span>${esc(p.name)}</span><strong>${mktPill(p.status, MKT_PRODUCT_STATUS)}</strong></div>`
                   )
                   .join("")}
               </div></div>`
            : ""
        }
        ${
          recentOrders.length
            ? `<div><div class="mkt-kv"><div class="k">Recent orders</div></div><div class="mkt-spec mkt-mt">
                 ${recentOrders
                   .map(
                     (o) => `<div class="mkt-spec-row"><span>${esc(o.id)} · ${esc(o.product && o.product.name)}</span><strong>${maMoney(o.total)}</strong></div>`
                   )
                   .join("")}
               </div></div>`
            : ""
        }
        <div class="mkt-form mkt-mt">
          <div class="two">
            <div>
              <label for="maSellerRate">Commission override (%)</label>
              <input id="maSellerRate" type="number" min="0" max="95" step="0.01" value="${esc(rate)}" placeholder="Use category / global" />
              <div class="help">Leave blank to inherit the category or global rate.</div>
            </div>
            <div>
              <label>Current status</label>
              <div>${mktPill(seller.status, MA_SELLER_STATUS)}</div>
            </div>
          </div>
          <div>
            <label for="maSellerReason">Reason / note for action</label>
            <textarea id="maSellerReason" maxlength="800" placeholder="Shared with the seller when suspending or revoking.">${esc(seller.suspendedReason || "")}</textarea>
          </div>
          <div class="actions" style="flex-wrap:wrap">
            <button class="btn btn-primary" type="button" data-seller-save-rate>Save commission</button>
            ${
              seller.status === "active"
                ? `<button class="btn btn-ghost" type="button" data-seller-act="suspend">Suspend</button>
                   <button class="btn btn-danger" type="button" data-seller-act="revoke">Revoke</button>`
                : `<button class="btn btn-primary" type="button" data-seller-act="reactivate">Reactivate</button>`
            }
          </div>
        </div>
      </div>`;

    modal.body.querySelector("[data-seller-save-rate]").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const value = maNum(ma$("#maSellerRate").value);
        await api.patch(`/api/admin/market/sellers/${encodeURIComponent(userId)}`, {
          commissionPercent: value === null ? null : value,
        });
        toast("Commission updated", "success");
        await loadMarketSettings();
      } catch (error) {
        toast("Could not save commission", "error", error.message);
      } finally {
        button.disabled = false;
      }
    });

    modal.body.querySelectorAll("[data-seller-act]").forEach((button) => {
      button.addEventListener("click", async () => {
        const action = button.dataset.sellerAct;
        const reason = (ma$("#maSellerReason")?.value || "").trim();
        if (["suspend", "revoke"].includes(action)) {
          const ok = await mktConfirm(
            action === "revoke"
              ? "Revoking removes seller access permanently and suspends their listings. Continue?"
              : "Suspend this seller? Their listings are hidden until reactivated.",
            { title: action === "revoke" ? "Revoke seller" : "Suspend seller", confirmLabel: action === "revoke" ? "Revoke" : "Suspend", danger: action === "revoke" }
          );
          if (!ok) return;
        }
        button.disabled = true;
        try {
          await api.patch(`/api/admin/market/sellers/${encodeURIComponent(userId)}`, { action, reason });
          toast("Seller updated", "success");
          modal.close();
          await loadMarketSellers();
          await loadMarketOverview();
        } catch (error) {
          toast("Could not update seller", "error", error.message);
          button.disabled = false;
        }
      });
    });
  } catch (error) {
    modal.body.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load seller</strong>${esc(error.message)}</div>`;
  }
}

/* ------------------------------------------------------------ listings */
async function loadMarketListings() {
  const body = ma$("#maListingsBody");
  if (body) body.innerHTML = `<tr><td colspan="7"><div class="skeleton skeleton-row"></div></td></tr>`;
  try {
    const params = new URLSearchParams();
    if (maState.listingStatus) params.set("status", maState.listingStatus);
    if (maState.listingQuery) params.set("q", maState.listingQuery);
    const data = await api.get(`/api/admin/market/products?${params}`);
    maState.listings = data.products || [];
    const count = ma$("#maListingCount");
    if (count) count.textContent = `${maState.listings.length} listing${maState.listings.length === 1 ? "" : "s"}`;
    renderMarketListings();
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="7">${maCell(error.message)}</td></tr>`;
  }
}

function renderMarketListings() {
  const body = ma$("#maListingsBody");
  if (!body) return;
  if (!maState.listings.length) {
    body.innerHTML = `<tr><td colspan="7">${maCell("No listings match this filter.")}</td></tr>`;
    return;
  }
  body.innerHTML = maState.listings
    .map(
      (product) => `
      <tr>
        <td>
          <div style="display:flex;gap:0.6rem;align-items:center;min-width:0">
            <span class="thumb" style="width:40px;height:34px;border-radius:8px;overflow:hidden;display:grid;place-items:center;background:rgba(124,92,255,0.12);flex:none">
              ${product.image ? `<img src="${esc(product.image)}" alt="" style="width:100%;height:100%;object-fit:cover" />` : esc(product.emoji || "📦")}
            </span>
            <div style="min-width:0">
              <strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(product.name)}</strong>
              <div class="small muted">${esc(product.id)} · ${esc(product.category)}</div>
            </div>
          </div>
        </td>
        <td class="hide-sm">${esc(product.sellerName || "—")}<div class="small muted">${esc(product.sellerEmail || "")}</div></td>
        <td class="num">${maMoney(product.price)}</td>
        <td class="num hide-md">${product.stock === null ? "∞" : product.stock}</td>
        <td>${mktPill(product.status, MKT_PRODUCT_STATUS)}</td>
        <td class="hide-md">${esc(today(product.submittedAt || product.createdAt))}</td>
        <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-listing-manage="${esc(product.id)}">Manage</button></td>
      </tr>`
    )
    .join("");
  body.querySelectorAll("[data-listing-manage]").forEach((button) => {
    button.addEventListener("click", () => openListing(button.dataset.listingManage));
  });
}

function openListing(productId) {
  const product = maState.listings.find((p) => p.id === productId);
  if (!product) return toast("Listing not found", "error");
  const categories = (typeof state !== "undefined" && state.categories) || [];
  const catOptions = categories.length
    ? categories
        .map((c) => `<option value="${esc(c.name)}" ${c.name === product.category ? "selected" : ""}>${esc(c.name)}</option>`)
        .join("")
    : `<option value="${esc(product.category)}" selected>${esc(product.category)}</option>`;
  const typeOptions = MA_DELIVERY_TYPES.map(
    ([value, label]) => `<option value="${value}" ${value === product.deliveryType ? "selected" : ""}>${esc(label)}</option>`
  ).join("");

  const modal = mktModal({
    title: "Listing",
    wide: true,
    body: `
      <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
        <span class="oid">${esc(product.id)}</span>
        ${mktPill(product.status, MKT_PRODUCT_STATUS)}
        <span class="spacer"></span>
        <span class="mkt-price">${maMoney(product.price)}</span>
      </div>
      <div class="mkt-order-body" style="padding:0.9rem 0">
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Seller</div><div class="v">${esc(product.sellerName || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Category</div><div class="v">${esc(product.category)}</div></div>
          <div class="mkt-kv"><div class="k">Stock</div><div class="v">${product.stock === null ? "Unlimited" : product.stock}</div></div>
          <div class="mkt-kv"><div class="k">Delivery</div><div class="v">${esc(product.deliveryType || "—")}</div></div>
        </div>
        ${product.rejectionReason ? `<div class="mkt-hint-box"><strong>Rejection reason:</strong> ${esc(product.rejectionReason)}</div>` : ""}
        ${product.adminNote ? `<div class="mkt-hint-box"><strong>Internal note:</strong> ${esc(product.adminNote)}</div>` : ""}
        <div class="mkt-panel" style="padding:0.9rem;margin-top:0.5rem">
          <h2 style="font-size:0.95rem">Edit listing</h2>
          <form class="mkt-form" id="maListingForm" style="margin-top:0.6rem">
            <div><label for="maListingName">Title</label><input id="maListingName" maxlength="140" value="${esc(product.name)}" /></div>
            <div><label for="maListingDescription">Description</label><textarea id="maListingDescription" maxlength="6000">${esc(product.description || "")}</textarea></div>
            <div class="two">
              <div><label for="maListingCategory">Category</label><select id="maListingCategory">${catOptions}</select></div>
              <div><label for="maListingPrice">Price (${esc(maSymbol())})</label><input id="maListingPrice" type="number" min="0.01" step="0.01" value="${(Number(product.priceCents) / 100).toFixed(2)}" /></div>
            </div>
            <div class="two">
              <div><label for="maListingStock">Stock</label><input id="maListingStock" type="number" min="0" step="1" value="${product.stock === null ? "" : product.stock}" placeholder="Blank = unlimited" /></div>
              <div><label for="maListingType">Delivery type</label><select id="maListingType">${typeOptions}</select></div>
            </div>
            <div><label for="maListingDelivery">Delivery instructions (private)</label><textarea id="maListingDelivery" maxlength="2000">${esc(product.deliveryInstructions || "")}</textarea></div>
            <div><label for="maListingExtra">Extra information (public)</label><textarea id="maListingExtra" maxlength="2000">${esc(product.extraInfo || "")}</textarea></div>
            <div class="actions" style="justify-content:flex-end">
              <a class="btn btn-ghost" href="/product.html?id=${encodeURIComponent(product.id)}" target="_blank" rel="noopener">Preview</a>
              <button class="btn btn-primary" type="submit">Save changes</button>
            </div>
          </form>
        </div>
        <div class="mkt-form mkt-mt">
          <div><label for="maListingNote">Admin note / reason</label><textarea id="maListingNote" maxlength="2000" placeholder="Used for rejection, change requests, suspension or internal notes."></textarea></div>
          <div class="actions" style="flex-wrap:wrap">
            <button class="btn btn-primary" type="button" data-listing-act="approve">Approve</button>
            <button class="btn btn-ghost" type="button" data-listing-act="changes">Request changes</button>
            <button class="btn btn-danger" type="button" data-listing-act="reject">Reject</button>
            <button class="btn btn-ghost" type="button" data-listing-act="suspend">Suspend</button>
            <button class="btn btn-ghost" type="button" data-listing-act="restore">Restore</button>
            <button class="btn btn-ghost" type="button" data-listing-act="note">Save note</button>
          </div>
        </div>
      </div>`,
  });

  modal.body.querySelector("#maListingForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = event.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const stockRaw = ma$("#maListingStock").value;
      const deliveryType = ma$("#maListingType").value;
      await api.patch(`/api/admin/market/products/${encodeURIComponent(product.id)}`, {
        name: ma$("#maListingName").value.trim(),
        description: ma$("#maListingDescription").value.trim(),
        category: ma$("#maListingCategory").value,
        price: maNum(ma$("#maListingPrice").value),
        stock: stockRaw === "" ? null : Number(stockRaw),
        deliveryType,
        deliveryInstructions: ma$("#maListingDelivery").value.trim(),
        extraInfo: ma$("#maListingExtra").value.trim(),
        productType: deliveryType,
      });
      toast("Listing saved", "success");
      modal.close();
      await loadMarketListings();
    } catch (error) {
      toast("Could not save listing", "error", error.message);
      submit.disabled = false;
    }
  });

  modal.body.querySelectorAll("[data-listing-act]").forEach((button) => {
    button.addEventListener("click", async () => {
      const action = button.dataset.listingAct;
      const note = (ma$("#maListingNote")?.value || "").trim();
      if (["reject", "changes", "suspend"].includes(action) && !note) {
        return toast("Add a reason", "error", "Explain the decision so the seller can act on it.");
      }
      button.disabled = true;
      try {
        await api.patch(`/api/admin/market/products/${encodeURIComponent(product.id)}`, { action, note });
        toast("Listing updated", "success");
        modal.close();
        await loadMarketListings();
        await loadMarketOverview();
      } catch (error) {
        toast("Could not update listing", "error", error.message);
        button.disabled = false;
      }
    });
  });
}

/* -------------------------------------------------------------- orders */
async function loadMarketOrders() {
  const body = ma$("#maOrdersBody");
  if (body) body.innerHTML = `<tr><td colspan="8"><div class="skeleton skeleton-row"></div></td></tr>`;
  try {
    const params = new URLSearchParams();
    if (maState.orderStatus) params.set("status", maState.orderStatus);
    if (maState.orderQuery) params.set("q", maState.orderQuery);
    const data = await api.get(`/api/admin/market/orders?${params}`);
    maState.orders = data.orders || [];
    const count = ma$("#maOrderCount");
    if (count) count.textContent = `${maState.orders.length} order${maState.orders.length === 1 ? "" : "s"}`;
    renderMarketOrders();
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="8">${maCell(error.message)}</td></tr>`;
  }
}

function renderMarketOrders() {
  const body = ma$("#maOrdersBody");
  if (!body) return;
  if (!maState.orders.length) {
    body.innerHTML = `<tr><td colspan="8">${maCell("No marketplace orders match this filter.")}</td></tr>`;
    return;
  }
  body.innerHTML = maState.orders
    .map(
      (order) => `
      <tr>
        <td><span class="mkt-mono">${esc(order.id)}</span></td>
        <td class="hide-sm">${esc(order.buyerName || "—")}</td>
        <td class="hide-md">${esc(order.sellerName || "—")}</td>
        <td class="num">${maMoney(order.total)}</td>
        <td class="num hide-md">${maMoney(order.commission)}</td>
        <td>${mktPill(order.status)}</td>
        <td class="hide-md">${esc(today(order.createdAt))}</td>
        <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-order-manage="${esc(order.id)}">Manage</button></td>
      </tr>`
    )
    .join("");
  body.querySelectorAll("[data-order-manage]").forEach((button) => {
    button.addEventListener("click", () => openMarketOrder(button.dataset.orderManage));
  });
}

async function openMarketOrder(orderId) {
  const modal = mktModal({ title: "Market order", wide: true, body: `<div class="mkt-skel" style="height:200px"></div>` });
  try {
    const data = await api.get(`/api/admin/market/orders/${encodeURIComponent(orderId)}`);
    const order = data.order;
    const dispute = data.dispute;
    const events = data.events || [];
    const canRelease = ["paid", "awaiting_delivery", "delivered", "buyer_confirmation"].includes(order.status);
    const canRefund = !["refunded", "disputed"].includes(order.status);

    modal.body.innerHTML = `
      <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
        <span class="oid">${esc(order.id)}</span>
        ${mktPill(order.status)}
        <span class="spacer"></span>
        <span class="mkt-price">${maMoney(order.total)}</span>
      </div>
      <div class="mkt-order-body" style="padding:0.9rem 0">
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(order.buyerName || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Seller</div><div class="v">${esc(order.sellerName || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Commission</div><div class="v">${maMoney(order.commission)} (${(Number(order.commissionBps || 0) / 100).toFixed(2)}%)</div></div>
          <div class="mkt-kv"><div class="k">Seller net</div><div class="v">${maMoney(order.sellerNet)}</div></div>
          <div class="mkt-kv"><div class="k">Placed</div><div class="v">${esc(today(order.createdAt))}</div></div>
          <div class="mkt-kv"><div class="k">Escrow release</div><div class="v">${esc(order.releaseDate ? today(order.releaseDate) : "—")}</div></div>
        </div>
        ${order.deliveryNotes ? `<div class="mkt-order-note"><strong>Delivery note:</strong> ${esc(order.deliveryNotes)}</div>` : ""}
        ${order.deliveryContent ? `<div><div class="mkt-kv"><div class="k">Delivered content</div></div><div class="mkt-code mkt-mt">${esc(order.deliveryContent)}</div></div>` : ""}
        ${dispute ? `<div class="mkt-hint-box"><strong>Dispute ${esc(dispute.id)}:</strong> ${esc(dispute.reason)} — ${esc(MKT_DISPUTE_STATUS[dispute.status] || dispute.status)}</div>` : ""}
        ${events.length ? `<div><div class="mkt-kv"><div class="k">Audit trail</div></div><div class="mkt-spec mkt-mt">
          ${events.map((event) => `<div class="mkt-spec-row"><span>${esc(event.action.replace(/_/g, " "))}</span><strong>${esc(today(event.created_at))}</strong></div>`).join("")}
        </div></div>` : ""}
        <div class="mkt-form mkt-mt">
          <div class="two">
            <div><label for="maOrderNote">Admin note</label><input id="maOrderNote" maxlength="1000" placeholder="Optional note saved to the audit log" /></div>
            <div><label for="maRefundAmount">Refund amount (${esc(maSymbol())})</label><input id="maRefundAmount" type="number" min="0.01" step="0.01" value="${(Number(order.totalCents) / 100).toFixed(2)}" /></div>
          </div>
          <div class="actions" style="flex-wrap:wrap">
            ${canRelease ? `<button class="btn btn-primary" type="button" data-order-act="release">Release earnings</button>` : ""}
            ${canRefund ? `<button class="btn btn-danger" type="button" data-order-act="refund">Refund buyer</button>` : ""}
            ${dispute ? `<button class="btn btn-ghost" type="button" data-order-dispute="${esc(dispute.id)}">Open dispute</button>` : ""}
          </div>
        </div>
      </div>`;

    modal.body.querySelectorAll("[data-order-act]").forEach((button) => {
      button.addEventListener("click", async () => {
        const action = button.dataset.orderAct;
        const note = (ma$("#maOrderNote")?.value || "").trim();
        const amount = maNum(ma$("#maRefundAmount")?.value);
        const ok = await mktConfirm(
          action === "release"
            ? "Release these escrow funds to the seller now?"
            : `Refund ${amount === null ? "the buyer" : maMoney(amount)} to the buyer?`,
          { title: action === "release" ? "Release earnings" : "Refund buyer", confirmLabel: action === "release" ? "Release" : "Refund", danger: action === "refund" }
        );
        if (!ok) return;
        button.disabled = true;
        try {
          if (action === "release") {
            await api.post(`/api/admin/market/orders/${encodeURIComponent(order.id)}/release`, { note });
          } else {
            await api.post(`/api/admin/market/orders/${encodeURIComponent(order.id)}/refund`, { note, amount });
          }
          toast(action === "release" ? "Funds released" : "Refund processed", "success");
          modal.close();
          await loadMarketOrders();
          await loadMarketOverview();
        } catch (error) {
          toast("Could not update order", "error", error.message);
          button.disabled = false;
        }
      });
    });

    const disputeButton = modal.body.querySelector("[data-order-dispute]");
    if (disputeButton) {
      disputeButton.addEventListener("click", () => {
        modal.close();
        openResolveDispute(disputeButton.dataset.orderDispute);
      });
    }
  } catch (error) {
    modal.body.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load order</strong>${esc(error.message)}</div>`;
  }
}

/* ------------------------------------------------------------ disputes */
async function loadMarketDisputes() {
  const root = ma$("#maDisputesBody");
  if (root) root.innerHTML = `<div class="mkt-skel" style="height:120px"></div>`;
  try {
    const params = new URLSearchParams();
    if (maState.disputeStatus) params.set("status", maState.disputeStatus);
    const data = await api.get(`/api/admin/market/disputes?${params}`);
    maState.disputes = data.disputes || [];
    renderMarketDisputes();
  } catch (error) {
    if (root) root.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load disputes</strong>${esc(error.message)}</div>`;
  }
}

function renderMarketDisputes() {
  const root = ma$("#maDisputesBody");
  if (!root) return;
  if (!maState.disputes.length) {
    root.innerHTML = `<div class="mkt-empty"><span class="glyph">🛡️</span><strong>No disputes</strong>No buyer disputes match this filter.</div>`;
    return;
  }
  root.innerHTML = maState.disputes
    .map((dispute) => {
      const order = dispute.order || {};
      const resolved = String(dispute.status).startsWith("resolved") || dispute.status === "cancelled";
      return `<div class="mkt-order-card">
        <div class="mkt-order-head">
          <span class="oid">${esc(dispute.id)}</span>
          ${mktPill(dispute.status, MKT_DISPUTE_STATUS)}
          <span class="spacer"></span>
          <span class="mkt-small mkt-muted">${timeAgo(dispute.createdAt)}</span>
          <span class="mkt-price">${maMoney(order.total)}</span>
        </div>
        <div class="mkt-order-body">
          <div class="mkt-order-note"><strong>${esc(dispute.reason)}</strong><br />${esc(dispute.description || "")}</div>
          <div class="mkt-order-grid">
            <div class="mkt-kv"><div class="k">Order</div><div class="v mkt-mono">${esc(dispute.orderId)}</div></div>
            <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(order.buyerName || "—")}</div></div>
            <div class="mkt-kv"><div class="k">Seller</div><div class="v">${esc(order.sellerName || "—")}</div></div>
            <div class="mkt-kv"><div class="k">Order status</div><div class="v">${mktPill(order.status)}</div></div>
          </div>
          ${dispute.resolutionNote ? `<div class="mkt-hint-box"><strong>Decision:</strong> ${esc(dispute.resolutionNote)}${dispute.refundCents ? ` · Refunded ${maMoney(dispute.refund)}` : ""}</div>` : ""}
          <div class="mkt-order-actions">
            <button class="btn ${resolved ? "btn-ghost" : "btn-primary"} btn-sm" type="button" data-dispute-open="${esc(dispute.id)}">${resolved ? "View case" : "Resolve case"}</button>
          </div>
        </div>
      </div>`;
    })
    .join("");
  root.querySelectorAll("[data-dispute-open]").forEach((button) => {
    button.addEventListener("click", () => openResolveDispute(button.dataset.disputeOpen));
  });
}

async function openResolveDispute(disputeId) {
  const modal = mktModal({ title: "Dispute", wide: true, body: `<div class="mkt-skel" style="height:200px"></div>` });
  try {
    const data = await api.get(`/api/admin/market/disputes/${encodeURIComponent(disputeId)}`);
    const dispute = data.dispute;
    const order = data.order || {};
    const events = data.events || [];
    const resolved = String(dispute.status).startsWith("resolved") || dispute.status === "cancelled";
    const evidence = dispute.evidence || [];

    modal.body.innerHTML = `
      <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
        <span class="oid">${esc(dispute.id)}</span>
        ${mktPill(dispute.status, MKT_DISPUTE_STATUS)}
        <span class="spacer"></span>
        <span class="mkt-price">${maMoney(order.total)}</span>
      </div>
      <div class="mkt-order-body" style="padding:0.9rem 0">
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Order</div><div class="v mkt-mono">${esc(dispute.orderId)}</div></div>
          <div class="mkt-kv"><div class="k">Buyer</div><div class="v">${esc(order.buyerName || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Seller</div><div class="v">${esc(order.sellerName || "—")}</div></div>
          <div class="mkt-kv"><div class="k">Order status</div><div class="v">${mktPill(order.status)}</div></div>
        </div>
        <div class="mkt-order-note"><strong>${esc(dispute.reason)}</strong><br />${esc(dispute.description || "")}</div>
        ${order.deliveryNotes ? `<div class="mkt-order-note"><strong>Delivery note:</strong> ${esc(order.deliveryNotes)}</div>` : ""}
        ${order.deliveryContent ? `<div><div class="mkt-kv"><div class="k">Delivered content</div></div><div class="mkt-code mkt-mt">${esc(order.deliveryContent)}</div></div>` : ""}
        ${dispute.resolutionNote ? `<div class="mkt-hint-box"><strong>Decision:</strong> ${esc(dispute.resolutionNote)}${dispute.refundCents ? ` · Refunded ${maMoney(dispute.refund)}` : ""}</div>` : ""}
        ${
          evidence.length
            ? `<div><div class="mkt-kv"><div class="k">Evidence</div></div><div class="mkt-files mkt-mt">${evidence
                .map(
                  (item) => `<div class="mkt-file">
                    <span class="pill pill-customer" style="text-transform:capitalize">${esc(item.role)}</span>
                    <span class="name">${esc(item.note || (item.file && item.file.name) || "Evidence")}</span>
                    ${item.file ? `<a href="${esc(item.file.url)}" target="_blank" rel="noopener" style="color:var(--accent-2)">Open</a>` : ""}
                    <span class="size">${esc(today(item.createdAt))}</span>
                  </div>`
                )
                .join("")}</div></div>`
            : ""
        }
        ${events.length ? `<div><div class="mkt-kv"><div class="k">Audit trail</div></div><div class="mkt-spec mkt-mt">
          ${events.map((event) => `<div class="mkt-spec-row"><span>${esc(event.action.replace(/_/g, " "))}</span><strong>${esc(today(event.created_at))}</strong></div>`).join("")}
        </div></div>` : ""}
        ${
          resolved
            ? ""
            : `<div class="mkt-form mkt-mt">
                <div><label for="maDisputeNote">Resolution note</label><textarea id="maDisputeNote" maxlength="2000" placeholder="Explain the decision to both parties."></textarea></div>
                <div><label for="maDisputeRefund">Partial refund amount (${esc(maSymbol())})</label><input id="maDisputeRefund" type="number" min="0.01" step="0.01" placeholder="Only for partial refunds" /></div>
                <div class="actions" style="flex-wrap:wrap">
                  <button class="btn btn-primary" type="button" data-dispute-act="release">Release to seller</button>
                  <button class="btn btn-danger" type="button" data-dispute-act="refund">Refund buyer</button>
                  <button class="btn btn-ghost" type="button" data-dispute-act="partial">Partial refund</button>
                  <button class="btn btn-ghost" type="button" data-dispute-act="more_info">Request more info</button>
                  <button class="btn btn-ghost" type="button" data-dispute-act="cancel">Cancel dispute</button>
                </div>
              </div>`
        }
      </div>`;

    modal.body.querySelectorAll("[data-dispute-act]").forEach((button) => {
      button.addEventListener("click", async () => {
        const action = button.dataset.disputeAct;
        const note = (ma$("#maDisputeNote")?.value || "").trim();
        const refundAmount = maNum(ma$("#maDisputeRefund")?.value);
        if (["release", "refund", "partial", "cancel"].includes(action)) {
          const ok = await mktConfirm(
            action === "release"
              ? "Release the escrow balance to the seller?"
              : action === "refund"
              ? "Refund the buyer in full?"
              : action === "partial"
              ? `Refund ${refundAmount === null ? "the entered amount" : maMoney(refundAmount)} to the buyer?`
              : "Cancel this dispute and return the order to its previous state?",
            { title: "Resolve dispute", confirmLabel: "Confirm", danger: action !== "release" }
          );
          if (!ok) return;
        }
        if (action === "partial" && (!refundAmount || refundAmount <= 0)) {
          return toast("Enter an amount", "error", "Partial refunds need a positive amount.");
        }
        button.disabled = true;
        try {
          await api.post(`/api/admin/market/disputes/${encodeURIComponent(dispute.id)}/resolve`, {
            action,
            note,
            refundAmount: action === "partial" ? refundAmount : 0,
          });
          toast("Dispute updated", "success");
          modal.close();
          await loadMarketDisputes();
          await loadMarketOrders();
          await loadMarketOverview();
        } catch (error) {
          toast("Could not resolve dispute", "error", error.message);
          button.disabled = false;
        }
      });
    });
  } catch (error) {
    modal.body.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load dispute</strong>${esc(error.message)}</div>`;
  }
}

/* ------------------------------------------------------------ settings */
async function loadMarketSettings() {
  try {
    const data = await api.get("/api/admin/market/settings");
    const s = data.settings;
    maState.settings = s;
    const symbol = maSymbol();
    ma$$(".ma-symbol").forEach((el) => (el.textContent = symbol));

    const set = (selector, value) => {
      const el = ma$(selector);
      if (el) el.value = value === null || value === undefined ? "" : value;
    };
    set("#maGlobalPercent", (Number(s.globalBps) / 100).toFixed(2));
    set("#maPromoPercent", s.promoBps ? (Number(s.promoBps) / 100).toFixed(2) : "");
    set("#maPromoUntil", s.promoUntil || "");
    set("#maReleaseDays", s.releaseDays);
    set("#maMinCommission", s.minCents ? (Number(s.minCents) / 100).toFixed(2) : "");
    set("#maMaxCommission", s.maxCents ? (Number(s.maxCents) / 100).toFixed(2) : "");
    set("#maPayoutMin", (Number(s.payoutMinCents) / 100).toFixed(2));
    set("#maUploadMaxKb", s.uploadMaxKb);
    set("#maAllowedExt", s.allowedExt || "");
    set("#maTerms", s.terms || "");
    const enabled = ma$("#maEnabled");
    if (enabled) enabled.checked = !!s.enabled;
    const auto = ma$("#maAutoApprove");
    if (auto) auto.checked = !!s.autoApproveProducts;

    const catBody = ma$("#maCategoryRates");
    if (catBody) {
      const categories = data.categories || [];
      catBody.innerHTML = categories.length
        ? categories
            .map(
              (c) => `<tr>
                <td>${esc(c.name)}</td>
                <td class="num"><input class="ma-rate-input" type="number" min="0" max="95" step="0.01" value="${c.commissionBps === null ? "" : (Number(c.commissionBps) / 100).toFixed(2)}" data-cat-rate="${esc(c.name)}" placeholder="global" style="max-width:120px" /></td>
                <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-cat-save="${esc(c.name)}">Save</button></td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="3">${maCell("No categories yet.")}</td></tr>`;
      catBody.querySelectorAll("[data-cat-save]").forEach((button) => {
        button.addEventListener("click", () => saveCategoryRate(button.dataset.catSave, button));
      });
    }

    const sellerBody = ma$("#maSellerRates");
    if (sellerBody) {
      const sellers = data.sellers || [];
      sellerBody.innerHTML = sellers.length
        ? sellers
            .map(
              (seller) => `<tr>
                <td><strong>${esc(seller.name)}</strong><div class="small muted">${esc(seller.email || "")}</div></td>
                <td class="num"><input class="ma-rate-input" type="number" min="0" max="95" step="0.01" value="${seller.commissionBps === null ? "" : (Number(seller.commissionBps) / 100).toFixed(2)}" data-seller-rate="${seller.userId}" placeholder="inherit" style="max-width:120px" /></td>
                <td class="num"><button class="btn btn-ghost btn-sm" type="button" data-seller-rate-save="${seller.userId}">Save</button></td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="3">${maCell("No active sellers yet.")}</td></tr>`;
      sellerBody.querySelectorAll("[data-seller-rate-save]").forEach((button) => {
        button.addEventListener("click", () => saveSellerRate(Number(button.dataset.sellerRateSave), button));
      });
    }

    const toggleBox = ma$("#maNotificationToggles");
    if (toggleBox) {
      const events = data.events || {};
      const entries = Object.keys(events);
      toggleBox.innerHTML = entries.length
        ? entries
            .map(
              (event) => `<label class="mkt-check" style="cursor:pointer">
                <input type="checkbox" data-event="${esc(event)}" ${events[event] ? "checked" : ""} />
                <span>${esc(MA_EVENT_LABELS[event] || event.replace(/_/g, " "))}</span>
              </label>`
            )
            .join("")
        : `<p class="small muted">No marketplace notification events registered.</p>`;
    }
  } catch (error) {
    toast("Could not load settings", "error", error.message);
  }
}

async function saveMarketSettings(event) {
  if (event) event.preventDefault();
  const button = ma$("#maSaveSettings");
  const saved = ma$("#maSettingsSaved");
  if (button) {
    button.disabled = true;
    button.innerHTML = '<span class="mkt-inline-loading"></span> Saving…';
  }
  try {
    const payload = {
      globalPercent: maNum(ma$("#maGlobalPercent").value),
      promoPercent: maNum(ma$("#maPromoPercent").value),
      promoUntil: ma$("#maPromoUntil").value || "",
      minCommission: maNum(ma$("#maMinCommission").value),
      maxCommission: maNum(ma$("#maMaxCommission").value),
      releaseDays: maNum(ma$("#maReleaseDays").value),
      autoApproveProducts: ma$("#maAutoApprove").checked,
      enabled: ma$("#maEnabled").checked,
      uploadMaxKb: maNum(ma$("#maUploadMaxKb").value),
      allowedExt: ma$("#maAllowedExt").value.trim(),
      terms: ma$("#maTerms").value.trim(),
    };
    const payout = maNum(ma$("#maPayoutMin").value);
    if (payout !== null) payload.payoutMin = payout;
    ma$$("#maNotificationToggles [data-event]").forEach((checkbox) => {
      payload[checkbox.dataset.event] = checkbox.checked;
    });
    await api.post("/api/admin/market/settings", payload);
    if (saved) {
      saved.textContent = "Saved just now";
      setTimeout(() => (saved.textContent = ""), 3000);
    }
    toast("Marketplace settings saved", "success");
    await loadMarketSettings();
  } catch (error) {
    toast("Could not save settings", "error", error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Save settings";
    }
  }
}

async function saveCategoryRate(name, button) {
  const input = ma$$("[data-cat-rate]").find((el) => el.dataset.catRate === name);
  if (!input) return;
  const value = maNum(input.value);
  button.disabled = true;
  try {
    await api.patch(`/api/admin/market/categories/${encodeURIComponent(name)}`, {
      commissionPercent: value === null ? null : value,
    });
    toast("Category rate saved", "success");
  } catch (error) {
    toast("Could not save category rate", "error", error.message);
  } finally {
    button.disabled = false;
  }
}

async function saveSellerRate(userId, button) {
  const input = ma$$("[data-seller-rate]").find((el) => Number(el.dataset.sellerRate) === Number(userId));
  if (!input) return;
  const value = maNum(input.value);
  button.disabled = true;
  try {
    await api.patch(`/api/admin/market/sellers/${encodeURIComponent(userId)}`, {
      commissionPercent: value === null ? null : value,
    });
    toast("Seller rate saved", "success");
  } catch (error) {
    toast("Could not save seller rate", "error", error.message);
  } finally {
    button.disabled = false;
  }
}

/* ------------------------------------------------------------- reviews */
async function loadMarketReviews() {
  const root = ma$("#maReviewsBody");
  if (root) root.innerHTML = `<div class="mkt-skel" style="height:100px"></div>`;
  try {
    const params = new URLSearchParams();
    if (maState.reviewStatus) params.set("status", maState.reviewStatus);
    const data = await api.get(`/api/admin/market/reviews?${params}`);
    maState.reviews = data.reviews || [];
    renderMarketReviews();
  } catch (error) {
    if (root) root.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load reviews</strong>${esc(error.message)}</div>`;
  }
}

function renderMarketReviews() {
  const root = ma$("#maReviewsBody");
  if (!root) return;
  if (!maState.reviews.length) {
    root.innerHTML = `<div class="mkt-empty"><span class="glyph">⭐</span><strong>No reviews</strong>No seller reviews match this filter.</div>`;
    return;
  }
  root.innerHTML = maState.reviews
    .map(
      (review) => `<div class="mkt-order-card">
        <div class="mkt-order-head">
          <span class="oid">${esc(review.orderId)}</span>
          ${mktStars(review.rating, 0, { showNumber: false })}
          <span class="spacer"></span>
          ${mktPill(review.status, { visible: "Visible", hidden: "Hidden" })}
          <span class="mkt-small mkt-muted">${esc(today(review.createdAt))}</span>
        </div>
        <div class="mkt-order-body">
          <div class="mkt-order-note"><strong>${esc(review.buyerName || "Verified buyer")}</strong> → seller #${esc(String(review.sellerId))}<br />${esc(review.body || "No written comment.")}</div>
          <div class="mkt-order-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-review-act="${esc(String(review.id))}" data-review-to="${review.status === "visible" ? "hide" : "show"}">${review.status === "visible" ? "Hide review" : "Show review"}</button>
            <button class="btn btn-danger btn-sm" type="button" data-review-act="${esc(String(review.id))}" data-review-to="delete">Delete</button>
          </div>
        </div>
      </div>`
    )
    .join("");
  root.querySelectorAll("[data-review-act]").forEach((button) => {
    button.addEventListener("click", async () => {
      const action = button.dataset.reviewTo;
      if (action === "delete") {
        const ok = await mktConfirm("Permanently delete this review?", { title: "Delete review", confirmLabel: "Delete", danger: true });
        if (!ok) return;
      }
      button.disabled = true;
      try {
        await api.patch(`/api/admin/market/reviews/${encodeURIComponent(button.dataset.reviewAct)}`, { action });
        toast("Review updated", "success");
        await loadMarketReviews();
      } catch (error) {
        toast("Could not update review", "error", error.message);
        button.disabled = false;
      }
    });
  });
}

/* -------------------------------------------------------------- ledger */
async function loadMarketLedger() {
  const body = ma$("#maLedgerBody");
  if (body) body.innerHTML = `<tr><td colspan="6"><div class="skeleton skeleton-row"></div></td></tr>`;
  try {
    const params = new URLSearchParams();
    if (maState.ledgerKind) params.set("kind", maState.ledgerKind);
    if (maState.ledgerQuery) params.set("q", maState.ledgerQuery);
    const data = await api.get(`/api/admin/market/transactions?${params}`);
    const rows = data.transactions || [];
    const count = ma$("#maLedgerCount");
    if (count) count.textContent = `${rows.length} entr${rows.length === 1 ? "y" : "ies"}`;
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="6">${maCell("No ledger activity matches this filter.")}</td></tr>`;
      return;
    }
    body.innerHTML = rows
      .map(
        (row) => `<tr>
          <td>${esc(today(row.createdAt))}</td>
          <td style="text-transform:capitalize">${esc(String(row.kind || "").replace(/_/g, " "))}</td>
          <td class="mkt-mono">${esc(row.orderId || "—")}</td>
          <td class="num" style="color:${row.direction === "debit" ? "var(--danger)" : "var(--ok, #31e1c0)"}">${row.direction === "debit" ? "−" : "+"}${maMoney(row.amount)}</td>
          <td class="hide-sm mkt-small">${esc(row.reference || "—")}</td>
          <td>${esc(row.status || "posted")}</td>
        </tr>`
      )
      .join("");
  } catch (error) {
    if (body) body.innerHTML = `<tr><td colspan="6">${maCell(error.message)}</td></tr>`;
  }
}

/* --------------------------------------------------------------- wiring */
function bindMarketAdmin() {
  maBindTabs("#maAppTabs", "appstatus", (value) => {
    maState.appStatus = value;
    loadMarketApplications();
  });
  const appSearch = ma$("#maAppSearch");
  if (appSearch) {
    appSearch.addEventListener(
      "input",
      maDebounce(() => {
        maState.appQuery = appSearch.value.trim();
        loadMarketApplications();
      }, 250)
    );
  }

  maBindTabs("#maSellerTabs", "sstatus", (value) => {
    maState.sellerStatus = value;
    loadMarketSellers();
  });
  const sellerSearch = ma$("#maSellerSearch");
  if (sellerSearch) {
    sellerSearch.addEventListener(
      "input",
      maDebounce(() => {
        maState.sellerQuery = sellerSearch.value.trim();
        loadMarketSellers();
      }, 250)
    );
  }

  maBindTabs("#maListingTabs", "pstatus", (value) => {
    maState.listingStatus = value;
    loadMarketListings();
  });
  const listingSearch = ma$("#maListingSearch");
  if (listingSearch) {
    listingSearch.addEventListener(
      "input",
      maDebounce(() => {
        maState.listingQuery = listingSearch.value.trim();
        loadMarketListings();
      }, 250)
    );
  }

  maBindTabs("#maOrderTabs", "ostatus", (value) => {
    maState.orderStatus = value;
    loadMarketOrders();
  });
  const orderSearch = ma$("#maOrderSearch");
  if (orderSearch) {
    orderSearch.addEventListener(
      "input",
      maDebounce(() => {
        maState.orderQuery = orderSearch.value.trim();
        loadMarketOrders();
      }, 250)
    );
  }

  maBindTabs("#maDisputeTabs", "dstatus", (value) => {
    maState.disputeStatus = value;
    loadMarketDisputes();
  });

  maBindTabs("#maReviewTabs", "rstatus", (value) => {
    maState.reviewStatus = value;
    loadMarketReviews();
  });

  const ledgerKind = ma$("#maLedgerKind");
  if (ledgerKind) {
    ledgerKind.addEventListener("change", () => {
      maState.ledgerKind = ledgerKind.value;
      loadMarketLedger();
    });
  }
  const ledgerSearch = ma$("#maLedgerSearch");
  if (ledgerSearch) {
    ledgerSearch.addEventListener(
      "input",
      maDebounce(() => {
        maState.ledgerQuery = ledgerSearch.value.trim();
        loadMarketLedger();
      }, 250)
    );
  }

  const settingsForm = ma$("#maSettingsForm");
  if (settingsForm) settingsForm.addEventListener("submit", saveMarketSettings);

  ma$$("[data-ma-goto]").forEach((button) => {
    button.addEventListener("click", () => switchTab(button.dataset.maGoto));
  });
}

bindMarketAdmin();
