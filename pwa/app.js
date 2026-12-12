const $ = (id) => document.getElementById(id);

const els = {
  btnInstall: $("btn-install"),
  globalAlert: $("global-alert"),
  kpiGrid: $("kpi-grid"),
  kpiPaginas: $("kpi-paginas"),
  kpiTramites: $("kpi-tramites"),
  kpiBookmarks: $("kpi-bookmarks"),
  kpiCobertura: $("kpi-cobertura"),
  stageEmpty: $("stage-empty"),
  dropzone: $("dropzone"),
  pdfInput: $("pdf-input"),
  metaFilename: $("meta-filename"),
  metaDetails: $("meta-details"),
  btnChangePdf: $("btn-change-pdf"),
  sectionOptions: $("section-options"),
  optModo: $("opt-modo"),
  optAgrupar: $("opt-agrupar"),
  optPrefijo: $("opt-prefijo"),
  optIniciales: $("opt-iniciales"),
  optSinFecha: $("opt-sin-fecha"),
  optHuecos: $("opt-huecos"),
  optIndice: $("opt-indice"),
  optVerificar: $("opt-verificar"),
  btnRedetect: $("btn-redetect"),
  sectionTramites: $("section-tramites"),
  tramitesSummary: $("tramites-summary"),
  tramitesWarning: $("tramites-warning"),
  tramitesTbody: $("tramites-tbody"),
  mapInput: $("map-input"),
  btnImportMap: $("btn-import-map"),
  btnExportJson: $("btn-export-json"),
  btnExportCsv: $("btn-export-csv"),
  btnAddRow: $("btn-add-row"),
  sectionExport: $("section-export"),
  btnSplitZip: $("btn-split-zip"),
  btnSplitFolder: $("btn-split-folder"),
  progressBox: $("progress-box"),
  progressLabel: $("progress-label"),
  progressPct: $("progress-pct"),
  progressBar: $("progress-bar"),
  resultBox: $("result-box"),
  previewDialog: $("preview-dialog"),
  previewTitle: $("preview-title"),
  previewPageInfo: $("preview-page-info"),
  previewStatus: $("preview-status"),
  previewCanvas: $("preview-canvas"),
  btnPreviewClose: $("btn-preview-close"),
  btnPrevPage: $("btn-prev-page"),
  btnNextPage: $("btn-next-page"),
  btnSetStart: $("btn-set-start"),
  btnSetEnd: $("btn-set-end"),
};

const state = {
  engineReady: false,
  fileName: "",
  fileSize: 0,
  pdfBytes: null,
  pdfDoc: null,
  totalPaginas: 0,
  marcadoresCount: 0,
  tramites: [],
  busy: false,
  deferredInstallPrompt: null,
  previewIndex: -1,
  previewPage: 1,
};

// --- Worker RPC ---
const worker = new Worker("./worker.js", { type: "module" });
let rpcId = 0;
const pending = new Map();

worker.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === "status") {
    return;
  }
  if (msg.type === "progress") {
    const pct = Math.round((msg.current / Math.max(1, msg.total)) * 100);
    els.progressLabel.textContent = `${msg.current}/${msg.total}: ${msg.nombre}`;
    els.progressPct.textContent = `${pct}%`;
    els.progressBar.value = pct;
    return;
  }
  const entry = pending.get(msg.id);
  if (!entry) return;
  pending.delete(msg.id);
  if (msg.ok) {
    entry.resolve(msg.result);
  } else {
    entry.reject(new Error(msg.error || "Error al procesar el archivo"));
  }
};

worker.onerror = (err) => {
  setGlobalError(`Error al inicializar el procesamiento: ${err.message}`);
};

function callWorker(action, payload = {}, transferables = []) {
  return new Promise((resolve, reject) => {
    const id = ++rpcId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, action, payload }, transferables);
  });
}

// --- UI Helpers ---
function setGlobalError(message) {
  if (!message) {
    els.globalAlert.hidden = true;
    els.globalAlert.textContent = "";
    return;
  }
  els.globalAlert.textContent = message;
  els.globalAlert.hidden = false;
}

function setWarning(message) {
  if (!message) {
    els.tramitesWarning.hidden = true;
    els.tramitesWarning.textContent = "";
    return;
  }
  els.tramitesWarning.textContent = message;
  els.tramitesWarning.hidden = false;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDetectionOptions() {
  return {
    modo: els.optModo.value,
    agrupar: els.optAgrupar.value,
    incluirPaginasIniciales: els.optIniciales.checked,
    incluirSinFecha: els.optSinFecha.checked,
  };
}

function getSplitOptions(outputMode) {
  return {
    prefijo: els.optPrefijo.value.trim(),
    permitirHuecos: els.optHuecos.checked,
    escribirIndice: els.optIndice.checked,
    verificar: els.optVerificar.checked,
    outputMode,
  };
}

function setBusy(busy) {
  state.busy = busy;
  els.btnRedetect.disabled = busy || !state.fileName;
  els.btnSplitZip.disabled = busy || state.tramites.length === 0;
  els.btnSplitFolder.disabled = busy || state.tramites.length === 0;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function updateSummary() {
  const count = state.tramites.length;
  const coveredSet = new Set();
  let invalid = false;

  for (const t of state.tramites) {
    const start = Number(t.pagina_inicio);
    const end = Number(t.pagina_fin);
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 1 ||
      end < start ||
      (state.totalPaginas && end > state.totalPaginas)
    ) {
      invalid = true;
    } else {
      for (let p = start; p <= end; p++) coveredSet.add(p);
    }
  }

  const covered = coveredSet.size;
  const pct = state.totalPaginas > 0 ? Math.round((covered / state.totalPaginas) * 100) : 0;

  els.kpiPaginas.textContent = String(state.totalPaginas || "—");
  els.kpiTramites.textContent = String(count);
  els.kpiBookmarks.textContent = String(state.marcadoresCount);
  els.kpiCobertura.textContent = `${pct}%`;

  els.tramitesSummary.textContent = `${count} trámite${count === 1 ? "" : "s"} · ${covered}/${state.totalPaginas} págs.`;
  els.btnSplitZip.disabled = state.busy || count === 0 || invalid;
  els.btnSplitFolder.disabled = state.busy || count === 0 || invalid;
  if (invalid) {
    setWarning(
      "Revisá los rangos de páginas: cada trámite debe tener Desde ≥ 1, Hasta ≥ Desde y Hasta ≤ total de páginas."
    );
  }
}

function renderTramitesTable() {
  els.tramitesTbody.innerHTML = "";
  state.tramites.forEach((t, idx) => {
    const tr = document.createElement("tr");

    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = String(idx + 1).padStart(2, "0");
    tr.appendChild(th);

    // Nombre
    const tdNombre = document.createElement("td");
    const inputNombre = document.createElement("input");
    inputNombre.type = "text";
    inputNombre.className = "cell-input";
    inputNombre.value = t.nombre;
    inputNombre.setAttribute("aria-label", `Nombre del trámite ${idx + 1}`);
    inputNombre.addEventListener("input", () => {
      t.nombre = inputNombre.value;
      t.archivo = "";
    });
    tdNombre.appendChild(inputNombre);
    tr.appendChild(tdNombre);

    // Categoría
    const tdCat = document.createElement("td");
    const inputCat = document.createElement("input");
    inputCat.type = "text";
    inputCat.className = "cell-input";
    inputCat.value = t.categoria;
    inputCat.setAttribute("aria-label", `Categoría del trámite ${idx + 1}`);
    inputCat.addEventListener("input", () => {
      t.categoria = inputCat.value;
    });
    tdCat.appendChild(inputCat);
    tr.appendChild(tdCat);

    // Desde
    const tdDesde = document.createElement("td");
    const inputDesde = document.createElement("input");
    inputDesde.type = "number";
    inputDesde.min = "1";
    inputDesde.max = String(state.totalPaginas || 99999);
    inputDesde.className = "cell-input cell-num";
    inputDesde.value = String(t.pagina_inicio);
    inputDesde.setAttribute("aria-label", `Página inicial del trámite ${idx + 1}`);
    tdDesde.appendChild(inputDesde);
    tr.appendChild(tdDesde);

    // Hasta
    const tdHasta = document.createElement("td");
    const inputHasta = document.createElement("input");
    inputHasta.type = "number";
    inputHasta.min = "1";
    inputHasta.max = String(state.totalPaginas || 99999);
    inputHasta.className = "cell-input cell-num";
    inputHasta.value = String(t.pagina_fin);
    inputHasta.setAttribute("aria-label", `Página final del trámite ${idx + 1}`);
    tdHasta.appendChild(inputHasta);
    tr.appendChild(tdHasta);

    // Cantidad
    const tdCant = document.createElement("td");
    tdCant.className = "cell-count";
    const updateCount = () => {
      const cant = Number(t.pagina_fin) - Number(t.pagina_inicio) + 1;
      tdCant.textContent = Number.isFinite(cant) && cant > 0 ? String(cant) : "—";
    };
    updateCount();
    tr.appendChild(tdCant);

    inputDesde.addEventListener("input", () => {
      t.pagina_inicio = Number(inputDesde.value);
      updateCount();
      setWarning("");
      updateSummary();
    });
    inputHasta.addEventListener("input", () => {
      t.pagina_fin = Number(inputHasta.value);
      updateCount();
      setWarning("");
      updateSummary();
    });

    // Acciones (descargar individual + quitar)
    const tdAcc = document.createElement("td");
    const actionsWrap = document.createElement("div");
    actionsWrap.className = "row-actions";

    const btnPreview = document.createElement("button");
    btnPreview.type = "button";
    btnPreview.className = "btn-row-icon";
    btnPreview.title = "Ver páginas de este trámite";
    btnPreview.setAttribute("aria-label", `Vista previa del trámite ${idx + 1}`);
    btnPreview.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    btnPreview.addEventListener("click", () => openPreview(idx));

    const btnDl = document.createElement("button");
    btnDl.type = "button";
    btnDl.className = "btn-row-icon";
    btnDl.title = "Descargar solo este PDF";
    btnDl.setAttribute("aria-label", `Descargar PDF del trámite ${idx + 1}`);
    btnDl.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    btnDl.addEventListener("click", () => handleDownloadOne(t, idx + 1, btnDl));

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "btn-danger-icon";
    btnDel.title = "Eliminar trámite";
    btnDel.setAttribute("aria-label", `Eliminar trámite ${idx + 1}`);
    btnDel.textContent = "✕";
    btnDel.addEventListener("click", () => {
      state.tramites.splice(idx, 1);
      renderTramitesTable();
    });

    actionsWrap.appendChild(btnPreview);
    actionsWrap.appendChild(btnDl);
    actionsWrap.appendChild(btnDel);
    tdAcc.appendChild(actionsWrap);
    tr.appendChild(tdAcc);

    els.tramitesTbody.appendChild(tr);
  });

  updateSummary();
}

// --- Core Flows ---
async function handlePdfFile(file) {
  if (!file) return;
  setGlobalError("");
  setWarning("");
  els.resultBox.hidden = true;
  els.progressBox.hidden = true;

  try {
    setBusy(true);
    els.dropzone.classList.add("is-loading");
    const buffer = await file.arrayBuffer();
    state.pdfBytes = new Uint8Array(buffer.slice(0));
    state.pdfDoc = null;
    state.fileName = file.name;
    state.fileSize = file.size;

    const info = await callWorker("loadPdf", { buffer, name: file.name }, [buffer]);
    state.totalPaginas = info.totalPaginas;
    state.marcadoresCount = info.marcadoresCount;

    els.stageEmpty.hidden = true;
    els.kpiGrid.classList.remove("is-ghost");
    els.sectionOptions.classList.remove("is-ghost");
    els.sectionTramites.hidden = false;

    els.metaFilename.textContent = file.name;
    els.metaDetails.textContent = `${formatBytes(file.size)} · ${info.totalPaginas} págs. · ${info.marcadoresCount} bookmark${info.marcadoresCount === 1 ? "" : "s"}`;

    await runDetection();
  } catch (err) {
    setGlobalError(`No se pudo leer el PDF: ${err.message}`);
  } finally {
    els.dropzone.classList.remove("is-loading");
    setBusy(false);
  }
}

async function runDetection() {
  setGlobalError("");
  setWarning("");
  els.resultBox.hidden = true;
  try {
    setBusy(true);
    const res = await callWorker("detect", { options: getDetectionOptions() });
    state.tramites = res.tramites || [];
    renderTramitesTable();

    if (res.sinMarcadores) {
      setWarning(
        res.aviso ||
          "No se detectaron trámites automáticamente. Agregá filas o importá un mapa JSON/CSV."
      );
    } else if (res.faltantes) {
      setWarning(`Páginas sin asignar: ${res.faltantes}.`);
    }
  } catch (err) {
    setGlobalError(`Error al detectar trámites: ${err.message}`);
  } finally {
    setBusy(false);
  }
}

async function handleImportMap(file) {
  if (!file) return;
  setGlobalError("");
  setWarning("");
  try {
    setBusy(true);
    const text = await file.text();
    const ext = file.name.toLowerCase().endsWith(".csv") ? "csv" : "json";
    const res = await callWorker("loadMap", { text, extension: ext });
    state.tramites = res.tramites || [];
    renderTramitesTable();
    if (res.faltantes) {
      setWarning(`Páginas sin asignar: ${res.faltantes}.`);
    }
  } catch (err) {
    setGlobalError(`Mapa inválido: ${err.message}`);
  } finally {
    setBusy(false);
    els.mapInput.value = "";
  }
}

// --- PDF Page Preview (lazy pdf.js) ---
let pdfjsPromise = null;

async function ensurePdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = (async () => {
    let base = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
    try {
      const localResp = await fetch("./vendor/pdfjs/pdf.min.mjs", { method: "HEAD" });
      if (localResp.ok) base = "./vendor/pdfjs/";
    } catch {
      // Fallback to CDN
    }
    const mod = await import(`${base}pdf.min.mjs`);
    mod.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
    return mod;
  })();
  return pdfjsPromise;
}

async function renderPreviewPage(pageNum) {
  if (!state.pdfBytes) return;
  const total = state.totalPaginas || 1;
  const clamped = Math.max(1, Math.min(total, Number(pageNum) || 1));
  state.previewPage = clamped;

  const tramite = state.tramites[state.previewIndex];
  els.previewTitle.textContent = tramite ? tramite.nombre || `Trámite ${state.previewIndex + 1}` : "Vista previa";
  els.previewPageInfo.textContent = `Pág. ${clamped} de ${total}`;
  els.btnPrevPage.disabled = clamped <= 1;
  els.btnNextPage.disabled = clamped >= total;

  els.previewStatus.textContent = "Renderizando página...";
  els.previewStatus.hidden = false;

  try {
    if (!state.pdfDoc) {
      const pdfjs = await ensurePdfJs();
      state.pdfDoc = await pdfjs.getDocument({ data: state.pdfBytes.slice() }).promise;
    }
    const page = await state.pdfDoc.getPage(clamped);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = els.previewCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: ctx, viewport }).promise;
    els.previewStatus.hidden = true;
  } catch (err) {
    els.previewStatus.textContent = `No se pudo renderizar la vista previa: ${err.message}`;
    els.previewStatus.hidden = false;
  }
}

function openPreview(index) {
  const tramite = state.tramites[index];
  if (!tramite || !state.pdfBytes) return;
  state.previewIndex = index;
  const start = Number(tramite.pagina_inicio) || 1;
  els.previewDialog.showModal();
  renderPreviewPage(start);
}

els.btnPreviewClose.addEventListener("click", () => els.previewDialog.close());
els.btnPrevPage.addEventListener("click", () => renderPreviewPage(state.previewPage - 1));
els.btnNextPage.addEventListener("click", () => renderPreviewPage(state.previewPage + 1));

els.btnSetStart.addEventListener("click", () => {
  const t = state.tramites[state.previewIndex];
  if (!t) return;
  t.pagina_inicio = state.previewPage;
  if (t.pagina_fin < t.pagina_inicio) t.pagina_fin = t.pagina_inicio;
  renderTramitesTable();
  els.previewDialog.close();
});

els.btnSetEnd.addEventListener("click", () => {
  const t = state.tramites[state.previewIndex];
  if (!t) return;
  t.pagina_fin = state.previewPage;
  if (t.pagina_inicio > t.pagina_fin) t.pagina_inicio = t.pagina_fin;
  renderTramitesTable();
  els.previewDialog.close();
});

// Fallback for browsers without closedby="any" (modern-web-guidance: light-dismiss-a-dialog)
if (!("closedBy" in HTMLDialogElement.prototype)) {
  els.previewDialog.addEventListener("click", (event) => {
    if (event.target !== els.previewDialog) return;
    const rect = els.previewDialog.getBoundingClientRect();
    const isContent =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!isContent) els.previewDialog.close();
  });
}

async function handleDownloadOne(tramite, index, button) {
  setGlobalError("");
  const start = Number(tramite.pagina_inicio);
  const end = Number(tramite.pagina_fin);
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 1 ||
    end < start ||
    (state.totalPaginas && end > state.totalPaginas)
  ) {
    setWarning("Revisá el rango de páginas de este trámite antes de descargarlo.");
    return;
  }

  try {
    button.disabled = true;
    const res = await callWorker("splitOne", {
      tramite,
      index,
      prefijo: els.optPrefijo.value.trim(),
    });
    downloadBlob(new Blob([res.buffer], { type: "application/pdf" }), res.filename);
  } catch (err) {
    setGlobalError(`No se pudo generar el PDF individual: ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

async function handleExportMap(format) {
  if (state.tramites.length === 0) return;
  setGlobalError("");
  try {
    const res = await callWorker("exportMap", {
      tramites: state.tramites,
      format,
    });
    const mime =
      format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
    const base = state.fileName.replace(/\.pdf$/i, "") || "expediente";
    downloadBlob(new Blob([res.text], { type: mime }), `mapa_${base}.${format}`);
  } catch (err) {
    setGlobalError(`No se pudo exportar el mapa: ${err.message}`);
  }
}

async function handleSplit(outputMode) {
  if (state.tramites.length === 0) return;
  setGlobalError("");
  els.resultBox.hidden = true;

  let dirHandle = null;
  if (outputMode === "folder") {
    try {
      dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (err) {
      if (err?.name === "AbortError") return;
      setGlobalError(`No se pudo abrir la carpeta: ${err.message}`);
      return;
    }
  }

  els.progressBox.hidden = false;
  els.progressBar.value = 0;
  els.progressPct.textContent = "0%";
  els.progressLabel.textContent = "Separando...";

  try {
    setBusy(true);
    const res = await callWorker("split", {
      tramites: state.tramites,
      options: getSplitOptions(outputMode),
    });

    els.progressBar.value = 100;
    els.progressPct.textContent = "100%";

    const base = state.fileName.replace(/\.pdf$/i, "") || "expediente";

    if (outputMode === "zip") {
      const zipName = `${base}_tramites.zip`;
      downloadBlob(new Blob([res.zipBuffer], { type: "application/zip" }), zipName);
      els.progressBox.hidden = true;
    } else if (dirHandle) {
      els.progressLabel.textContent = "Guardando archivos...";
      for (const f of res.files) {
        const fileHandle = await dirHandle.getFileHandle(f.name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(f.buffer);
        await writable.close();
      }
      els.progressBox.hidden = true;
    }

    const verificacion =
      res.problemas && res.problemas.length > 0
        ? ` · Advertencias: ${res.problemas.join("; ")}`
        : " · Verificado";
    els.resultBox.textContent = `${res.count} PDF${res.count === 1 ? "" : "s"} (${res.archivos.length} archivos)${verificacion}`;
    els.resultBox.hidden = false;
  } catch (err) {
    setGlobalError(`Error al separar el expediente: ${err.message}`);
  } finally {
    setBusy(false);
  }
}

// --- Event Listeners ---
els.dropzone.addEventListener("click", () => els.pdfInput.click());
els.dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    els.pdfInput.click();
  }
});

els.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropzone.classList.add("is-dragover");
});
els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("is-dragover");
});
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("is-dragover");
  const file = e.dataTransfer?.files?.[0];
  if (file) handlePdfFile(file);
});

els.pdfInput.addEventListener("change", () => {
  const file = els.pdfInput.files?.[0];
  if (file) handlePdfFile(file);
  els.pdfInput.value = "";
});

els.btnChangePdf.addEventListener("click", () => els.pdfInput.click());
els.btnRedetect.addEventListener("click", () => {
  if (state.fileName) runDetection();
});
els.optModo.addEventListener("change", () => {
  if (state.fileName) runDetection();
});
els.optAgrupar.addEventListener("change", () => {
  if (state.fileName) runDetection();
});
els.optIniciales.addEventListener("change", () => {
  if (state.fileName) runDetection();
});
els.optSinFecha.addEventListener("change", () => {
  if (state.fileName) runDetection();
});

els.btnImportMap.addEventListener("click", () => els.mapInput.click());
els.mapInput.addEventListener("change", () => {
  const file = els.mapInput.files?.[0];
  if (file) handleImportMap(file);
});

els.btnExportJson.addEventListener("click", () => handleExportMap("json"));
els.btnExportCsv.addEventListener("click", () => handleExportMap("csv"));

els.btnAddRow.addEventListener("click", () => {
  const last = state.tramites[state.tramites.length - 1];
  const nextStart = last ? Math.min(state.totalPaginas || 1, Number(last.pagina_fin) + 1) : 1;
  state.tramites.push({
    nombre: `Trámite ${state.tramites.length + 1}`,
    categoria: "Sin clasificar",
    pagina_inicio: nextStart,
    pagina_fin: state.totalPaginas || nextStart,
    fecha: "",
    hora: "",
    archivo: "",
  });
  renderTramitesTable();
});

els.btnSplitZip.addEventListener("click", () => handleSplit("zip"));
els.btnSplitFolder.addEventListener("click", () => handleSplit("folder"));

if (typeof window.showDirectoryPicker === "function") {
  els.btnSplitFolder.hidden = false;
}

// PWA Install Prompt
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  els.btnInstall.hidden = false;
});

els.btnInstall.addEventListener("click", async () => {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  await state.deferredInstallPrompt.userChoice;
  state.deferredInstallPrompt = null;
  els.btnInstall.hidden = true;
});

// PWA File Handling API
if ("launchQueue" in window) {
  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams.files?.length) return;
    const handle = launchParams.files[0];
    const file = await handle.getFile();
    if (file) handlePdfFile(file);
  });
}

// Register Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Non-fatal in restricted/non-HTTPS contexts
    });
  });
}

// Pre-warm engine silently in background
callWorker("init")
  .then(() => {
    state.engineReady = true;
  })
  .catch((err) => {
    setGlobalError(`No se pudo inicializar el entorno: ${err.message}`);
  });
