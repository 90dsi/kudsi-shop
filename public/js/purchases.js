/* Buyer purchases: delivery confirmation, disputes and reviews. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  let status = "all";
  let orders = [];

  const DISPUTE_REASONS = [
    "Item not delivered",
    "Item not as described",
    "Invalid or expired item",
    "Unauthorised transaction",
    "Other",
  ];

  function thumb(order) {
    const p = order.product || {};
    return p.image
      ? `<span class="thumb" style="width:54px;height:42px;border-radius:9px;overflow:hidden;flex:none"><img src="${esc(p.image)}" alt="" style="width:100%;height:100%;object-fit:cover" /></span>`
      : `<span class="thumb" style="width:54px;height:42px;border-radius:9px;display:grid;place-items:center;background:rgba(124,92,255,0.14)">📦</span>`;
  }

  function card(order) {
    const p = order.product || {};
    const actions = [];
    actions.push(`<button class="btn btn-ghost btn-sm" type="button" data-detail="${esc(order.id)}">View details</button>`);
    if (order.canConfirm) actions.push(`<button class="btn btn-primary btn-sm" type="button" data-confirm="${esc(order.id)}">Confirm delivery</button>`);
    if (order.canReview) actions.push(`<button class="btn btn-ghost btn-sm" type="button" data-review="${esc(order.id)}">Leave review</button>`);
    if (order.canDispute) actions.push(`<button class="btn btn-danger btn-sm" type="button" data-dispute="${esc(order.id)}">Open dispute</button>`);
    if (order.dispute) actions.push(`<button class="btn btn-ghost btn-sm" type="button" data-detail="${esc(order.id)}">Dispute · ${esc(MKT_DISPUTE_STATUS[order.dispute.status] || order.dispute.status)}</button>`);

    return `<div class="mkt-order-card mkt-fade">
      <div class="mkt-order-head">
        <span class="oid">${esc(order.id)}</span>
        ${mktPill(order.status)}
        <span class="spacer"></span>
        <span class="mkt-small mkt-muted">${today(order.createdAt)}</span>
        <span class="mkt-price">${fmtMoney(order.total)}</span>
      </div>
      <div class="mkt-order-body">
        <div style="display:flex;gap:0.7rem;align-items:center;min-width:0">
          ${thumb(order)}
          <div style="min-width:0">
            <strong style="display:block;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name || "Product")}</strong>
            <span class="mkt-small mkt-muted">Sold by ${esc(order.sellerName || "Seller")}</span>
          </div>
        </div>
        <div class="mkt-order-grid">
          <div class="mkt-kv"><div class="k">Quantity</div><div class="v">${(order.items && order.items[0] && order.items[0].qty) || 1}</div></div>
          <div class="mkt-kv"><div class="k">Delivery</div><div class="v" style="text-transform:capitalize">${esc(order.deliveryType || "digital")}</div></div>
          <div class="mkt-kv"><div class="k">Paid</div><div class="v">${fmtMoney(order.total)}</div></div>
          <div class="mkt-kv"><div class="k">${order.status === "completed" ? "Completed" : "Escrow release"}</div><div class="v">${esc(order.status === "completed" ? today(order.completedAt) : order.releaseDate ? today(order.releaseDate) : "After confirmation")}</div></div>
        </div>
        <div class="mkt-order-actions">${actions.join("")}</div>
      </div>
    </div>`;
  }

  function render() {
    const root = $("#ordersRoot");
    if (!orders.length) {
      root.innerHTML = `<div class="mkt-empty"><span class="glyph">🧾</span>
        <strong>No purchases ${status === "all" ? "yet" : "in this state"}</strong>
        Browse the marketplace to find digital goods from verified sellers.
        <a class="btn btn-primary btn-sm mkt-mt" style="display:inline-flex" href="/marketplace.html">Explore marketplace</a></div>`;
      return;
    }
    root.innerHTML = orders.map(card).join("");
    root.querySelectorAll("[data-confirm]").forEach((b) => b.addEventListener("click", () => askConfirm(b.dataset.confirm)));
    root.querySelectorAll("[data-dispute]").forEach((b) => b.addEventListener("click", () => openDispute(b.dataset.dispute)));
    root.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", () => openReview(b.dataset.review)));
    root.querySelectorAll("[data-detail]").forEach((b) => b.addEventListener("click", () => openDetail(b.dataset.detail)));
  }

  async function load() {
    const root = $("#ordersRoot");
    root.innerHTML = `<div class="mkt-skel" style="height:120px"></div>`;
    try {
      const query = status === "all" ? "" : `?status=${encodeURIComponent(status)}`;
      const data = await api.get(`/api/market/orders${query}`);
      orders = data.orders || [];
      render();
    } catch (error) {
      root.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span>
        <strong>Could not load purchases</strong>${esc(error.message)}</div>`;
    }
  }

  async function askConfirm(orderId) {
    const ok = await mktConfirm(
      "Confirm that you received the item as described? This releases the seller's earnings after the release period and cannot be undone.",
      { title: "Confirm delivery", confirmLabel: "Yes, confirm" }
    );
    if (!ok) return;
    try {
      await api.post(`/api/market/orders/${encodeURIComponent(orderId)}/confirm`, {});
      toast("Delivery confirmed", "success", "Thanks! You can now leave a review.");
      await load();
    } catch (error) {
      toast("Could not confirm", "error", error.message);
    }
  }

  function openDispute(orderId) {
    const files = [];
    const modal = mktModal({
      title: "Open a dispute",
      sub: "Escrow funds stay frozen while an admin reviews the case.",
      body: `<form class="mkt-form" id="disputeForm">
        <div>
          <label for="disputeReason">Reason</label>
          <select id="disputeReason">${DISPUTE_REASONS.map((r) => `<option>${esc(r)}</option>`).join("")}</select>
        </div>
        <div>
          <label for="disputeDescription">What went wrong?</label>
          <textarea id="disputeDescription" maxlength="4000" placeholder="Describe the issue in detail so the seller and admin can investigate."></textarea>
        </div>
        <div>
          <label>Evidence <span class="mkt-muted">(optional)</span></label>
          <div class="mkt-drop" id="disputeDrop">
            <strong>Upload screenshots or files</strong><span>Images or PDFs · up to 6 files</span>
            <input id="disputeFile" type="file" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf" multiple hidden />
          </div>
          <div class="mkt-files" id="disputeFiles"></div>
        </div>
        <div class="actions" style="justify-content:flex-end">
          <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-danger">Submit dispute</button>
        </div>
      </form>`,
      onMount(body, close) { wireUploads(body, files); },
    });
    modal.body.querySelector("[data-cancel]").addEventListener("click", modal.close);
    modal.body.querySelector("#disputeForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.target.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.innerHTML = '<span class="mkt-inline-loading"></span> Submitting…';
      try {
        await api.post(`/api/market/orders/${encodeURIComponent(orderId)}/dispute`, {
          reason: modal.body.querySelector("#disputeReason").value,
          description: modal.body.querySelector("#disputeDescription").value.trim(),
          fileIds: files.map((f) => f.id),
        });
        modal.close();
        toast("Dispute opened", "success", "The seller and admin have been notified.");
        await load();
      } catch (error) {
        submit.disabled = false;
        submit.textContent = "Submit dispute";
        toast("Could not open dispute", "error", error.message);
      }
    });
  }

  function openReview(orderId) {
    let rating = 5;
    const modal = mktModal({
      title: "Leave a review",
      sub: "Only verified buyers with a completed order can review this seller.",
      body: `<form class="mkt-form" id="reviewForm">
        <div>
          <label>Rating</label>
          <div id="starPicker" style="display:flex;gap:0.25rem;font-size:1.7rem;color:var(--warn);cursor:pointer">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" style="border:0;background:transparent;color:inherit;cursor:pointer">★</button>`).join("")}
          </div>
          <div class="help" id="ratingText">5 out of 5</div>
        </div>
        <div>
          <label for="reviewBody">Your review <span class="mkt-muted">(optional)</span></label>
          <textarea id="reviewBody" maxlength="2000" placeholder="How was the item, delivery and communication?"></textarea>
        </div>
        <div class="actions" style="justify-content:flex-end">
          <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-primary">Publish review</button>
        </div>
      </form>`,
      onMount(body) {
        body.querySelectorAll("[data-star]").forEach((button) => {
          button.addEventListener("click", () => {
            rating = Number(button.dataset.star);
            body.querySelectorAll("[data-star]").forEach((b) => {
              b.style.opacity = Number(b.dataset.star) <= rating ? "1" : "0.3";
            });
            body.querySelector("#ratingText").textContent = `${rating} out of 5`;
          });
        });
      },
    });
    modal.body.querySelectorAll("[data-star]").forEach((b) => (b.style.opacity = "1"));
    modal.body.querySelector("[data-cancel]").addEventListener("click", modal.close);
    modal.body.querySelector("#reviewForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.target.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        await api.post(`/api/market/orders/${encodeURIComponent(orderId)}/review`, {
          rating,
          body: modal.body.querySelector("#reviewBody").value.trim(),
        });
        modal.close();
        toast("Review published", "success", "Thanks for helping other buyers.");
        await load();
      } catch (error) {
        submit.disabled = false;
        toast("Could not publish review", "error", error.message);
      }
    });
  }

  function wireUploads(scope, files) {
    const drop = scope.querySelector("#disputeDrop");
    const input = scope.querySelector("#disputeFile");
    const list = scope.querySelector("#disputeFiles");
    if (!drop || !input) return;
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
          list.innerHTML = files.map((f, i) => `<div class="mkt-file"><span class="name">${esc(f.name)}</span><span class="size">${mktFormatSize(f.size)}</span><button type="button" data-rm="${i}">×</button></div>`).join("");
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
  }

  function evidenceList(dispute) {
    if (!dispute || !dispute.evidence || !dispute.evidence.length) return "";
    return `<div class="mkt-mt">
      <h3 style="font-size:0.86rem;margin-bottom:0.4rem">Evidence</h3>
      <div class="mkt-files">${dispute.evidence.map((item) => `
        <div class="mkt-file">
          <span class="pill pill-customer" style="text-transform:capitalize">${esc(item.role)}</span>
          <span class="name">${esc(item.note || (item.file && item.file.name) || "Evidence")}</span>
          ${item.file ? `<a href="${esc(item.file.url)}" target="_blank" rel="noopener" style="color:var(--accent-2)">Open</a>` : ""}
          <span class="size">${item.createdAt ? today(item.createdAt) : ""}</span>
        </div>`).join("")}</div>
      ${["resolved_released", "resolved_refunded", "resolved_partial", "cancelled"].includes(dispute.status) ? "" : `
        <form class="mkt-form mkt-mt" id="addEvidenceForm">
          <div><label for="evidenceNote">Add more information</label>
            <textarea id="evidenceNote" maxlength="1000" placeholder="Anything else the admin should know?"></textarea></div>
          <div class="actions"><button type="submit" class="btn btn-ghost btn-sm">Send to admin</button></div>
        </form>`}
    </div>`;
  }

  async function openDetail(orderId) {
    const modal = mktModal({ title: "Order details", body: `<div class="mkt-skel" style="height:160px"></div>`, wide: true });
    try {
      const data = await api.get(`/api/market/orders/${encodeURIComponent(orderId)}`);
      const order = data.order;
      const dispute = order.dispute;
      let timeline = [];
      if (order.paidAt) timeline.push(["Paid", order.paidAt]);
      if (order.deliveredAt) timeline.push(["Delivered", order.deliveredAt]);
      if (order.confirmedAt) timeline.push(["Confirmed", order.confirmedAt]);
      if (order.completedAt) timeline.push(["Completed", order.completedAt]);
      if (order.earningsReleasedAt) timeline.push(["Funds released", order.earningsReleasedAt]);

      modal.body.innerHTML = `
        <div class="mkt-order-head" style="padding:0 0 0.8rem;border-bottom:1px solid var(--border)">
          <span class="oid">${esc(order.id)}</span>${mktPill(order.status)}
          <span class="spacer"></span><span class="mkt-price">${fmtMoney(order.total)}</span>
        </div>
        <div class="mkt-order-body" style="padding:0.9rem 0">
          <div style="display:flex;gap:0.7rem;align-items:center">
            ${thumb(order)}
            <div style="min-width:0"><strong style="display:block">${esc((order.product && order.product.name) || "Product")}</strong>
              <span class="mkt-small mkt-muted">Seller: ${esc(order.sellerName || "—")}</span></div>
          </div>
          <div class="mkt-order-grid">
            <div class="mkt-kv"><div class="k">Order total</div><div class="v">${fmtMoney(order.total)}</div></div>
            <div class="mkt-kv"><div class="k">Quantity</div><div class="v">${(order.items && order.items[0] && order.items[0].qty) || 1}</div></div>
            <div class="mkt-kv"><div class="k">Placed</div><div class="v">${today(order.createdAt)}</div></div>
            <div class="mkt-kv"><div class="k">Escrow release</div><div class="v">${esc(order.releaseDate ? today(order.releaseDate) : "After confirmation")}</div></div>
          </div>
          ${order.deliveryNotes ? `<div class="mkt-order-note"><strong>Seller note:</strong> ${esc(order.deliveryNotes)}</div>` : ""}
          ${order.deliveryContent ? `<div><div class="mkt-kv"><div class="k">Delivered content</div></div><div class="mkt-code mkt-mt">${esc(order.deliveryContent)}</div></div>` : ""}
          ${timeline.length ? `<div><div class="mkt-kv"><div class="k">Progress</div></div>
            <div class="mkt-spec mkt-mt">${timeline.map(([label, when]) => `<div class="mkt-spec-row"><span>${esc(label)}</span><strong>${esc(today(when))}</strong></div>`).join("")}</div></div>` : ""}
          ${dispute ? `<div class="mkt-panel" style="padding:0.9rem;margin-top:0.4rem">
            <div class="mkt-panel-head"><h2 style="font-size:0.95rem">Dispute · ${esc(dispute.id)}</h2>${mktPill(dispute.status, MKT_DISPUTE_STATUS)}</div>
            <div class="mkt-order-note"><strong>Reason:</strong> ${esc(dispute.reason)}<br />${esc(dispute.description)}</div>
            ${dispute.resolutionNote ? `<div class="mkt-hint-box mkt-mt"><strong>Admin decision:</strong> ${esc(dispute.resolutionNote)}${dispute.refundCents ? ` · Refunded ${fmtMoney(dispute.refund)}` : ""}</div>` : ""}
            ${evidenceList(dispute)}
          </div>` : ""}
          <div class="mkt-order-actions">
            ${order.canConfirm ? `<button class="btn btn-primary btn-sm" type="button" data-confirm>Confirm delivery</button>` : ""}
            ${order.canReview ? `<button class="btn btn-ghost btn-sm" type="button" data-review>Leave review</button>` : ""}
            ${order.canDispute ? `<button class="btn btn-danger btn-sm" type="button" data-dispute>Open dispute</button>` : ""}
            <a class="btn btn-ghost btn-sm" href="/seller-store.html?id=${encodeURIComponent(order.sellerId)}">Visit seller</a>
          </div>
        </div>`;

      const confirmBtn = modal.body.querySelector("[data-confirm]");
      if (confirmBtn) confirmBtn.addEventListener("click", () => { modal.close(); askConfirm(order.id); });
      const reviewBtn = modal.body.querySelector("[data-review]");
      if (reviewBtn) reviewBtn.addEventListener("click", () => { modal.close(); openReview(order.id); });
      const disputeBtn = modal.body.querySelector("[data-dispute]");
      if (disputeBtn) disputeBtn.addEventListener("click", () => { modal.close(); openDispute(order.id); });

      const evidenceForm = modal.body.querySelector("#addEvidenceForm");
      if (evidenceForm) {
        evidenceForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const note = modal.body.querySelector("#evidenceNote").value.trim();
          if (!note) return toast("Add a note first", "error");
          try {
            await api.post(`/api/market/disputes/${encodeURIComponent(dispute.id)}/evidence`, { note });
            toast("Sent to admin", "success");
            modal.close();
            await load();
          } catch (error) {
            toast("Could not send", "error", error.message);
          }
        });
      }
    } catch (error) {
      modal.body.innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span><strong>Could not load order</strong>${esc(error.message)}</div>`;
    }
  }

  async function init() {
    $("#footYear").textContent = new Date().getFullYear();
    const user = await mktSetupNav();
    if (!user) {
      window.location.href = `/login.html?next=${encodeURIComponent("/purchases.html")}`;
      return;
    }
    $("#orderFilters").querySelectorAll("[data-status]").forEach((button) => {
      button.addEventListener("click", () => {
        status = button.dataset.status;
        $("#orderFilters").querySelectorAll("[data-status]").forEach((b) => b.setAttribute("aria-selected", b === button ? "true" : "false"));
        load();
      });
    });
    await load();
    const wanted = new URLSearchParams(location.search).get("order");
    if (wanted) openDetail(wanted);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
