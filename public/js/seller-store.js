/* Public seller storefront. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const sellerId = new URLSearchParams(location.search).get("id");

  function render(seller, products, reviews, totals) {
    document.title = `${seller.displayName || "Seller"} — Kudsi Shop`;
    $("#crumbName").textContent = seller.displayName || "Seller";

    const rating = totals || seller.rating || { average: 0, count: 0, sales: 0 };
    const joined = seller.joined ? today(seller.joined) : "—";

    $("#storeRoot").innerHTML = `
      <section class="mkt-store-hero mkt-fade">
        <div class="mkt-store-avatar">${esc((seller.displayName || "S").slice(0, 1).toUpperCase())}</div>
        <div class="mkt-store-copy">
          <span class="mkt-eyebrow">Verified seller</span>
          <h1>${esc(seller.displayName || "Seller")}</h1>
          <p>${esc(seller.bio || "This seller has not added a bio yet.")}</p>
          <div class="mkt-meta-row" style="margin-top:0.6rem">
            ${mktStars(rating.average, rating.count)}
            <span>·</span><span>${rating.sales || 0} sales</span>
            <span>·</span><span>Joined ${esc(joined)}</span>
          </div>
        </div>
        <div class="mkt-store-stats">
          <div class="item"><div class="value">${products.length}</div><div class="label">Listings</div></div>
          <div class="item"><div class="value">${rating.sales || 0}</div><div class="label">Sales</div></div>
          <div class="item"><div class="value">${rating.count || 0}</div><div class="label">Reviews</div></div>
        </div>
      </section>

      <section class="mkt-section">
        <div class="mkt-section-head">
          <div><h2>Listings</h2><p>Everything currently available from this seller.</p></div>
        </div>
        <div class="mkt-grid" id="storeProducts">
          ${products.length
            ? products.map((p) => mktProductCard(p)).join("")
            : `<div class="mkt-empty" style="grid-column:1/-1"><span class="glyph">📦</span>
                 <strong>No active listings</strong>This seller has no approved products right now.</div>`}
        </div>
      </section>

      <section class="mkt-section">
        <div class="mkt-section-head">
          <div><h2>Buyer reviews</h2><p>Only verified purchases can leave a review.</p></div>
          <span>${mktStars(rating.average, rating.count)}</span>
        </div>
        <div class="mkt-panel">
          ${reviews.length
            ? reviews.map((r) => `
              <div class="mkt-review">
                <div class="mkt-review-head">
                  <strong>${esc(r.buyerName || "Verified buyer")}</strong>
                  ${mktStars(r.rating, 0, { showNumber: false })}
                  <span class="verified">Verified purchase</span>
                  <span class="when">${today(r.createdAt)}</span>
                </div>
                ${r.body ? `<p>${esc(r.body)}</p>` : ""}
              </div>`).join("")
            : `<div class="mkt-empty" style="border:0;padding:1.8rem"><span class="glyph">⭐</span>
                 <strong>No reviews yet</strong>Be the first to buy and leave feedback.</div>`}
        </div>
      </section>`;
  }

  async function init() {
    $("#footYear").textContent = new Date().getFullYear();
    await mktSetupNav();
    if (!sellerId) {
      $("#storeRoot").innerHTML = `<div class="mkt-empty"><span class="glyph">🏪</span>
        <strong>No seller selected</strong><a class="btn btn-primary btn-sm mkt-mt" style="display:inline-flex" href="/marketplace.html#sellers">Find sellers</a></div>`;
      return;
    }
    try {
      const data = await api.get(`/api/market/sellers/${encodeURIComponent(sellerId)}`);
      render(data.seller, data.products || [], data.reviews || [], data.totals || {});
    } catch (error) {
      $("#storeRoot").innerHTML = `<div class="mkt-empty"><span class="glyph">🚫</span>
        <strong>Seller not available</strong>${esc(error.message)}
        <a class="btn btn-ghost btn-sm mkt-mt" style="display:inline-flex" href="/marketplace.html">Back to marketplace</a></div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
