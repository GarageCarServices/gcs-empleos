# Portal de empleos de Garage Car Services

Sitio estático de reclutamiento en español de El Salvador. El HTML público se genera con Python y puede alojarse en GitHub Pages. La administración usa los tres JSON de `data/` y la API REST de GitHub directamente desde el navegador. No hay base de datos, backend, Supabase ni recepción de candidaturas en este repositorio.

**Estado actual:** implementación local. La plaza de Mecánico automotriz es un borrador incompleto. `siteUrl`, formulario real y detalles de la plaza siguen pendientes. No se ha creado repositorio remoto ni publicado el sitio. La compilación de producción debe fallar hasta completar esos datos.

La identidad visual usa el logo oficial suministrado por el propietario en `src/assets/img/gcs-logo.png`. El PNG conserva su transparencia y sus colores. La paleta del portal y del panel toma negro `#000000`, verde `#018C49`, amarillo dorado `#DFD321` y gris `#747474` del archivo; para texto y botones se usa un verde más oscuro `#006236` que mejora el contraste. La página de inicio muestra el logo de forma prominente y todas las páginas conservan el nombre textual de la empresa.

## Probar localmente

Requiere Python 3.11+ y Node.js 20+ para las pruebas del panel. No hay paquetes que instalar.

```powershell
python scripts/validate.py --preview
python scripts/build.py --preview
python scripts/serve_preview.py
```

Abrir `http://localhost:8000/gcs-empleos/` y `http://localhost:8000/gcs-empleos/admin/`. El servidor monta la salida bajo la misma ruta de proyecto que usará Pages. En el panel, «Ingresar a simulación» carga una API local en memoria; no solicita PAT y los cambios se pierden al recargar. `preview/` contiene borradores con `noindex`, sin `JobPosting` ni sitemap. El comando `python scripts/build.py` genera `docs/` solo cuando la configuración de producción es válida y se indica `--repo OWNER/REPO` o `GITHUB_REPOSITORY`.

Para reproducir la prueba de ruta sin el servidor auxiliar: copia `preview/` como subdirectorio `gcs-empleos/` de una carpeta temporal y ejecuta `python -m http.server 8000 --directory RUTA_TEMPORAL` desde cualquier terminal. Abre `http://localhost:8000/gcs-empleos/`; no uses `file://`.

```powershell
python -m unittest discover -s tests
npm run test:admin
python scripts/validate.py
python scripts/build.py --repo OWNER/REPO
```

Los últimos dos comandos **fallan hoy de forma prevista** por la URL y la oferta pendientes. Los fixtures de pruebas simulan una oferta activa sin escribir en `data/` ni publicar contenido de ejemplo.

## Fuente de datos y estados

Los únicos datos editables del portal están en `data/empresa.json`, `data/configuracion.json` y `data/vacantes.json`. UTF-8, dos espacios y salto de línea final. El generador rechaza datos activos incompletos, URLs inseguras, IDs o slugs duplicados y fechas inválidas. `draft` no produce página pública. `active` produce una página de detalle si no venció. `closed` y `active` con `validThrough` alcanzado dejan de generar HTML y salen del sitemap; Pages responderá 404 para la URL retirada. Cada convocatoria nueva necesita ID y slug nuevos, aunque el cargo sea el mismo. No cambies `datePosted` para simular una reapertura.

`application` hereda cada campo de `empresa.contact` cuando vale `null`; `false` desactiva un canal de manera explícita. La ubicación hereda los campos de `empresa.location` salvo los reemplazados en la vacante. Usa `No se exige` para estudios o experiencia únicamente si la empresa lo confirma. `responsibilities`, `skills`, `conditions` y `benefits` son listas. `salary` es `null` salvo importe publicable autorizado: `{ "currency": "USD", "value": 750, "unitText": "MONTH" }` o rango numérico con `minValue` y `maxValue`. El ejemplo de formato **no representa una oferta de GCS**. `directApply` se deja en `null` hasta comprobar que el flujo cumple las pautas de Google.

La fecha original admite `AAAA-MM-DD` o fecha y hora ISO con offset `-06:00`. `validThrough` y `updatedAt` requieren fecha y hora con ese offset. El vencimiento se evalúa en `America/El_Salvador`. La tarea diaria recompila sin editar JSON. Un cierre manual se conserva como historial en la fuente; la eliminación de un registro no borra su historial Git.

## Usar el panel cuando exista el repositorio autorizado

El panel `/admin/` es HTML público y no constituye una zona privada. GitHub autoriza las escrituras. El token se mantiene solo en memoria de la pestaña, se borra del campo al entrar y la sesión termina al salir, recargar o tras 15 minutos sin actividad. No uses equipos compartidos. La CSP de una meta HTML y Pages ofrecen defensa parcial, no el aislamiento de un backend.

1. En GitHub, abre **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Elige solo el repositorio de este portal, una expiración corta y permisos **Contents: Read and write**, **Actions: Read**; Metadata: Read se añade automáticamente. No habilites Workflows, Administration ni otros repositorios. Una organización puede exigir aprobación del token.
2. Abre `/admin/`, pega el PAT en el campo de contraseña y entra. No lo compartas por chat, correo, README, logs o formularios. La lectura del repositorio público no demuestra escritura; el primer guardado real confirmará si el permiso funciona.
3. En **Vacantes**, crea o edita borradores. Completa información auténtica, previsualiza localmente y confirma el funcionamiento de los canales antes de publicar. Publicar, cerrar, reactivar y eliminar exigen confirmación. Duplicar deja ID, slug y fecha pendientes. El panel usa SHA para evitar sobreescrituras silenciosas.
4. En **Datos generales**, cambia los valores heredables. Puede seleccionar una imagen versionada o subir una imagen PNG/JPEG/WebP de hasta 1 MiB con proporción de 0.75 a 2.5. La subida y la actualización del JSON son dos commits; si falla la segunda operación, selecciona la imagen ya subida y reintenta. No se borran imágenes automáticamente.
5. En **Publicación**, configura la URL HTTPS completa y el token **público** de verificación de Search Console. El cambio de URL requiere escribirla nuevamente. Comprueba el estado del workflow y luego verifica la página HTTP: un commit y un workflow exitoso son estados distintos.

Para renovar, genera otro PAT con los mismos permisos y revoca el anterior en GitHub. Ante 401, revisa vencimiento; ante 403, permisos, aprobación o límites; ante 409/422, vuelve a leer los cambios remotos antes de confirmar otra escritura. GitHub Contents API no ofrece transacciones entre los tres archivos; la CI vuelve a validar el conjunto. Si la rama `main` exige PR, el guardado directo del panel no funcionará hasta que el propietario decida un flujo compatible; no desactives protecciones sin autorización.

Como contingencia, se puede editar los tres JSON directamente en GitHub, conservando estructura y fechas. Revisa el resultado de Actions. Para recuperar un cambio, usa el historial de commits del archivo y restaura el contenido correcto mediante un nuevo commit; después reejecuta el workflow desde Actions si hace falta. Nunca guardes CV, notas privadas, sueldos confidenciales ni credenciales en JSON: en un repositorio público también son visibles los borradores y los commits anteriores.

## Preparar publicación, sin ejecutarla todavía

1. Confirmar propietario y nombre real del repositorio. Poner en `configuracion.siteUrl` la URL HTTPS exacta con ruta y barra final. En un Pages de proyecto debe coincidir con `https://OWNER.github.io/REPO/`. El build fija propietario, repo y rama `main` en el panel; el visitante no puede cambiarlos.
2. Completar el formulario externo real, o WhatsApp autorizado; confirmar que una persona sin sesión puede postular. No enviar candidaturas de prueba sin autorización. Completar descripción, funciones, estudios, experiencia, horario, fecha original y ubicación de la plaza. Si se usa un enlace prellenado, comprobarlo antes de guardarlo.
3. Ejecutar `python scripts/validate.py`, `python scripts/build.py --repo OWNER/REPO`, `python -m unittest discover -s tests` y `npm run test:admin`. Revisar que `docs/` solo contenga HTML, CSS, JS, imágenes públicas autorizadas, `.nojekyll`, sitemap y archivos originales de `verification/`.
4. Tras autorización, subir a `main`. En **Settings → Pages → Build and deployment**, elegir **GitHub Actions** como fuente. `deploy.yml` es el único workflow que publica; se ejecuta por push, manualmente y cada día a las 00:23 hora salvadoreña aproximada. Si falla la validación, queda la publicación anterior. Para reintentar, usa **Actions → Publicar portal → Run workflow**, sin crear commits artificiales.
5. Verificar portada, detalle, CSS, sitemap y 404 con solicitudes HTTPS reales, también en móvil. Revisar `robots.txt` en la raíz del **host**, no dentro de `/gcs-empleos/`. El sitio de proyecto no necesita un `robots.txt` propio para ser rastreado.

`validate.yml` prueba los pull requests y los pushes. Los borradores se prueban con una vista local; el build de producción del push se bloquea mientras falten datos. Los workflows usan acciones oficiales con versiones revisadas durante la implementación; deben revisarse otra vez antes de habilitar Pages.

## Google Empleos

Una oferta activa completa recibe un `JobPosting` en el HTML original de su detalle, con descripción visible equivalente, canonical y sitemap. La portada, 404, borradores y panel no lo reciben. Esta implementación busca elegibilidad técnica, sin garantizar indexación o posición.

Después de publicar, crea en [Search Console](https://search.google.com/search-console/) una propiedad de **prefijo de URL** con la URL completa del proyecto. El propietario puede proporcionar el token de etiqueta HTML, que se guarda en `configuracion.googleSiteVerification`, o copiar sin cambios su archivo `google...html` a `verification/`. Verifica la propiedad, envía `sitemap.xml`, prueba la oferta pública en [Rich Results Test](https://search.google.com/test/rich-results) e inspecciona su URL. Comprueba avisos con datos auténticos.

La [Indexing API](https://developers.google.com/search/apis/indexing-api/v3/using-api?hl=es-419) es opcional y queda pendiente de autorización y credenciales seguras. No se llama desde el sitio ni el panel. Una integración futura debe comparar publicaciones exitosas, comprobar HTTP antes de notificar y conservar reintentos; sin ella, usa sitemap y Search Console. Nunca subas claves privadas de Google al repositorio.

Referencias: [Google JobPosting](https://developers.google.com/search/docs/appearance/structured-data/job-posting?hl=es-419), [políticas de datos estructurados](https://developers.google.com/search/docs/appearance/structured-data/sd-policies?hl=es), [GitHub Pages con workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [Contents API](https://docs.github.com/en/rest/repos/contents) y [PAT](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).

## Datos pendientes

Indispensables para activar: propietario/repo o URL final, enlace real de formulario o WhatsApp autorizado, descripción y funciones, confirmación de estudios y experiencia, horario/jornada, fecha original y confirmación de que el canal permite postular. Opcionales: cierre, sueldo publicable, dirección exacta, beneficios y verificación de Search Console. El logo y los colores corporativos ya están incorporados. La autorización para publicar sigue pendiente.

Comprobado localmente: vista previa, salida de fixtures activos, JSON-LD, sitemap, expiración, 404 generado, validaciones Python/JS, API simulada y codificación UTF-8. Pendiente de una URL real: HTTP público, formulario sin autenticación, Rich Results Test, Search Console, rastreo e indexación. Revisión visual de navegador y teclado: pendiente de comprobación manual.
