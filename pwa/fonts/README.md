# Fuentes locales del Sistema de Diseño Boreal

Colocá aquí los archivos de fuentes de CITARA para eliminar por completo
cualquier consulta externa a Google Fonts:

- `Inter-Variable.woff2` (interfaz)
- `Lora-Variable.ttf` o `Lora-Variable.woff2` (wordmark y encabezados editoriales)

Mientras no estén presentes en esta carpeta, la PWA carga `Inter` y `Lora`
desde Google Fonts y el Service Worker (`sw.js`) los cachea localmente para
uso offline.
