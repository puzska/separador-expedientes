#!/usr/bin/env python3
"""Descarga Pyodide, pypdf, pdfjs-dist y fuentes locales dentro de pwa/ para
desplegar en VPS 100% autocontenido (sin depender de CDNs externos).

Uso:
    python scripts/vendor_vps.py
"""

from __future__ import annotations

import json
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PWA = ROOT / "pwa"

PYODIDE_VERSION = "0.27.7"
PDFJS_VERSION = "4.10.38"


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return
    print(f"Descargando {url} -> {dest.relative_to(ROOT)}")
    urllib.request.urlretrieve(url, dest)


def vendor_pypdf_wheel() -> None:
    meta_url = "https://pypi.org/pypi/pypdf/json"
    with urllib.request.urlopen(meta_url) as resp:
        data = json.load(resp)
    wheels = [u for u in data["urls"] if u["packagetype"] == "bdist_wheel"]
    if not wheels:
        raise RuntimeError("No se encontró wheel de pypdf en PyPI.")
    download(wheels[0]["url"], PWA / "vendor" / "wheels" / "pypdf.whl")


def vendor_pdfjs() -> None:
    base = f"https://cdn.jsdelivr.net/npm/pdfjs-dist@{PDFJS_VERSION}/build"
    dest = PWA / "vendor" / "pdfjs"
    download(f"{base}/pdf.min.mjs", dest / "pdf.min.mjs")
    download(f"{base}/pdf.worker.min.mjs", dest / "pdf.worker.min.mjs")


def vendor_pyodide_core() -> None:
    # Descarga el tarball oficial de Pyodide (solo archivos base + micropip/packaging)
    tar_url = (
        f"https://github.com/pyodide/pyodide/releases/download/"
        f"{PYODIDE_VERSION}/pyodide-core-{PYODIDE_VERSION}.tar.bz2"
    )
    archive = PWA / "vendor" / f"pyodide-core-{PYODIDE_VERSION}.tar.bz2"
    download(tar_url, archive)

    target = PWA / "vendor" / "pyodide"
    target.mkdir(parents=True, exist_ok=True)
    print(f"Extrayendo {archive.name} -> {target.relative_to(ROOT)}")
    with tarfile.open(archive, "r:bz2") as tf:
        for member in tf.getmembers():
            parts = Path(member.name).parts
            if len(parts) <= 1:
                continue
            rel = Path(*parts[1:])
            out = target / rel
            if member.isdir():
                out.mkdir(parents=True, exist_ok=True)
            else:
                out.parent.mkdir(parents=True, exist_ok=True)
                with tf.extractfile(member) as src, open(out, "wb") as dst:
                    dst.write(src.read())
    archive.unlink(missing_ok=True)


def main() -> int:
    vendor_pypdf_wheel()
    vendor_pdfjs()
    vendor_pyodide_core()
    print(
        "\nListo. pwa/ está autocontenido para VPS.\n"
        "Opcional: copiá Inter-Variable.woff2 y Lora-Variable.woff2 en pwa/fonts/."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
