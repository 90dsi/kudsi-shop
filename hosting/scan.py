"""Static safety scan for uploaded bots.

PythonAnywhere (like every host) terminates accounts that run credential
checkers, miners, spam or scanners. The upload is blocked before review when a
hard rule matches; softer signals are warnings the admin sees.
"""

import os
import re
from pathlib import Path

SKIP_DIRS = {"node_modules", "venv", ".venv", ".git", "__pycache__", ".cache", "dist", "build", ".next"}
TEXT_EXT = {
    "", ".py", ".pyw", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".json",
    ".sh", ".bash", ".zsh", ".bat", ".cmd", ".ps1", ".txt", ".md", ".yml", ".yaml",
    ".toml", ".ini", ".cfg", ".conf", ".env", ".example", ".sql", ".lua", ".rb", ".php",
}
MAX_FILE_BYTES = 1_500_000
MAX_FILES = 600
MAX_FINDINGS = 60

RULES = [
    {
        "id": "ms-credential-checker",
        "severity": "block",
        "title": "Microsoft credential checker",
        "why": "Logs into Microsoft accounts in bulk with a harvested login form token (PPFT/SFTAG).",
        "test": lambda t: "login.live.com" in t.lower() and re.search(r"(ppft|sftag|urlpost)", t, re.I) and re.search(r"(passwd|password)", t, re.I),
        "probe": re.compile(r"(PPFT|SFTAG|urlPost)", re.I),
    },
    {
        "id": "ms-payment-scraper",
        "severity": "block",
        "title": "Payment instrument scraper",
        "why": "Reads stored cards and balances from Microsoft payment endpoints.",
        "test": lambda t: "paymentinstruments.mp.microsoft.com" in t.lower(),
        "probe": re.compile(r"paymentinstruments", re.I),
    },
    {
        "id": "ms-inbox-checker",
        "severity": "block",
        "title": "Mailbox / inbox checker",
        "why": "Logs into mailboxes and searches them for codes or keywords.",
        "test": lambda t: re.search(r"(startupdata\.ashx|search/api/v2/query)", t, re.I)
        and "outlook.live.com" in t.lower() and "authorization" in t.lower(),
        "probe": re.compile(r"(startupdata\.ashx|search/api/v2/query)", re.I),
    },
    {
        "id": "xbox-code-harvester",
        "severity": "block",
        "title": "Xbox code harvester",
        "why": "Pulls redeem codes out of account messages — theft of codes you do not own.",
        "test": lambda t: "xblmessaging.xboxlive.com" in t.lower()
        or (re.search(r"(xbox|microsoft).{0,20}(redeem|gift).{0,20}code", t, re.I) and re.search(r"for .+ in ", t, re.I)),
        "probe": re.compile(r"(xblmessaging|xbl-contract-version)", re.I),
    },
    {
        "id": "crypto-miner",
        "severity": "block",
        "title": "Crypto miner",
        "why": "Mining and pool connections burn the host CPU.",
        "test": lambda t: re.search(r"(stratum\+(tcp|ssl)|xmrig|minerd|cpuminer|cryptonight|randomx|nicehash)", t, re.I),
        "probe": re.compile(r"(stratum\+|xmrig|minerd|cryptonight|randomx|nicehash)", re.I),
    },
    {
        "id": "mass-mailer",
        "severity": "block",
        "title": "Mass mailer / spam",
        "why": "Sends mail from the server in a loop.",
        "test": lambda t: "smtplib" in t.lower()
        and re.search(r"(sendmail|send_message)\s*\(", t, re.I)
        and re.search(r"(for\s+\w+\s+in\s+|while\s+)", t, re.I),
        "probe": re.compile(r"smtplib", re.I),
    },
    {
        "id": "port-scanner",
        "severity": "block",
        "title": "Port scanner / flood",
        "why": "Connects to many hosts or ports in a loop.",
        "test": lambda t: re.search(r"(nmap|masscan|zmap|portscan)", t, re.I)
        or (re.search(r"connect_ex\s*\(", t) and re.search(r"for\s+\w+\s+in\s+range\s*\(", t)),
        "probe": re.compile(r"(nmap|masscan|zmap|connect_ex)", re.I),
    },
    {
        "id": "proxy-or-tunnel",
        "severity": "block",
        "title": "Proxy / tunnel",
        "why": "VPNs, proxies and tunnels are forbidden on free hosting.",
        "test": lambda t: re.search(r"(ngrok|cloudflared|localtunnel|serveo\.net|localhost\.run|frpc\.ini)", t, re.I)
        or (re.search(r"socketserver", t, re.I) and "CONNECT" in t and re.search(r"(proxy|tunnel)", t, re.I)),
        "probe": re.compile(r"(ngrok|cloudflared|localtunnel|serveo|localhost\.run|frpc)", re.I),
    },
    {
        "id": "card-checker",
        "severity": "block",
        "title": "Card / BIN checker",
        "why": "Validates stolen card data.",
        "test": lambda t: re.search(r"\b(cc_checker|cc_check|card_checker|bin_lookup|cvv_check|carding)\b", t, re.I),
        "probe": re.compile(r"\b(cc_checker|cc_check|card_checker|bin_lookup|cvv_check|carding)\b", re.I),
    },
    {
        "id": "stolen-combo-list",
        "severity": "block",
        "title": "Credential combo list",
        "why": "Ships stolen email:password pairs.",
        "test": lambda t: re.search(r"(combolist|combo_list|mail_pass|mail:pass|email:pass)", t, re.I),
        "probe": re.compile(r"(combolist|combo_list|mail_pass|mail:pass|email:pass)", re.I),
    },
    {
        "id": "discord-selfbot",
        "severity": "block",
        "title": "Discord self-bot",
        "why": "Automates a user account instead of a bot account.",
        "test": lambda t: re.search(r"(discord\.py[-_]self|discord-self)", t, re.I),
        "probe": re.compile(r"(discord\.py[-_]self|discord-self)", re.I),
    },
    {
        "id": "userbot",
        "severity": "warn",
        "title": "Telegram user-bot library",
        "why": "telethon / pyrogram automate a personal account. Fine only if you own it.",
        "test": lambda t: re.search(r"\b(telethon|pyrogram)\b", t, re.I),
        "probe": re.compile(r"\b(telethon|pyrogram)\b", re.I),
    },
    {
        "id": "proxy-rotation",
        "severity": "warn",
        "title": "Proxy rotation",
        "why": "Rotating proxies are usually there to dodge rate limits or bans.",
        "test": lambda t: re.search(r"(proxy_list|rotating proxy|proxies\s*=\s*\[)", t, re.I),
        "probe": re.compile(r"(proxy_list|rotating proxy|proxies\s*=\s*\[)", re.I),
    },
    {
        "id": "obfuscated-exec",
        "severity": "warn",
        "title": "Obfuscated code execution",
        "why": "Decodes and executes a payload at runtime, hiding what the bot does.",
        "test": lambda t: re.search(r"(exec|eval)\s*\(\s*(base64|marshal|zlib\.decompress|compile)", t, re.I),
        "probe": re.compile(r"(exec|eval)\s*\(\s*(base64|marshal|zlib\.decompress|compile)", re.I),
    },
    {
        "id": "browser-automation",
        "severity": "warn",
        "title": "Headless browser automation",
        "why": "Selenium / Playwright / Puppeteer are RAM heavy and often used to scrape behind logins.",
        "test": lambda t: re.search(r"\b(selenium|playwright|puppeteer)\b", t, re.I),
        "probe": re.compile(r"\b(selenium|playwright|puppeteer)\b", re.I),
    },
]

BLOCKED_PACKAGES = {
    "discord.py-self": "Discord self-bot library — automates a user account.",
}


def _iter_text_files(root: Path):
    count = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if count >= MAX_FILES:
                return
            path = Path(dirpath) / name
            ext = path.suffix.lower()
            if ext not in TEXT_EXT and name.lower() not in {"dockerfile", "procfile", "makefile"}:
                continue
            try:
                if path.stat().st_size > MAX_FILE_BYTES:
                    continue
                data = path.read_bytes()
                if b"\x00" in data:
                    continue
                text = data.decode("utf-8", "ignore")
            except OSError:
                continue
            count += 1
            yield path.relative_to(root).as_posix(), text


def _line_of(text: str, pattern: re.Pattern) -> int:
    for index, line in enumerate(text.splitlines(), start=1):
        if pattern.search(line):
            return index
    return 0


def scan_tree(root: Path, requirements: str = "") -> dict:
    findings: list[dict] = []
    scanned = 0
    for rel, text in _iter_text_files(root):
        scanned += 1
        for rule in RULES:
            if len(findings) >= MAX_FINDINGS:
                break
            try:
                hit = bool(rule["test"](text))
            except Exception:
                hit = False
            if not hit:
                continue
            if any(f["rule"] == rule["id"] and f["file"] == rel for f in findings):
                continue
            findings.append({
                "rule": rule["id"],
                "severity": rule["severity"],
                "title": rule["title"],
                "why": rule["why"],
                "file": rel,
                "line": _line_of(text, rule["probe"]),
            })

    for package, why in BLOCKED_PACKAGES.items():
        pattern = re.compile(rf"(^|\n)\s*{re.escape(package)}(\s|$|=|<|>)", re.I)
        if pattern.search(requirements or ""):
            findings.append({
                "rule": "blocked-package",
                "severity": "block",
                "title": f"Blocked dependency: {package}",
                "why": why,
                "file": "requirements.txt",
                "line": _line_of(requirements or "", re.compile(re.escape(package), re.I)),
            })

    blocked = any(f["severity"] == "block" for f in findings)
    return {
        "blocked": blocked,
        "findings": findings,
        "blocks": sum(1 for f in findings if f["severity"] == "block"),
        "warnings": sum(1 for f in findings if f["severity"] == "warn"),
        "scanned": scanned,
    }


def summary(scan: dict | None) -> str:
    if not scan:
        return "not scanned"
    findings = scan.get("findings") or []
    if not findings:
        return "clean"
    return "; ".join(
        f"{f['title']} ({f['file']}{':' + str(f['line']) if f.get('line') else ''})"
        for f in findings
    )
