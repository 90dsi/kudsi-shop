/* ============================================================
   Kudsi Shop — marketplace shared client helpers
   Loaded after api.js. Provides the public nav, cards, stars,
   modals, uploads and a small canvas chart used across pages.
   ============================================================ */

const MKT_ORDER_STATUS = {
  paid: "Paid",
  awaiting_delivery: "Awaiting delivery",
  delivered: "Delivered",
  buyer_confirmation: "Confirm delivery",
  completed: "Completed",
  disputed: "Disputed",
  refunded: "Refunded",
  cancelled: "Cancelled",
};

const MKT_PRODUCT_STATUS = {
  draft: "Draft",
  pending: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  out_of_stock: "Out of stock",
};

const MKT_APPLICATION_STATUS = {
  pending: "Pending",
  under_review: "Under review",
  more_info: "More information required",
  approved: "Approved",
  rejected: "Rejected",
};

const MKT_DISPUTE_STATUS = {
  open: "Open",
  seller_response: "Seller responded",
  admin_review: "Admin review",
  more_info: "More information needed",
  resolved_released: "Released to seller",
  resolved_refunded: "Refunded to buyer",
  resolved_partial: "Partially refunded",
  cancelled: "Cancelled",
};

function mktStatusClass(status) {
  const value = String(status || "").toLowerCase();
  if (["approved", "active", "completed", "resolved_released", "visible"].includes(value)) return "status-approved";
  if (["pending", "under_review", "more_info", "buyer_confirmation", "awaiting_delivery", "admin_review", "processing", "seller_response", "draft"].includes(value)) return "status-pending";
  if (["rejected", "suspended", "revoked", "disputed", "refunded", "cancelled", "hidden", "resolved_refunded"].includes(value)) return "status-rejected";
  if (["delivered", "resolved_partial", "out_of_stock"].includes(value)) return "status-pending";
  return "status-pending";
}

function mktPill(status, labels) {
  const map = labels || MKT_ORDER_STATUS;
  const label = map[status] || String(status || "—").replace(/_/g, " ");
  return `<span class="pill ${mktStatusClass(status)}">${esc(label)}</span>`;
}

function mktStars(average, count, { showNumber = true } = {}) {
  const value = Math.round((Number(average) || 0) * 2) / 2;
  let html = '<span class="mkt-stars" aria-label="' + esc(String(Number(average || 0).toFixed(1))) + ' out of 5">';
  for (let i = 1; i <= 5; i += 1) {
    html += `<span class="${i <= value ? "" : "off"}">★</span>`;
  }
  if (showNumber) {
    html += `<span class="num">${Number(average || 0) > 0 ? Number(average).toFixed(1) : "New"}${count ? ` · ${count}` : ""}</span>`;
  }
  return html + "</span>";
}

function mktSellerInitial(product) {
  const seller = product && product.seller;
  const name = (seller && seller.displayName) || (product && product.name) || "?";
  return String(name).trim().slice(0, 1).toUpperCase();
}

function mktSellerAvatar(product, size = 22) {
  const seller = product && product.seller;
  const name = (seller && seller.displayName) || "Seller";
  return `<span class="avatar avatar-letter" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

function mktProductCard(product, { href } = {}) {
  const seller = product.seller || {};
  const rating = product.rating || {};
  const name = seller.displayName || "Marketplace seller";
  const url = href || `/product.html?id=${encodeURIComponent(product.id)}`;
  const media = product.image
    ? `<img src="${esc(product.image)}" alt="" loading="lazy" />`
    : `<span class="glyph">${esc(product.emoji || "📦")}</span>`;
  return `
    <a class="mkt-card" href="${esc(url)}">
      <div class="mkt-card-media">
        ${media}
        ${product.badge ? `<span class="mkt-card-badge">${esc(product.badge)}</span>` : ""}
        <span class="mkt-card-type">${esc(product.deliveryType || "digital")}</span>
      </div>
      <div class="mkt-card-body">
        <span class="mkt-card-cat">${esc(product.category || "Digital")}</span>
        <span class="mkt-card-name">${esc(product.name)}</span>
        <span class="mkt-card-seller">${mktSellerAvatar(product)}<span>${esc(name)}</span></span>
        <div class="mkt-card-foot">
          <span class="mkt-price">${fmtMoney(product.price)}</span>
          ${mktStars(rating.average || 0, rating.count || 0)}
        </div>
      </div>
    </a>`;
}

function mktSkeletonCards(count = 8) {
  return Array.from({ length: count }).map(() => `
    <div class="mkt-skel">
      <div class="media"></div>
      <div class="lines"><div class="line"></div><div class="line short"></div></div>
    </div>`).join("");
}

/* --------------------------------------------------------------- nav */
async function mktSetupNav() {
  await loadSite();
  const $ = (s) => document.querySelector(s);
  const burger = $("#mktBurger");
  const links = $("#mktLinks");
  if (burger && links) {
    burger.addEventListener("click", () => links.classList.toggle("open"));
  }

  let user = null;
  try {
    user = (await api.get("/api/auth/me")).user;
  } catch {
    user = null;
  }
  window.MKT_USER = user;

  document.querySelectorAll("[data-mkt-name]").forEach((el) => {
    el.textContent = user ? user.name || user.email.split("@")[0] : "Sign in";
  });

  const actions = $("#mktActions");
  if (actions) {
    if (user) {
      const isAdmin = user.role === "admin";
      actions.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="/purchases.html">Purchases</a>
        <a class="btn btn-ghost btn-sm" href="${isAdmin ? "/admin.html" : "/seller-apply.html"}" data-seller-link>${
          isAdmin ? "Admin" : "Sell"
        }</a>
        <a class="mkt-avatar-link" href="/account.html" title="${esc(user.name || user.email)}">${avatarHTML(user, 34)}</a>`;
    } else {
      actions.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="/login.html">Sign in</a>
        <a class="btn btn-primary btn-sm" href="/signup.html">Join free</a>`;
    }
  }

  document.querySelectorAll("[data-auth-only]").forEach((el) => {
    el.hidden = !user;
  });

  if (user) {
    fetch("/api/market/config")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((cfg) => {
        if (cfg && cfg.enabled === false) {
          document.querySelectorAll("[data-market-disabled]").forEach((el) => (el.hidden = false));
        }
      });
  }
  return user;
}

function mktRequireAuth(next) {
  if (window.MKT_USER) return true;
  window.location.href = `/login.html?next=${encodeURIComponent(next || location.pathname + location.search)}`;
  return false;
}

/* --------------------------------------------------------------- modal */
function mktModal({ title, sub = "", body = "", wide = false, onMount } = {}) {
  const backdrop = document.createElement("div");
  backdrop.className = "mkt-modal-backdrop";
  backdrop.innerHTML = `
    <div class="mkt-modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
      <div class="mkt-modal-head">
        <div><h2>${esc(title || "")}</h2>${sub ? `<p class="sub" style="margin-top:0.35rem">${sub}</p>` : ""}</div>
        <button type="button" data-close aria-label="Close">✕</button>
      </div>
      <div data-body></div>
    </div>`;
  const bodyEl = backdrop.querySelector("[data-body]");
  if (typeof body === "string") bodyEl.innerHTML = body;
  else bodyEl.appendChild(body);
  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  backdrop.querySelector("[data-close]").addEventListener("click", close);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(backdrop);
  if (onMount) onMount(bodyEl, close);
  return { root: backdrop, body: bodyEl, close };
}

function mktConfirm(message, { title = "Please confirm", confirmLabel = "Confirm", danger = false } = {}) {
  return new Promise((resolve) => {
    const modal = mktModal({
      title,
      sub: esc(message),
      body: `<div class="mkt-form">
               <div class="actions" style="justify-content:flex-end">
                 <button type="button" class="btn btn-ghost" data-no>Cancel</button>
                 <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-yes>${esc(confirmLabel)}</button>
               </div>
             </div>`,
      onMount(body, close) {
        body.querySelector("[data-no]").addEventListener("click", () => { close(); resolve(false); });
        body.querySelector("[data-yes]").addEventListener("click", () => { close(); resolve(true); });
      },
    });
    modal.root.addEventListener("click", (event) => {
      if (event.target === modal.root) resolve(false);
    });
  });
}

/* -------------------------------------------------------------- uploads */
const MKT_UPLOAD_MAX = 5 * 1024 * 1024;

async function mktUpload(file, purpose) {
  if (!file) throw new Error("Choose a file first.");
  if (file.size > MKT_UPLOAD_MAX) {
    throw new Error(`Files must be smaller than ${Math.round(MKT_UPLOAD_MAX / 1024)} KB.`);
  }
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("purpose", purpose);
  const result = await api.upload("/api/market/uploads", form);
  return result.file;
}

function mktFormatSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/* --------------------------------------------------------------- chart */
function mktDrawChart(canvas, points, { labels = [], label = "Sales", color = "#7c5cff", fill = "rgba(124,92,255,0.22)" } = {}) {
  if (!canvas) return;
  const cssWidth = canvas.clientWidth || canvas.parentElement.clientWidth || 600;
  const cssHeight = Number(canvas.getAttribute("height") || 220);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const values = points.map((n) => Number(n) || 0);
  const max = Math.max(1, ...values);
  const padLeft = 40;
  const padRight = 10;
  const padTop = 16;
  const padBottom = 26;
  const w = cssWidth - padLeft - padRight;
  const h = cssHeight - padTop - padBottom;

  ctx.strokeStyle = "rgba(140,150,190,0.16)";
  ctx.lineWidth = 1;
  ctx.font = "11px Inter, sans-serif";
  ctx.fillStyle = "rgba(140,150,190,0.75)";
  for (let i = 0; i <= 4; i += 1) {
    const y = padTop + (h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(cssWidth - padRight, y);
    ctx.stroke();
    const val = max * (1 - i / 4);
    ctx.fillText("$" + (val >= 1000 ? (val / 1000).toFixed(1) + "k" : val.toFixed(0)), 4, y + 3);
  }

  if (!values.length) return;
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const coords = values.map((v, i) => [padLeft + step * i, padTop + h - (v / max) * h]);

  const gradient = ctx.createLinearGradient(0, padTop, 0, padTop + h);
  gradient.addColorStop(0, fill);
  gradient.addColorStop(1, "rgba(124,92,255,0)");
  ctx.beginPath();
  ctx.moveTo(coords[0][0], padTop + h);
  coords.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.lineTo(coords[coords.length - 1][0], padTop + h);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  coords.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.stroke();

  const last = coords[coords.length - 1];
  ctx.beginPath();
  ctx.arc(last[0], last[1], 4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(last[0], last[1], 8, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();

  if (labels.length) {
    ctx.fillStyle = "rgba(140,150,190,0.75)";
    const marker = Math.max(1, Math.floor(labels.length / 6));
    labels.forEach((text, i) => {
      if (i % marker !== 0 && i !== labels.length - 1) return;
      const [x] = coords[i];
      ctx.textAlign = "center";
      ctx.fillText(text, x, cssHeight - 8);
    });
    ctx.textAlign = "left";
  }
  canvas.setAttribute("aria-label", `${label} chart`);
}

/* Small ring sparkline for compact stats. */
function mktRing(canvas, percent, color = "#31e1c0") {
  if (!canvas) return;
  const size = 70;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = size + "px";
  canvas.style.height = size + "px";
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.lineWidth = 7;
  ctx.strokeStyle = "rgba(140,150,190,0.18)";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 27, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, percent)));
  ctx.stroke();
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--text") || "#fff";
  ctx.font = "600 14px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(Math.round(percent * 100) + "%", size / 2, size / 2);
}

/* ------------------------------------------------------------ download */
async function mktDownloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------- polling */
function mktDebounce(fn, wait = 260) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
