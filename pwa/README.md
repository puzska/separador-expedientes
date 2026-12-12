# Separador de Expedientes · PWA (Módulo CITARA)

Aplicación Web Progresiva (PWA) **100% local y offline** que ejecuta
[`separador_expediente.py`](../separador_expediente.py) directamente en el
navegador usando **Pyodide** (Python en WebAssembly) + `pypdf`, con vista previa
de páginas vía `pdf.js`.

Ningún expediente se sube a internet: la lectura, detección de trámites, vista
previa, corte de PDFs y armado del ZIP/índices ocurre íntegramente en la memoria
del navegador.

## Probar en local

```bat
python -m http.server 8080 -d pwa
```

## Despliegue en tu VPS (100% autocontenido, sin CDNs externos)

1. Sincronizá el motor Python y descargá los runtimes locales (`pyodide`, `pypdf`, `pdfjs-dist`):

```bash
python scripts/sync_pwa.py
python scripts/vendor_vps.py
# Opcional: copiá Inter-Variable.woff2 y Lora-Variable.woff2 en pwa/fonts/
```

2. Levantá con Docker + Nginx (incluye MIME `.wasm`/`.webmanifest`, gzip y caché):

```bash
docker build -t separador-citara ./pwa
docker run -d --name separador-citara -p 8080:80 --restart unless-stopped separador-citara
```

3. Poné tu proxy inverso (Caddy / Nginx / Traefik) delante con **HTTPS** (necesario para instalar la PWA y habilitar Service Worker en producción).

Si preferís servir sin Docker, apuntá tu servidor Nginx a la carpeta `pwa/` usando las directivas de [`pwa/nginx.conf`](./nginx.conf).
