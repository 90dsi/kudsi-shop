/* Marketplace browse page. */
(function () {
  "use strict";

  const state = {
    category: "All",
    q: "",
    sort: "featured",
    page: 1,
    pages: 1,
    total: 0,
  };

  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);

  function readUrl() {
    state.category = params.get("category") || "All";
    state.q = params.get("q") || "";
    state.sort = params.get("sort") || "featured";
  }

  function syncUrl() {
    const next = new URLSearchParams();
    if (state.category && state.category !== "All") next.set("category", state.category);
    if (state.q) next.set("q", state.q);
    if (state.sort && state.sort !== "featured") next.set("sort", state.sort);
    const qs = next.toString();
    history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
  }

  function categoryChip(name, count, active) {
    return `<button class="mkt-chip" type="button" data-category="${esc(name)}" aria-pressed="${active}">
      ${esc(name)}${count != null ? `<span class="count">${count}</span>` : ""}
    </button>`;
  }

  function renderCategories(categories) {
    const wrap = $("#categoryChips");
    const all = categories.reduce((sum, c) => sum + Number(c.productCount || 0), 0);
    wrap.innerHTML =
      categoryChip("All", all, state.category === "All") +
      categories.map((c) => categoryChip(c.name, c.productCount, state.category === c.name)).join("");
    wrap.querySelectorAll("[data-category]").forEach((button) => {
      button.addEventListener("click", () => {
        state.category = button.dataset.category;
        state.page = 1;
        syncUrl();
        renderCategories(categories);
        loadProducts(true);
        document.getElementById("browse").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderSeller(seller) {
    return `<a class="mkt-seller-card" href="/seller-store.html?id=${encodeURIComponent(seller.userId)}">
      <span class="mkt-store-avatar" style="width:44px;height:44px;border-radius:13px;font-size:1.05rem">${esc(
        (seller.displayName || "S").slice(0, 1).toUpperCase()
      )}</span>
      <span class="who">
        <strong>${esc(seller.displayName || "Seller")}</strong>
        <span class="meta">${mktStars(seller.rating && seller.rating.average, seller.rating && seller.rating.count)}</span>
        <span class="meta" style="display:block">${seller.completed || 0} completed order${seller.completed === 1 ? "" : "s"}</span>
      </span>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--muted);flex:none"><path d="m9 6 6 6-6 6"/></svg>
    </a>`;
  }

  async function loadProducts(reset) {
    const grid = $("#marketGrid");
    if (reset) {
      state.page = 1;
      grid.innerHTML = mktSkeletonCards(8);
    }
    const query = new URLSearchParams({
      sort: state.sort,
      page: String(state.page),
      limit: "24",
    });
    if (state.category !== "All") query.set("category", state.category);
    if (state.q) query.set("q", state.q);

    try {
      const data = await api.get(`/api/market/products?${query.toString()}`);
      state.pages = data.pages;
      state.total = data.total;
      const cards = data.products.map((p) => mktProductCard(p)).join("");
      if (reset) grid.innerHTML = cards;
      else grid.insertAdjacentHTML("beforeend", cards);
      if (!grid.children.length) {
        grid.innerHTML = `<div class="mkt-empty" style="grid-column:1/-1">
          <span class="glyph">🔍</span>
          <strong>No listings matched your filters</strong>
          Try another category or a different search term.
        </div>`;
      }
      $("#marketCount").textContent =
        data.total === 0 ? "No listings" : `${data.total} listing${data.total === 1 ? "" : "s"}`;
      $("#loadMore").hidden = state.page >= data.pages;
      $("#loadMore").textContent = `Load more listings (${state.page}/${data.pages})`;
    } catch (error) {
      grid.innerHTML = `<div class="mkt-empty" style="grid-column:1/-1">
        <span class="glyph">⚠️</span><strong>Could not load listings</strong>${esc(error.message)}
      </div>`;
      $("#marketCount").textContent = "Unavailable";
    }
  }

  async function init() {
    readUrl();
    document.querySelectorAll("[data-app-name]").forEach(() => {});
    $("#footYear").textContent = new Date().getFullYear();
    $("#navSearch").value = state.q;
    $("#marketSearch").value = state.q;
    $("#marketSort").value = state.sort;

    await mktSetupNav();
    const user = window.MKT_USER;

    // Admin/seller shortcut.
    const sellerLink = document.querySelector("[data-seller-link]");
    if (sellerLink && user && user.role !== "admin") {
      try {
        const result = await api.get("/api/seller/profile");
        if (result && result.profile && result.profile.status === "active") {
          sellerLink.href = "/seller.html";
          sellerLink.textContent = "Seller dashboard";
        }
      } catch {
        /* not an approved seller yet */
      }
    }

    let home = null;
    try {
      home = await api.get("/api/market/home");
    } catch (error) {
      toast("Marketplace unavailable", "error", error.message);
    }

    if (home) {
      Object.entries(home.stats || {}).forEach(([key, value]) => {
        const el = document.querySelector(`[data-stat="${key}"]`);
        if (el) el.textContent = Number(value).toLocaleString();
      });
      renderCategories(home.categories || []);
      const featured = $("#featuredGrid");
      featured.innerHTML = home.featured.length
        ? home.featured.map((p) => mktProductCard(p)).join("")
        : `<div class="mkt-empty" style="grid-column:1/-1"><span class="glyph">🛍️</span>
             <strong>No featured listings yet</strong>Approved seller listings will appear here.</div>`;
      const sellers = $("#sellerList");
      sellers.innerHTML = home.sellers.length
        ? home.sellers.map(renderSeller).join("")
        : `<div class="mkt-empty" style="grid-column:1/-1"><span class="glyph">🤝</span>
             <strong>No approved sellers yet</strong>Be the first to apply and open a storefront.</div>`;
    } else {
      renderCategories([]);
    }

    await loadProducts(true);

    const search = mktDebounce(() => {
      state.q = $("#marketSearch").value.trim();
      state.page = 1;
      syncUrl();
      loadProducts(true);
    }, 280);
    $("#marketSearch").addEventListener("input", search);
    $("#navSearch").addEventListener("input", () => {
      $("#marketSearch").value = $("#navSearch").value;
      search();
      document.getElementById("browse").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    $("#marketSort").addEventListener("change", () => {
      state.sort = $("#marketSort").value;
      state.page = 1;
      syncUrl();
      loadProducts(true);
    });

    $("#loadMore").addEventListener("click", () => {
      state.page += 1;
      loadProducts(false);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
