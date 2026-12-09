"""Blueprint for the bot-hosting panel at /host/."""

import io
import json
import os
import re
import secrets
import shutil
import time
import zipfile
from functools import wraps
from pathlib import Path

from flask import (
    Blueprint,
    abort,
    flash,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)

import auth as shop_auth
from auth import current_user
from db import fetch_one as shop_fetch_one

import notify

from . import db as hdb
from .scan import scan_tree, summary as scan_summary

bp = Blueprint(
    "hosting",
    __name__,
    url_prefix="/host",
    template_folder="templates",
    static_folder="static",
    static_url_path="/assets",
)

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
MAX_ARCHIVE_FILES = 200
MAX_ARCHIVE_BYTES = 40 * 1024 * 1024
MAX_ENV = 30_000
MAX_REQUIREMENTS = 200_000
BOT_TYPES = {"telegram", "discord", "other"}
PY_ENTRIES = ["main.py", "bot.py", "app.py", "run.py", "start.py", "__main__.py"]
JS_ENTRIES = ["index.js", "bot.js", "main.js", "app.js", "server.js"]

LOGIN_WINDOW = 300
LOGIN_MAX = 8
_login_hits: dict[str, list[float]] = {}


# ----------------------------------------------------------------- helpers
def csrf_token() -> str:
    token = session.get("host_csrf")
    if not token:
        token = secrets.token_urlsafe(24)
        session["host_csrf"] = token
    return token


def check_csrf() -> None:
    sent = request.form.get("csrf") or request.headers.get("X-Host-CSRF") or ""
    if not sent or not secrets.compare_digest(sent, str(session.get("host_csrf") or "")):
        abort(400, "Invalid CSRF token.")


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not current_user():
            return redirect(url_for("hosting.login", next=request.path))
        return view(*args, **kwargs)

    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user:
            return redirect(url_for("hosting.login", next=request.path))
        if user.get("role") != "admin":
            abort(403)
        return view(*args, **kwargs)

    return wrapped


def safe_name(name: str) -> str:
    base = Path(str(name or "").replace("\\", "/")).name
    base = re.sub(r'[<>:"|?*\x00-\x1f]', "_", base).strip()
    return base[:160] or f"file_{int(time.time())}"


def human(size: int | None) -> str:
    return hdb.human_size(size or 0)


def safe_join(base: Path, rel: str) -> Path | None:
    base = base.resolve()
    target = (base / rel).resolve()
    if target != base and base not in target.parents:
        return None
    return target


def extract_zip(source: Path, dest: Path) -> None:
    try:
        with zipfile.ZipFile(source) as archive:
            entries = [info for info in archive.infolist() if not info.is_dir()]
            if not entries:
                raise ValueError("The zip archive is empty.")
            if len(entries) > MAX_ARCHIVE_FILES:
                raise ValueError(f"Too many files in the archive (max {MAX_ARCHIVE_FILES}).")
            names = [info.filename.replace("\\", "/") for info in entries]
            tops = {name.split("/")[0] for name in names}
            strip = tops.pop() + "/" if len(tops) == 1 and all("/" in name for name in names) else ""
            total = 0
            for info in entries:
                total += info.file_size
                if total > MAX_ARCHIVE_BYTES:
                    raise ValueError("Archive expands to more than 40 MB.")
                rel = info.filename.replace("\\", "/")
                if strip and rel.startswith(strip):
                    rel = rel[len(strip):]
                rel = rel.lstrip("/")
                if not rel or rel.startswith("__MACOSX/") or rel.endswith("/.DS_Store"):
                    continue
                target = safe_join(dest, rel)
                if not target:
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(info) as src, open(target, "wb") as out:
                    shutil.copyfileobj(src, out)
    except zipfile.BadZipFile as exc:
        raise ValueError("That file is not a valid zip archive.") from exc


def collect_files(root: Path) -> list[dict]:
    out: list[dict] = []
    if not root.exists():
        return out
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in {"__pycache__", ".git", "node_modules", "venv"}]
        for name in filenames:
            path = Path(dirpath) / name
            try:
                size = path.stat().st_size
            except OSError:
                continue
            out.append({"path": path.relative_to(root).as_posix(), "size": size})
    return sorted(out, key=lambda item: item["path"].lower())


def detect_runtime(files: list[dict]) -> str:
    return "node" if any(f["path"] == "package.json" for f in files) else "python"


def detect_entry(files: list[dict], runtime: str) -> str | None:
    paths = [f["path"] for f in files]
    candidates = JS_ENTRIES if runtime == "node" else PY_ENTRIES
    for name in candidates:
        if name in paths:
            return name
    pattern = re.compile(r"^[^/]+/(index|bot|main|app|server)\.js$" if runtime == "node" else r"^[^/]+/(main|bot|app|run)\.py$")
    for path in paths:
        if pattern.match(path):
            return path
    return None


def parse_env_keys(text: str) -> list[str]:
    keys = []
    for line in str(text or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key = line.split("=", 1)[0].strip()
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", key):
            keys.append(key)
    return keys


def get_bot(bot_id: str):
    return hdb.fetch_one("SELECT * FROM bots WHERE id = ?", (bot_id,))


def can_view(bot: dict) -> bool:
    user = current_user()
    if not user:
        return False
    return bot["user_id"] == user["id"] or user.get("role") == "admin"


def load_scan(bot: dict) -> dict:
    try:
        return json.loads(bot.get("scan_json") or "{}")
    except ValueError:
        return {}


def dashboard_counts() -> dict:
    total = hdb.fetch_one("SELECT COUNT(*) AS n FROM bots")
    pending = hdb.fetch_one("SELECT COUNT(*) AS n FROM bots WHERE status = 'pending'")
    approved = hdb.fetch_one("SELECT COUNT(*) AS n FROM bots WHERE status = 'approved'")
    return {
        "total": int(total["n"] if total else 0),
        "pending": int(pending["n"] if pending else 0),
        "approved": int(approved["n"] if approved else 0),
    }


@bp.app_context_processor
def inject_globals():
    return {"csrf_token": csrf_token, "host_user": current_user(), "host_counts": dashboard_counts()}


# ------------------------------------------------------------------- public
@bp.get("/")
def index():
    counts = dashboard_counts()
    featured = hdb.fetch_all(
        "SELECT id, name, type, description, created_at FROM bots "
        "WHERE status = 'approved' ORDER BY datetime(created_at) DESC LIMIT 6"
    )
    return render_template("index.html", counts=counts, featured=featured)


@bp.route("/login", methods=["GET", "POST"])
def login():
    if current_user():
        return redirect(url_for("hosting.dashboard"))
    error = ""
    email = ""
    if request.method == "POST":
        check_csrf()
        email = (request.form.get("email") or "").strip()
        password = request.form.get("password") or ""
        ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
        now = time.time()
        hits = [t for t in _login_hits.get(ip, []) if now - t < LOGIN_WINDOW]
        if len(hits) >= LOGIN_MAX:
            error = "Too many attempts. Wait a few minutes and try again."
        else:
            user = shop_fetch_one("SELECT * FROM users WHERE email = ? COLLATE NOCASE", (email,))
            if user and user.get("status") == "active" and shop_auth.verify_password(password, user.get("password_hash")):
                shop_auth.login_user(user["id"], "password")
                target = request.args.get("next") or url_for("hosting.dashboard")
                if not target.startswith("/") or target.startswith("//"):
                    target = url_for("hosting.dashboard")
                return redirect(target)
            hits.append(now)
            _login_hits[ip] = hits
            error = "Email or password is incorrect."
    return render_template("login.html", error=error, email=email)


@bp.post("/logout")
def logout():
    check_csrf()
    shop_auth.logout_user()
    return redirect(url_for("hosting.index"))


@bp.get("/rules")
def rules():
    return render_template("rules.html")


# ------------------------------------------------------------------ submit
@bp.route("/submit", methods=["GET", "POST"])
@login_required
def submit():
    user = current_user()
    form = {"name": "", "type": "telegram", "description": "", "contact": "", "requirementsText": "", "envText": ""}
    if request.method == "POST":
        check_csrf()
        form.update({
            "name": (request.form.get("name") or "").strip(),
            "type": (request.form.get("type") or "telegram").strip().lower(),
            "description": (request.form.get("description") or "").strip(),
            "contact": (request.form.get("contact") or "").strip(),
            "requirementsText": request.form.get("requirementsText") or "",
            "envText": request.form.get("envText") or "",
        })
        uploads = [f for f in request.files.getlist("files") if f and f.filename]
        error = None
        if len(form["name"]) < 2 or len(form["name"]) > 60:
            error = "Bot name must be 2–60 characters."
        elif form["type"] not in BOT_TYPES:
            error = "Pick telegram, discord or other."
        elif len(form["description"]) > 2000 or len(form["contact"]) > 200:
            error = "Description or contact is too long."
        elif len(form["requirementsText"]) > MAX_REQUIREMENTS or len(form["envText"]) > MAX_ENV:
            error = "requirements.txt or environment text is too large."
        elif not uploads:
            error = "Upload your bot files (a zip is easiest)."

        live = hdb.fetch_one(
            "SELECT COUNT(*) AS n FROM bots WHERE user_id = ? AND status IN ('pending', 'approved')",
            (user["id"],),
        )
        if not error and live and int(live["n"]) >= 5:
            error = "You already have 5 pending or approved bots. Delete one first."
        recent = hdb.fetch_one(
            "SELECT COUNT(*) AS n FROM bots WHERE user_id = ? AND datetime(created_at) > datetime('now', '-30 minutes')",
            (user["id"],),
        )
        if not error and recent and int(recent["n"]) >= 5:
            error = "Too many submissions in the last 30 minutes."

        if not error:
            bot_id = hdb.new_id()
            dest = hdb.files_dir(bot_id)
            dest.mkdir(parents=True, exist_ok=True)
            total = 0
            try:
                for upload in uploads:
                    raw = upload.read()
                    total += len(raw)
                    if total > MAX_UPLOAD_BYTES:
                        raise ValueError("Upload is larger than 15 MB.")
                    name = safe_name(upload.filename)
                    if name.lower().endswith(".zip"):
                        tmp = dest / f"__upload_{secrets.token_hex(4)}.zip"
                        tmp.write_bytes(raw)
                        extract_zip(tmp, dest)
                        tmp.unlink(missing_ok=True)
                    else:
                        (dest / name).write_bytes(raw)
                files = collect_files(dest)
                if not files:
                    raise ValueError("No files were found in the upload.")

                runtime = detect_runtime(files)
                entry = detect_entry(files, runtime)
                if not entry:
                    raise ValueError("Could not find an entry file. Put main.py / bot.py (or index.js) at the top of the zip.")

                req_path = dest / "requirements.txt"
                if form["requirementsText"].strip():
                    req_path.write_text(form["requirementsText"].replace("\r\n", "\n"), encoding="utf-8")
                requirements = req_path.read_text(encoding="utf-8", errors="replace")[:MAX_REQUIREMENTS] if req_path.exists() else ""

                env_path = dest / ".env"
                env_text = form["envText"]
                if not env_text.strip() and env_path.exists():
                    env_text = env_path.read_text(encoding="utf-8", errors="replace")[:MAX_ENV]
                if not env_text.strip():
                    env_text = f"# Secrets for {form['name']} — one KEY=VALUE per line.\n# BOT_TOKEN=your-token-here\n"

                scan = scan_tree(dest, requirements)
                if scan["blocked"]:
                    raise ValueError(
                        "Submission blocked by the safety scan: "
                        + scan_summary(scan)
                        + ". Credential checkers, carding tools, miners, spam and scanners cannot be hosted here."
                    )

                size = sum(f["size"] for f in files)
                with hdb.get_db() as con:
                    con.execute(
                        "INSERT INTO bots (id, user_id, owner_name, name, type, description, contact, runtime, entry, "
                        "status, requirements, env_text, scan_json, size_bytes, runtime_message) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, 'Waiting for admin review')",
                        (
                            bot_id, user["id"], user.get("name") or user.get("email") or "",
                            form["name"], form["type"], form["description"], form["contact"], runtime, entry,
                            requirements, env_text, json.dumps(scan), size,
                        ),
                    )
                    con.executemany(
                        "INSERT INTO files (bot_id, path, size) VALUES (?, ?, ?)",
                        [(bot_id, item["path"], item["size"]) for item in files],
                    )
                hdb.add_event(bot_id, "submission", f"{form['name']} submitted ({len(files)} files)", user.get("email") or "")
                try:
                    notify.emit(
                        "host_submit",
                        "New bot submission",
                        [
                            f"Bot: {form['name']}",
                            f"Type: {form['type']}",
                            f"From: {user.get('email') or user.get('name') or 'unknown'}",
                        ],
                        customer=user.get("email") or user.get("name") or "",
                        status="pending",
                        url=url_for("hosting.admin_bot", bot_id=bot_id, _external=True),
                        color=0x5AA9FF,
                    )
                except Exception:  # noqa: BLE001
                    pass
                return redirect(url_for("hosting.bot_detail", bot_id=bot_id, submitted=1))
            except ValueError as exc:
                shutil.rmtree(hdb.bot_dir(bot_id), ignore_errors=True)
                error = str(exc)
            except Exception:  # noqa: BLE001
                shutil.rmtree(hdb.bot_dir(bot_id), ignore_errors=True)
                error = "Upload failed. Try a smaller zip or individual files."

        if error:
            flash(error, "bad")

    return render_template("submit.html", form=form, error=None)


# --------------------------------------------------------------- dashboard
@bp.get("/dashboard")
@login_required
def dashboard():
    user = current_user()
    if user.get("role") == "admin":
        bots = hdb.fetch_all("SELECT * FROM bots ORDER BY datetime(created_at) DESC LIMIT 200")
    else:
        bots = hdb.fetch_all(
            "SELECT * FROM bots WHERE user_id = ? ORDER BY datetime(created_at) DESC", (user["id"],)
        )
    for bot in bots:
        bot["scan"] = load_scan(bot)
        bot["size_human"] = human(bot["size_bytes"])
        bot["age"] = hdb.time_ago(bot["created_at"])
    return render_template("dashboard.html", bots=bots, counts=dashboard_counts())


@bp.get("/bot/<bot_id>")
@login_required
def bot_detail(bot_id):
    bot = get_bot(bot_id)
    if not bot:
        abort(404)
    if not can_view(bot):
        abort(403)
    files = hdb.fetch_all("SELECT path, size FROM files WHERE bot_id = ? ORDER BY path", (bot_id,))
    for item in files:
        item["size_human"] = human(item["size"])
    scan = load_scan(bot)
    events = hdb.fetch_all("SELECT * FROM events WHERE bot_id = ? ORDER BY id DESC LIMIT 30", (bot_id,))
    return render_template(
        "bot.html",
        bot=bot,
        files=files,
        scan=scan,
        events=events,
        env_keys=parse_env_keys(bot.get("env_text") or ""),
        size_human=human(bot["size_bytes"]),
    )


@bp.get("/bot/<bot_id>/file")
@login_required
def bot_file(bot_id):
    bot = get_bot(bot_id)
    if not bot or not can_view(bot):
        abort(404)
    rel = request.args.get("path") or ""
    target = safe_join(hdb.files_dir(bot_id), rel)
    if not target or not target.is_file():
        abort(404)
    size = target.stat().st_size
    if size > 400 * 1024:
        abort(413, "File is too big to preview (max 400 KB).")
    data = target.read_bytes()
    binary = b"\x00" in data
    content = "" if binary else data.decode("utf-8", "replace")
    return render_template(
        "file.html", bot=bot, path=rel, size_human=human(size), binary=binary, content=content
    )


@bp.get("/bot/<bot_id>/download-file")
@login_required
def download_file(bot_id):
    bot = get_bot(bot_id)
    if not bot or not can_view(bot):
        abort(404)
    target = safe_join(hdb.files_dir(bot_id), request.args.get("path") or "")
    if not target or not target.is_file():
        abort(404)
    return send_file(target, as_attachment=True, download_name=target.name)


@bp.get("/bot/<bot_id>/download")
@login_required
def download_all(bot_id):
    bot = get_bot(bot_id)
    if not bot or not can_view(bot):
        abort(404)
    buffer = io.BytesIO()
    base = hdb.files_dir(bot_id)
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for dirpath, _, filenames in os.walk(base):
            for name in filenames:
                path = Path(dirpath) / name
                archive.write(path, path.relative_to(base).as_posix())
    buffer.seek(0)
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", bot["name"]).strip("-") or "bot"
    return send_file(buffer, as_attachment=True, download_name=f"{stem}-{bot_id}.zip", mimetype="application/zip")


@bp.post("/bot/<bot_id>/delete")
@login_required
def delete_bot(bot_id):
    check_csrf()
    bot = get_bot(bot_id)
    if not bot:
        abort(404)
    user = current_user()
    if bot["user_id"] != user["id"] and user.get("role") != "admin":
        abort(403)
    if bot["user_id"] == user["id"] and user.get("role") != "admin" and bot["status"] != "pending":
        abort(403, "Approved bots can only be removed by an admin.")
    shutil.rmtree(hdb.bot_dir(bot_id), ignore_errors=True)
    hdb.execute("DELETE FROM bots WHERE id = ?", (bot_id,))
    hdb.add_event(None, "delete", f"{bot['name']} deleted", user.get("email") or "")
    flash("Bot deleted.", "good")
    return redirect(url_for("hosting.dashboard"))


# ------------------------------------------------------------------- admin
@bp.get("/admin")
@admin_required
def admin():
    status = request.args.get("status") or "pending"
    if status not in {"pending", "approved", "rejected", "all"}:
        status = "pending"
    if status == "all":
        bots = hdb.fetch_all("SELECT * FROM bots ORDER BY datetime(created_at) DESC LIMIT 300")
    else:
        bots = hdb.fetch_all(
            "SELECT * FROM bots WHERE status = ? ORDER BY datetime(created_at) DESC", (status,)
        )
    for bot in bots:
        bot["scan"] = load_scan(bot)
        bot["size_human"] = human(bot["size_bytes"])
        bot["age"] = hdb.time_ago(bot["created_at"])
        bot["file_count"] = (hdb.fetch_one("SELECT COUNT(*) AS n FROM files WHERE bot_id = ?", (bot["id"],)) or {}).get("n", 0)
    return render_template("admin.html", bots=bots, status=status, counts=dashboard_counts())


@bp.get("/admin/bot/<bot_id>")
@admin_required
def admin_bot(bot_id):
    bot = get_bot(bot_id)
    if not bot:
        abort(404)
    files = hdb.fetch_all("SELECT path, size FROM files WHERE bot_id = ? ORDER BY path", (bot_id,))
    for item in files:
        item["size_human"] = human(item["size"])
    scan = load_scan(bot)
    events = hdb.fetch_all("SELECT * FROM events WHERE bot_id = ? ORDER BY id DESC LIMIT 30", (bot_id,))
    return render_template(
        "admin_bot.html",
        bot=bot,
        files=files,
        scan=scan,
        events=events,
        env_keys=parse_env_keys(bot.get("env_text") or ""),
        size_human=human(bot["size_bytes"]),
    )


@bp.post("/admin/bot/<bot_id>/approve")
@admin_required
def approve(bot_id):
    check_csrf()
    user = current_user()
    bot = get_bot(bot_id)
    if not bot:
        abort(404)
    changed = hdb.execute(
        "UPDATE bots SET status = 'approved', resolved_at = datetime('now'), resolved_by = ?, "
        "runtime_state = 'queued', runtime_message = ? "
        "WHERE id = ? AND status = 'pending'",
        (
            user.get("email") or "",
            "Approved. Execution needs the runner — this panel is hosted on PythonAnywhere, "
            "which cannot run bot processes.",
            bot_id,
        ),
    )
    if changed:
        hdb.add_event(bot_id, "deploy", "approved by admin", user.get("email") or "")
        try:
            notify.emit(
                "host_decision",
                "Bot approved",
                [f"Bot: {bot['name']}", f"Owner: {bot['owner_name']}"],
                status="approved",
                url=url_for("hosting.admin_bot", bot_id=bot_id, _external=True),
                color=0x39E08A,
            )
        except Exception:  # noqa: BLE001
            pass
        flash("Approved.", "good")
    else:
        flash("This request was already resolved.", "bad")
    return redirect(url_for("hosting.admin_bot", bot_id=bot_id))


@bp.post("/admin/bot/<bot_id>/reject")
@admin_required
def reject(bot_id):
    check_csrf()
    user = current_user()
    bot = get_bot(bot_id)
    if not bot:
        abort(404)
    reason = (request.form.get("reason") or "").strip()[:500]
    changed = hdb.execute(
        "UPDATE bots SET status = 'rejected', reason = ?, resolved_at = datetime('now'), resolved_by = ?, "
        "runtime_state = 'stopped', runtime_message = 'Rejected' WHERE id = ? AND status = 'pending'",
        (reason, user.get("email") or "", bot_id),
    )
    if changed:
        hdb.add_event(bot_id, "reject", reason or "rejected by admin", user.get("email") or "")
        try:
            notify.emit(
                "host_decision",
                "Bot rejected",
                [f"Bot: {bot['name']}", f"Owner: {bot['owner_name']}", reason or "No reason given."],
                status="rejected",
                url=url_for("hosting.admin_bot", bot_id=bot_id, _external=True),
                color=0xFF5D6C,
            )
        except Exception:  # noqa: BLE001
            pass
        flash("Rejected.", "good")
    else:
        flash("This request was already resolved.", "bad")
    return redirect(url_for("hosting.admin_bot", bot_id=bot_id))
