const PYODIDE_LOCAL_URL = "./vendor/pyodide/";
const PYODIDE_CDN_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
const INPUT_PDF_PATH = "/tmp/entrada.pdf";
const OUTPUT_DIR_PATH = "/tmp/salida";

let pyodide = null;
let ready = false;
let initPromise = null;

function postStatus(phase, message) {
  self.postMessage({ type: "status", phase, message });
}

async function fetchSeparadorSource() {
  const candidates = [
    "./vendor/separador_expediente.py",
    "../separador_expediente.py",
  ];
  let lastError = null;
  for (const url of candidates) {
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        return await resp.text();
      }
      lastError = new Error(`HTTP ${resp.status} al cargar ${url}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("No se pudo cargar separador_expediente.py");
}

const PYTHON_BRIDGE = `
import io
import json
import shutil
import zipfile
from pathlib import Path
import separador_expediente as se

INPUT_PDF = Path("${INPUT_PDF_PATH}")
OUTPUT_DIR = Path("${OUTPUT_DIR_PATH}")


def _tramite_to_ui(t: se.Tramite, idx: int) -> dict:
    return {
        "nombre": t.nombre,
        "categoria": t.categoria,
        "pagina_inicio": t.pagina_inicio,
        "pagina_fin": t.pagina_fin,
        "fecha": t.fecha,
        "hora": t.hora,
        "archivo": t.archivo or f"{idx:02d}_{se.slug(t.nombre)}.pdf",
    }


def _ui_to_tramites(items: list[dict]) -> list[se.Tramite]:
    resultado = []
    for item in items:
        resultado.append(
            se.Tramite(
                nombre=str(item.get("nombre", "")).strip(),
                pagina_inicio=int(item["pagina_inicio"]),
                pagina_fin=int(item["pagina_fin"]),
                categoria=str(item.get("categoria", "Sin clasificar")).strip() or "Sin clasificar",
                archivo=str(item.get("archivo", "")).strip(),
                fecha=str(item.get("fecha", "")).strip(),
                hora=str(item.get("hora", "")).strip(),
            )
        )
    return resultado


def pwa_info_pdf() -> str:
    motor = se._crear_backend(INPUT_PDF, "pypdf")
    try:
        total_paginas = motor.paginas
    finally:
        motor.cerrar()
    marcadores = se.leer_marcadores(INPUT_PDF, backend="pypdf")
    return json.dumps({
        "totalPaginas": total_paginas,
        "marcadoresCount": len(marcadores),
        "version": se.__version__,
    })


def pwa_detectar(opciones_json: str) -> str:
    opts = json.loads(opciones_json)
    motor = se._crear_backend(INPUT_PDF, "pypdf")
    try:
        total_paginas = motor.paginas
    finally:
        motor.cerrar()

    try:
        tramites = se.detectar_tramites(
            INPUT_PDF,
            modo=opts.get("modo", "auto"),
            agrupar=opts.get("agrupar", "fecha"),
            incluir_sin_fecha=bool(opts.get("incluirSinFecha", True)),
            incluir_paginas_iniciales=bool(opts.get("incluirPaginasIniciales", True)),
            backend="pypdf",
        )
    except se.SinMarcadoresError as exc:
        return json.dumps({
            "sinMarcadores": True,
            "aviso": str(exc),
            "totalPaginas": total_paginas,
            "tramites": [],
            "faltantes": "",
        })

    ordenados, faltantes = se.validar_tramites(
        tramites,
        total_paginas,
        permitir_huecos=True,
    )
    return json.dumps({
        "sinMarcadores": False,
        "aviso": "",
        "totalPaginas": total_paginas,
        "tramites": [_tramite_to_ui(t, i) for i, t in enumerate(ordenados, 1)],
        "faltantes": se._resumen_rangos(faltantes) if faltantes else "",
    })


def pwa_cargar_mapa(contenido: str, extension: str) -> str:
    ext = "csv" if extension.lower().endswith("csv") else "json"
    ruta = Path(f"/tmp/mapa_importado.{ext}")
    ruta.write_text(contenido, encoding="utf-8")
    tramites = se.cargar_mapa(ruta)

    total_paginas = 0
    faltantes = ""
    if INPUT_PDF.exists():
        motor = se._crear_backend(INPUT_PDF, "pypdf")
        try:
            total_paginas = motor.paginas
        finally:
            motor.cerrar()
        tramites, falt = se.validar_tramites(tramites, total_paginas, permitir_huecos=True)
        faltantes = se._resumen_rangos(falt) if falt else ""

    return json.dumps({
        "tramites": [_tramite_to_ui(t, i) for i, t in enumerate(tramites, 1)],
        "totalPaginas": total_paginas,
        "faltantes": faltantes,
    })


def pwa_exportar_mapa(tramites_json: str, formato: str) -> str:
    items = json.loads(tramites_json)
    tramites = _ui_to_tramites(items)
    ext = "csv" if formato == "csv" else "json"
    ruta = Path(f"/tmp/mapa_export.{ext}")
    se.guardar_mapa(tramites, ruta)
    return ruta.read_text(encoding="utf-8")


def pwa_dividir_uno(tramite_json: str, indice: int, prefijo: str = ""):
    item = json.loads(tramite_json)
    tramite = _ui_to_tramites([item])[0]
    motor = se._crear_backend(INPUT_PDF, "pypdf")
    try:
        total = motor.paginas
        if tramite.pagina_inicio < 1 or tramite.pagina_fin < tramite.pagina_inicio or tramite.pagina_fin > total:
            raise ValueError(f"Rango de páginas inválido ({tramite.pagina_inicio}-{tramite.pagina_fin} de {total}).")
        pref = se._sanear_prefijo(prefijo)
        base = tramite.archivo or f"{int(indice):02d}_{se.slug(tramite.nombre)}.pdf"
        if pref and not base.startswith(pref):
            base = f"{pref}{base}"
        nombre = se.nombre_archivo_seguro(base)
        destino = Path("/tmp/tramite_individual.pdf")
        motor.guardar_rango(tramite.pagina_inicio, tramite.pagina_fin, destino)
        return nombre, destino.read_bytes()
    finally:
        motor.cerrar()


def pwa_dividir(tramites_json: str, opciones_json: str, progress_cb=None):
    items = json.loads(tramites_json)
    opts = json.loads(opciones_json)
    tramites = _ui_to_tramites(items)

    if OUTPUT_DIR.exists():
        shutil.rmtree(OUTPUT_DIR)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    def _on_progress(actual, total, tramite):
        if progress_cb is not None:
            progress_cb(actual, total, tramite.nombre)

    resultado = se.dividir_expediente(
        INPUT_PDF,
        OUTPUT_DIR,
        tramites,
        escribir_indice=bool(opts.get("escribirIndice", True)),
        sobrescribir=True,
        permitir_huecos=bool(opts.get("permitirHuecos", True)),
        backend="pypdf",
        prefijo=str(opts.get("prefijo", "")),
        progreso=_on_progress,
    )

    problemas = []
    if opts.get("verificar", True):
        problemas = se.verificar_salida(OUTPUT_DIR, resultado, backend="pypdf")

    archivos_ordenados = sorted(p for p in OUTPUT_DIR.iterdir() if p.is_file())
    nombres = [p.name for p in archivos_ordenados]

    if opts.get("outputMode", "zip") == "zip":
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
            for archivo in archivos_ordenados:
                zf.write(archivo, arcname=archivo.name)
        zip_bytes = buf.getvalue()
        meta = json.dumps({
            "count": len(resultado),
            "archivos": nombres,
            "problemas": problemas,
        })
        return meta, zip_bytes
    else:
        files_payload = [(p.name, p.read_bytes()) for p in archivos_ordenados]
        meta = json.dumps({
            "count": len(resultado),
            "archivos": nombres,
            "problemas": problemas,
        })
        return meta, files_payload
`;

async function resolvePyodideBase() {
  try {
    const resp = await fetch(`${PYODIDE_LOCAL_URL}pyodide.mjs`, { method: "HEAD" });
    if (resp.ok) return PYODIDE_LOCAL_URL;
  } catch {
    // Fallback to CDN
  }
  return PYODIDE_CDN_URL;
}

async function fetchLocalWheelBytes() {
  try {
    const resp = await fetch("./vendor/wheels/pypdf.whl");
    if (resp.ok) return new Uint8Array(await resp.arrayBuffer());
  } catch {
    // Fallback to PyPI via micropip
  }
  return null;
}

async function initEngine() {
  if (ready) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    postStatus("loading", "Preparando entorno...");
    const baseUrl = await resolvePyodideBase();
    const { loadPyodide } = await import(`${baseUrl}pyodide.mjs`);
    pyodide = await loadPyodide({ indexURL: baseUrl });

    const localWheel = await fetchLocalWheelBytes();
    if (localWheel) {
      pyodide.FS.writeFile("/tmp/pypdf.whl", localWheel);
      await pyodide.runPythonAsync(`
import sys, zipfile
from pathlib import Path
sp = Path("/home/pyodide/site_packages")
sp.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile("/tmp/pypdf.whl") as zf:
    zf.extractall(sp)
if str(sp) not in sys.path:
    sys.path.insert(0, str(sp))
`);
    } else {
      await pyodide.loadPackage("micropip");
      await pyodide.runPythonAsync(`
import micropip
await micropip.install("pypdf>=5.0")
`);
    }

    const source = await fetchSeparadorSource();
    pyodide.FS.writeFile("/home/pyodide/separador_expediente.py", source);
    await pyodide.runPythonAsync(PYTHON_BRIDGE);

    const version = pyodide.runPython("se.__version__");
    ready = true;
    postStatus("ready", "");
    return { version };
  })();

  return initPromise;
}

self.onmessage = async (event) => {
  const { id, action, payload } = event.data;
  try {
    if (action === "init") {
      const info = await initEngine();
      self.postMessage({ id, ok: true, result: info });
      return;
    }

    if (!ready) {
      await initEngine();
    }

    if (action === "loadPdf") {
      const bytes = new Uint8Array(payload.buffer);
      pyodide.FS.writeFile(INPUT_PDF_PATH, bytes);
      const raw = pyodide.runPython("pwa_info_pdf()");
      self.postMessage({ id, ok: true, result: JSON.parse(raw) });
      return;
    }

    if (action === "detect") {
      const fn = pyodide.globals.get("pwa_detectar");
      const raw = fn(JSON.stringify(payload.options || {}));
      fn.destroy();
      self.postMessage({ id, ok: true, result: JSON.parse(raw) });
      return;
    }

    if (action === "loadMap") {
      const fn = pyodide.globals.get("pwa_cargar_mapa");
      const raw = fn(payload.text, payload.extension || "json");
      fn.destroy();
      self.postMessage({ id, ok: true, result: JSON.parse(raw) });
      return;
    }

    if (action === "exportMap") {
      const fn = pyodide.globals.get("pwa_exportar_mapa");
      const text = fn(JSON.stringify(payload.tramites), payload.format || "json");
      fn.destroy();
      self.postMessage({ id, ok: true, result: { text } });
      return;
    }

    if (action === "splitOne") {
      const fn = pyodide.globals.get("pwa_dividir_uno");
      const pyResult = fn(
        JSON.stringify(payload.tramite),
        Number(payload.index || 1),
        String(payload.prefijo || "")
      );
      fn.destroy();
      const filename = pyResult.get(0);
      const pyBytes = pyResult.get(1);
      const copy = new Uint8Array(pyBytes.toJs({ create_proxies: false }));
      pyBytes.destroy();
      pyResult.destroy();
      self.postMessage(
        { id, ok: true, result: { filename, buffer: copy.buffer } },
        [copy.buffer]
      );
      return;
    }

    if (action === "split") {
      const fn = pyodide.globals.get("pwa_dividir");
      const onProgress = (actual, total, nombre) => {
        self.postMessage({
          type: "progress",
          current: actual,
          total,
          nombre,
        });
      };
      const pyResult = fn(
        JSON.stringify(payload.tramites),
        JSON.stringify(payload.options || {}),
        onProgress
      );
      fn.destroy();

      const meta = JSON.parse(pyResult.get(0));
      const dataObj = pyResult.get(1);

      if ((payload.options?.outputMode || "zip") === "zip") {
        const jsBytes = dataObj.toJs({ create_proxies: false });
        dataObj.destroy();
        pyResult.destroy();
        const copy = new Uint8Array(jsBytes);
        self.postMessage(
          {
            id,
            ok: true,
            result: { ...meta, zipBuffer: copy.buffer },
          },
          [copy.buffer]
        );
      } else {
        const files = [];
        const transferables = [];
        const len = dataObj.length;
        for (let i = 0; i < len; i++) {
          const pair = dataObj.get(i);
          const name = pair.get(0);
          const pyBytes = pair.get(1);
          const jsBytes = new Uint8Array(pyBytes.toJs({ create_proxies: false }));
          pyBytes.destroy();
          pair.destroy();
          files.push({ name, buffer: jsBytes.buffer });
          transferables.push(jsBytes.buffer);
        }
        dataObj.destroy();
        pyResult.destroy();
        self.postMessage(
          {
            id,
            ok: true,
            result: { ...meta, files },
          },
          transferables
        );
      }
      return;
    }

    throw new Error(`Acción desconocida: ${action}`);
  } catch (err) {
    const message = err?.message || String(err);
    self.postMessage({ id, ok: false, error: message });
  }
};
