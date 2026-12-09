"""Multi-vendor marketplace: sellers, escrow, commissions, disputes.

This is an extension of the existing shop. It reuses users, the wallet ledger,
payment methods, withdrawal methods, notifications and admin roles instead of
building a second application.

Money rules enforced here:

* every amount is integer cents;
* buyer funds are debited inside ``money_db()`` (BEGIN IMMEDIATE);
* seller earnings are an append-only ledger: pending -> available on release;
* commission is snapshotted on the order and never recalculated from live
  settings;
* disputed funds cannot be released until an admin resolves the dispute.
"""

from __future__ import annotations

import functools
import json
import mimetypes
import os
import re
import secrets
import time
from pathlib import Path

from flask import (
    Blueprint,
    Response,
    g,
    jsonify,
    redirect,
    request,
    send_from_directory,
)
from werkzeug.utils import secure_filename

import auth
import notify
import wallet
from db import (
    DATA_DIR,
    execute,
    fetch_all,
    fetch_one,
    get_db,
    get_setting,
    money_db,
    set_setting,
    setting_bool,
)

bp = Blueprint("market", __name__)
FILES_DIR = DATA_DIR / "market_files"

APPLICATION_STATUSES = ("pending", "under_review", "more_info", "approved", "rejected")
PRODUCT_STATUSES = ("draft", "pending", "approved", "rejected", "suspended", "out_of_stock")
DELIVERY_TYPES = ("manual", "instant", "license", "account", "service", "subscription", "file")
ORDER_STATUSES = (
    "paid",
    "awaiting_delivery",
    "delivered",
    "buyer_confirmation",
    "completed",
    "disputed",
    "refunded",
    "cancelled",
)
DISPUTE_STATUSES = (
    "open",
    "seller_response",
    "admin_review",
    "more_info",
    "resolved_released",
    "resolved_refunded",
    "resolved_partial",
    "cancelled",
)

DANGEROUS_EXT = {
    "html", "htm", "xhtml", "svg", "js", "mjs", "php", "phtml", "py", "rb",
    "exe", "dll", "bat", "cmd", "com", "sh", "ps1", "jar", "msi", "scr",
}

IMAGE_MIME = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
}


class MarketError(Exception):
    """A safe, user-facing marketplace error."""


# ----------------------------------------------------------------- utilities
def clean(value, limit: int = 400) -> str:
    return str(value or "").strip()[:limit]


def money(cents) -> float:
    return round(int(cents or 0) / 100, 2)


def _int(value, default=0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _setting_int(key: str, default: int = 0) -> int:
    try:
        return int(get_setting(key) or default)
    except (TypeError, ValueError):
        return default


def _base_url() -> str:
    configured = (os.environ.get("PUBLIC_BASE_URL") or "").strip().rstrip("/")
    if configured:
        return configured
    try:
        return request.url_root.rstrip("/")
    except RuntimeError:
        return "http://localhost:3000"


def _audit(con, actor_id, role, action, entity_type, entity_id, detail=""):
    try:
        con.execute(
            "INSERT INTO marketplace_audit (actor_id, actor_role, action, entity_type, "
            "entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
            (actor_id, role, action[:80], entity_type[:40], str(entity_id or "")[:80], detail[:1000]),
        )
    except Exception:  # noqa: BLE001 - audit must never break a transaction
        pass


def audit(actor_id, role, action, entity_type, entity_id, detail=""):
    with get_db() as con:
        _audit(con, actor_id, role, action, entity_type, entity_id, detail)


def _mtx(con, kind, *, order_id=None, user_id=None, seller_id=None, direction="none",
         amount_cents=0, status="completed", reference=None, note=None):
    try:
        con.execute(
            """INSERT OR IGNORE INTO marketplace_transactions
               (order_id, user_id, seller_id, kind, direction, amount_cents, status,
                reference, note)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (order_id, user_id, seller_id, kind[:40], direction, int(amount_cents),
             status[:30], reference, (note or "")[:400] or None),
        )
    except Exception:  # noqa: BLE001
        pass


# ------------------------------------------------------------------- uploads
def _allowed_exts() -> set[str]:
    raw = (get_setting("marketplace_allowed_ext") or "png,jpg,jpeg,webp,gif,pdf").lower()
    exts = {part.strip().lstrip(".") for part in re.split(r"[,\s]+", raw) if part.strip()}
    return {ext for ext in exts if ext not in DANGEROUS_EXT and re.fullmatch(r"[a-z0-9]{1,8}", ext)}


def _max_upload_bytes() -> int:
    return max(64, min(_setting_int("marketplace_upload_max_kb", 5120), 20480)) * 1024


def _sniff(raw: bytes) -> tuple[str, str]:
    """Return (mime, family). Family is image/pdf/other."""
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "image"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "image"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif", "image"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp", "image"
    if raw[:5] == b"%PDF-":
        return "application/pdf", "pdf"
    return "", "other"


def _looks_like_markup(raw: bytes) -> bool:
    head = raw[:600].lstrip().lower()
    return head.startswith(b"<!doctype html") or head.startswith(b"<html") or b"<script" in head


def save_upload(file, owner_id: int, purpose: str) -> dict:
    """Validate and store one browser upload, returning its metadata row."""
    purpose = clean(purpose, 40) or "document"
    if purpose not in {"application_document", "product_image", "dispute_evidence", "seller_asset"}:
        raise MarketError("Unknown upload type.")
    if file is None or not getattr(file, "filename", ""):
        raise MarketError("Choose a file to upload.")

    original = secure_filename(file.filename or "file")
    if not original:
        raise MarketError("That filename is not supported.")
    ext = original.rsplit(".", 1)[-1].lower() if "." in original else ""
    if not ext or ext not in _allowed_exts():
        allowed = ", ".join(sorted(_allowed_exts())) or "images and PDFs"
        raise MarketError(f"Allowed files: {allowed}.")

    raw = file.read(_max_upload_bytes() + 1)
    if not raw:
        raise MarketError("That file is empty.")
    if len(raw) > _max_upload_bytes():
        limit = _max_upload_bytes() // 1024
        raise MarketError(f"Files must be smaller than {limit} KB.")
    if _looks_like_markup(raw):
        raise MarketError("HTML and script files are not allowed.")

    sniffed, family = _sniff(raw)
    if family == "image" and ext not in IMAGE_MIME:
        raise MarketError("That image extension does not match its content.")
    if family == "pdf" and ext != "pdf":
        raise MarketError("That PDF extension does not match its content.")
    if ext == "pdf" and family != "pdf":
        raise MarketError("That file is not a valid PDF.")
    if ext in IMAGE_MIME and family != "image":
        raise MarketError("That file is not a valid image.")

    mime = sniffed or mimetypes.guess_type(original)[0] or "application/octet-stream"
    stored_name = secrets.token_hex(18) + "." + ext
    FILES_DIR.mkdir(parents=True, exist_ok=True)
    (FILES_DIR / stored_name).write_bytes(raw)

    file_id = "F" + secrets.token_hex(8).upper()
    execute(
        """INSERT INTO market_files
           (id, owner_id, purpose, original_name, stored_name, mime, size_bytes, is_public)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (file_id, owner_id, purpose, original[:160], stored_name, mime[:120], len(raw),
         1 if purpose == "product_image" else 0),
    )
    return file_json(fetch_one("SELECT * FROM market_files WHERE id = ?", (file_id,)))


def file_json(row: dict, include_path: bool = False) -> dict:
    if not row:
        return None
    data = {
        "id": row["id"],
        "name": row["original_name"],
        "mime": row["mime"],
        "size": row["size_bytes"],
        "purpose": row["purpose"],
        "isPublic": bool(row["is_public"]),
        "createdAt": row["created_at"],
        "url": f"/api/market/files/{row['id']}",
    }
    if include_path:
        data["storedName"] = row["stored_name"]
    return data


def _owned_file_ids(owner_id: int, raw_ids, limit: int = 10) -> list[dict]:
    if not isinstance(raw_ids, list):
        return []
    ids = [clean(value, 40) for value in raw_ids if clean(value, 40)][:limit]
    if not ids:
        return []
    marks = ",".join("?" * len(ids))
    rows = fetch_all(
        f"SELECT * FROM market_files WHERE id IN ({marks}) AND owner_id = ?", (*ids, owner_id)
    )
    return rows


# ---------------------------------------------------------------- commission
def commission_config() -> dict:
    bps = max(0, min(_setting_int("marketplace_commission_bps", 1000), 9500))
    minimum = max(0, _setting_int("marketplace_min_commission_cents", 0))
    maximum = max(0, _setting_int("marketplace_max_commission_cents", 0))
    promo = max(0, min(_setting_int("marketplace_promo_bps", 0), 9500))
    promo_until = clean(get_setting("marketplace_promo_until"), 40)
    promo_active = False
    if promo and promo_until:
        try:
            promo_active = promo_until >= time.strftime("%Y-%m-%d")
        except (TypeError, ValueError):
            promo_active = False
    elif promo:
        promo_active = True
    return {
        "globalBps": bps,
        "minCents": minimum,
        "maxCents": maximum,
        "promoBps": promo,
        "promoUntil": promo_until,
        "promoActive": promo_active,
        "releaseDays": max(0, min(_setting_int("marketplace_release_days", 3), 90)),
        "payoutMinCents": max(100, _setting_int("marketplace_payout_min_cents", 500)),
        "autoApproveProducts": str(get_setting("marketplace_auto_approve_products") or "0") == "1",
    }


def commission_bps_for(seller_id=None, category=None) -> tuple[int, str]:
    cfg = commission_config()
    bps, source = cfg["globalBps"], "global"
    if seller_id:
        row = fetch_one("SELECT commission_bps FROM seller_profiles WHERE user_id = ?", (seller_id,))
        if row and row["commission_bps"] is not None:
            bps, source = max(0, min(int(row["commission_bps"]), 9500)), "seller"
    if source == "global" and category:
        row = fetch_one(
            "SELECT commission_bps FROM categories WHERE name = ? COLLATE NOCASE", (category,)
        )
        if row and row["commission_bps"] is not None:
            bps, source = max(0, min(int(row["commission_bps"]), 9500)), "category"
    if source == "global" and cfg["promoActive"]:
        bps, source = cfg["promoBps"], "promo"
    return bps, source


def calculate_commission(price_cents: int, seller_id=None, category=None) -> dict:
    price_cents = max(1, int(price_cents or 0))
    cfg = commission_config()
    bps, source = commission_bps_for(seller_id, category)
    commission = (price_cents * bps + 5000) // 10000
    if cfg["minCents"]:
        commission = max(commission, cfg["minCents"])
    if cfg["maxCents"]:
        commission = min(commission, cfg["maxCents"])
    commission = max(0, min(commission, max(0, price_cents - 1)))
    return {
        "priceCents": price_cents,
        "price": money(price_cents),
        "commissionBps": bps,
        "commissionPercent": round(bps / 100, 2),
        "commissionCents": commission,
        "commission": money(commission),
        "sellerNetCents": price_cents - commission,
        "sellerNet": money(price_cents - commission),
        "source": source,
    }


# ------------------------------------------------------------------- sellers
def seller_profile(user_id: int) -> dict | None:
    return fetch_one("SELECT * FROM seller_profiles WHERE user_id = ?", (user_id,))


def active_seller(user_id: int) -> dict | None:
    row = seller_profile(user_id)
    return row if row and row["status"] == "active" else None


def seller_json(row: dict, rating: dict | None = None) -> dict:
    rating = rating or seller_rating(row["user_id"])
    return {
        "userId": row["user_id"],
        "displayName": row["display_name"] or f"Seller #{row['user_id']}",
        "bio": row["bio"],
        "status": row["status"],
        "commissionBps": row["commission_bps"],
        "approvedAt": row["approved_at"],
        "createdAt": row["created_at"],
        "suspendedReason": row["suspended_reason"],
        "rating": rating,
    }


def seller_rating(seller_id: int) -> dict:
    row = fetch_one(
        """SELECT COALESCE(AVG(rating), 0) AS avg, COUNT(*) AS n
           FROM seller_reviews WHERE seller_id = ? AND status = 'visible'""",
        (seller_id,),
    )
    sales = fetch_one(
        """SELECT COUNT(*) AS n FROM orders
           WHERE seller_id = ? AND market_status IN
                 ('completed', 'disputed', 'refunded', 'buyer_confirmation', 'delivered')""",
        (seller_id,),
    )
    return {
        "average": round(float(row["avg"] or 0), 2),
        "count": int(row["n"] or 0),
        "sales": int(sales["n"] or 0),
    }


def seller_required(view):
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        user = auth.current_user()
        if not user:
            if request.path.startswith("/api/"):
                return jsonify(error="Please sign in to continue."), 401
            return redirect(f"/login.html?next={request.path}")
        profile = seller_profile(user["id"])
        if not profile or profile["status"] != "active":
            if request.path.startswith("/api/"):
                message = "Seller access requires an approved application."
                if profile and profile["status"] == "suspended":
                    message = "This seller account is suspended. Contact support."
                if profile and profile["status"] == "revoked":
                    message = "This seller account has been revoked."
                return jsonify(error=message), 403
            return redirect("/seller-apply.html")
        g.seller_profile = profile
        g.seller_user = user
        return view(*args, **kwargs)

    return wrapped


def fund_required(view):
    """Buyer endpoints: signed in and active."""
    @functools.wraps(view)
    def wrapped(*args, **kwargs):
        user = auth.current_user()
        if not user:
            return jsonify(error="Please sign in to continue."), 401
        if user["status"] != "active":
            return jsonify(error="This account is suspended."), 403
        g.buyer = user
        return view(*args, **kwargs)

    return wrapped


def _now_iso() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime())


def _iso_from_epoch(value) -> str | None:
    if not value:
        return None
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(int(value)))


# -------------------------------------------------------------- applications
def latest_application(user_id: int) -> dict | None:
    return fetch_one(
        "SELECT * FROM seller_applications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
        (user_id,),
    )


def _application_docs(application_id: str) -> list[dict]:
    rows = fetch_all(
        """SELECT f.*, d.label FROM seller_documents d
           JOIN market_files f ON f.id = d.file_id
           WHERE d.application_id = ? ORDER BY d.created_at, d.rowid""",
        (application_id,),
    )
    return [file_json(row) for row in rows]


def application_json(row: dict, docs: bool = True) -> dict:
    user = fetch_one("SELECT id, name, email, created_at FROM users WHERE id = ?", (row["user_id"],))
    data = {
        "id": row["id"],
        "userId": row["user_id"],
        "applicant": (user["name"] or user["email"]) if user else f"Customer #{row['user_id']}",
        "email": user["email"] if user else "",
        "customerSince": user["created_at"] if user else None,
        "discord": row["discord"],
        "telegram": row["telegram"],
        "sellIntent": row["sell_intent"],
        "businessDescription": row["business_description"],
        "experience": row["experience"],
        "portfolio": row["portfolio"],
        "additionalInfo": row["additional_info"],
        "status": row["status"],
        "decisionNote": row["decision_note"],
        "adminNotes": row["admin_notes"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "reviewedAt": row["reviewed_at"],
    }
    if docs:
        data["documents"] = _application_docs(row["id"])
    profile = seller_profile(row["user_id"])
    data["seller"] = seller_json(profile) if profile else None
    return data


def start_application(user: dict, data: dict) -> dict:
    if active_seller(user["id"]):
        raise MarketError("You are already an approved seller.")
    existing = latest_application(user["id"])
    if existing and existing["status"] in ("pending", "under_review", "more_info"):
        raise MarketError("You already have an application in progress. Track it below.")

    discord = clean(data.get("discord"), 80)
    telegram = clean(data.get("telegram"), 80)
    intent = clean(data.get("sellIntent"), 300)
    description = clean(data.get("businessDescription"), 4000)
    experience = clean(data.get("experience"), 2000)
    portfolio = clean(data.get("portfolio"), 1500)
    extra = clean(data.get("additionalInfo"), 1500)
    if not (discord or telegram):
        raise MarketError("Add a Discord or Telegram username so we can contact you.")
    if len(intent) < 8:
        raise MarketError("Tell us what you want to sell (at least a short sentence).")
    if len(description) < 20:
        raise MarketError("Describe your business in a little more detail.")

    files = _owned_file_ids(user["id"], data.get("fileIds") or data.get("documents"), 10)
    app_id = "SA" + secrets.token_hex(5).upper()
    with get_db() as con:
        con.execute(
            """INSERT INTO seller_applications
               (id, user_id, discord, telegram, sell_intent, business_description,
                experience, portfolio, additional_info)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (app_id, user["id"], discord, telegram, intent, description,
             experience or None, portfolio or None, extra or None),
        )
        for index, file_row in enumerate(files):
            con.execute(
                "INSERT INTO seller_documents (id, application_id, file_id, label) VALUES (?, ?, ?, ?)",
                ("SD" + secrets.token_hex(5).upper(), app_id, file_row["id"],
                 f"Attachment {index + 1}"),
            )
        _audit(con, user["id"], "customer", "seller_application_submitted",
               "seller_application", app_id, intent)

    notify.customer_notify(
        user["id"], "seller", "Application received",
        "We have your seller application. You can track its status from your dashboard.",
        app_id,
    )
    notify.emit(
        "market_application",
        "New seller application",
        [
            f"Applicant: {user['name'] or user['email']} (#{user['id']})",
            f"Wants to sell: {intent}",
            f"Discord: {discord or '—'} · Telegram: {telegram or '—'}",
            f"Files: {len(files)}",
        ],
        customer=user["email"],
        status="pending",
        url=f"{_base_url()}/admin.html#sellers",
        color=0x7C5CFF,
    )
    return application_json(latest_application(user["id"]))


def decide_application(application_id: str, action: str, admin: dict, note: str = "",
                       private_note: str | None = None) -> dict:
    action = clean(action, 24).lower()
    if action not in {"under_review", "more_info", "approve", "reject", "note"}:
        raise MarketError("Unknown application action.")
    row = fetch_one("SELECT * FROM seller_applications WHERE id = ?", (application_id,))
    if not row:
        raise MarketError("Application not found.")
    user = fetch_one("SELECT id, name, email FROM users WHERE id = ?", (row["user_id"],))
    if not user:
        raise MarketError("Applicant account no longer exists.")

    if action == "note":
        if private_note is None:
            raise MarketError("Write a note first.")
        execute(
            "UPDATE seller_applications SET admin_notes = ?, updated_at = datetime('now') WHERE id = ?",
            (private_note[:4000] or None, application_id),
        )
        audit(admin["id"], "admin", "seller_application_note", "seller_application",
              application_id, private_note[:300])
        return application_json(fetch_one("SELECT * FROM seller_applications WHERE id = ?", (application_id,)))

    if row["status"] in ("approved", "rejected") and action not in {"note"}:
        raise MarketError("This application has already been decided.")
    if action == "approve" and row["status"] not in ("pending", "under_review", "more_info", "rejected"):
        raise MarketError("This application cannot be approved from its current state.")

    status = {"under_review": "under_review", "more_info": "more_info",
              "approve": "approved", "reject": "rejected"}[action]
    with money_db() as con:
        current = con.execute(
            "SELECT * FROM seller_applications WHERE id = ?", (application_id,)
        ).fetchone()
        if not current:
            raise MarketError("Application not found.")
        con.execute(
            "UPDATE seller_applications SET status = ?, decision_note = COALESCE(?, decision_note), "
            "admin_notes = COALESCE(?, admin_notes), reviewed_by = ?, reviewed_at = datetime('now'), "
            "updated_at = datetime('now') WHERE id = ?",
            (status, note[:2000] or None, private_note[:4000] if private_note is not None else None,
             admin["id"], application_id),
        )
        if action == "approve":
            profile = con.execute(
                "SELECT * FROM seller_profiles WHERE user_id = ?", (user["id"],)
            ).fetchone()
            display = (user["name"] or user["email"].split("@")[0]).strip()[:60]
            if profile:
                con.execute(
                    "UPDATE seller_profiles SET status = 'active', display_name = ?, "
                    "suspended_reason = NULL, approved_at = COALESCE(approved_at, datetime('now')), "
                    "updated_at = datetime('now') WHERE user_id = ?",
                    (display, user["id"]),
                )
            else:
                con.execute(
                    "INSERT INTO seller_profiles (user_id, display_name, status, approved_at) "
                    "VALUES (?, ?, 'active', datetime('now'))",
                    (user["id"], display),
                )
        elif action == "reject":
            con.execute(
                "UPDATE seller_profiles SET status = 'revoked', updated_at = datetime('now') "
                "WHERE user_id = ?",
                (user["id"],),
            )
        _audit(con, admin["id"], "admin", f"seller_application_{status}",
               "seller_application", application_id, note[:500])

    titles = {
        "under_review": "Your seller application is under review",
        "more_info": "More information needed for your seller application",
        "approved": "You are now an approved seller",
        "rejected": "Your seller application was not approved",
    }
    notify.customer_notify(user["id"], "seller", titles[status],
                           note or "Open your dashboard to view the details.", application_id)
    notify.emit(
        "market_seller",
        titles[status],
        [f"Applicant: {user['name'] or user['email']}", f"Decision: {status}",
         *( [f"Note: {note}"] if note else [])],
        customer=user["email"], status=status,
        url=f"{_base_url()}/admin.html#sellers",
        color=0x2EE6A8 if status == "approved" else 0xFFB020,
    )
    return application_json(fetch_one("SELECT * FROM seller_applications WHERE id = ?", (application_id,)))


# ------------------------------------------------------------------ products
def _category_row(name: str):
    return fetch_one("SELECT * FROM categories WHERE name = ? COLLATE NOCASE", (name,))


def _product_images(product_id: str) -> list[str]:
    rows = fetch_all(
        "SELECT url, file_id FROM product_images WHERE product_id = ? ORDER BY sort_order, id",
        (product_id,),
    )
    urls = []
    for row in rows:
        if row["file_id"]:
            urls.append(f"/api/market/files/{row['file_id']}")
        elif row["url"]:
            urls.append(row["url"])
    return urls


def product_json(row: dict, *, public: bool = False) -> dict:
    images = _product_images(row["id"])
    if not images and row.get("image"):
        images = [row["image"]]
    seller = seller_profile(row["seller_id"]) if row.get("seller_id") else None
    rating = seller_rating(row["seller_id"]) if row.get("seller_id") else {
        "average": 0, "count": 0, "sales": 0
    }
    data = {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "category": row["category"],
        "price": money(row["price_cents"]),
        "priceCents": row["price_cents"],
        "oldPrice": money(row["old_price_cents"]) if row["old_price_cents"] else None,
        "emoji": row["emoji"],
        "image": images[0] if images else None,
        "images": images,
        "region": row["region"],
        "badge": row["badge"],
        "stock": row["stock"],
        "inStock": row["stock"] is None or int(row["stock"] or 0) > 0,
        "productType": row.get("product_type") or "digital",
        "deliveryType": row.get("delivery_type") or "manual",
        # Instructions can contain the actual digital goods, so they only go
        # to the seller/admin editor or to the buyer after purchase.
        "deliveryInstructions": None if public else row.get("delivery_instructions"),
        "extraInfo": row.get("extra_info"),
        "status": row.get("status") or "approved",
        "active": bool(row["active"]),
        "seller": seller_json(seller) if seller else None,
        "platformOwned": not row.get("seller_id"),
        "rating": rating,
        "createdAt": row["created_at"],
        "approvedAt": row.get("approved_at"),
    }
    if not public:
        data["rejectionReason"] = row.get("rejection_reason")
        data["adminNote"] = row.get("admin_note")
        data["submittedAt"] = row.get("submitted_at")
        data["sortOrder"] = row["sort_order"]
        data["imageFileIds"] = [
            image["file_id"] for image in fetch_all(
                "SELECT file_id FROM product_images WHERE product_id = ? "
                "AND file_id IS NOT NULL ORDER BY sort_order, id",
                (row["id"],),
            )
        ]
    return data


def _product_images_payload(product_id: str, owner_id: int, file_ids) -> list[str]:
    files = _owned_file_ids(owner_id, file_ids, 8)
    if not files and file_ids:
        raise MarketError("One of those images is no longer available.")
    urls = []
    with get_db() as con:
        con.execute("DELETE FROM product_images WHERE product_id = ?", (product_id,))
        for index, file_row in enumerate(files):
            urls.append(f"/api/market/files/{file_row['id']}")
            con.execute(
                "INSERT INTO product_images (product_id, file_id, sort_order) VALUES (?, ?, ?)",
                (product_id, file_row["id"], index),
            )
        if urls:
            con.execute("UPDATE products SET image = ? WHERE id = ?", (urls[0], product_id))
    return urls


def _validate_product(data: dict) -> dict:
    name = clean(data.get("name") or data.get("title"), 140)
    description = clean(data.get("description") or data.get("desc"), 6000)
    category = clean(data.get("category"), 60)
    delivery_type = clean(data.get("deliveryType") or data.get("delivery_type"), 24) or "manual"
    if len(name) < 3:
        raise MarketError("Give the product a title (at least 3 characters).")
    if len(description) < 20:
        raise MarketError("Describe the product in at least 20 characters.")
    category_row = _category_row(category)
    if not category_row:
        raise MarketError("Choose one of the marketplace categories.")
    if delivery_type not in DELIVERY_TYPES:
        raise MarketError("Choose a valid delivery type.")
    raw_price = data.get("priceCents")
    if raw_price is None:
        raw_price = data.get("price_cents")
    if raw_price is None:
        try:
            price_cents = int(round(float(data.get("price", 0)) * 100))
        except (TypeError, ValueError):
            raise MarketError("Enter a valid price.") from None
    else:
        price_cents = _int(raw_price)
    if price_cents <= 0:
        raise MarketError("The price must be greater than zero.")
    if price_cents > 5_000_000:
        raise MarketError("That price is too large.")
    raw_stock = data.get("stock")
    stock = None if raw_stock in (None, "") else max(0, _int(raw_stock))
    return {
        "name": name,
        "description": description,
        "category": category_row["name"],
        "price_cents": price_cents,
        "delivery_type": delivery_type,
        "delivery_instructions": clean(data.get("deliveryInstructions"), 2000) or None,
        "extra_info": clean(data.get("extraInfo"), 2000) or None,
        "product_type": clean(data.get("productType"), 40) or "digital",
        "stock": stock,
        "status": clean(data.get("status"), 20).lower(),
    }


def create_product(user: dict, data: dict) -> dict:
    fields = _validate_product(data)
    status = fields.pop("status")
    if status not in ("draft", "pending"):
        status = "pending"
    if setting_bool("marketplace_auto_approve_products") and status == "pending":
        status = "approved"
    pid = "MP" + secrets.token_hex(5).upper()
    while fetch_one("SELECT id FROM products WHERE id = ?", (pid,)):
        pid = "MP" + secrets.token_hex(5).upper()
    now_sql = "datetime('now')" if status != "draft" else "NULL"
    with get_db() as con:
        con.execute(
            f"""INSERT INTO products
                (id, name, category, price_cents, emoji, art, region, description,
                 seller_id, status, product_type, delivery_type, delivery_instructions,
                 extra_info, stock, active, sort_order, submitted_at, approved_at)
                VALUES (?, ?, ?, ?, '📦', ?, 'Global', ?, ?, ?, ?, ?, ?, ?, ?, ?, 500,
                        {now_sql}, {now_sql if status == 'approved' else 'NULL'})""",
            (
                pid, fields["name"], fields["category"], fields["price_cents"],
                "linear-gradient(150deg, #1b2b45, #0f1725)", fields["description"],
                user["id"], status, fields["product_type"], fields["delivery_type"],
                fields["delivery_instructions"], fields["extra_info"], fields["stock"],
                1 if status == "approved" else 0,
            ),        )
        _audit(con, user["id"], "seller", "product_created", "product", pid, fields["name"])
    _product_images_payload(pid, user["id"], data.get("fileIds") or data.get("images"))
    if status == "pending":
        notify.emit(
            "market_product", "New product awaiting approval",
            [f"Seller: {user['name'] or user['email']}",
             f"Product: {fields['name']}",
             f"Price: {wallet.fmt(fields['price_cents'])}"],
            customer=user["email"], status="pending",
            url=f"{_base_url()}/admin.html#listings", color=0x45D0FF,
        )
    return product_json(fetch_one("SELECT * FROM products WHERE id = ?", (pid,)), public=False)


def update_product(user: dict, product_id: str, data: dict, *, admin: bool = False) -> dict:
    row = fetch_one("SELECT * FROM products WHERE id = ?", (product_id,))
    if not row:
        raise MarketError("Product not found.")
    if not admin and row["seller_id"] != user["id"]:
        raise MarketError("You can only edit your own products.")
    if not admin and row["status"] in ("suspended",):
        raise MarketError("This listing is suspended. Contact support to reactivate it.")

    fields = _validate_product({**row, **data})
    target_status = clean(data.get("status"), 20).lower()
    current = row.get("status") or "approved"
    if not admin:
        if target_status not in ("draft", "pending"):
            target_status = ""
        material_change = any(
            str(fields[key]) != str(row.get(key) if row.get(key) is not None else "")
            for key in ("name", "description", "category", "price_cents",
                        "delivery_type", "delivery_instructions", "extra_info")
        )
        if target_status == "draft":
            status = "draft"
        elif current == "draft" and target_status == "":
            status = "draft"
        elif current == "out_of_stock" and not material_change and target_status == "":
            stock = fields.get("stock")
            status = "approved" if stock is None or stock > 0 else "out_of_stock"
        elif current == "rejected" or material_change or target_status == "pending":
            status = "pending"
        else:
            status = current
        if status == "pending":
            submitted = _now_iso()
            approved_at = None if not row.get("approved_at") else row["approved_at"]
        else:
            submitted = row.get("submitted_at")
            approved_at = row.get("approved_at")
        rejection = None if status in ("pending", "draft", "approved") else row.get("rejection_reason")
        active = 1 if status == "approved" else 0
    else:
        status = target_status or current
        if status not in PRODUCT_STATUSES:
            raise MarketError("Unknown product status.")
        submitted = row.get("submitted_at")
        approved_at = row.get("approved_at")
        rejection = row.get("rejection_reason")
        active = 1 if status == "approved" else 0

    with get_db() as con:
        con.execute(
            """UPDATE products SET name = ?, category = ?, price_cents = ?, description = ?,
               delivery_type = ?, delivery_instructions = ?, extra_info = ?, product_type = ?,
               stock = ?, status = ?, active = ?, rejection_reason = ?, submitted_at = ?,
               approved_at = ? WHERE id = ?""",
            (fields["name"], fields["category"], fields["price_cents"], fields["description"],
             fields["delivery_type"], fields["delivery_instructions"], fields["extra_info"],
             fields["product_type"], fields["stock"], status, active, rejection,
             submitted, approved_at, product_id),
        )
        _audit(con, user["id"], "admin" if admin else "seller",
               "product_updated", "product", product_id, f"status={status}")
    if data.get("fileIds") is not None or data.get("images") is not None:
        _product_images_payload(product_id, user["id"], data.get("fileIds") or data.get("images"))
    if not admin and current == "approved" and status == "pending":
        notify.customer_notify(
            user["id"], "product", "Listing sent for re-approval",
            f"“{fields['name']}” changed, so an admin will review it again.", product_id,
        )
    return product_json(fetch_one("SELECT * FROM products WHERE id = ?", (product_id,)), public=not admin)


def moderate_product(product_id: str, admin: dict, action: str, note: str = "") -> dict:
    action = clean(action, 24).lower()
    if action not in {"approve", "reject", "changes", "suspend", "restore", "note"}:
        raise MarketError("Unknown product action.")
    row = fetch_one("SELECT * FROM products WHERE id = ?", (product_id,))
    if not row:
        raise MarketError("Product not found.")
    seller_id = row["seller_id"]
    with get_db() as con:
        if action == "note":
            con.execute(
                "UPDATE products SET admin_note = ? WHERE id = ?", (note[:4000] or None, product_id)
            )
        elif action == "approve":
            con.execute(
                "UPDATE products SET status = 'approved', active = 1, rejection_reason = NULL, "
                "approved_at = datetime('now') WHERE id = ?", (product_id,)
            )
        elif action in ("reject", "changes"):
            con.execute(
                "UPDATE products SET status = 'rejected', active = 0, rejection_reason = ? WHERE id = ?",
                ((("Changes requested: " if action == "changes" else "Rejected: ") + note)[:1000], product_id)
            )
        elif action == "suspend":
            con.execute(
                "UPDATE products SET status = 'suspended', active = 0, admin_note = COALESCE(?, admin_note) "
                "WHERE id = ?", (note[:4000] or None, product_id)
            )
        elif action == "restore":
            con.execute(
                "UPDATE products SET status = 'approved', active = 1, rejection_reason = NULL, "
                "approved_at = COALESCE(approved_at, datetime('now')) WHERE id = ?", (product_id,)
            )
        _audit(con, admin["id"], "admin", f"product_{action}", "product", product_id, note[:400])
    if seller_id:
        titles = {
            "approve": "Your product is approved",
            "reject": "Your product was rejected",
            "changes": "Changes requested on your product",
            "suspend": "Your product was suspended",
            "restore": "Your product was restored",
        }
        if action in titles:
            notify.customer_notify(
                seller_id, "product", titles[action],
                note or f"“{row['name']}” — open My Products for details.", product_id,
            )
            notify.emit(
                "market_product", titles[action],
                [f"Product: {row['name']}", f"Seller ID: {seller_id}",
                 *( [f"Note: {note}"] if note else [])],
                status=action,
                url=f"{_base_url()}/admin.html#listings",
                color=0x2EE6A8 if action in ("approve", "restore") else 0xFFB020,
            )
    return product_json(fetch_one("SELECT * FROM products WHERE id = ?", (product_id,)), public=False)


# -------------------------------------------------------------------- orders
def _order_items(order_id: str) -> list[dict]:
    return fetch_all("SELECT * FROM order_items WHERE order_id = ? ORDER BY id", (order_id,))


def _order_product(order: dict) -> dict | None:
    items = _order_items(order["id"])
    if not items:
        return None
    return fetch_one("SELECT * FROM products WHERE id = ?", (items[0]["product_id"],))


def _review_row(order_id: str) -> dict | None:
    return fetch_one("SELECT * FROM seller_reviews WHERE order_id = ?", (order_id,))


def _dispute_row(order_id: str) -> dict | None:
    return fetch_one("SELECT * FROM disputes WHERE order_id = ?", (order_id,))


def order_json(order: dict, *, viewer: str = "buyer", include_content: bool = False) -> dict:
    product = _order_product(order)
    items = _order_items(order["id"])
    seller = fetch_one("SELECT id, name, email FROM users WHERE id = ?", (order.get("seller_id"),))
    buyer = fetch_one("SELECT id, name, email FROM users WHERE id = ?", (order.get("user_id"),))
    dispute = _dispute_row(order["id"])
    review = _review_row(order["id"])
    status = order.get("market_status") or "paid"
    show_content = include_content or viewer in ("seller", "admin")
    release_epoch = order.get("release_at")
    data = {
        "id": order["id"],
        "status": status,
        "orderStatus": order["status"],
        "buyerId": order.get("user_id"),
        "buyerName": (buyer["name"] or buyer["email"]) if buyer else order.get("email"),
        "sellerId": order.get("seller_id"),
        "sellerName": (seller["name"] or seller["email"]) if seller else None,
        "subtotal": money(order.get("subtotal_cents") or order["total_cents"]),
        "subtotalCents": int(order.get("subtotal_cents") or order["total_cents"]),
        "total": money(order["total_cents"]),
        "totalCents": order["total_cents"],
        "commissionBps": order.get("commission_bps"),
        "commission": money(order.get("commission_cents")),
        "commissionCents": int(order.get("commission_cents") or 0),
        "sellerNet": money(order.get("seller_net_cents")),
        "sellerNetCents": int(order.get("seller_net_cents") or 0),
        "refundedCents": int(order.get("refunded_cents") or 0),
        "deliveryType": order.get("delivery_type") or (product.get("delivery_type") if product else "manual"),
        "deliveryNotes": order.get("delivery_notes"),
        "deliveryContent": order.get("delivery_content") if show_content else None,
        "hasContent": bool(order.get("delivery_content")),
        "createdAt": order["created_at"],
        "paidAt": order.get("paid_at"),
        "deliveredAt": order.get("delivered_at"),
        "confirmedAt": order.get("buyer_confirmed_at"),
        "completedAt": order.get("completed_at"),
        "releaseAt": release_epoch,
        "releaseDate": _iso_from_epoch(release_epoch),
        "earningsReleasedAt": order.get("earnings_released_at"),
        "canConfirm": status in ("delivered", "buyer_confirmation"),
        "canDispute": status in ("awaiting_delivery", "delivered", "buyer_confirmation", "completed")
                      and not order.get("earnings_released_at") and not dispute,
        "canReview": status == "completed" and not review,
        "hasReview": bool(review),
        "dispute": dispute_json(dispute) if dispute else None,
        "product": {
            "id": product["id"] if product else None,
            "name": product["name"] if product else items[0]["name"] if items else "Product",
            "image": product["image"] if product else None,
            "category": product["category"] if product else None,
            "deliveryType": product.get("delivery_type") if product else None,
        },
        "items": [
            {
                "productId": item["product_id"],
                "name": item["name"],
                "qty": item["qty"],
                "unitPrice": money(item["unit_price_cents"]),
                "lineTotal": money(item["unit_price_cents"] * item["qty"]),
            }
            for item in items
        ],
    }
    return data


def _earning_balances(con, seller_id: int) -> tuple[int, int]:
    row = con.execute(
        "SELECT COALESCE(SUM(pending_delta_cents), 0) AS pending, "
        "COALESCE(SUM(available_delta_cents), 0) AS available "
        "FROM seller_earnings WHERE seller_id = ?",
        (seller_id,),
    ).fetchone()
    return int(row["pending"]), int(row["available"])


def _append_earning(con, seller_id, kind, *, order_id=None, pending_delta=0,
                    available_delta=0, reference=None, note=None):
    if reference:
        seen = con.execute(
            "SELECT id FROM seller_earnings WHERE kind = ? AND reference = ?",
            (kind, reference),
        ).fetchone()
        if seen:
            return None
    pending, available = _earning_balances(con, seller_id)
    pending_after = pending + int(pending_delta)
    available_after = available + int(available_delta)
    if pending_after < 0 or available_after < 0:
        raise MarketError("Seller balance cannot go negative.")
    cur = con.execute(
        """INSERT INTO seller_earnings
           (seller_id, order_id, kind, pending_delta_cents, available_delta_cents,
            pending_before_cents, pending_after_cents, available_before_cents,
            available_after_cents, reference, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (seller_id, order_id, kind, int(pending_delta), int(available_delta),
         pending, pending_after, available, available_after, reference, (note or "")[:400] or None),
    )
    return cur.lastrowid


def _release_pending_for_order(con, order, note="Escrow released", *, force=False):
    """Move this order's pending seller net into the available bucket once."""
    if order.get("market_status") == "disputed" and not force:
        raise MarketError("This order is disputed. Resolve the dispute before releasing funds.")
    if order.get("earnings_released_at"):
        return False
    net = int(order.get("seller_net_cents") or 0)
    if net <= 0:
        return False
    _append_earning(
        con, order["seller_id"], "release", order_id=order["id"],
        pending_delta=-net, available_delta=net, reference=order["id"], note=note,
    )
    con.execute(
        "UPDATE orders SET earnings_released_at = datetime('now') "
        "WHERE id = ? AND earnings_released_at IS NULL",
        (order["id"],),
    )
    con.execute(
        "UPDATE escrow_transactions SET status = 'released', released_cents = amount_cents, "
        "updated_at = datetime('now') WHERE order_id = ?",
        (order["id"],),
    )
    _mtx(con, "escrow_release", order_id=order["id"], seller_id=order["seller_id"],
         direction="credit", amount_cents=net, reference=order["id"], note=note)
    con.execute(
        "UPDATE platform_commissions SET status = 'earned', earned_at = COALESCE(earned_at, datetime('now')) "
        "WHERE order_id = ? AND status = 'pending'",
        (order["id"],),
    )
    return True


def _pending_for_order(con, order) -> int:
    row = con.execute(
        "SELECT COALESCE(SUM(pending_delta_cents), 0) AS n FROM seller_earnings "
        "WHERE order_id = ? AND seller_id = ?",
        (order["id"], order["seller_id"]),
    ).fetchone()
    return max(0, int(row["n"]))


def _take_back_seller(con, order, cents: int, reference: str, note: str):
    cents = max(0, int(cents))
    if not cents:
        return
    pending = _pending_for_order(con, order)
    from_pending = min(pending, cents)
    from_available = cents - from_pending
    _append_earning(
        con, order["seller_id"], "refund", order_id=order["id"],
        pending_delta=-from_pending, available_delta=-from_available,
        reference=reference, note=note,
    )


def purchase(buyer: dict, data: dict) -> dict:
    product_id = clean(data.get("productId") or data.get("id"), 64)
    try:
        qty = max(1, min(int(data.get("qty") or 1), 20))
    except (TypeError, ValueError):
        qty = 1
    idempotency = clean(data.get("idempotencyKey"), 90)

    if idempotency:
        existing = fetch_one("SELECT * FROM orders WHERE market_ref = ?", (idempotency,))
        if existing:
            return order_json(existing, viewer="buyer")

    product = fetch_one("SELECT * FROM products WHERE id = ?", (product_id,))
    if not product:
        raise MarketError("Product not found.")
    if product.get("status") != "approved" or not product["active"]:
        raise MarketError("This product is not available right now.")
    if not product.get("seller_id"):
        raise MarketError("Product not found.")
    profile = seller_profile(product["seller_id"])
    if not profile or profile["status"] != "active":
        raise MarketError("This seller is not accepting orders right now.")
    if int(product["seller_id"]) == int(buyer["id"]):
        raise MarketError("You cannot buy your own listing.")
    if product["stock"] is not None and int(product["stock"]) <= 0:
        raise MarketError("This product is out of stock.")

    unit_price = int(product["price_cents"])
    total = unit_price * qty
    if int(buyer.get("balance_cents") or 0) < total:
        raise wallet.InsufficientFunds("Not enough balance. Top up your wallet first.")
    commission = calculate_commission(total, product.get("seller_id"), product["category"])
    commission_cents = commission["commissionCents"]
    seller_net = total - commission_cents
    order_id = "MK" + secrets.token_hex(4).upper()
    auto_instant = (product.get("delivery_type") == "instant") and bool(product.get("delivery_instructions"))
    market_status = "buyer_confirmation" if auto_instant else "awaiting_delivery"

    with money_db() as con:
        if idempotency:
            existing = con.execute("SELECT * FROM orders WHERE market_ref = ?", (idempotency,)).fetchone()
            if existing:
                return order_json(dict(existing), viewer="buyer")
        current = con.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not current or current["status"] != "approved" or not current["active"]:
            raise MarketError("This product is no longer available.")
        seller_row = con.execute(
            "SELECT status FROM seller_profiles WHERE user_id = ?", (current["seller_id"],)
        ).fetchone()
        if not seller_row or seller_row["status"] != "active":
            raise MarketError("This seller is not accepting orders right now.")
        if current["seller_id"] and int(current["seller_id"]) == int(buyer["id"]):
            raise MarketError("You cannot buy your own listing.")
        commission = calculate_commission(total, current["seller_id"], current["category"])
        commission_cents = commission["commissionCents"]
        seller_net = total - commission_cents
        if current["stock"] is not None:
            cur = con.execute(
                """UPDATE products SET stock = stock - ?,
                   status = CASE WHEN stock - ? <= 0 THEN 'out_of_stock' ELSE status END,
                   active = CASE WHEN stock - ? <= 0 THEN 0 ELSE active END
                   WHERE id = ? AND stock >= ?""",
                (qty, qty, qty, product_id, qty),
            )
            if cur.rowcount == 0:
                raise MarketError("Someone just bought the last unit. Please try another listing.")

        con.execute(
            """INSERT INTO orders
               (id, user_id, email, status, total_cents, currency, provider, paid_at,
                seller_id, market_status, subtotal_cents, commission_bps, commission_cents,
                seller_net_cents, market_ref, delivery_content, delivered_at)
               VALUES (?, ?, ?, 'paid', ?, 'USD', 'wallet', datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (order_id, buyer["id"], buyer["email"], total, current["seller_id"], market_status,
             total, commission["commissionBps"], commission_cents, seller_net,
             idempotency or None,
             current["delivery_instructions"] if auto_instant else None,
             _now_iso() if auto_instant else None),
        )
        con.execute(
            """INSERT INTO order_items
               (order_id, product_id, name, emoji, image, qty, unit_price_cents,
                seller_id, commission_bps, commission_cents, seller_net_cents, delivery_type)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (order_id, current["id"], current["name"], current["emoji"], current["image"], qty,
             unit_price, current["seller_id"], commission["commissionBps"], commission_cents,
             seller_net, current["delivery_type"]),
        )
        debit = wallet.record(
            con, buyer["id"], "purchase", "debit", total,
            reference=order_id, note=f"Marketplace purchase: {current['name'][:80]}",
        )
        if debit is None:
            raise MarketError("This purchase was already recorded.")
        con.execute(
            """INSERT INTO escrow_transactions
               (order_id, buyer_id, seller_id, amount_cents, status)
               VALUES (?, ?, ?, ?, 'held')""",
            (order_id, buyer["id"], current["seller_id"], total),
        )
        if current["seller_id"]:
            con.execute(
                """INSERT INTO platform_commissions
                   (order_id, seller_id, gross_cents, commission_bps, commission_cents, status)
                   VALUES (?, ?, ?, ?, ?, 'pending')""",
                (order_id, current["seller_id"], total, commission["commissionBps"], commission_cents),
            )
            _append_earning(
                con, current["seller_id"], "sale", order_id=order_id,
                pending_delta=seller_net, reference=order_id,
                note=f"Sale of {current['name'][:80]}",
            )
        _mtx(con, "purchase_hold", order_id=order_id, user_id=buyer["id"],
             seller_id=current["seller_id"], direction="hold", amount_cents=total,
             reference=order_id, note="Buyer funds held in escrow")
        _mtx(con, "commission", order_id=order_id, seller_id=current["seller_id"],
             direction="none", amount_cents=commission_cents, reference=order_id,
             note=f"{commission['commissionPercent']}% platform commission")
        _audit(con, buyer["id"], "buyer", "purchase", "order", order_id,
               f"{qty} × {current['name']} · {total} cents")

    order = fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    pay = order_json(order, viewer="buyer")
    notify.customer_notify(
        buyer["id"], "order", "Purchase successful",
        f"Order {order_id} is paid. The seller will deliver your {current['name'][:60]}.",
        order_id,
    )
    if current["seller_id"]:
        notify.customer_notify(
            current["seller_id"], "order", "New marketplace order",
            f"You sold “{current['name'][:60]}”. Deliver it from your seller dashboard.",
            order_id,
        )
    notify.emit(
        "market_order", "New marketplace order",
        [f"Buyer: {buyer['name'] or buyer['email']}",
         f"Product: {current['name']}",
         f"Total: {wallet.fmt(total)} · commission {wallet.fmt(commission_cents)}"],
        amount=wallet.fmt(total), customer=buyer["email"], status="paid",
        url=f"{_base_url()}/admin.html#market-orders", color=0x31E1C0,
    )
    return pay


def deliver_order(order_id: str, seller: dict, notes: str, content: str = "") -> dict:
    notes = clean(notes, 3000)
    content = clean(content, 6000)
    if not notes and not content:
        raise MarketError("Add delivery details or notes for the buyer.")
    with money_db() as con:
        order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if order["seller_id"] != seller["id"]:
            raise MarketError("This order belongs to another seller.")
        if order["market_status"] not in ("paid", "awaiting_delivery", "delivered"):
            raise MarketError(f"This order is {order['market_status']} and cannot be delivered again.")
        con.execute(
            """UPDATE orders SET market_status = 'buyer_confirmation', delivered_at = datetime('now'),
               delivery_notes = COALESCE(NULLIF(?, ''), delivery_notes),
               delivery_content = COALESCE(NULLIF(?, ''), delivery_content)
               WHERE id = ?""",
            (notes, content, order_id),
        )
        con.execute(
            "UPDATE escrow_transactions SET status = 'pending_release', updated_at = datetime('now') "
            "WHERE order_id = ? AND status = 'held'",
            (order_id,),
        )
        _audit(con, seller["id"], "seller", "order_delivered", "order", order_id, notes[:300])
        _mtx(con, "delivery", order_id=order_id, seller_id=seller["id"],
             reference=f"deliver-{order_id}", note="Seller marked delivered")
    notify.customer_notify(
        order["user_id"], "order", "Your order was delivered",
        f"Order {order_id} is ready. Review the delivery and confirm when you are satisfied.",
        order_id,
    )
    notify.emit(
        "market_order", "Marketplace order delivered",
        [f"Order: {order_id}", f"Seller ID: {seller['id']}"],
        status="delivered", url=f"{_base_url()}/admin.html#market-orders", color=0x45D0FF,
    )
    return order_json(fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,)), viewer="seller")


def confirm_order(order_id: str, buyer: dict) -> dict:
    cfg = commission_config()
    with money_db() as con:
        order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if order["user_id"] != buyer["id"]:
            raise MarketError("This order belongs to another customer.")
        if order["market_status"] not in ("delivered", "buyer_confirmation"):
            raise MarketError("This order is not awaiting confirmation.")
        dispute = con.execute("SELECT id FROM disputes WHERE order_id = ?", (order_id,)).fetchone()
        if dispute:
            raise MarketError("Confirming is paused while a dispute is open.")
        release_at = int(time.time()) + cfg["releaseDays"] * 86400
        con.execute(
            """UPDATE orders SET market_status = 'completed', buyer_confirmed_at = datetime('now'),
               completed_at = datetime('now'), release_at = ? WHERE id = ?""",
            (release_at, order_id),
        )
        con.execute(
            """UPDATE escrow_transactions SET status = 'pending_release', updated_at = datetime('now')
               WHERE order_id = ? AND status IN ('held', 'pending_release')""",
            (order_id,),
        )
        _audit(con, buyer["id"], "buyer", "order_confirmed", "order", order_id, "")
        _mtx(con, "buyer_confirmation", order_id=order_id, user_id=buyer["id"],
             reference=f"confirm-{order_id}", note="Buyer confirmed delivery")
        if cfg["releaseDays"] == 0:
            order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            _release_pending_for_order(con, dict(order), "Released immediately")

    order = fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    notify.customer_notify(
        order["seller_id"], "order", "Buyer confirmed delivery",
        f"Order {order_id} is completed. Earnings become available after the release period.",
        order_id,
    )
    notify.emit(
        "market_complete", "Marketplace order completed",
        [f"Order: {order_id}", f"Buyer: {buyer['name'] or buyer['email']}"],
        status="completed", url=f"{_base_url()}/admin.html#market-orders", color=0x2EE6A8,
    )
    settle_due_earnings()
    return order_json(fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,)), viewer="buyer")


def settle_due_earnings() -> int:
    now = int(time.time())
    rows = fetch_all(
        """SELECT * FROM orders WHERE market_status = 'completed'
           AND earnings_released_at IS NULL AND seller_id IS NOT NULL
           AND (release_at IS NULL OR release_at <= ?) ORDER BY completed_at LIMIT 100""",
        (now,),
    )
    settled = 0
    for row in rows:
        try:
            with money_db() as con:
                order = con.execute("SELECT * FROM orders WHERE id = ?", (row["id"],)).fetchone()
                if not order or order["earnings_released_at"]:
                    continue
                if int(order["release_at"] or 0) > int(time.time()):
                    continue
                if _release_pending_for_order(con, dict(order), "Release period elapsed"):
                    settled += 1
                    notify.customer_notify(
                        order["seller_id"], "earnings", "Earnings available",
                        f"{wallet.fmt(order['seller_net_cents'])} from order {order['id']} is now available.",
                        order["id"],
                    )
        except Exception as exc:  # noqa: BLE001
            print(f"[market] release failed for {row['id']}: {exc}")
    return settled


def seller_totals(seller_id: int) -> dict:
    settle_due_earnings()
    pending, available = fetch_one(
        """SELECT COALESCE(SUM(pending_delta_cents), 0) AS pending,
                  COALESCE(SUM(available_delta_cents), 0) AS available
           FROM seller_earnings WHERE seller_id = ?""",
        (seller_id,),
    ).values()
    commission = fetch_one(
        "SELECT COALESCE(SUM(commission_cents), 0) AS c, COUNT(*) AS n FROM platform_commissions "
        "WHERE seller_id = ? AND status IN ('pending', 'earned')",
        (seller_id,),
    )
    sales = fetch_one(
        """SELECT COUNT(*) AS n, COALESCE(SUM(total_cents), 0) AS gross FROM orders
           WHERE seller_id = ? AND market_status IS NOT NULL AND market_status != 'cancelled'""",
        (seller_id,),
    )
    withdrawn = fetch_one(
        "SELECT COALESCE(SUM(amount_cents), 0) AS c FROM withdrawals "
        "WHERE seller_id = ? AND source = 'seller' AND status = 'completed'",
        (seller_id,),
    )
    pending_orders = fetch_one(
        "SELECT COUNT(*) AS n FROM orders WHERE seller_id = ? AND market_status IN "
        "('paid', 'awaiting_delivery', 'delivered', 'buyer_confirmation', 'disputed')",
        (seller_id,),
    )
    return {
        "pendingCents": int(pending or 0),
        "availableCents": int(available or 0),
        "pending": money(pending),
        "available": money(available),
        "totalSalesCents": int(sales["gross"] or 0),
        "totalSales": money(sales["gross"]),
        "orderCount": int(sales["n"] or 0),
        "commissionCents": int(commission["c"] or 0),
        "commission": money(commission["c"]),
        "withdrawnCents": int(withdrawn["c"] or 0),
        "withdrawn": money(withdrawn["c"]),
        "pendingOrders": int(pending_orders["n"] or 0),
        "salesCount": int(commission["n"] or 0),
    }


# --------------------------------------------------------- seller withdrawals
def seller_withdrawal_json(row: dict) -> dict:
    return {
        "id": row["id"],
        "amount": money(row["amount_cents"]),
        "amountCents": row["amount_cents"],
        "method": row["method"],
        "methodLabel": row.get("method_label") or row["method"],
        "details": row["details"],
        "status": row["status"],
        "adminNote": row.get("admin_note"),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_seller_withdrawals(seller_id: int, limit: int = 50) -> list[dict]:
    rows = fetch_all(
        """SELECT w.*, (SELECT label FROM withdrawal_methods m WHERE m.id = w.method) AS method_label
           FROM withdrawals w WHERE w.seller_id = ? AND w.source = 'seller'
           ORDER BY w.created_at DESC LIMIT ?""",
        (seller_id, max(1, min(limit, 200))),
    )
    return [seller_withdrawal_json(row) for row in rows]


def request_seller_withdrawal(seller: dict, data: dict) -> dict:
    cfg = commission_config()
    try:
        cents = wallet.to_cents(data.get("amountCents") or data.get("amount"), field="Amount")
    except wallet.WalletError as exc:
        raise MarketError(str(exc)) from None
    if cents < cfg["payoutMinCents"]:
        raise MarketError(f"Minimum seller payout is {wallet.fmt(cfg['payoutMinCents'])}.")
    method_id = clean(data.get("method"), 40)
    method = fetch_one("SELECT * FROM withdrawal_methods WHERE id = ? AND enabled = 1", (method_id,))
    if not method:
        raise MarketError("Choose a withdrawal method.")
    details = clean(data.get("details"), 400)
    if len(details) < 4:
        raise MarketError(f"Add your {method['details_label'].lower()}.")
    settle_due_earnings()
    withdrawal_id = "SW" + secrets.token_hex(4).upper()
    with money_db() as con:
        pending, available = _earning_balances(con, seller["id"])
        if cents > available:
            raise MarketError(
                f"Only {wallet.fmt(available)} is available. Pending escrow cannot be withdrawn."
            )
        recent = con.execute(
            "SELECT amount_cents, method, status, created_at FROM withdrawals "
            "WHERE seller_id = ? AND source = 'seller' ORDER BY rowid DESC LIMIT 1",
            (seller["id"],),
        ).fetchone()
        if recent and recent["status"] in ("pending", "approved", "processing") \
                and int(recent["amount_cents"]) == cents and recent["method"] == method_id:
            raise MarketError("You just requested this exact payout. Wait a moment before retrying.")
        con.execute(
            """INSERT INTO withdrawals (id, user_id, seller_id, source, amount_cents, method, details)
               VALUES (?, ?, ?, 'seller', ?, ?, ?)""",
            (withdrawal_id, seller["id"], seller["id"], cents, method["id"], details),
        )
        _append_earning(
            con, seller["id"], "withdrawal_hold", available_delta=-cents,
            reference=withdrawal_id, note=f"Payout via {method['label']}",
        )
        _mtx(con, "seller_withdrawal_hold", user_id=seller["id"], seller_id=seller["id"],
             direction="debit", amount_cents=cents, reference=withdrawal_id,
             note="Seller payout requested")
        _audit(con, seller["id"], "seller", "seller_withdrawal_requested",
               "withdrawal", withdrawal_id, f"{cents} cents")
    notify.emit(
        "market_withdrawal", "Seller payout requested",
        [f"Seller: {seller['name'] or seller['email']}",
         f"Amount: {wallet.fmt(cents)}", f"Method: {method['label']}"],
        amount=wallet.fmt(cents), customer=seller["email"], status="pending",
        url=f"{_base_url()}/admin.html#withdrawals", color=0xFFB020,
    )
    return seller_withdrawal_json(fetch_one(
        """SELECT w.*, (SELECT label FROM withdrawal_methods m WHERE m.id = w.method) AS method_label
           FROM withdrawals w WHERE w.id = ?""", (withdrawal_id,)
    ))


# ------------------------------------------------------------------ disputes
def dispute_json(row: dict, *, evidence: bool = True) -> dict | None:
    if not row:
        return None
    data = {
        "id": row["id"],
        "orderId": row["order_id"],
        "buyerId": row["buyer_id"],
        "sellerId": row["seller_id"],
        "status": row["status"],
        "reason": row["reason"],
        "description": row["description"],
        "refundCents": row["refund_cents"],
        "refund": money(row["refund_cents"]),
        "resolutionNote": row["resolution_note"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "resolvedAt": row["resolved_at"],
    }
    if evidence:
        rows = fetch_all(
            """SELECT e.id AS evidence_id, e.role, e.note,
                      e.created_at AS evidence_created_at,
                      f.id AS file_id, f.original_name, f.mime, f.size_bytes,
                      f.purpose, f.is_public, f.created_at AS file_created_at,
                      e.file_id AS linked_file_id
               FROM dispute_evidence e
               LEFT JOIN market_files f ON f.id = e.file_id
               WHERE e.dispute_id = ? ORDER BY e.id""",
            (row["id"],),
        )
        items = []
        for item in rows:
            entry = {
                "id": item["evidence_id"],
                "role": item["role"],
                "note": item["note"],
                "createdAt": item["evidence_created_at"],
            }
            if item.get("file_id"):
                entry["file"] = {
                    "id": item["file_id"],
                    "name": item["original_name"],
                    "mime": item["mime"],
                    "size": item["size_bytes"],
                    "purpose": item["purpose"],
                    "isPublic": bool(item["is_public"]),
                    "createdAt": item["file_created_at"],
                    "url": f"/api/market/files/{item['file_id']}",
                }
            items.append(entry)
        data["evidence"] = items
    return data


def open_dispute(buyer: dict, order_id: str, data: dict) -> dict:
    reason = clean(data.get("reason"), 120)
    description = clean(data.get("description"), 4000)
    if not reason:
        raise MarketError("Choose a reason for the dispute.")
    if len(description) < 20:
        raise MarketError("Describe the problem in at least 20 characters.")
    file_ids = _owned_file_ids(buyer["id"], data.get("fileIds"), 6)
    dispute_id = "DP" + secrets.token_hex(4).upper()
    with money_db() as con:
        order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if order["user_id"] != buyer["id"]:
            raise MarketError("This order belongs to another customer.")
        if order["market_status"] not in ("awaiting_delivery", "delivered", "buyer_confirmation", "completed"):
            raise MarketError("This order cannot be disputed in its current state.")
        if order["earnings_released_at"]:
            raise MarketError("These funds were already released. Contact support for a manual refund.")
        if con.execute("SELECT id FROM disputes WHERE order_id = ?", (order_id,)).fetchone():
            raise MarketError("A dispute is already open for this order.")
        con.execute(
            """INSERT INTO disputes (id, order_id, buyer_id, seller_id, reason, description)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (dispute_id, order_id, buyer["id"], order["seller_id"], reason, description),
        )
        con.execute(
            "UPDATE orders SET market_status = 'disputed' WHERE id = ?", (order_id,)
        )
        con.execute(
            "UPDATE escrow_transactions SET status = 'held', updated_at = datetime('now') "
            "WHERE order_id = ? AND status IN ('held', 'pending_release')",
            (order_id,),
        )
        for file_row in file_ids:
            con.execute(
                "INSERT INTO dispute_evidence (dispute_id, uploader_id, role, file_id, note) "
                "VALUES (?, ?, 'buyer', ?, ?)",
                (dispute_id, buyer["id"], file_row["id"], clean(data.get("evidenceNote"), 400) or None),
            )
        _audit(con, buyer["id"], "buyer", "dispute_opened", "dispute", dispute_id, reason)
        _mtx(con, "dispute_open", order_id=order_id, user_id=buyer["id"],
             seller_id=order["seller_id"], reference=dispute_id, note=reason)
    notify.customer_notify(
        order["seller_id"], "dispute", "A buyer opened a dispute",
        f"Order {order_id}: {reason}. Respond with evidence from your dashboard.", dispute_id,
    )
    notify.emit(
        "market_dispute", "Marketplace dispute opened",
        [f"Order: {order_id}", f"Buyer: {buyer['name'] or buyer['email']}", f"Reason: {reason}"],
        customer=buyer["email"], status="open",
        url=f"{_base_url()}/admin.html#disputes", color=0xFF5C7A,
    )
    return dispute_json(fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,)))


def seller_respond_to_dispute(seller: dict, dispute_id: str, data: dict) -> dict:
    note = clean(data.get("note") or data.get("description"), 2000)
    if not note:
        raise MarketError("Write a response for the buyer and admin.")
    file_ids = _owned_file_ids(seller["id"], data.get("fileIds"), 6)
    with money_db() as con:
        dispute = con.execute("SELECT * FROM disputes WHERE id = ?", (dispute_id,)).fetchone()
        if not dispute:
            raise MarketError("Dispute not found.")
        if dispute["seller_id"] != seller["id"]:
            raise MarketError("This dispute belongs to another seller.")
        if dispute["status"].startswith("resolved") or dispute["status"] == "cancelled":
            raise MarketError("This dispute is already closed.")
        con.execute(
            "UPDATE disputes SET status = 'seller_response', updated_at = datetime('now') WHERE id = ?",
            (dispute_id,),
        )
        con.execute(
            "INSERT INTO dispute_evidence (dispute_id, uploader_id, role, note) VALUES (?, ?, 'seller', ?)",
            (dispute_id, seller["id"], note),
        )
        for file_row in file_ids:
            con.execute(
                "INSERT INTO dispute_evidence (dispute_id, uploader_id, role, file_id, note) "
                "VALUES (?, ?, 'seller', ?, ?)",
                (dispute_id, seller["id"], file_row["id"], note[:200]),
            )
        _audit(con, seller["id"], "seller", "dispute_response", "dispute", dispute_id, note[:300])
    notify.emit(
        "market_dispute", "Seller responded to a dispute",
        [f"Dispute: {dispute_id}", f"Seller: {seller['name'] or seller['email']}"],
        status="seller_response", url=f"{_base_url()}/admin.html#disputes", color=0x45D0FF,
    )
    return dispute_json(fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,)))


def resolve_dispute(dispute_id: str, admin: dict, action: str, note: str = "",
                    refund_cents: int = 0) -> dict:
    action = clean(action, 24).lower()
    if action not in {"release", "refund", "partial", "more_info", "cancel"}:
        raise MarketError("Unknown dispute resolution.")
    with money_db() as con:
        dispute = con.execute("SELECT * FROM disputes WHERE id = ?", (dispute_id,)).fetchone()
        if not dispute:
            raise MarketError("Dispute not found.")
        if dispute["status"].startswith("resolved"):
            raise MarketError("This dispute is already resolved.")
        order = con.execute("SELECT * FROM orders WHERE id = ?", (dispute["order_id"],)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if action == "more_info":
            con.execute(
                "UPDATE disputes SET status = 'more_info', resolution_note = ?, "
                "updated_at = datetime('now') WHERE id = ?",
                (note[:2000] or None, dispute_id),
            )
            _audit(con, admin["id"], "admin", "dispute_more_info", "dispute", dispute_id, note[:300])
        elif action == "cancel":
            con.execute(
                "UPDATE disputes SET status = 'cancelled', resolution_note = ?, resolved_by = ?, "
                "resolved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
                (note[:2000] or None, admin["id"], dispute_id),
            )
            con.execute(
                "UPDATE orders SET market_status = 'buyer_confirmation' WHERE id = ? AND market_status = 'disputed'",
                (order["id"],),
            )
            _audit(con, admin["id"], "admin", "dispute_cancelled", "dispute", dispute_id, note[:300])
        elif action == "release":
            _release_pending_for_order(
                con, dict(order), note or "Dispute resolved: released to seller", force=True
            )
            con.execute(
                """UPDATE orders SET market_status = 'completed',
                   completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?""",
                (order["id"],),
            )
            con.execute(
                "UPDATE platform_commissions SET status = 'earned', "
                "earned_at = COALESCE(earned_at, datetime('now')) WHERE order_id = ?",
                (order["id"],),
            )
            con.execute(
                "UPDATE disputes SET status = 'resolved_released', resolution_note = ?, "
                "resolved_by = ?, resolved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
                (note[:2000] or None, admin["id"], dispute_id),
            )
            _audit(con, admin["id"], "admin", "dispute_released", "dispute", dispute_id, note[:300])
            _mtx(con, "dispute_release", order_id=order["id"], seller_id=order["seller_id"],
                 direction="credit", amount_cents=order["seller_net_cents"],
                 reference=dispute_id, note=note[:300])
        else:
            total = int(order["total_cents"])
            amount = total if action == "refund" else max(0, min(int(refund_cents or 0), total))
            if amount <= 0:
                raise MarketError("Enter a refund amount greater than zero.")
            result = wallet.record(
                con, order["user_id"], "adjustment", "credit", amount,
                reference=f"MKREF-{order['id']}", note=f"Marketplace refund for order {order['id']}",
            )
            if result is None:
                raise MarketError("A refund for this order was already recorded.")
            commission = con.execute(
                "SELECT * FROM platform_commissions WHERE order_id = ?", (order["id"],)
            ).fetchone()
            commission_cents = int(commission["commission_cents"]) if commission else 0
            commission_share = (commission_cents * amount + total // 2) // total if total else 0
            seller_share = max(0, amount - commission_share)
            _take_back_seller(con, dict(order), seller_share, f"refund-{dispute_id}",
                              f"Refund on order {order['id']}")
            reference_id = f"refund-{dispute_id}"
            _mtx(con, "buyer_refund", order_id=order["id"], user_id=order["user_id"],
                 seller_id=order["seller_id"], direction="credit", amount_cents=amount,
                 reference=reference_id, note=note[:300])
            if amount >= total:
                con.execute(
                    "UPDATE orders SET market_status = 'refunded', refunded_cents = ?, "
                    "completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?",
                    (amount, order["id"]),
                )
                con.execute(
                    "UPDATE escrow_transactions SET status = 'refunded', refunded_cents = ?, "
                    "updated_at = datetime('now') WHERE order_id = ?",
                    (amount, order["id"]),
                )
                if commission:
                    con.execute(
                        "UPDATE platform_commissions SET status = 'refunded' WHERE order_id = ?",
                        (order["id"],),
                    )
                status = "resolved_refunded"
            else:
                remaining_commission = max(0, commission_cents - commission_share)
                if commission:
                    con.execute(
                        "UPDATE platform_commissions SET commission_cents = ?, status = 'earned', "
                        "earned_at = COALESCE(earned_at, datetime('now')) WHERE order_id = ?",
                        (remaining_commission, order["id"]),
                    )
                con.execute(
                    "UPDATE orders SET market_status = 'completed', refunded_cents = ?, "
                    "completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?",
                    (amount, order["id"]),
                )
                con.execute(
                    "UPDATE escrow_transactions SET status = 'partially_refunded', refunded_cents = ?, "
                    "updated_at = datetime('now') WHERE order_id = ?",
                    (amount, order["id"]),
                )
                _release_pending_for_order(con, dict(con.execute(
                    "SELECT * FROM orders WHERE id = ?", (order["id"],)).fetchone()),
                    "Remaining released after partial refund")
                status = "resolved_partial"
            con.execute(
                "UPDATE disputes SET status = ?, refund_cents = ?, resolution_note = ?, "
                "resolved_by = ?, resolved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
                (status, amount, note[:2000] or None, admin["id"], dispute_id),
            )
            _audit(con, admin["id"], "admin", f"dispute_{status}", "dispute", dispute_id,
                   f"refund={amount} note={note[:200]}")
            notify.customer_notify(
                order["user_id"], "refund", "Refund processed",
                f"{wallet.fmt(amount)} was returned to your wallet for order {order['id']}.",
                order["id"],
            )
            notify.customer_notify(
                order["seller_id"], "dispute", "Dispute resolved",
                f"Order {order['id']} was refunded {wallet.fmt(amount)} to the buyer.",
                dispute_id,
            )
            notify.emit(
                "market_refund", "Marketplace refund processed",
                [f"Order: {order['id']}", f"Amount: {wallet.fmt(amount)}",
                 f"Case: {dispute_id}"],
                amount=wallet.fmt(amount), status=status,
                url=f"{_base_url()}/admin.html#disputes", color=0xFF5C7A,
            )

    dispute = fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,))
    order = fetch_one("SELECT * FROM orders WHERE id = ?", (dispute["order_id"],))
    if action in ("release", "cancel"):
        notify.customer_notify(
            order["user_id"], "dispute", "Dispute resolved",
            note or "An admin reviewed your dispute and updated the order.",
            dispute_id,
        )
        notify.customer_notify(
            order["seller_id"], "dispute", "Dispute resolved",
            note or "An admin reviewed the dispute.", dispute_id,
        )
    if action == "more_info":
        notify.customer_notify(
            order["user_id"], "dispute", "More information needed",
            note or "An admin needs more information about your dispute.", dispute_id,
        )
        notify.customer_notify(
            order["seller_id"], "dispute", "More information needed",
            note or "An admin needs more information about this dispute.", dispute_id,
        )
    return dispute_json(dispute)


# ------------------------------------------------------------------- reviews
def review_json(row: dict) -> dict:
    buyer = fetch_one("SELECT id, name, email, avatar, avatar_file FROM users WHERE id = ?", (row["buyer_id"],))
    order = fetch_one("SELECT * FROM orders WHERE id = ?", (row["order_id"],))
    return {
        "id": row["id"],
        "orderId": row["order_id"],
        "sellerId": row["seller_id"],
        "buyerId": row["buyer_id"],
        "buyerName": (buyer["name"] or buyer["email"]) if buyer else "Verified buyer",
        "buyerAvatar": auth.social.avatar_url(buyer) if buyer else None,
        "rating": row["rating"],
        "body": row["body"],
        "status": row["status"],
        "createdAt": row["created_at"],
        "product": order["id"] if order else None,
        "orderDate": order["created_at"] if order else None,
    }


def create_review(buyer: dict, order_id: str, data: dict) -> dict:
    try:
        rating = int(data.get("rating") or 0)
    except (TypeError, ValueError):
        rating = 0
    if not 1 <= rating <= 5:
        raise MarketError("Choose a rating from 1 to 5 stars.")
    body = clean(data.get("body") or data.get("review"), 2000)
    with money_db() as con:
        order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if order["user_id"] != buyer["id"]:
            raise MarketError("You can only review your own orders.")
        if order["market_status"] != "completed":
            raise MarketError("Reviews unlock once the order is completed.")
        if con.execute("SELECT id FROM seller_reviews WHERE order_id = ?", (order_id,)).fetchone():
            raise MarketError("You already reviewed this order.")
        con.execute(
            """INSERT INTO seller_reviews (order_id, seller_id, buyer_id, rating, body)
               VALUES (?, ?, ?, ?, ?)""",
            (order_id, order["seller_id"], buyer["id"], rating, body or None),
        )
        _audit(con, buyer["id"], "buyer", "review_submitted", "order", order_id,
               f"{rating} stars")
    notify.customer_notify(
        order["seller_id"], "review", "New seller review",
        f"You received {rating} star{'s' if rating != 1 else ''} for order {order_id}.",
        order_id,
    )
    return review_json(fetch_one("SELECT * FROM seller_reviews WHERE order_id = ?", (order_id,)))


def seller_reviews(seller_id: int, include_hidden: bool = False, limit: int = 50) -> list[dict]:
    where = "" if include_hidden else " AND r.status = 'visible'"
    rows = fetch_all(
        f"""SELECT r.* FROM seller_reviews r WHERE r.seller_id = ?{where}
            ORDER BY r.created_at DESC LIMIT ?""",
        (seller_id, max(1, min(limit, 200))),
    )
    return [review_json(row) for row in rows]


def moderate_review(review_id: int, admin: dict, action: str) -> dict:
    action = clean(action, 16).lower()
    if action not in {"hide", "show", "delete"}:
        raise MarketError("Unknown review action.")
    row = fetch_one("SELECT * FROM seller_reviews WHERE id = ?", (review_id,))
    if not row:
        raise MarketError("Review not found.")
    if action == "delete":
        execute("DELETE FROM seller_reviews WHERE id = ?", (review_id,))
        audit(admin["id"], "admin", "review_deleted", "review", review_id, "")
        return {"deleted": True}
    status = "hidden" if action == "hide" else "visible"
    execute(
        "UPDATE seller_reviews SET status = ?, updated_at = datetime('now') WHERE id = ?",
        (status, review_id),
    )
    audit(admin["id"], "admin", f"review_{status}", "review", review_id, "")
    return review_json(fetch_one("SELECT * FROM seller_reviews WHERE id = ?", (review_id,)))


# ----------------------------------------------------------------- analytics
def seller_analytics(seller_id: int, days: int = 30) -> dict:
    settle_due_earnings()
    start = time.strftime("%Y-%m-%d", time.gmtime(time.time() - (days - 1) * 86400))
    rows = fetch_all(
        """SELECT substr(created_at, 1, 10) AS day,
                  COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS gross,
                  COALESCE(SUM(commission_cents), 0) AS commission,
                  COALESCE(SUM(seller_net_cents), 0) AS net
           FROM orders WHERE seller_id = ? AND market_status IS NOT NULL
             AND substr(created_at, 1, 10) >= ?
           GROUP BY day ORDER BY day""",
        (seller_id, start),
    )
    by_day = {row["day"]: row for row in rows}
    series = []
    for offset in range(days - 1, -1, -1):
        day = time.strftime("%Y-%m-%d", time.gmtime(time.time() - offset * 86400))
        row = by_day.get(day, {})
        series.append({
            "date": day,
            "label": time.strftime("%d %b", time.strptime(day, "%Y-%m-%d")),
            "orders": int(row.get("orders") or 0),
            "sales": money(row.get("gross") or 0),
            "commission": money(row.get("commission") or 0),
            "net": money(row.get("net") or 0),
        })
    top = fetch_all(
        """SELECT name, COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS gross
           FROM order_items WHERE seller_id = ?
           GROUP BY product_id ORDER BY gross DESC LIMIT 6""",
        (seller_id,),
    )
    statuses = fetch_all(
        "SELECT market_status AS status, COUNT(*) AS n FROM orders WHERE seller_id = ? "
        "AND market_status IS NOT NULL GROUP BY market_status",
        (seller_id,),
    )
    return {
        "series": series,
        "topProducts": [{
            "name": row["name"], "orders": row["orders"], "sales": money(row["gross"]),
        } for row in top],
        "statuses": {row["status"]: row["n"] for row in statuses},
        "totals": seller_totals(seller_id),
    }


def seller_overview(seller_id: int) -> dict:
    settle_due_earnings()
    product_counts = fetch_one(
        """SELECT COUNT(*) AS total,
                  SUM(CASE WHEN status = 'approved' AND active = 1 THEN 1 ELSE 0 END) AS active,
                  SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
                  SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected
           FROM products WHERE seller_id = ?""",
        (seller_id,),
    )
    orders = fetch_all(
        "SELECT * FROM orders WHERE seller_id = ? AND market_status IS NOT NULL "
        "ORDER BY created_at DESC LIMIT 6",
        (seller_id,),
    )
    totals = seller_totals(seller_id)
    return {
        "products": {
            "total": int(product_counts["total"] or 0),
            "active": int(product_counts["active"] or 0),
            "pending": int(product_counts["pending"] or 0),
            "rejected": int(product_counts["rejected"] or 0),
        },
        "totals": totals,
        "recentOrders": [order_json(row, viewer="seller") for row in orders],
        "profile": seller_json(seller_profile(seller_id)),
    }


# ------------------------------------------------------------- admin overview
def admin_overview() -> dict:
    settle_due_earnings()
    app_counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM seller_applications GROUP BY status"
    )}
    seller_counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM seller_profiles GROUP BY status"
    )}
    product_counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM products GROUP BY status"
    )}
    order_counts = {row["market_status"]: row["n"] for row in fetch_all(
        "SELECT market_status, COUNT(*) AS n FROM orders WHERE market_status IS NOT NULL "
        "GROUP BY market_status"
    )}
    money_row = fetch_one(
        """SELECT
             (SELECT COALESCE(SUM(commission_cents), 0) FROM platform_commissions
               WHERE status = 'earned') AS revenue,
             (SELECT COALESCE(SUM(commission_cents), 0) FROM platform_commissions
               WHERE status = 'pending') AS pending_commission,
             (SELECT COALESCE(SUM(total_cents), 0) FROM orders
               WHERE market_status IS NOT NULL AND market_status != 'refunded') AS gmv,
             (SELECT COALESCE(SUM(amount_cents), 0) FROM escrow_transactions
               WHERE status IN ('held', 'pending_release')) AS escrow,
             (SELECT COALESCE(SUM(amount_cents), 0) FROM withdrawals
               WHERE source = 'seller' AND status = 'completed') AS payouts,
             (SELECT COALESCE(SUM(refunded_cents), 0) FROM orders
               WHERE market_status IS NOT NULL) AS refunds,
             (SELECT COUNT(*) FROM withdrawals WHERE source = 'seller' AND status = 'pending') AS pending_payouts"""
    ).values()
    revenue, pending_commission, gmv, escrow, payouts, refunds, pending_payouts = money_row
    seller_available = fetch_one(
        "SELECT COALESCE(SUM(available_delta_cents), 0) AS n FROM seller_earnings"
    )["n"]
    seller_pending = fetch_one(
        "SELECT COALESCE(SUM(pending_delta_cents), 0) AS n FROM seller_earnings"
    )["n"]
    return {
        "applications": {status: int(app_counts.get(status, 0)) for status in APPLICATION_STATUSES},
        "sellers": {status: int(seller_counts.get(status, 0)) for status in ("active", "suspended", "revoked")},
        "products": {status: int(product_counts.get(status, 0)) for status in PRODUCT_STATUSES},
        "orders": {status: int(order_counts.get(status, 0)) for status in ORDER_STATUSES},
        "financial": {
            "revenueCents": int(revenue or 0), "revenue": money(revenue),
            "pendingCommissionCents": int(pending_commission or 0),
            "pendingCommission": money(pending_commission),
            "gmvCents": int(gmv or 0), "gmv": money(gmv),
            "escrowCents": int(escrow or 0), "escrow": money(escrow),
            "payoutsCents": int(payouts or 0), "payouts": money(payouts),
            "refundsCents": int(refunds or 0), "refunds": money(refunds),
            "sellerAvailableCents": int(seller_available or 0), "sellerAvailable": money(seller_available),
            "sellerPendingCents": int(seller_pending or 0), "sellerPending": money(seller_pending),
            "pendingPayouts": int(pending_payouts or 0),
        },
        "disputes": {
            "open": fetch_one("SELECT COUNT(*) AS n FROM disputes WHERE status NOT LIKE 'resolved%' "
                              "AND status != 'cancelled'")["n"],
            "total": fetch_one("SELECT COUNT(*) AS n FROM disputes")["n"],
        },
        "recentOrders": [
            order_json(row, viewer="admin", include_content=True)
            for row in fetch_all(
                "SELECT * FROM orders WHERE market_status IS NOT NULL "
                "ORDER BY created_at DESC LIMIT 8"
            )
        ],
        "recentApplications": [
            application_json(row, docs=False)
            for row in fetch_all(
                "SELECT * FROM seller_applications ORDER BY created_at DESC LIMIT 6"
            )
        ],
    }


# -------------------------------------------------------------- public routes
def _market_product_where() -> tuple[str, list]:
    return (
        "p.seller_id IS NOT NULL AND sp.status = 'active' "
        "AND p.status = 'approved' AND p.active = 1 AND (p.stock IS NULL OR p.stock > 0)",
        [],
    )


@bp.get("/api/market/config")
def market_config():
    cfg = commission_config()
    return jsonify(
        enabled=str(get_setting("marketplace_enabled") or "1") == "1",
        releaseDays=cfg["releaseDays"],
        payoutMinCents=cfg["payoutMinCents"],
        terms=get_setting("marketplace_terms") or "",
        deliveryTypes=[
            {"id": "manual", "label": "Manual delivery"},
            {"id": "instant", "label": "Instant / automatic"},
            {"id": "license", "label": "Software license"},
            {"id": "account", "label": "Game account"},
            {"id": "service", "label": "Digital service"},
            {"id": "subscription", "label": "Subscription"},
            {"id": "file", "label": "Digital file"},
        ],
    )


@bp.get("/api/market/home")
def market_home():
    where, params = _market_product_where()
    featured = fetch_all(
        f"""SELECT p.* FROM products p
            LEFT JOIN seller_profiles sp ON sp.user_id = p.seller_id
            WHERE {where} ORDER BY p.sort_order, p.created_at DESC LIMIT 8""",
        params,
    )
    cats = fetch_all(
        """SELECT c.name, c.sort_order, c.commission_bps,
                  (SELECT COUNT(*) FROM products p
                    JOIN seller_profiles sp ON sp.user_id = p.seller_id
                    WHERE p.category = c.name COLLATE NOCASE
                      AND p.status = 'approved' AND p.active = 1 AND sp.status = 'active') AS product_count
           FROM categories c ORDER BY c.sort_order, c.name"""
    )
    sellers = fetch_all(
        """SELECT sp.*, u.name, u.email,
                  (SELECT COUNT(*) FROM orders o WHERE o.seller_id = sp.user_id
                    AND o.market_status = 'completed') AS completed
           FROM seller_profiles sp JOIN users u ON u.id = sp.user_id
           WHERE sp.status = 'active'
           ORDER BY completed DESC, sp.approved_at DESC LIMIT 6"""
    )
    stats = fetch_one(
        """SELECT
             (SELECT COUNT(*) FROM seller_profiles WHERE status = 'active') AS sellers,
             (SELECT COUNT(*) FROM products WHERE status = 'approved' AND active = 1) AS products,
             (SELECT COUNT(*) FROM orders WHERE market_status = 'completed') AS orders"""
    )
    return jsonify(
        featured=[product_json(row, public=True) for row in featured],
        categories=[
            {"name": r["name"], "productCount": r["product_count"],
             "commissionBps": r["commission_bps"]}
            for r in cats
        ],
        sellers=[
            {**seller_json(row), "name": row["name"], "completed": int(row["completed"] or 0)}
            for row in sellers
        ],
        stats={"sellers": int(stats["sellers"] or 0), "products": int(stats["products"] or 0),
               "completedOrders": int(stats["orders"] or 0)},
    )


@bp.get("/api/market/products")
def market_products():
    where, params = _market_product_where()
    category = clean(request.args.get("category"), 60)
    query = clean(request.args.get("q"), 80)
    seller_id = _int(request.args.get("seller"), 0)
    sort = clean(request.args.get("sort"), 20) or "featured"
    try:
        page = max(1, int(request.args.get("page") or 1))
        limit = max(1, min(int(request.args.get("limit") or 24), 60))
    except (TypeError, ValueError):
        page, limit = 1, 24

    if category and category.lower() != "all":
        where += " AND p.category = ? COLLATE NOCASE"
        params.append(category)
    if query:
        where += " AND (p.name LIKE ? OR p.description LIKE ? OR p.category LIKE ?)"
        params += [f"%{query}%", f"%{query}%", f"%{query}%"]
    if seller_id:
        where += " AND p.seller_id = ?"
        params.append(seller_id)
    order = {
        "price-asc": "p.price_cents ASC",
        "price-desc": "p.price_cents DESC",
        "newest": "p.created_at DESC",
        "name": "p.name COLLATE NOCASE ASC",
        "rating": "rating_avg DESC, p.created_at DESC",
        "featured": "p.sort_order ASC, p.created_at DESC",
    }.get(sort, "p.sort_order ASC, p.created_at DESC")
    base = f"""FROM products p LEFT JOIN seller_profiles sp ON sp.user_id = p.seller_id
               WHERE {where}"""
    total = fetch_one(f"SELECT COUNT(*) AS n {base}", tuple(params))["n"]
    rows = fetch_all(
        f"""SELECT p.*,
                   (SELECT COALESCE(AVG(r.rating), 0) FROM seller_reviews r
                     WHERE r.seller_id = p.seller_id AND r.status = 'visible') AS rating_avg
            {base} ORDER BY {order} LIMIT ? OFFSET ?""",
        (*params, limit, (page - 1) * limit),
    )
    return jsonify(
        products=[product_json(row, public=True) for row in rows],
        total=int(total or 0),
        page=page,
        pages=max(1, (int(total or 0) + limit - 1) // limit),
    )


@bp.get("/api/market/products/<product_id>")
def market_product_detail(product_id):
    row = fetch_one("SELECT * FROM products WHERE id = ?", (product_id,))
    if not row or not row.get("seller_id"):
        return jsonify(error="Product not found."), 404
    user = auth.current_user()
    seller = seller_profile(row["seller_id"])
    public = bool(
        row.get("status") == "approved" and row["active"]
        and (row["stock"] is None or int(row["stock"]) > 0)
        and seller and seller["status"] == "active"
    )
    owner = bool(user and (user["role"] == "admin" or row.get("seller_id") == user["id"]))
    if not public and not owner:
        return jsonify(error="Product not found."), 404
    reviews = seller_reviews(row["seller_id"], limit=8) if row.get("seller_id") else []
    return jsonify(
        product=product_json(row, public=not owner),
        reviews=reviews,
        quote=calculate_commission(row["price_cents"], row.get("seller_id"), row["category"]),
    )


@bp.get("/api/market/sellers/<int:user_id>")
def market_seller_detail(user_id):
    profile = seller_profile(user_id)
    if not profile or profile["status"] != "active":
        return jsonify(error="Seller not found."), 404
    user = fetch_one("SELECT id, name, email, created_at FROM users WHERE id = ?", (user_id,))
    rows = fetch_all(
        """SELECT p.* FROM products p LEFT JOIN seller_profiles sp ON sp.user_id = p.seller_id
           WHERE p.seller_id = ? AND p.status = 'approved' AND p.active = 1
             AND (p.stock IS NULL OR p.stock > 0)
           ORDER BY p.sort_order, p.created_at DESC""",
        (user_id,),
    )
    return jsonify(
        seller={**seller_json(profile), "name": user["name"] if user else None,
                "joined": user["created_at"] if user else None},
        products=[product_json(row, public=True) for row in rows],
        reviews=seller_reviews(user_id, limit=30),
        totals=seller_rating(user_id),
    )


@bp.get("/api/market/files/<file_id>")
def market_file(file_id):
    row = fetch_one("SELECT * FROM market_files WHERE id = ?", (file_id,))
    if not row:
        return jsonify(error="File not found."), 404
    user = auth.current_user()
    allowed = bool(row["is_public"]) or bool(
        user and (user["role"] == "admin" or row["owner_id"] == user["id"])
    )
    if not allowed:
        # Sellers may read evidence attached to their own disputes.
        if user:
            evidence = fetch_one(
                """SELECT e.id FROM dispute_evidence e JOIN disputes d ON d.id = e.dispute_id
                   WHERE e.file_id = ? AND d.seller_id = ?""",
                (file_id, user["id"]),
            )
            allowed = bool(evidence)
    if not allowed:
        return jsonify(error="File not found."), 404
    path = FILES_DIR / row["stored_name"]
    if not path.exists():
        return jsonify(error="File not found."), 404
    mime = row["mime"] or "application/octet-stream"
    inline = mime.startswith("image/") or mime == "application/pdf"
    disposition = "inline" if inline else "attachment"
    filename = secure_filename(row["original_name"]) or "download"
    return Response(
        path.read_bytes(),
        mimetype=mime,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
            "Cache-Control": "public, max-age=300" if row["is_public"] else "private, max-age=60",
        },
    )


# --------------------------------------------------------------- buyer routes
@bp.get("/api/market/orders")
@fund_required
def my_market_orders():
    status = clean(request.args.get("status"), 24)
    where, params = ["user_id = ?", "market_status IS NOT NULL"], [g.buyer["id"]]
    if status and status != "all":
        where.append("market_status = ?")
        params.append(status)
    rows = fetch_all(
        f"SELECT * FROM orders WHERE {' AND '.join(where)} ORDER BY created_at DESC LIMIT 100",
        tuple(params),
    )
    return jsonify(orders=[order_json(row, viewer="buyer") for row in rows])


@bp.post("/api/market/orders")
@fund_required
def create_market_order():
    try:
        order = purchase(g.buyer, request.get_json(silent=True) or {})
    except wallet.InsufficientFunds as exc:
        return jsonify(error=str(exc)), 402
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(order=order), 201


@bp.get("/api/market/orders/<order_id>")
@fund_required
def get_market_order(order_id):
    row = fetch_one("SELECT * FROM orders WHERE id = ? AND market_status IS NOT NULL", (order_id,))
    if not row:
        return jsonify(error="Order not found."), 404
    if row["user_id"] != g.buyer["id"] and g.buyer["role"] != "admin":
        return jsonify(error="Order not found."), 404
    return jsonify(order=order_json(row, viewer="buyer", include_content=True))


@bp.post("/api/market/orders/<order_id>/confirm")
@fund_required
def confirm_market_order(order_id):
    try:
        order = confirm_order(order_id, g.buyer)
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(order=order)


@bp.post("/api/market/orders/<order_id>/dispute")
@fund_required
def dispute_market_order(order_id):
    try:
        dispute = open_dispute(g.buyer, order_id, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(dispute=dispute), 201


@bp.post("/api/market/orders/<order_id>/review")
@fund_required
def review_market_order(order_id):
    try:
        review = create_review(g.buyer, order_id, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(review=review), 201


@bp.post("/api/market/disputes/<dispute_id>/evidence")
@fund_required
def add_dispute_evidence(dispute_id):
    data = request.get_json(silent=True) or {}
    note = clean(data.get("note"), 1000)
    files = _owned_file_ids(g.buyer["id"], data.get("fileIds"), 6)
    if not note and not files:
        return jsonify(error="Add a note or a file first."), 400
    dispute = fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,))
    if not dispute or dispute["buyer_id"] != g.buyer["id"]:
        return jsonify(error="Dispute not found."), 404
    if dispute["status"].startswith("resolved"):
        return jsonify(error="This dispute is already resolved."), 400
    with get_db() as con:
        if note:
            con.execute(
                "INSERT INTO dispute_evidence (dispute_id, uploader_id, role, note) VALUES (?, ?, 'buyer', ?)",
                (dispute_id, g.buyer["id"], note),
            )
        for file_row in files:
            con.execute(
                "INSERT INTO dispute_evidence (dispute_id, uploader_id, role, file_id, note) "
                "VALUES (?, ?, 'buyer', ?, ?)",
                (dispute_id, g.buyer["id"], file_row["id"], note[:200] or None),
            )
        _audit(con, g.buyer["id"], "buyer", "dispute_evidence_added", "dispute", dispute_id, note[:200])
    return jsonify(dispute=dispute_json(fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,))))


# ---------------------------------------------------------- application routes
@bp.get("/api/seller-application")
def get_my_application():
    user = auth.current_user()
    if not user:
        return jsonify(error="Please sign in to continue."), 401
    application = latest_application(user["id"])
    profile = seller_profile(user["id"])
    return jsonify(
        application=application_json(application) if application else None,
        seller=seller_json(profile) if profile else None,
        canApply=bool(not profile or profile["status"] == "revoked") and (
            not application or application["status"] == "rejected"),
        docs=[] if not application else _application_docs(application["id"]),
    )


@bp.post("/api/seller-application")
def submit_my_application():
    user = auth.current_user()
    if not user:
        return jsonify(error="Please sign in to continue."), 401
    if user["status"] != "active":
        return jsonify(error="This account is suspended."), 403
    try:
        application = start_application(user, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(application=application), 201


# ------------------------------------------------------------- upload endpoint
@bp.post("/api/market/uploads")
def market_upload():
    user = auth.current_user()
    if not user:
        return jsonify(error="Please sign in to continue."), 401
    purpose = clean(request.form.get("purpose"), 40) or "application_document"
    if purpose == "product_image" and not active_seller(user["id"]) and user["role"] != "admin":
        return jsonify(error="Only approved sellers can upload product images."), 403
    try:
        file_row = save_upload(request.files.get("file"), user["id"], purpose)
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(file=file_row), 201


# -------------------------------------------------------------- seller routes
def _seller_products(seller_id: int) -> list[dict]:
    rows = fetch_all("SELECT * FROM products WHERE seller_id = ? ORDER BY created_at DESC", (seller_id,))
    return [product_json(row, public=False) for row in rows]


@bp.get("/api/seller/overview")
@seller_required
def seller_overview_route():
    return jsonify(overview=seller_overview(g.seller_user["id"]))


@bp.get("/api/seller/products")
@seller_required
def seller_products_route():
    return jsonify(products=_seller_products(g.seller_user["id"]))


@bp.post("/api/seller/products")
@seller_required
def seller_create_product_route():
    try:
        product = create_product(g.seller_user, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(product=product), 201


@bp.get("/api/seller/products/<product_id>")
@seller_required
def seller_get_product_route(product_id):
    row = fetch_one("SELECT * FROM products WHERE id = ? AND seller_id = ?",
                    (product_id, g.seller_user["id"]))
    if not row:
        return jsonify(error="Product not found."), 404
    return jsonify(product=product_json(row, public=False))


@bp.patch("/api/seller/products/<product_id>")
@seller_required
def seller_update_product_route(product_id):
    try:
        product = update_product(g.seller_user, product_id, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(product=product)


@bp.post("/api/seller/products/<product_id>/submit")
@seller_required
def seller_submit_product(product_id):
    row = fetch_one("SELECT * FROM products WHERE id = ? AND seller_id = ?",
                    (product_id, g.seller_user["id"]))
    if not row:
        return jsonify(error="Product not found."), 404
    if row["status"] == "approved":
        return jsonify(error="This listing is already approved."), 400
    if row["status"] == "suspended":
        return jsonify(error="Suspended listings need admin review first."), 400
    with get_db() as con:
        con.execute(
            "UPDATE products SET status = 'pending', submitted_at = datetime('now'), "
            "rejection_reason = NULL WHERE id = ?",
            (product_id,),
        )
        _audit(con, g.seller_user["id"], "seller", "product_submitted", "product", product_id, "")
    notify.emit(
        "market_product", "Product submitted for approval",
        [f"Seller: {g.seller_user['name'] or g.seller_user['email']}",
         f"Product: {row['name']}", f"Price: {wallet.fmt(row['price_cents'])}"],
        status="pending", url=f"{_base_url()}/admin.html#listings", color=0x45D0FF,
    )
    return jsonify(product=product_json(fetch_one("SELECT * FROM products WHERE id = ?", (product_id,)),
                                        public=False))


@bp.delete("/api/seller/products/<product_id>")
@seller_required
def seller_delete_product(product_id):
    row = fetch_one("SELECT * FROM products WHERE id = ? AND seller_id = ?",
                    (product_id, g.seller_user["id"]))
    if not row:
        return jsonify(error="Product not found."), 404
    sold = fetch_one("SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?", (product_id,))["n"]
    with get_db() as con:
        con.execute("UPDATE products SET active = 0, status = 'draft' WHERE id = ?", (product_id,))
        _audit(con, g.seller_user["id"], "seller", "product_archived", "product", product_id,
               f"sold={sold}")
    return jsonify(ok=True, archived=bool(sold))


@bp.get("/api/seller/orders")
@seller_required
def seller_orders_route():
    status = clean(request.args.get("status"), 24)
    where, params = ["seller_id = ?", "market_status IS NOT NULL"], [g.seller_user["id"]]
    if status and status != "all":
        where.append("market_status = ?")
        params.append(status)
    rows = fetch_all(
        f"SELECT * FROM orders WHERE {' AND '.join(where)} ORDER BY created_at DESC LIMIT 200",
        tuple(params),
    )
    return jsonify(orders=[order_json(row, viewer="seller") for row in rows])


@bp.get("/api/seller/orders/<order_id>")
@seller_required
def seller_order_detail(order_id):
    row = fetch_one("SELECT * FROM orders WHERE id = ? AND seller_id = ?",
                    (order_id, g.seller_user["id"]))
    if not row:
        return jsonify(error="Order not found."), 404
    return jsonify(order=order_json(row, viewer="seller", include_content=True))


@bp.post("/api/seller/orders/<order_id>/deliver")
@seller_required
def seller_deliver_route(order_id):
    data = request.get_json(silent=True) or {}
    try:
        order = deliver_order(order_id, g.seller_user, data.get("notes") or "", data.get("content") or "")
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(order=order)


@bp.get("/api/seller/earnings")
@seller_required
def seller_earnings_route():
    settle_due_earnings()
    rows = fetch_all(
        "SELECT * FROM seller_earnings WHERE seller_id = ? ORDER BY id DESC LIMIT 80",
        (g.seller_user["id"],),
    )
    labels = {
        "sale": "Sale held in escrow", "release": "Escrow released",
        "refund": "Refund adjustment", "withdrawal_hold": "Payout requested",
        "withdrawal_refund": "Payout returned", "withdrawal_paid": "Payout completed",
        "adjustment": "Adjustment",
    }
    return jsonify(
        totals=seller_totals(g.seller_user["id"]),
        ledger=[{
            "id": row["id"], "kind": row["kind"], "label": labels.get(row["kind"], row["kind"]),
            "orderId": row["order_id"],
            "pendingDelta": money(row["pending_delta_cents"]),
            "availableDelta": money(row["available_delta_cents"]),
            "pendingAfter": money(row["pending_after_cents"]),
            "availableAfter": money(row["available_after_cents"]),
            "note": row["note"], "createdAt": row["created_at"],
        } for row in rows],
        withdrawals=list_seller_withdrawals(g.seller_user["id"]),
        methods=wallet.withdrawal_methods(public=True),
        settings={"payoutMinCents": commission_config()["payoutMinCents"]},
    )


@bp.get("/api/seller/withdrawals")
@seller_required
def seller_withdrawals_route():
    return jsonify(withdrawals=list_seller_withdrawals(g.seller_user["id"]))


@bp.post("/api/seller/withdrawals")
@seller_required
def seller_request_withdrawal_route():
    try:
        withdrawal = request_seller_withdrawal(g.seller_user, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(withdrawal=withdrawal), 201


@bp.get("/api/seller/analytics")
@seller_required
def seller_analytics_route():
    try:
        days = max(7, min(int(request.args.get("days") or 30), 90))
    except (TypeError, ValueError):
        days = 30
    return jsonify(analytics=seller_analytics(g.seller_user["id"], days))


@bp.get("/api/seller/commission")
@seller_required
def seller_commission_preview():
    try:
        cents = int(round(float(request.args.get("price") or 0) * 100))
    except (TypeError, ValueError):
        cents = 0
    category = clean(request.args.get("category"), 60) or None
    return jsonify(quote=calculate_commission(max(1, cents), g.seller_profile["user_id"], category),
                   config=commission_config())


@bp.get("/api/seller/profile")
@seller_required
def seller_profile_route():
    user = g.seller_user
    return jsonify(
        profile=seller_json(g.seller_profile),
        payout={
            "method": g.seller_profile.get("payout_method"),
            "details": g.seller_profile.get("payout_details"),
        },
        user={"name": user["name"], "email": user["email"], "joined": user["created_at"]},
        totals=seller_totals(user["id"]),
    )


@bp.patch("/api/seller/profile")
@seller_required
def seller_update_profile():
    data = request.get_json(silent=True) or {}
    display = clean(data.get("displayName"), 60)
    bio = clean(data.get("bio"), 1000)
    method_id = clean(data.get("payoutMethod"), 40)
    details = clean(data.get("payoutDetails"), 400)
    if method_id:
        method = fetch_one("SELECT * FROM withdrawal_methods WHERE id = ? AND enabled = 1", (method_id,))
        if not method:
            raise MarketError("Choose a valid payout method.")
    with get_db() as con:
        con.execute(
            "UPDATE seller_profiles SET display_name = COALESCE(NULLIF(?, ''), display_name), "
            "bio = ?, payout_method = ?, payout_details = ?, updated_at = datetime('now') "
            "WHERE user_id = ?",
            (display, bio, method_id or None, details or None, g.seller_user["id"]),
        )
        _audit(con, g.seller_user["id"], "seller", "seller_profile_updated", "seller_profile",
               g.seller_user["id"], display)
    return jsonify(profile=seller_json(seller_profile(g.seller_user["id"])))


@bp.get("/api/seller/disputes")
@seller_required
def seller_disputes_route():
    rows = fetch_all(
        "SELECT * FROM disputes WHERE seller_id = ? ORDER BY created_at DESC LIMIT 100",
        (g.seller_user["id"],),
    )
    out = []
    for row in rows:
        item = dispute_json(row)
        order = fetch_one("SELECT * FROM orders WHERE id = ?", (row["order_id"],))
        item["order"] = order_json(order, viewer="seller") if order else None
        out.append(item)
    return jsonify(disputes=out)


@bp.get("/api/seller/disputes/<dispute_id>")
@seller_required
def seller_dispute_detail(dispute_id):
    row = fetch_one("SELECT * FROM disputes WHERE id = ? AND seller_id = ?",
                    (dispute_id, g.seller_user["id"]))
    if not row:
        return jsonify(error="Dispute not found."), 404
    order = fetch_one("SELECT * FROM orders WHERE id = ?", (row["order_id"],))
    return jsonify(dispute=dispute_json(row),
                   order=order_json(order, viewer="seller") if order else None)


@bp.post("/api/seller/disputes/<dispute_id>/respond")
@seller_required
def seller_dispute_respond(dispute_id):
    try:
        dispute = seller_respond_to_dispute(g.seller_user, dispute_id, request.get_json(silent=True) or {})
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(dispute=dispute)


# --------------------------------------------------------------- admin routes
@bp.get("/api/admin/market/overview")
@auth.admin_required
def admin_market_overview():
    return jsonify(overview=admin_overview())


@bp.get("/api/admin/market/applications")
@auth.admin_required
def admin_market_applications():
    status = clean(request.args.get("status"), 24)
    query = clean(request.args.get("q"), 80)
    where, params = ["1 = 1"], []
    if status in APPLICATION_STATUSES:
        where.append("a.status = ?")
        params.append(status)
    if query:
        like = f"%{query}%"
        where.append("(u.email LIKE ? OR u.name LIKE ? OR a.id LIKE ? OR a.sell_intent LIKE ?)")
        params += [like, like, like, like]
    rows = fetch_all(
        f"""SELECT a.*, u.name AS user_name, u.email AS user_email
            FROM seller_applications a JOIN users u ON u.id = a.user_id
            WHERE {' AND '.join(where)} ORDER BY a.created_at DESC LIMIT 300""",
        tuple(params),
    )
    counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM seller_applications GROUP BY status"
    )}
    return jsonify(
        applications=[application_json(row, docs=False) for row in rows],
        counts={s: int(counts.get(s, 0)) for s in APPLICATION_STATUSES},
    )


@bp.get("/api/admin/market/applications/<application_id>")
@auth.admin_required
def admin_market_application_detail(application_id):
    row = fetch_one("SELECT * FROM seller_applications WHERE id = ?", (application_id,))
    if not row:
        return jsonify(error="Application not found."), 404
    timeline = fetch_all(
        "SELECT action, actor_role, detail, created_at FROM marketplace_audit "
        "WHERE entity_type = 'seller_application' AND entity_id = ? ORDER BY id DESC LIMIT 40",
        (application_id,),
    )
    return jsonify(application=application_json(row), timeline=timeline)


@bp.post("/api/admin/market/applications/<application_id>/decide")
@auth.admin_required
def admin_market_application_decide(application_id):
    data = request.get_json(silent=True) or {}
    try:
        application = decide_application(
            application_id, data.get("action"), auth.current_user(),
            clean(data.get("note"), 2000),
            clean(data.get("privateNote"), 4000) if data.get("privateNote") is not None else None,
        )
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(application=application)


@bp.patch("/api/admin/market/applications/<application_id>/notes")
@auth.admin_required
def admin_market_application_notes(application_id):
    note = clean((request.get_json(silent=True) or {}).get("privateNote"), 4000)
    try:
        application = decide_application(application_id, "note", auth.current_user(),
                                         "", note)
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(application=application)


@bp.get("/api/admin/market/sellers")
@auth.admin_required
def admin_market_sellers():
    status = clean(request.args.get("status"), 20)
    query = clean(request.args.get("q"), 80)
    where, params = ["1 = 1"], []
    if status in ("active", "suspended", "revoked"):
        where.append("sp.status = ?")
        params.append(status)
    if query:
        like = f"%{query}%"
        where.append("(u.email LIKE ? OR u.name LIKE ? OR sp.display_name LIKE ?)")
        params += [like, like, like]
    rows = fetch_all(
        f"""SELECT sp.*, u.name, u.email, u.created_at AS user_created_at,
                   (SELECT COUNT(*) FROM products p WHERE p.seller_id = sp.user_id) AS products,
                   (SELECT COUNT(*) FROM orders o WHERE o.seller_id = sp.user_id
                     AND o.market_status = 'completed') AS completed,
                   (SELECT COALESCE(SUM(available_delta_cents), 0) FROM seller_earnings e
                     WHERE e.seller_id = sp.user_id) AS available,
                   (SELECT COALESCE(SUM(pending_delta_cents), 0) FROM seller_earnings e
                     WHERE e.seller_id = sp.user_id) AS pending
            FROM seller_profiles sp JOIN users u ON u.id = sp.user_id
            WHERE {' AND '.join(where)} ORDER BY sp.created_at DESC LIMIT 300""",
        tuple(params),
    )
    counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM seller_profiles GROUP BY status"
    )}
    return jsonify(
        sellers=[{
            **seller_json(row), "name": row["name"], "email": row["email"],
            "products": int(row["products"] or 0), "completed": int(row["completed"] or 0),
            "availableCents": int(row["available"] or 0), "available": money(row["available"]),
            "pendingCents": int(row["pending"] or 0), "pending": money(row["pending"]),
        } for row in rows],
        counts={s: int(counts.get(s, 0)) for s in ("active", "suspended", "revoked")},
    )


@bp.get("/api/admin/market/sellers/<int:user_id>")
@auth.admin_required
def admin_market_seller_detail(user_id):
    profile = seller_profile(user_id)
    if not profile:
        return jsonify(error="Seller not found."), 404
    application = latest_application(user_id)
    products = fetch_all("SELECT * FROM products WHERE seller_id = ? ORDER BY created_at DESC", (user_id,))
    orders = fetch_all(
        "SELECT * FROM orders WHERE seller_id = ? AND market_status IS NOT NULL "
        "ORDER BY created_at DESC LIMIT 50", (user_id,)
    )
    withdrawals = list_seller_withdrawals(user_id)
    return jsonify(
        seller={**seller_json(profile),
                "name": fetch_one("SELECT name FROM users WHERE id = ?", (user_id,))["name"],
                "email": fetch_one("SELECT email FROM users WHERE id = ?", (user_id,))["email"]},
        application=application_json(application) if application else None,
        products=[product_json(row, public=False) for row in products],
        orders=[order_json(row, viewer="admin") for row in orders],
        withdrawals=withdrawals,
        totals=seller_totals(user_id),
    )


@bp.patch("/api/admin/market/sellers/<int:user_id>")
@auth.admin_required
def admin_market_update_seller(user_id):
    profile = seller_profile(user_id)
    if not profile:
        return jsonify(error="Seller not found."), 404
    data = request.get_json(silent=True) or {}
    action = clean(data.get("action"), 24).lower()
    reason = clean(data.get("reason"), 800)
    with money_db() as con:
        if action in ("suspend", "reactivate", "revoke"):
            status = {"suspend": "suspended", "reactivate": "active", "revoke": "revoked"}[action]
            con.execute(
                "UPDATE seller_profiles SET status = ?, suspended_reason = ?, "
                "updated_at = datetime('now') WHERE user_id = ?",
                (status, reason or None, user_id),
            )
            if action in ("suspend", "revoke"):
                con.execute(
                    "UPDATE products SET status = 'suspended', active = 0 "
                    "WHERE seller_id = ? AND status IN ('approved', 'pending')",
                    (user_id,),
                )
            if action == "reactivate":
                # Suspended listings go back through review so a restored
                # seller cannot silently republish stale content.
                con.execute(
                    "UPDATE products SET status = 'pending', active = 0 "
                    "WHERE seller_id = ? AND status = 'suspended'",
                    (user_id,),
                )
            _audit(con, auth.current_user()["id"], "admin", f"seller_{status}",
                   "seller_profile", user_id, reason[:400])
        if "commissionPercent" in data or "commissionBps" in data:
            if data.get("commissionPercent") in (None, "") and data.get("commissionBps") in (None, ""):
                bps = None
            else:
                bps = _int(data.get("commissionBps"), -1)
                if bps < 0:
                    try:
                        bps = int(round(float(data.get("commissionPercent")) * 100))
                    except (TypeError, ValueError):
                        return jsonify(error="Commission must be a number."), 400
            if bps is not None and not 0 <= bps <= 9500:
                return jsonify(error="Commission must be between 0 and 95%."), 400
            con.execute(
                "UPDATE seller_profiles SET commission_bps = ?, updated_at = datetime('now') "
                "WHERE user_id = ?", (bps, user_id)
            )
            _audit(con, auth.current_user()["id"], "admin", "seller_commission_changed",
                   "seller_profile", user_id, f"bps={bps}")
        if "displayName" in data or "bio" in data:
            con.execute(
                "UPDATE seller_profiles SET display_name = COALESCE(NULLIF(?, ''), display_name), "
                "bio = COALESCE(?, bio), updated_at = datetime('now') WHERE user_id = ?",
                (clean(data.get("displayName"), 60), clean(data.get("bio"), 1000), user_id),
            )
    if action in ("suspend", "reactivate", "revoke"):
        notify.customer_notify(
            user_id, "seller", f"Seller account {action}d",
            reason or "Your seller account status changed. Contact support for details.", None,
        )
        notify.emit(
            "market_seller", f"Seller account {action}d",
            [f"Seller ID: {user_id}", *( [f"Reason: {reason}"] if reason else [])],
            status=action, url=f"{_base_url()}/admin.html#sellers", color=0xFFB020,
        )
    return jsonify(seller=seller_json(seller_profile(user_id)))


@bp.get("/api/admin/market/products")
@auth.admin_required
def admin_market_products():
    status = clean(request.args.get("status"), 24)
    query = clean(request.args.get("q"), 80)
    where, params = ["1 = 1"], []
    if status in PRODUCT_STATUSES:
        where.append("p.status = ?")
        params.append(status)
    if query:
        like = f"%{query}%"
        where.append("(p.name LIKE ? OR p.id LIKE ? OR u.email LIKE ? OR u.name LIKE ?)")
        params += [like, like, like, like]
    rows = fetch_all(
        f"""SELECT p.*, u.name AS seller_name, u.email AS seller_email
            FROM products p LEFT JOIN users u ON u.id = p.seller_id
            WHERE {' AND '.join(where)}
            ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 400""",
        tuple(params),
    )
    counts = {row["status"]: row["n"] for row in fetch_all(
        "SELECT status, COUNT(*) AS n FROM products GROUP BY status"
    )}
    out = []
    for row in rows:
        item = product_json(row, public=False)
        item["sellerName"] = row.get("seller_name")
        item["sellerEmail"] = row.get("seller_email")
        out.append(item)
    return jsonify(products=out, counts={s: int(counts.get(s, 0)) for s in PRODUCT_STATUSES})


@bp.patch("/api/admin/market/products/<product_id>")
@auth.admin_required
def admin_market_update_product(product_id):
    data = request.get_json(silent=True) or {}
    action = clean(data.get("action"), 24).lower()
    try:
        if action:
            product = moderate_product(product_id, auth.current_user(), action,
                                       clean(data.get("note"), 2000))
        else:
            product = update_product(auth.current_user(), product_id, data, admin=True)
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(product=product)


def _admin_refund(order_id: str, admin: dict, note: str, amount_cents: int | None = None) -> dict:
    with money_db() as con:
        order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            raise MarketError("Order not found.")
        if not order or not order["market_status"] or order["market_status"] == "refunded":
            raise MarketError("This order is already refunded.")
        if order["market_status"] == "disputed":
            raise MarketError("Resolve the open dispute before refunding this order.")
        total = int(order["total_cents"])
        amount = total if not amount_cents else max(1, min(int(amount_cents), total))
        result = wallet.record(
            con, order["user_id"], "adjustment", "credit", amount,
            reference=f"MKREF-{order['id']}", note=f"Admin refund for order {order['id']}",
        )
        if result is None:
            raise MarketError("A refund for this order was already recorded.")
        commission = con.execute(
            "SELECT * FROM platform_commissions WHERE order_id = ?", (order["id"],)
        ).fetchone()
        commission_cents = int(commission["commission_cents"]) if commission else 0
        commission_share = (commission_cents * amount + total // 2) // total if total else 0
        seller_share = max(0, amount - commission_share)
        _take_back_seller(con, dict(order), seller_share, f"admin-refund-{order['id']}",
                          note or "Admin refund")
        if amount >= total:
            con.execute(
                "UPDATE orders SET market_status = 'refunded', refunded_cents = ? WHERE id = ?",
                (amount, order["id"]),
            )
            con.execute(
                "UPDATE escrow_transactions SET status = 'refunded', refunded_cents = ?, "
                "updated_at = datetime('now') WHERE order_id = ?", (amount, order["id"])
            )
            if commission:
                con.execute(
                    "UPDATE platform_commissions SET status = 'refunded' WHERE order_id = ?",
                    (order["id"],),
                )
        else:
            if commission:
                con.execute(
                    "UPDATE platform_commissions SET commission_cents = ?, status = 'earned' "
                    "WHERE order_id = ?", (max(0, commission_cents - commission_share), order["id"])
                )
            con.execute(
                "UPDATE orders SET market_status = 'completed', refunded_cents = ?, "
                "completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?",
                (amount, order["id"]),
            )
            con.execute(
                "UPDATE escrow_transactions SET status = 'partially_refunded', refunded_cents = ?, "
                "updated_at = datetime('now') WHERE order_id = ?", (amount, order["id"])
            )
            con.execute(
                "UPDATE orders SET refunded_cents = ? WHERE id = ?", (amount, order["id"])
            )
            _release_pending_for_order(
                con,
                dict(con.execute("SELECT * FROM orders WHERE id = ?", (order["id"],)).fetchone()),
                "Remaining released after partial admin refund",
            )
        _mtx(con, "admin_refund", order_id=order["id"], user_id=order["user_id"],
             seller_id=order["seller_id"], direction="credit", amount_cents=amount,
             reference=f"admin-refund-{order['id']}", note=note[:300])
        _audit(con, admin["id"], "admin", "order_refunded", "order", order["id"],
               f"amount={amount} note={note[:200]}")
    notify.customer_notify(
        order["user_id"], "refund", "Refund processed",
        f"{wallet.fmt(amount)} was returned to your wallet for order {order['id']}.", order["id"],
    )
    notify.emit(
        "market_refund", "Marketplace refund processed",
        [f"Order: {order['id']}", f"Amount: {wallet.fmt(amount)}"],
        amount=wallet.fmt(amount), status="refunded",
        url=f"{_base_url()}/admin.html#market-orders", color=0xFF5C7A,
    )
    return order_json(fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,)), viewer="admin")


@bp.get("/api/admin/market/orders")
@auth.admin_required
def admin_market_orders():
    status = clean(request.args.get("status"), 24)
    query = clean(request.args.get("q"), 80)
    where, params = ["o.market_status IS NOT NULL"], []
    if status in ORDER_STATUSES:
        where.append("o.market_status = ?")
        params.append(status)
    if query:
        like = f"%{query}%"
        where.append("(o.id LIKE ? OR o.email LIKE ? OR u.name LIKE ?)")
        params += [like, like, like]
    rows = fetch_all(
        f"""SELECT o.* FROM orders o LEFT JOIN users u ON u.id = o.user_id
            WHERE {' AND '.join(where)} ORDER BY o.created_at DESC LIMIT 300""",
        tuple(params),
    )
    counts = {row["market_status"]: row["n"] for row in fetch_all(
        "SELECT market_status, COUNT(*) AS n FROM orders WHERE market_status IS NOT NULL "
        "GROUP BY market_status"
    )}
    return jsonify(
        orders=[order_json(row, viewer="admin", include_content=True) for row in rows],
        counts={s: int(counts.get(s, 0)) for s in ORDER_STATUSES},
    )


@bp.get("/api/admin/market/orders/<order_id>")
@auth.admin_required
def admin_market_order_detail(order_id):
    row = fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,))
    if not row or not row["market_status"]:
        return jsonify(error="Order not found."), 404
    events = fetch_all(
        "SELECT action, actor_role, detail, created_at FROM marketplace_audit "
        "WHERE entity_type = 'order' AND entity_id = ? ORDER BY id DESC LIMIT 50", (order_id,)
    )
    return jsonify(order=order_json(row, viewer="admin", include_content=True),
                   dispute=dispute_json(_dispute_row(order_id)), events=events)


@bp.post("/api/admin/market/orders/<order_id>/release")
@auth.admin_required
def admin_market_release(order_id):
    note = clean((request.get_json(silent=True) or {}).get("note"), 1000)
    try:
        with money_db() as con:
            order = con.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            if not order or not order["market_status"]:
                raise MarketError("Order not found.")
            if order["market_status"] == "disputed":
                raise MarketError("Resolve the open dispute before releasing these funds.")
            if order["market_status"] == "refunded":
                raise MarketError("This order was refunded.")
            _release_pending_for_order(con, dict(order), note or "Released by admin")
            con.execute(
                "UPDATE orders SET market_status = 'completed', completed_at = "
                "COALESCE(completed_at, datetime('now')) WHERE id = ?", (order_id,)
            )
            _audit(con, auth.current_user()["id"], "admin", "order_released", "order", order_id,
                   note[:300])
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    notify.customer_notify(
        order["seller_id"], "earnings", "Escrow released",
        f"{wallet.fmt(order['seller_net_cents'])} from order {order_id} is now available.",
        order_id,
    )
    return jsonify(order=order_json(fetch_one("SELECT * FROM orders WHERE id = ?", (order_id,)),
                                    viewer="admin"))


@bp.post("/api/admin/market/orders/<order_id>/refund")
@auth.admin_required
def admin_market_refund(order_id):
    data = request.get_json(silent=True) or {}
    try:
        amount = None
        if data.get("amount") not in (None, ""):
            amount = int(round(float(data.get("amount")) * 100))
        order = _admin_refund(order_id, auth.current_user(), clean(data.get("note"), 1000), amount)
    except (TypeError, ValueError):
        return jsonify(error="Refund amount must be a number."), 400
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(order=order)


@bp.get("/api/admin/market/disputes")
@auth.admin_required
def admin_market_disputes():
    status = clean(request.args.get("status"), 24)
    where, params = ["1 = 1"], []
    if status in DISPUTE_STATUSES:
        where.append("d.status = ?")
        params.append(status)
    rows = fetch_all(
        f"""SELECT d.* FROM disputes d WHERE {' AND '.join(where)}
            ORDER BY CASE d.status WHEN 'open' THEN 0 WHEN 'seller_response' THEN 1 ELSE 2 END,
                     d.created_at DESC LIMIT 200""",
        tuple(params),
    )
    out = []
    for row in rows:
        item = dispute_json(row)
        order = fetch_one("SELECT * FROM orders WHERE id = ?", (row["order_id"],))
        item["order"] = order_json(order, viewer="admin") if order else None
        out.append(item)
    return jsonify(disputes=out)


@bp.get("/api/admin/market/disputes/<dispute_id>")
@auth.admin_required
def admin_market_dispute_detail(dispute_id):
    row = fetch_one("SELECT * FROM disputes WHERE id = ?", (dispute_id,))
    if not row:
        return jsonify(error="Dispute not found."), 404
    order = fetch_one("SELECT * FROM orders WHERE id = ?", (row["order_id"],))
    return jsonify(dispute=dispute_json(row),
                   order=order_json(order, viewer="admin", include_content=True) if order else None,
                   events=fetch_all(
                       "SELECT action, actor_role, detail, created_at FROM marketplace_audit "
                       "WHERE entity_type = 'dispute' AND entity_id = ? ORDER BY id DESC",
                       (dispute_id,)))


@bp.post("/api/admin/market/disputes/<dispute_id>/resolve")
@auth.admin_required
def admin_market_resolve_dispute(dispute_id):
    data = request.get_json(silent=True) or {}
    try:
        amount = int(round(float(data.get("refundAmount") or 0) * 100))
    except (TypeError, ValueError):
        amount = 0
    try:
        dispute = resolve_dispute(
            dispute_id, auth.current_user(), data.get("action"),
            clean(data.get("note"), 2000), amount,
        )
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(dispute=dispute)


@bp.get("/api/admin/market/settings")
@auth.admin_required
def admin_market_settings_get():
    cfg = commission_config()
    rows = fetch_all("SELECT name, commission_bps FROM categories ORDER BY sort_order, name")
    sellers = fetch_all(
        """SELECT sp.user_id, sp.display_name, sp.commission_bps, u.email, u.name
           FROM seller_profiles sp JOIN users u ON u.id = sp.user_id
           WHERE sp.status = 'active' ORDER BY sp.display_name, u.email"""
    )
    return jsonify(
        settings={
            **cfg,
            "enabled": str(get_setting("marketplace_enabled") or "1") == "1",
            "uploadMaxKb": _setting_int("marketplace_upload_max_kb", 5120),
            "allowedExt": get_setting("marketplace_allowed_ext") or "",
            "terms": get_setting("marketplace_terms") or "",
        },
        categories=[{"name": r["name"], "commissionBps": r["commission_bps"]} for r in rows],
        sellers=[{"userId": r["user_id"], "name": r["display_name"] or r["name"] or r["email"],
                  "email": r["email"], "commissionBps": r["commission_bps"]} for r in sellers],
        events={event: str(get_setting(f"notify_{event}") or "1") == "1"
                for event in notify.EVENTS if event.startswith("market_")},
    )


@bp.post("/api/admin/market/settings")
@auth.admin_required
def admin_market_settings_save():
    data = request.get_json(silent=True) or {}
    admin = auth.current_user()

    def percent_to_bps(value):
        if value in (None, ""):
            return None
        try:
            return max(0, min(int(round(float(value) * 100)), 9500))
        except (TypeError, ValueError):
            raise MarketError("Commission percentages must be numbers.") from None

    try:
        if "globalPercent" in data:
            bps = percent_to_bps(data.get("globalPercent"))
            set_setting("marketplace_commission_bps", str(bps or 0))
        if "promoPercent" in data:
            bps = percent_to_bps(data.get("promoPercent"))
            set_setting("marketplace_promo_bps", str(bps or 0))
        if "promoUntil" in data:
            until = clean(data.get("promoUntil"), 40)
            if until and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", until):
                raise MarketError("Promotion end date must look like 2026-01-31.")
            set_setting("marketplace_promo_until", until)
        if "minCommission" in data:
            cents = 0 if data.get("minCommission") in (None, "") else wallet.to_cents(
                data.get("minCommission"), field="Minimum commission")
            set_setting("marketplace_min_commission_cents", str(cents))
        if "maxCommission" in data:
            cents = 0 if data.get("maxCommission") in (None, "") else wallet.to_cents(
                data.get("maxCommission"), field="Maximum commission")
            set_setting("marketplace_max_commission_cents", str(cents))
        if "releaseDays" in data:
            days = max(0, min(int(data.get("releaseDays") or 0), 90))
            set_setting("marketplace_release_days", str(days))
        if "payoutMin" in data:
            cents = wallet.to_cents(data.get("payoutMin"), field="Minimum payout")
            set_setting("marketplace_payout_min_cents", str(cents))
        if "autoApproveProducts" in data:
            set_setting("marketplace_auto_approve_products", "1" if data["autoApproveProducts"] else "0")
        if "enabled" in data:
            set_setting("marketplace_enabled", "1" if data["enabled"] else "0")
        if "uploadMaxKb" in data:
            kb = max(64, min(int(data.get("uploadMaxKb") or 5120), 20480))
            set_setting("marketplace_upload_max_kb", str(kb))
        if "allowedExt" in data:
            parts = [p.strip().lstrip(".").lower() for p in re.split(r"[,\s]+", str(data.get("allowedExt") or "")) if p.strip()]
            safe = [p for p in parts if re.fullmatch(r"[a-z0-9]{1,8}", p) and p not in DANGEROUS_EXT]
            set_setting("marketplace_allowed_ext", ",".join(dict.fromkeys(safe)))
        if "terms" in data:
            set_setting("marketplace_terms", clean(data.get("terms"), 2000))
        for event in notify.EVENTS:
            if event.startswith("market_") and event in data:
                set_setting(f"notify_{event}", "1" if data[event] else "0")
        audit(admin["id"], "admin", "market_settings_saved", "settings", "marketplace", "")
    except wallet.WalletError as exc:
        return jsonify(error=str(exc)), 400
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return admin_market_settings_get()


@bp.patch("/api/admin/market/categories/<path:name>")
@auth.admin_required
def admin_market_category_rate(name):
    row = fetch_one("SELECT * FROM categories WHERE name = ? COLLATE NOCASE", (name,))
    if not row:
        return jsonify(error="Category not found."), 404
    data = request.get_json(silent=True) or {}
    try:
        if data.get("commissionPercent") in (None, ""):
            bps = None
        else:
            bps = max(0, min(int(round(float(data.get("commissionPercent")) * 100)), 9500))
    except (TypeError, ValueError):
        return jsonify(error="Commission must be a number."), 400
    execute("UPDATE categories SET commission_bps = ? WHERE name = ?", (bps, row["name"]))
    audit(auth.current_user()["id"], "admin", "category_commission_changed", "category",
          row["name"], f"bps={bps}")
    return jsonify(category={"name": row["name"], "commissionBps": bps})


@bp.get("/api/admin/market/transactions")
@auth.admin_required
def admin_market_transactions():
    kind = clean(request.args.get("kind"), 40)
    query = clean(request.args.get("q"), 80)
    where, params = ["1 = 1"], []
    if kind:
        where.append("kind = ?")
        params.append(kind)
    if query:
        like = f"%{query}%"
        where.append("(order_id LIKE ? OR reference LIKE ? OR note LIKE ?)")
        params += [like, like, like]
    txs = fetch_all(
        f"SELECT * FROM marketplace_transactions WHERE {' AND '.join(where)} "
        "ORDER BY id DESC LIMIT 300", tuple(params)
    )
    return jsonify(transactions=[{
        "id": row["id"], "orderId": row["order_id"], "kind": row["kind"],
        "direction": row["direction"], "amount": money(row["amount_cents"]),
        "amountCents": row["amount_cents"], "status": row["status"],
        "reference": row["reference"], "note": row["note"], "createdAt": row["created_at"],
    } for row in txs])


@bp.get("/api/admin/market/reviews")
@auth.admin_required
def admin_market_reviews():
    status = clean(request.args.get("status"), 16)
    where, params = ["1 = 1"], []
    if status in ("visible", "hidden"):
        where.append("status = ?")
        params.append(status)
    rows = fetch_all(
        f"SELECT * FROM seller_reviews WHERE {' AND '.join(where)} ORDER BY created_at DESC LIMIT 300",
        tuple(params),
    )
    return jsonify(reviews=[review_json(row) for row in rows])


@bp.patch("/api/admin/market/reviews/<int:review_id>")
@auth.admin_required
def admin_market_moderate_review(review_id):
    try:
        result = moderate_review(review_id, auth.current_user(),
                                 (request.get_json(silent=True) or {}).get("action"))
    except MarketError as exc:
        return jsonify(error=str(exc)), 400
    return jsonify(review=result)


# --------------------------------------------------------------------- pages
def _serve(name: str):
    return send_from_directory(str(Path(__file__).resolve().parent / "public"), name)


@bp.get("/marketplace.html")
def marketplace_page():
    return _serve("marketplace.html")


@bp.get("/product.html")
def product_page():
    return _serve("product.html")


@bp.get("/seller-store.html")
def seller_store_page():
    return _serve("seller-store.html")


@bp.get("/seller-apply.html")
def seller_apply_page():
    user = auth.current_user()
    if not user:
        return redirect("/login.html?next=/seller-apply.html")
    if active_seller(user["id"]):
        return redirect("/seller.html")
    return _serve("seller-apply.html")


@bp.get("/seller.html")
@seller_required
def seller_page():
    return _serve("seller.html")


@bp.get("/purchases.html")
def purchases_page():
    user = auth.current_user()
    if not user:
        return redirect("/login.html?next=/purchases.html")
    return _serve("purchases.html")
