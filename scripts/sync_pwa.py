#!/usr/bin/env python3
"""Sincroniza separador_expediente.py hacia pwa/vendor/separador_expediente.py.

Uso:
    python scripts/sync_pwa.py          # copia el archivo raíz a pwa/vendor/
    python scripts/sync_pwa.py --check  # verifica que estén sincronizados (útil en CI)
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "separador_expediente.py"
DST = ROOT / "pwa" / "vendor" / "separador_expediente.py"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sincroniza el motor Python con la PWA.")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Comprueba si pwa/vendor/separador_expediente.py coincide con la raíz.",
    )
    args = parser.parse_args(argv)

    if not SRC.exists():
        print(f"Error: no se encontró {SRC}", file=sys.stderr)
        return 1

    if args.check:
        if not DST.exists():
            print(f"Falta {DST}. Ejecutá: python scripts/sync_pwa.py", file=sys.stderr)
            return 1
        if SRC.read_bytes() != DST.read_bytes():
            print(
                "pwa/vendor/separador_expediente.py está desactualizado. "
                "Ejecutá: python scripts/sync_pwa.py",
                file=sys.stderr,
            )
            return 1
        print("OK: pwa/vendor/separador_expediente.py está sincronizado.")
        return 0

    DST.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC, DST)
    print(f"Sincronizado: {SRC.name} -> {DST.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
