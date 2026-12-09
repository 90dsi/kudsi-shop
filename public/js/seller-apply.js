/* Seller application form + status tracking. */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const files = [];
  let state = null;

  const STATUS_COPY = {
    pending: {
      title: "Application received",
      text: "Thanks! Your application is queued for review. We'll update this page as soon as an admin picks it up.",
      tone: "status-pending",
    },
    under_review: {
      title: "Under review",
      text: "An administrator is reviewing your application and documents. You'll be notified when a decision is made.",
      tone: "status-pending",
    },
    more_info: {
      title: "More information required",
      text: "An admin needs a little more information before deciding. Check the note below, then reply through support or re-apply with the requested details.",
      tone: "status-pending",
    },
    approved: {
      title: "Approved 🎉",
      text: "You're an approved seller. Open your seller dashboard to publish products and manage orders.",
      tone: "status-approved",
    },
    rejected: {
      title: "Application not approved",
      text: "Your application was not approved this time. You can review the note below and submit a new application when ready.",
      tone: "status-rejected",
    },
  };

  function stepper(status) {
    const order = ["pending", "under_review", "approved"];
    const currentIndex = status === "more_info" ? 1 : order.indexOf(status);
    const steps = [
      ["1", "Submitted"],
      ["2", "Review"],
      ["3", "Decision"],
    ];
    return `<div class="mkt-stepper">${steps.map(([n, label], i) => {
      let cls = "mkt-step";
      if (status === "approved" || status === "rejected") cls += i <= 2 ? " done" : "";
      else if (i < currentIndex) cls += " done";
      else if (i === currentIndex) cls += " current";
      return `<span class="${cls}"><span class="n">${n}</span>${label}</span>`;
    }).join("")}</div>`;
  }

  function statusView(app) {
    const copy = STATUS_COPY[app.status] || STATUS_COPY.pending;
    $("#applyRoot").innerHTML = `
      <div class="mkt-apply-shell mkt-fade">
        <div class="mkt-status-card">
          ${stepper(app.status)}
          <span class="pill ${copy.tone}">${esc(MKT_APPLICATION_STATUS[app.status] || app.status)}</span>
          <h2>${esc(copy.title)}</h2>
          <p>${esc(copy.text)}</p>
          ${app.decisionNote ? `<div class="mkt-hint-box mkt-mt"><strong>Admin note:</strong> ${esc(app.decisionNote)}</div>` : ""}
          <div class="mkt-status-detail">
            <div class="line"><span>Application</span><strong class="mkt-mono">${esc(app.id)}</strong></div>
            <div class="line"><span>Submitted</span><strong>${today(app.createdAt)}</strong></div>
            <div class="line"><span>Last update</span><strong>${app.updatedAt ? timeAgo(app.updatedAt) : "—"}</strong></div>
            <div class="line"><span>Wants to sell</span><strong>${esc(app.sellIntent)}</strong></div>
            <div class="line"><span>Discord</span><strong>${esc(app.discord || "—")}</strong></div>
            <div class="line"><span>Telegram</span><strong>${esc(app.telegram || "—")}</strong></div>
          </div>
          ${app.documents && app.documents.length ? `<div class="mkt-mt"><h3 style="font-size:0.9rem;margin-bottom:0.5rem">Your attachments</h3>
            <div class="mkt-files">${app.documents.map((f) => `
              <div class="mkt-file"><span class="name">${esc(f.name)}</span><span class="size">${mktFormatSize(f.size)}</span>
              <a href="${esc(f.url)}" target="_blank" rel="noopener" style="color:var(--accent-2)">View</a></div>`).join("")}</div>` : ""}
          <div class="mkt-mt" style="display:flex;gap:0.5rem;flex-wrap:wrap">
            ${app.status === "approved" ? `<a class="btn btn-primary" href="/seller.html">Open seller dashboard</a>` : ""}
            ${app.status === "rejected" ? `<button class="btn btn-primary" type="button" data-reapply>Submit a new application</button>` : ""}
            <a class="btn btn-ghost" href="/marketplace.html">Browse marketplace</a>
          </div>
        </div>
        <aside class="mkt-aside-card">
          <h3>While you wait</h3>
          <div class="mkt-aside-list">
            <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 8 9-5 9 5-9 5-9-5Z"/><path d="m3 8v8l9 5 9-5V8"/></svg><span>Prepare clear product images, accurate descriptions and delivery instructions.</span></div>
            <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg><span>All sales are escrow protected — buyers confirm before your earnings release.</span></div>
            <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>Most applications are reviewed within 1–2 business days.</span></div>
          </div>
        </aside>
      </div>`;
    const reapply = $("[data-reapply]");
    if (reapply) reapply.addEventListener("click", () => formView(null));
  }

  function fileList() {
    const wrap = $("#fileList");
    if (!wrap) return;
    wrap.innerHTML = files.map((file, index) => `
      <div class="mkt-file">
        <span class="name">${esc(file.name)}</span>
        <span class="size">${mktFormatSize(file.size)}</span>
        <button type="button" data-remove="${index}" aria-label="Remove file">×</button>
      </div>`).join("");
    wrap.querySelectorAll("[data-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        files.splice(Number(button.dataset.remove), 1);
        fileList();
      });
    });
  }

  function formView(previous) {
    const rejected = previous && previous.status === "rejected";
    $("#applyRoot").innerHTML = `
      <div class="mkt-apply-shell mkt-fade">
        <div class="mkt-panel">
          ${rejected ? `<div class="mkt-hint-box" style="margin-bottom:1rem">Your previous application was not approved.${previous.decisionNote ? ` <strong>Note:</strong> ${esc(previous.decisionNote)}` : ""} You can update the details below and try again.</div>` : ""}
          <form class="mkt-form" id="applyForm" novalidate>
            <div class="two">
              <div>
                <label for="discord">Discord username</label>
                <input id="discord" name="discord" placeholder="name#0000 or @handle" maxlength="80" />
                <div class="help">At least one of Discord or Telegram is required.</div>
              </div>
              <div>
                <label for="telegram">Telegram username</label>
                <input id="telegram" name="telegram" placeholder="@username" maxlength="80" />
              </div>
            </div>
            <div>
              <label for="sellIntent">What do you want to sell?</label>
              <input id="sellIntent" name="sellIntent" maxlength="300" placeholder="e.g. Premium game accounts, software licenses, streaming subscriptions" />
              <div class="help">A short, specific sentence helps admins review faster.</div>
            </div>
            <div>
              <label for="businessDescription">Business description</label>
              <textarea id="businessDescription" name="businessDescription" maxlength="4000" placeholder="Describe your products, how you source them, expected delivery times and the support you offer buyers."></textarea>
            </div>
            <div class="two">
              <div>
                <label for="experience">Experience <span class="mkt-muted">(optional)</span></label>
                <textarea id="experience" name="experience" maxlength="2000" placeholder="Previous selling experience, references, years active…"></textarea>
              </div>
              <div>
                <label for="portfolio">Portfolio / links <span class="mkt-muted">(optional)</span></label>
                <textarea id="portfolio" name="portfolio" maxlength="1500" placeholder="Links to a storefront, reviews, socials…"></textarea>
              </div>
            </div>
            <div>
              <label for="additionalInfo">Anything else? <span class="mkt-muted">(optional)</span></label>
              <textarea id="additionalInfo" name="additionalInfo" maxlength="1500" placeholder="Questions, special requirements, volume estimates…"></textarea>
            </div>
            <div>
              <label>Verification documents <span class="mkt-muted">(optional, up to 10)</span></label>
              <div class="mkt-drop" id="dropZone" tabindex="0" role="button">
                <strong>Drop files here or click to upload</strong>
                <span>Images or PDFs · max 5 MB each · never shown publicly</span>
                <input id="fileInput" type="file" accept=".png,.jpg,.jpeg,.gif,.webp,.pdf" multiple hidden />
              </div>
              <div class="mkt-files" id="fileList"></div>
              <div class="help">Useful documents: ID verification, supplier invoices, ownership proof. Uploaded privately and only visible to admins.</div>
            </div>
            <label class="mkt-check" style="cursor:pointer">
              <input type="checkbox" id="terms" />
              <span>I confirm the information is accurate, I own or am authorised to sell these goods, and I accept the marketplace terms, commission and escrow policy.</span>
            </label>
            <div class="actions">
              <button class="btn btn-primary btn-glow" type="submit" id="submitBtn">Submit application</button>
              <a class="btn btn-ghost" href="/marketplace.html">Cancel</a>
            </div>
          </form>
        </div>

        <aside class="stack" style="gap:1rem">
          <div class="mkt-aside-card">
            <h3>How it works</h3>
            <div class="mkt-aside-list">
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h4"/></svg><span><strong style="color:var(--text)">1. Apply</strong><br />Tell us who you are and what you sell.</span></div>
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span><strong style="color:var(--text)">2. Review</strong><br />An admin checks your details and documents.</span></div>
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg><span><strong style="color:var(--text)">3. Approved</strong><br />Your dashboard unlocks and listings can go live.</span></div>
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="5.5" width="19" height="13" rx="3"/><path d="M2.5 10h19"/></svg><span><strong style="color:var(--text)">4. Get paid</strong><br />Escrow releases to your seller balance after delivery.</span></div>
            </div>
          </div>
          <div class="mkt-aside-card">
            <h3>Requirements</h3>
            <div class="mkt-aside-list">
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg><span>Accurate product descriptions and realistic delivery times.</span></div>
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg><span>Willingness to respond to buyers and resolve disputes.</span></div>
              <div class="item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg><span>Only lawful digital goods you own or are licensed to resell.</span></div>
            </div>
          </div>
        </aside>
      </div>`;

    if (previous) {
      $("#discord").value = previous.discord || "";
      $("#telegram").value = previous.telegram || "";
      $("#sellIntent").value = previous.sellIntent || "";
      $("#businessDescription").value = previous.businessDescription || "";
      $("#experience").value = previous.experience || "";
      $("#portfolio").value = previous.portfolio || "";
      $("#additionalInfo").value = previous.additionalInfo || "";
    }

    const drop = $("#dropZone");
    const input = $("#fileInput");
    drop.addEventListener("click", () => input.click());
    drop.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") input.click();
    });
    ["dragenter", "dragover"].forEach((evt) =>
      drop.addEventListener(evt, (event) => {
        event.preventDefault();
        drop.classList.add("over");
      })
    );
    ["dragleave", "drop"].forEach((evt) =>
      drop.addEventListener(evt, (event) => {
        event.preventDefault();
        drop.classList.remove("over");
      })
    );
    drop.addEventListener("drop", (event) => handleFiles(event.dataTransfer.files));
    input.addEventListener("change", () => {
      handleFiles(input.files);
      input.value = "";
    });

    async function handleFiles(list) {
      const selected = Array.from(list || []);
      for (const file of selected) {
        if (files.length >= 10) {
          toast("Upload limit", "error", "You can attach up to 10 files.");
          break;
        }
        const ok = /\.(png|jpe?g|gif|webp|pdf)$/i.test(file.name);
        if (!ok) {
          toast("Unsupported file", "error", `${file.name} is not an image or PDF.`);
          continue;
        }
        drop.querySelector("strong").textContent = `Uploading ${file.name}…`;
        try {
          const saved = await mktUpload(file, "application_document");
          files.push({ id: saved.id, name: saved.name, size: saved.size });
          fileList();
        } catch (error) {
          toast("Upload failed", "error", error.message);
        }
        drop.querySelector("strong").textContent = "Drop files here or click to upload";
      }
    }

    $("#applyForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!$("#terms").checked) {
        toast("One more step", "error", "Please accept the marketplace terms first.");
        return;
      }
      const button = $("#submitBtn");
      button.disabled = true;
      button.innerHTML = '<span class="mkt-inline-loading"></span> Submitting…';
      try {
        await api.post("/api/seller-application", {
          discord: $("#discord").value.trim(),
          telegram: $("#telegram").value.trim(),
          sellIntent: $("#sellIntent").value.trim(),
          businessDescription: $("#businessDescription").value.trim(),
          experience: $("#experience").value.trim(),
          portfolio: $("#portfolio").value.trim(),
          additionalInfo: $("#additionalInfo").value.trim(),
          fileIds: files.map((f) => f.id),
        });
        toast("Application submitted", "success", "We'll notify you when it's reviewed.");
        await load();
      } catch (error) {
        button.disabled = false;
        button.textContent = "Submit application";
        toast("Could not submit", "error", error.message);
      }
    });
  }

  async function load() {
    const data = await api.get("/api/seller-application");
    state = data;
    if (data.seller && data.seller.status === "active") {
      window.location.href = "/seller.html";
      return;
    }
    if (data.application && ["pending", "under_review", "more_info"].includes(data.application.status)) {
      statusView(data.application);
    } else {
      formView(data.application || null);
    }
  }

  async function init() {
    $("#footYear").textContent = new Date().getFullYear();
    const user = await mktSetupNav();
    if (!user) {
      window.location.href = `/login.html?next=${encodeURIComponent("/seller-apply.html")}`;
      return;
    }
    try {
      await load();
    } catch (error) {
      $("#applyRoot").innerHTML = `<div class="mkt-empty"><span class="glyph">⚠️</span>
        <strong>Could not load your application</strong>${esc(error.message)}</div>`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
