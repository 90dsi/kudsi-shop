/* Marketplace product detail + purchase flow. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const productId = params.get("id");
  let product = null;
  let reviews = [];
  let qty = 1;

  const DELIVERY_LABEL = {
    manual: "Manual delivery by the seller",
    instant: "Instant / automatic delivery",
    license: "Software license key",
    account: "Game account credentials",
    service: "Digital service",
    subscription: "Subscription access",
    file: "Digital file download",
  };

  function heroMedia(p) {
    if (p.image) return `<img id="galleryMainImg" src="${esc(p.image)}" alt="${esc(p.name)}" />`;
    return `<span class="glyph">${esc(p.emoji || "📦")}</span>`;
  }

  function renderGallery(p) {
    const images = p.images && p.images.length ? p.images : p.image ? [p.image] : [];
    const thumbs = images.length > 1
      ? `<div class="mkt-thumbs">${images.map((src, i) => `
          <button type="button" data-src="${esc(src)}" aria-pressed="${i === 0}">
            <img src="${esc(src)}" alt="Preview ${i + 1}" loading="lazy" />
          </button>`).join("")}</div>`
      : "";
    return `<div class="mkt-gallery">
      <div class="mkt-gallery-main">${heroMedia(p)}</div>
      ${thumbs}
    </div>`;
  }

  function renderReviews() {
    if (!reviews.length) {
      return `<div class="mkt-empty" style="padding:1.8rem 1rem"><span class="glyph">⭐</span>
        <strong>No reviews yet</strong>Only buyers with a completed order can review this seller.</div>`;
    }
    return reviews.map((r) => `
      <div class="mkt-review">
        <div class="mkt-review-head">
          <strong>${esc(r.buyerName || "Verified buyer")}</strong>
          ${mktStars(r.rating, 0, { showNumber: false })}
          <span class="verified">Verified purchase</span>
          <span class="when">${today(r.createdAt)}</span>
        </div>
        ${r.body ? `<p>${esc(r.body)}</p>` : ""}
      </div>`).join("");
  }

  function renderProduct() {
    const p = product;
    const seller = p.seller || {};
    const rating = p.rating || {};
    const ownerView = !p.active || p.status !== "approved";
    const soldOut = p.stock !== null && Number(p.stock) <= 0;
    const maxQty = p.stock === null ? 10 : Math.max(1, Math.min(10, Number(p.stock)));

    document.title = `${p.name} — Kudsi Shop`;
    $("#crumbCat").textContent = p.category || "Listings";
    $("#crumbName").textContent = p.name;

    const buyDisabled = soldOut || ownerView;
    const buyLabel = ownerView ? "Listing not public" : soldOut ? "Out of stock" : "Buy with escrow";

    $("#productRoot").innerHTML = `
      <div class="mkt-detail mkt-fade">
        <div>
          ${renderGallery(p)}
          <div class="mkt-panel mkt-mt">
            <h2>About this listing</h2>
            <div class="mkt-prose" id="productDescription"></div>
            ${p.extraInfo ? `<div class="mkt-mt"><h2 style="font-size:0.95rem;margin-bottom:0.5rem">Additional information</h2><div class="mkt-prose" id="productExtra"></div></div>` : ""}
          </div>
          <div class="mkt-panel">
            <div class="mkt-panel-head"><h2>Reviews (${reviews.length})</h2>
              <div>${mktStars(rating.average, rating.count)}</div>
            </div>
            ${renderReviews()}
          </div>
        </div>

        <div>
          <div class="mkt-panel">
            <div class="mkt-meta-row">
              <span class="mkt-card-cat">${esc(p.category)}</span>
              ${p.badge ? `<span class="pill status-approved">${esc(p.badge)}</span>` : ""}
              ${ownerView ? mktPill(p.status, MKT_PRODUCT_STATUS) : ""}
            </div>
            <h1>${esc(p.name)}</h1>
            <div class="mkt-meta-row">
              ${mktStars(rating.average, rating.count)}
              <span>${rating.sales || 0} sales</span>
              <span>·</span>
              <span>${esc(DELIVERY_LABEL[p.deliveryType] || "Digital delivery")}</span>
            </div>

            <div class="mkt-detail-price">
              <span class="amount">${fmtMoney(p.price)}</span>
              ${p.oldPrice ? `<span class="old">${fmtMoney(p.oldPrice)}</span>` : ""}
            </div>
            <p class="mkt-small mkt-muted" style="margin:0">
              ${p.stock === null ? "Unlimited stock" : `${p.stock} available`} · buyer protection included
            </p>

            ${ownerView ? `<div class="mkt-hint-box mkt-mt">This listing is not publicly visible yet. It is shown to you because you own it or manage the marketplace.</div>` : ""}

            <div class="mkt-buy-row">
              <div class="mkt-qty">
                <button type="button" data-qty="-1" aria-label="Decrease quantity">−</button>
                <input id="qtyInput" type="number" min="1" max="${maxQty}" value="1" aria-label="Quantity" />
                <button type="button" data-qty="1" aria-label="Increase quantity">+</button>
              </div>
              <button class="btn btn-primary btn-glow" id="buyBtn" type="button" ${buyDisabled ? "disabled" : ""}>
                ${esc(buyLabel)}
              </button>
            </div>

            <div class="mkt-note">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>
              <span>Your payment is held in escrow. The seller is paid only after you confirm delivery.</span>
            </div>
            <div class="mkt-note">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <span>Escrow releases automatically after the platform release period once delivered.</span>
            </div>

            ${seller.userId ? `<a class="mkt-seller-strip" href="/seller-store.html?id=${encodeURIComponent(seller.userId)}" style="text-decoration:none;color:inherit">
              <span class="mkt-store-avatar" style="width:42px;height:42px;border-radius:12px;font-size:1rem">${esc((seller.displayName || "S").slice(0, 1).toUpperCase())}</span>
              <span class="who"><strong>${esc(seller.displayName || "Seller")}</strong>
                <span class="meta">${mktStars(seller.rating && seller.rating.average, seller.rating && seller.rating.count)} · ${seller.rating && seller.rating.sales || 0} sales</span>
              </span>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--muted)"><path d="m9 6 6 6-6 6"/></svg>
            </a>` : ""}
          </div>

          <div class="mkt-panel">
            <h2>Listing details</h2>
            <div class="mkt-spec">
              <div class="mkt-spec-row"><span>Category</span><strong>${esc(p.category)}</strong></div>
              <div class="mkt-spec-row"><span>Delivery</span><strong>${esc(DELIVERY_LABEL[p.deliveryType] || p.deliveryType)}</strong></div>
              <div class="mkt-spec-row"><span>Stock</span><strong>${p.stock === null ? "Unlimited" : p.stock}</strong></div>
              <div class="mkt-spec-row"><span>Listed</span><strong>${today(p.approvedAt || p.createdAt)}</strong></div>
              <div class="mkt-spec-row"><span>Seller</span><strong>${esc(seller.displayName || "Approved seller")}</strong></div>
            </div>
          </div>
        </div>
      </div>`;

    $("#productDescription").textContent = p.description || "No description provided.";
    if (p.extraInfo) $("#productExtra").textContent = p.extraInfo;

    const input = $("#qtyInput");
    document.querySelectorAll("[data-qty]").forEach((button) => {
      button.addEventListener("click", () => {
        qty = Math.max(1, Math.min(maxQty, qty + Number(button.dataset.qty)));
        input.value = qty;
      });
    });
    input.addEventListener("input", () => {
      qty = Math.max(1, Math.min(maxQty, Number(input.value) || 1));
      input.value = qty;
    });

    document.querySelectorAll(".mkt-thumbs button").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".mkt-thumbs button").forEach((b) => b.setAttribute("aria-pressed", "false"));
        button.setAttribute("aria-pressed", "true");
        const main = $(".mkt-gallery-main");
        main.innerHTML = `<img src="${esc(button.dataset.src)}" alt="${esc(p.name)}" />`;
      });
    });

    const buy = $("#buyBtn");
    if (buy && !buyDisabled) buy.addEventListener("click", openBuy);
  }

  async function openBuy() {
    if (!window.MKT_USER) {
      window.location.href = `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    const totalCents = Number(product.priceCents) * qty;
    let wallet = null;
    try {
      wallet = await api.get("/api/wallet");
    } catch {
      wallet = null;
    }
    const balance = wallet ? Number(wallet.summary.balanceCents) : null;
    const enough = balance === null || balance >= totalCents;
    const idempotencyKey = `mkt-${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const modal = mktModal({
      title: "Confirm purchase",
      sub: "Your funds are held safely in escrow until you confirm delivery.",
      body: `
        <div class="mkt-form">
          <div class="mkt-quote">
            <div class="line"><span>${esc(product.name)}</span><strong>${fmtMoney(product.price)}</strong></div>
            <div class="line"><span>Quantity</span><strong>${qty}</strong></div>
            <div class="line total"><span>Total</span><strong>${fmtMoney(totalCents / 100)}</strong></div>
          </div>
          <div class="mkt-quote" style="border-color:var(--border);background:var(--surface)">
            <div class="line"><span>Wallet balance</span><strong>${wallet ? fmtMoney(wallet.summary.balance) : "—"}</strong></div>
            <div class="line"><span>After purchase</span><strong>${wallet ? fmtMoney(Math.max(0, balance - totalCents) / 100) : "—"}</strong></div>
          </div>
          ${enough ? "" : `<div class="mkt-hint-box">Your wallet balance is too low for this order. <a href="/wallet.html#topup" style="color:inherit;text-decoration:underline">Top up your wallet</a> first.</div>`}
          <div class="actions" style="justify-content:flex-end">
            <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
            <button type="button" class="btn btn-primary" data-confirm ${enough ? "" : "disabled"}>Pay ${fmtMoney(totalCents / 100)}</button>
          </div>
        </div>`,
      onMount(body, close) {
        body.querySelector("[data-cancel]").addEventListener("click", close);
        const confirm = body.querySelector("[data-confirm]");
        confirm.addEventListener("click", async () => {
          confirm.disabled = true;
          confirm.innerHTML = '<span class="mkt-inline-loading"></span> Processing…';
          try {
            const result = await api.post("/api/market/orders", {
              productId: product.id,
              qty,
              idempotencyKey,
            });
            close();
            const order = result.order;
            mktModal({
              title: "Order created 🎉",
              sub: "The seller has been notified. Your payment is safely held in escrow.",
              body: `<div class="mkt-form">
                <div class="mkt-quote">
                  <div class="line"><span>Order</span><strong class="mkt-mono">${esc(order.id)}</strong></div>
                  <div class="line"><span>Status</span><strong>${esc(MKT_ORDER_STATUS[order.status] || order.status)}</strong></div>
                  <div class="line total"><span>Paid</span><strong>${fmtMoney(order.total)}</strong></div>
                </div>
                <div class="actions" style="justify-content:flex-end">
                  <a class="btn btn-ghost" href="/marketplace.html">Keep shopping</a>
                  <a class="btn btn-primary" href="/purchases.html?order=${encodeURIComponent(order.id)}">View order</a>
                </div>
              </div>`,
            });
          } catch (error) {
            confirm.disabled = false;
            confirm.textContent = `Pay ${fmtMoney(totalCents / 100)}`;
            toast("Purchase failed", "error", error.message);
          }
        });
      },
    });
    return modal;
  }

  async function init() {
    $("#footYear").textContent = new Date().getFullYear();
    await mktSetupNav();

    if (!productId) {
      $("#productRoot").innerHTML = `<div class="mkt-empty"><span class="glyph">🔎</span>
        <strong>No listing selected</strong><a href="/marketplace.html" class="btn btn-primary btn-sm mkt-mt" style="display:inline-flex">Browse marketplace</a></div>`;
      return;
    }

    try {
      const data = await api.get(`/api/market/products/${encodeURIComponent(productId)}`);
      product = data.product;
      reviews = data.reviews || [];
      renderProduct();
    } catch (error) {
      $("#productRoot").innerHTML = `<div class="mkt-empty"><span class="glyph">🚫</span>
        <strong>Listing unavailable</strong>${esc(error.message)}
        <a href="/marketplace.html" class="btn btn-ghost btn-sm mkt-mt" style="display:inline-flex">Back to marketplace</a></div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
