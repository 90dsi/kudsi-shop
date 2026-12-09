"""Build the static asset bundle for the shop's /shop/ subpath.

Only CSS, JS, icons and the web manifest are copied. HTML stays in the Flask
app so the existing login/role checks still run; the WSGI front door rewrites
the HTML links on the way out.
"""

import argparse
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"

ROOT_ASSETS = (
    "favicon.ico",
    "favicon.svg",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
)
DIRECTORIES = ("css", "js")


def build(destination: Path) -> None:
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True)

    for name in DIRECTORIES:
        source = PUBLIC / name
        if source.is_dir():
            shutil.copytree(source, destination / name)

    for name in ROOT_ASSETS:
        source = PUBLIC / name
        if source.is_file():
            shutil.copy2(source, destination / name)

    manifest_path = PUBLIC / "site.webmanifest"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["start_url"] = "/shop/"
        manifest["scope"] = "/shop/"
        icons = []
        for icon in manifest.get("icons", []):
            icon = dict(icon)
            src = icon.get("src", "")
            if src.startswith("/") and not src.startswith("/shop/"):
                icon["src"] = "/shop/assets" + src
            icons.append(icon)
        if icons:
            manifest["icons"] = icons
        (destination / "site.webmanifest").write_text(
            json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
        )

    count = sum(1 for item in destination.rglob("*") if item.is_file())
    print(f"Built {destination} ({count} files)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "destination",
        nargs="?",
        default=str(ROOT / ".dist" / "shop-assets"),
        help="Output directory (default: .dist/shop-assets)",
    )
    build(Path(parser.parse_args().destination).resolve())


if __name__ == "__main__":
    main()
