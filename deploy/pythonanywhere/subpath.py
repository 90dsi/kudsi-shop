"""Front door for the combined site.

The domain root is a chooser: visitors pick the shop, DEADCODE or the bot-hosting
panel. The shop is mounted at ``/shop/`` while its API, OAuth callbacks, avatars
and payment webhooks stay at the site root. DEADCODE is served at ``/play/`` from
``~/deadcode-root``; its hashed assets stay at ``/assets/``. The hosting blueprint
handles ``/host/`` itself.

The shop's HTML is rewritten on the fly so its existing root-absolute links work
under the new prefix without changing the Flask app. The rewrite is deliberately
small: only HTML attributes and inline CSS URLs are touched. JavaScript API calls
(``/api/...``) stay at the root and are never prefixed.
"""

import os
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SHOP_PREFIX = "/shop"
SHOP_ASSET_PREFIX = "/shop/assets"
PLAY_PREFIX = "/play"
DEADCODE_DIR = os.environ.get(
    "DEADCODE_DIR", os.path.join(os.path.expanduser("~"), "deadcode-root")
)
LANDING_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "landing.html")

# Used only if landing.html was not uploaded with the rest of the deploy files.
# The chooser must still work, otherwise the root falls back to the shop.
_FALLBACK_CHOOSER = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kudsi Shop / DEADCODE</title>
<style>
:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070e;color:#f2f5ff;font-family:system-ui,sans-serif;padding:24px}
main{width:min(760px,100%)}h1{font-size:clamp(34px,7vw,64px);margin:0 0 8px}p{color:#9aa3b8;margin:0 0 28px}
a{display:block;margin:12px 0;padding:24px;border:1px solid #2a2f3d;border-radius:14px;color:inherit;text-decoration:none;background:#0b0d12}
a strong{display:block;font-size:22px;margin-bottom:6px}a span{color:#9aa3b8;font-size:14px}
a.shop:hover{border-color:#6c5ce7}a.game:hover{border-color:#39ff88}a.host:hover{border-color:#5aa9ff}
</style></head><body><main>
<h1>Choose your side.</h1>
<p>Buy something, break something, or run something.</p>
<a class="shop" href="/shop/"><strong>Kudsi Shop</strong><span>Game cards, gift cards and wallet top-ups.</span></a>
<a class="game" href="/play/"><strong>DEADCODE</strong><span>Words of War typing arcade. Phone-friendly.</span></a>
<a class="host" href="/host/"><strong>Kudasai Hostings</strong><span>Upload and run your Telegram or Discord bot.</span></a>
</main></body></html>""".encode("utf-8")

# Shop HTML pages that should live under /shop/. Bare paths at the root are
# redirected so old bookmarks, emails and OAuth returns keep working.
SHOP_PAGES = {
    "/index.html",
    "/login.html",
    "/dashboard.html",
    "/wallet.html",
    "/admin.html",
    "/account.html",
    "/order.html",
    "/messages.html",
    "/complete-account.html",
    "/reset-password.html",
    "/setup.html",
    "/404.html",
    "/marketplace.html",
    "/product.html",
    "/purchases.html",
    "/seller-apply.html",
    "/seller-store.html",
    "/seller.html",
}

# Root paths that belong to the Flask backend and must stay unprefixed.
KEEP_PREFIXES = ("/api/", "/auth/", "/avatars/", "/webhooks/")

# Static shop assets are mapped to /shop/assets/ and served by PythonAnywhere
# directly, so they never pass through Flask.
ASSET_PREFIXES = (
    "/css/",
    "/js/",
    "/favicon",
    "/apple-touch-icon",
    "/icon-",
)
ASSET_EXACT = ("/site.webmanifest",)

_HTML_ATTR = re.compile(
    r'(?P<name>\b(?:href|src|action|poster|content)=)'
    r'(?P<quote>["\'])(?P<url>/[^"\']*)(?P=quote)',
    re.IGNORECASE,
)
_CSS_URL = re.compile(
    r"url\((?P<quote>[\"']?)(?P<url>/[^)\"']*)(?P=quote)\)",
    re.IGNORECASE,
)


def _is_asset(path: str) -> bool:
    return path.startswith(ASSET_PREFIXES) or path in ASSET_EXACT


def _is_kept(path: str) -> bool:
    return (
        path.startswith(KEEP_PREFIXES)
        or path.startswith(SHOP_PREFIX + "/")
        or path.startswith(SHOP_ASSET_PREFIX + "/")
        or path.startswith("//")
        or path.startswith("#")
        or path.startswith(("mailto:", "tel:", "javascript:", "data:"))
        or "://" in path
    )


def _to_shop(path: str) -> str:
    """Rewrite one root-absolute shop URL to its /shop/ equivalent."""
    if path in ("", "/"):
        return SHOP_PREFIX + "/"
    if path == SHOP_PREFIX:
        return SHOP_PREFIX + "/"
    if path == SHOP_ASSET_PREFIX:
        return SHOP_ASSET_PREFIX + "/"
    if _is_kept(path):
        return path
    if _is_asset(path):
        return SHOP_ASSET_PREFIX + path
    return SHOP_PREFIX + path


def rewrite_html(text: str) -> str:
    """Prefix shop links in an HTML document without touching /api links."""

    def attr(match: re.Match) -> str:
        return (
            match.group("name")
            + match.group("quote")
            + _to_shop(match.group("url"))
            + match.group("quote")
        )

    def css_url(match: re.Match) -> str:
        return (
            "url("
            + match.group("quote")
            + _to_shop(match.group("url"))
            + match.group("quote")
            + ")"
        )

    text = _HTML_ATTR.sub(attr, text)
    return _CSS_URL.sub(css_url, text)


def _rewrite_query(query: str) -> str:
    if not query:
        return query
    pairs = parse_qsl(query, keep_blank_values=True)
    changed = False
    out = []
    for key, value in pairs:
        if key in {"next", "redirect", "return", "return_to"} and value.startswith("/"):
            new_value = _to_shop(value)
            if new_value != value:
                changed = True
            out.append((key, new_value))
        else:
            out.append((key, value))
    return urlencode(out, doseq=True) if changed else query


def rewrite_location(value: str) -> str:
    """Rewrite a relative redirect target so it stays inside /shop/."""
    parts = urlsplit(value)
    if parts.scheme or parts.netloc:
        return value
    path = _to_shop(parts.path) if parts.path else parts.path
    query = _rewrite_query(parts.query)
    return urlunsplit(("", "", path, query, parts.fragment))


def _came_from_shop(environ) -> bool:
    """True when a link on a /shop/ page points at the site root.

    The shop's JavaScript has a few hard-coded ``/`` links (logout, "browse the
    store"). Those should stay in the shop; a visitor who types the domain
    directly still gets DEADCODE.
    """
    referer = environ.get("HTTP_REFERER", "")
    if not referer:
        return False
    try:
        path = urlsplit(referer).path
    except ValueError:
        return False
    return path == SHOP_PREFIX or path.startswith(SHOP_PREFIX + "/")


class ShopSubpath:
    def __init__(self, application):
        self.application = application

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "") or "/"

        if path == "/":
            if _came_from_shop(environ):
                return self._redirect(environ, start_response, SHOP_PREFIX + "/")
            return self._landing(start_response)
        if path == "/favicon.svg":
            return self._serve(
                environ,
                start_response,
                os.path.join(DEADCODE_DIR, "favicon.svg"),
                "image/svg+xml",
                "public, max-age=3600",
            )
        if path == PLAY_PREFIX:
            return self._redirect(environ, start_response, PLAY_PREFIX + "/")
        if path == PLAY_PREFIX + "/favicon.svg":
            return self._serve(
                environ,
                start_response,
                os.path.join(DEADCODE_DIR, "favicon.svg"),
                "image/svg+xml",
                "public, max-age=3600",
            )
        if path.startswith(PLAY_PREFIX + "/"):
            # DEADCODE has no client-side router, so every /play/ path can
            # return the same entry document. Its hashed assets stay at /assets/.
            return self._serve(
                environ,
                start_response,
                os.path.join(DEADCODE_DIR, "index.html"),
                "text/html; charset=utf-8",
                "no-cache",
            )
        if path == "/deadcode" or path.startswith("/deadcode/"):
            return self._redirect(environ, start_response, PLAY_PREFIX + "/")
        if path == SHOP_PREFIX:
            return self._redirect(environ, start_response, SHOP_PREFIX + "/")
        if path in SHOP_PAGES:
            target = SHOP_PREFIX + "/" if path == "/index.html" else SHOP_PREFIX + path
            return self._redirect(environ, start_response, target)
        if path.startswith(SHOP_PREFIX + "/"):
            return self._shop(environ, start_response)
        return self.application(environ, start_response)

    def _send(self, start_response, body, content_type, cache):
        headers = [
            ("Content-Type", content_type),
            ("Content-Length", str(len(body))),
            ("Cache-Control", cache),
        ]
        start_response("200 OK", headers)
        return [body]

    def _landing(self, start_response):
        try:
            with open(LANDING_FILE, "rb") as handle:
                body = handle.read()
        except OSError:
            body = _FALLBACK_CHOOSER
        return self._send(start_response, body, "text/html; charset=utf-8", "no-cache")

    def _serve(self, environ, start_response, filename, content_type, cache):
        try:
            with open(filename, "rb") as handle:
                body = handle.read()
        except OSError:
            # Never take the chooser or the shop down if the game has not been
            # uploaded yet.
            return self.application(environ, start_response)
        return self._send(start_response, body, content_type, cache)

    def _redirect(self, environ, start_response, target):
        query = environ.get("QUERY_STRING", "")
        if query:
            target += "?" + query
        body = ("Redirecting to " + target).encode("utf-8")
        start_response(
            "302 Found",
            [
                ("Location", target),
                ("Content-Type", "text/plain; charset=utf-8"),
                ("Content-Length", str(len(body))),
            ],
        )
        return [body]

    def _shop(self, environ, start_response):
        inner = environ.copy()
        inner["SCRIPT_NAME"] = inner.get("SCRIPT_NAME", "") + SHOP_PREFIX
        inner["PATH_INFO"] = inner.get("PATH_INFO", "")[len(SHOP_PREFIX):] or "/"

        captured = {}

        def capture(status, headers, exc_info=None):
            captured["status"] = status
            captured["headers"] = list(headers)
            captured["exc_info"] = exc_info

        app_iter = self.application(inner, capture)
        try:
            body = b"".join(app_iter)
        finally:
            close = getattr(app_iter, "close", None)
            if close:
                close()

        status = captured.get("status", "500 Internal Server Error")
        headers = captured.get("headers", [])
        content_type = next(
            (value.lower() for key, value in headers if key.lower() == "content-type"),
            "",
        )

        new_headers = []
        for key, value in headers:
            if key.lower() == "location":
                value = rewrite_location(value)
            new_headers.append((key, value))

        is_head = environ.get("REQUEST_METHOD", "GET").upper() == "HEAD"
        if "text/html" in content_type and not is_head:
            body = rewrite_html(body.decode("utf-8", "replace")).encode("utf-8")
            new_headers = [
                (key, value)
                for key, value in new_headers
                if key.lower() != "content-length"
            ]
            new_headers.append(("Content-Length", str(len(body))))

        start_response(status, new_headers, captured.get("exc_info"))
        return [body]


def wrap_application(application):
    return ShopSubpath(application)
