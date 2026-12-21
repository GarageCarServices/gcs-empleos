# AGENTS.md — Portal de empleos de Garage Car Services

## 1. Misión y contexto

Desarrollar un portal público de reclutamiento de Garage Car Services (GCS), taller automotriz ubicado en Soyapango, departamento de San Salvador, El Salvador. El portal debe poder alojarse como sitio estático en GitHub Pages y publicar ofertas individuales elegibles para Google Empleos (Google for Jobs), mediante datos estructurados `JobPosting` en el HTML original.

La primera plaza será **Mecánico automotriz**. El negocio ya dispone de un formulario de postulación externo; el portal debe dirigir a ese formulario y ofrecer WhatsApp como canal alternativo configurable, sin crear otro sistema de recepción de candidatos. Debe ser fácil agregar futuras plazas, por ejemplo administrativas, sin rehacer el sitio.

El objetivo es lograr la elegibilidad técnica y facilitar el rastreo, no garantizar la inclusión ni una posición específica en Google. Google Business Profile es un canal complementario, no un sustituto de esta implementación.

## 2. Instrucciones de trabajo para Codex

- Inspecciona primero el repositorio y conserva cualquier código, identidad visual o configuración existente que sea útil.
- Implementa el sitio completo, no te limites a describirlo. Trabaja por fases y verifica cada fase antes de avanzar.
- Prioriza HTML5, CSS y JavaScript mínimo (opcional). El contenido y los datos estructurados deben estar presentes en el HTML entregado por el servidor, sin depender de JavaScript del navegador.
- Utiliza Python 3.11+ con biblioteca estándar para generar las páginas estáticas a partir de archivos JSON. No uses frameworks SPA, backend, base de datos, dependencias de pago ni servicios de IA en ejecución. El panel administrativo sí utiliza JavaScript nativo y la API REST de GitHub directamente desde el navegador; no depende de Supabase ni de otros servicios de autenticación. Esta es una decisión inicial de arquitectura; si el repositorio ya usa un generador estático compatible, conserva esa solución y documenta los cambios.
- Todo en español de El Salvador (`es-SV`), moneda USD cuando aplique y zona horaria `America/El_Salvador` (UTC-06:00).
- No inventes salario, horario, prestaciones, requisitos, dirección exacta, fechas, logo, enlaces ni credenciales. Los datos faltantes deben identificarse en la configuración o en el README, nunca mostrarse como información real.
- Separa borradores de publicaciones activas. No publicar vacantes de ejemplo o incompletas, ni incluirlas en el sitemap de producción.
- No crear repositorios remotos, cambiar permisos, publicar, habilitar servicios de pago ni realizar acciones externas sin autorización del usuario. Puedes preparar código, pruebas y configuración local para ello.
- Usa los recursos oficiales de la sección 13; revisa si cambian sus especificaciones durante la implementación.

## 3. Funcionalidad y diseño

### 3.1 Página de inicio

- Encabezado con nombre de GCS y logotipo oficial cuando se proporcione; mientras tanto, usar el nombre textual, sin inventar un logotipo.
- Título «Trabaja con nosotros», breve presentación institucional (sin afirmaciones no verificadas), listado de vacantes abiertas y enlaces a las páginas individuales.
- Cada tarjeta muestra título, ubicación, modalidad presencial y tipo de jornada si se confirma, y un enlace HTML real «Ver vacante».
- Cuando no haya ofertas activas, mostrar «Actualmente no tenemos plazas disponibles» sin anunciar plazas inexistentes.
- No colocar datos `JobPosting` en el listado, en la portada ni en una página de búsqueda. El marcado corresponde únicamente a páginas de detalle de una oferta.

### 3.2 Página individual de vacante

Una URL pública, permanente y única por convocatoria. Ejemplo:

`https://USUARIO.github.io/gcs-empleos/vacantes/mecanico-automotriz/`

`USUARIO` es un marcador, no un usuario real. Si posteriormente se vuelve a abrir el mismo puesto como una convocatoria genuinamente nueva, usar un identificador y URL distintos; no rejuvenecer la fecha de una oferta existente.

Mostrar: título real del puesto, empresa, ubicación, descripción, funciones, requisitos de estudios y experiencia, habilidades, horario, modalidad, condiciones laborales confirmadas, fecha original y fecha de cierre cuando exista, y botones de postulación mediante formulario oficial y/o WhatsApp, según los canales habilitados. El usuario debe poder leer la oferta sin autenticarse.

Al menos un canal de postulación debe ser visible, funcional y directamente accesible desde la oferta. WhatsApp usa `https://wa.me/NUMERO?text=MENSAJE_CODIFICADO`, con número internacional sin signo + ni espacios y mensaje personalizado codificado; solo usar números reales autorizados. Si el formulario admite selección de plaza, utilizar una URL prellenada únicamente cuando haya sido confirmada y probada. No aceptar datos personales en el sitio estático, no utilizar parámetros con información personal y no publicar CV ni respuestas del formulario en GitHub.

### 3.3 Interfaz

Diseño sobrio, profesional y responsive. Usar variables CSS para colores, tipografía y espaciado. De forma provisional, fondo claro, encabezado oscuro y un color de acento discreto; reemplazar por identidad visual oficial cuando se proporcione. No inventar imágenes corporativas. Usar una tipografía del sistema, contraste accesible, foco visible, navegación por teclado, etiquetas semánticas, textos alternativos en imágenes y diseño cómodo en pantallas móviles. Evitar publicidad, carruseles innecesarios y animaciones pesadas.

### 3.4 Estados de vacante

| Estado | Comportamiento |
|---|---|
| `draft` | Datos editables, no se genera página pública ni entrada en sitemap. |
| `active` | Si está completa y no ha expirado, generar HTML con `JobPosting`, enlace de postulación y entrada en sitemap. |
| `closed` | Retirar oferta y enlace del listado, eliminar el HTML público y excluir del sitemap. |
| Expirada | Derivar del estado activo y `validThrough` cuando se alcanza la fecha/hora de cierre; tratar igual que cerrada. |

La política predeterminada es eliminar físicamente las páginas cerradas para que respondan HTTP 404. No redirigirlas automáticamente a la portada. Si el propietario pide conservar un archivo histórico, mostrar claramente «Convocatoria cerrada», quitar `JobPosting` y el CTA, excluirlo del listado activo y notificar el cambio a Google con `URL_UPDATED` (opcionalmente `noindex` si se desea retirar del índice). No bloquear el rastreo de una URL cerrada con robots.txt.

## 4. Arquitectura del repositorio

Arquitectura acordada: portal y administración alojados en el mismo GitHub Pages; JSON versionados como fuente de verdad; GitHub REST API para escribir los cambios con un token del administrador y GitHub Actions para generar y desplegar el sitio. No usar Supabase, bases de datos, OAuth con servidor, ni otros servicios para administrar vacantes. El uso de Google Search Console y, opcionalmente, Indexing API se limita al SEO.

```text
gcs-empleos/
├── AGENTS.md
├── README.md
├── .gitignore
├── data/
│   ├── empresa.json
│   ├── vacantes.json
│   └── configuracion.json
├── src/
│   ├── templates/
│   │   ├── home.html
│   │   ├── job.html
│   │   └── 404.html
│   ├── admin/
│   │   ├── index.html
│   │   ├── admin.js
│   │   ├── github-api.js
│   │   ├── validation.js
│   │   └── admin.css
│   └── assets/
│       ├── css/styles.css
│       └── img/
├── scripts/
│   ├── build.py
│   ├── validate.py
│   └── notify_indexing.py   # opcional, si se configura
├── tests/
│   ├── test_build.py
│   └── admin/              # pruebas del panel con API simulada
├── verification/
├── docs/                   # salida generada local, ignorada en Git
└── .github/workflows/
    ├── validate.yml        # pull requests, sin permisos de escritura
    └── deploy.yml          # compilación, despliegue y vencimientos
```

Usar `main` como rama inicial y **GitHub Actions como única fuente de publicación de Pages**, no `main`/`docs`. `docs/` es salida local de compilación, no fuente versionada. Construir desde cero en directorio temporal, validar y sustituir únicamente la salida generada. Incluir `.nojekyll`, copiar archivos auténticos de `verification/`, publicar `/admin/` y los recursos públicos necesarios; nunca publicar JSON fuente, AGENTS.md, pruebas ni secretos como artefactos del sitio. El repositorio público, sin embargo, hace que los JSON fuente, borradores y commits sean visibles en GitHub: no confundir su exclusión del sitio con privacidad. No guardar datos de candidatos, notas privadas, sueldos confidenciales ni credenciales en esos archivos.

Migrar los archivos de versiones previas (`config/site.json`, `data/jobs/*.json`) si existen, conservando sus datos e identificadores. No mantener dos fuentes de verdad. El panel siempre opera sobre los tres JSON de `data/` y los recursos gráficos autorizados.

## 5. Configuración y fuente de datos

Los tres archivos siguientes son la fuente única de información. Usar nombres de campos estables y documentados, UTF-8, indentación de dos espacios y salto de línea final. El esquema técnico se mantiene en inglés para facilitar la correspondencia con Schema.org; la interfaz siempre en español. Añadir validación compartida por contrato y pruebas de paridad entre Python y JavaScript.

### 5.1 `data/empresa.json`

```json
{
  "schemaVersion": 1,
  "organization": {
    "name": "Garage Car Services",
    "sameAs": null,
    "logoPath": null
  },
  "location": {
    "addressLocality": "Soyapango",
    "addressRegion": "San Salvador",
    "addressCountry": "SV",
    "streetAddress": null,
    "postalCode": null
  },
  "contact": {
    "email": null,
    "formEnabled": true,
    "formUrl": null,
    "whatsappEnabled": false,
    "whatsappNumber": null,
    "whatsappMessage": "Hola, estoy interesado en aplicar a la plaza de {title}."
  },
  "socialLinks": {"facebook": null, "instagram": null}
}
```

### 5.2 `data/configuracion.json`

```json
{
  "schemaVersion": 1,
  "siteName": "Garage Car Services | Empleos",
  "siteUrl": null,
  "locale": "es-SV",
  "timeZone": "America/El_Salvador",
  "googleSiteVerification": null
}
```

`siteUrl` contiene la URL HTTPS completa, incluida ruta y barra final. No inferirla sin identificar el repositorio. Generar enlaces con el prefijo correcto; canonical, sitemap, `sameAs` y logo de JSON-LD son absolutos. `sameAs` solo si se confirma. El token de verificación HTML de Search Console es público, no una clave privada. Los parámetros de repositorio/branch del panel se fijan durante build a partir del repositorio real (o configuración local explícita), sin posibilidad de redirigir el token a otro host; no son secretos ni datos editables ordinarios del panel.

### 5.3 `data/vacantes.json`

```json
{
  "schemaVersion": 1,
  "jobs": [
    {
      "id": "GCS-MEC-001",
      "slug": "mecanico-automotriz",
      "status": "draft",
      "title": "Mecánico automotriz",
      "openings": 1,
      "datePosted": null,
      "validThrough": null,
      "updatedAt": null,
      "employmentType": null,
      "workMode": "presencial",
      "location": null,
      "summary": null,
      "responsibilities": [],
      "education": null,
      "experience": null,
      "skills": [],
      "schedule": null,
      "conditions": [],
      "benefits": [],
      "salary": null,
      "application": {
        "formEnabled": null,
        "formUrl": null,
        "whatsappEnabled": null,
        "whatsappNumber": null,
        "whatsappMessage": null
      },
      "directApply": null
    }
  ]
}
```

`null` en `application` significa heredar del valor general; `false` deshabilita explícitamente el canal; un valor concreto reemplaza el valor por defecto. Mostrar en el panel el valor efectivo y si es heredado. Para la ubicación, heredar o reemplazar explícitamente campos permitidos. Los mensajes admiten únicamente sustituciones conocidas como `{title}` y `{id}`; no ejecutar expresiones. En la interfaz mostrar el número de plazas si está confirmado, sin generar páginas duplicadas por cantidad.

Validar identificadores y slugs únicos, seguros y estables; no permitir `../`, espacios ni caracteres de ruta inesperados. No reutilizar slugs de convocatorias eliminadas: asignar sufijo de convocatoria o verificar historial antes de publicar. Validar fechas ISO 8601 reales, fecha original no futura al activar, cierre posterior a publicación. Fecha de cierre con offset local, p. ej. `2027-01-31T23:59:59-06:00` (solo ejemplo). `updatedAt` se modifica únicamente por cambios reales. La fecha de publicación no debe cambiar al editar; en la primera publicación mediante el panel se puede sugerir la fecha local actual para aprobación explícita del administrador, sin falsear la fecha real de una convocatoria previa.

Para activar, exigir descripción real, funciones, requisitos (o confirmación de que no se exigen), jornada/horario, ubicación, fecha original y al menos un canal de postulación efectivo habilitado y válido. Formulario HTTPS sin secretos; WhatsApp internacional válido (El Salvador: 503 más ocho dígitos, si corresponde). El administrador confirma que los canales funcionan; no realizar envíos de prueba automáticos. No publicar enlaces ficticios. Salario opcional, omitirlo por completo si no se autoriza publicar; no guardar el monto confidencial en el JSON público. Tipo de empleo, fecha de cierre y logo se incluyen solo cuando correspondan. El borrador inicial no es publicable todavía.

`build.py --preview` genera salida local separada con borradores identificados y sin `JobPosting`, `noindex` y sin sitemap público. Producción falla ante vacante activa no expirada incompleta o URL base inválida. Validar también cambios de configuración general contra todas las ofertas activas antes de permitir guardarlos desde el panel. Los datos de muestra se mantienen en fixtures, no en publicaciones.

## 6. HTML y datos estructurados de Google Empleos

### 6.1 Requisitos de marcado

Usar JSON-LD con `@context: https://schema.org` y `@type: JobPosting` dentro de `<script type="application/ld+json">` en el HTML generado de cada vacante abierta. Un solo `JobPosting` por página individual.

| Propiedad | Regla |
|---|---|
| `title` | Obligatoria. Nombre del puesto, sin empresa, ubicación, publicidad ni palabras añadidas para SEO. |
| `description` | Obligatoria. Descripción completa en HTML con párrafos/listas, coherente con el texto visible. |
| `datePosted` | Obligatoria. Fecha original real de la convocatoria en ISO 8601. |
| `hiringOrganization` | Obligatoria. `Organization` con nombre GCS; incluir `sameAs` y `logo` solo si se confirman. |
| `jobLocation` | Obligatoria para esta plaza presencial. `Place` → `PostalAddress`, con `addressCountry: SV`, localidad Soyapango, región San Salvador y dirección más precisa cuando se confirme. |
| `validThrough` | Obligatoria si la convocatoria tiene fecha de cierre. Omitir cuando no existe. |
| `identifier` | Recomendable. `PropertyValue` con nombre del empleador y código estable. |
| `employmentType` | Recomendable. Ej.: `FULL_TIME` o `PART_TIME`, únicamente si corresponde. |
| `baseSalary` | Recomendable si se puede publicar la remuneración real. No estimar. |
| `directApply` | Opcional. `true` solo cuando el flujo de postulación real sea directo y cumpla las pautas; omitir si no se ha comprobado. |
| `url` | Opcional para identificar la URL canónica de la oferta. No usar el enlace del formulario como URL de la oferta. |

No agregar `jobLocationType: TELECOMMUTE` ni `applicantLocationRequirements` para esta vacante presencial. Mostrar en la página toda la información relevante incluida en el marcado. No añadir ubicaciones falsas ni salarios ocultos. El logotipo, si se proporciona, debe ser rastreable, con formato de imagen admitido y proporción ancho/alto de 0.75 a 2.5; su visualización depende de Google.

### 6.2 Plantilla HTML de referencia obligatoria

El siguiente bloque es una plantilla de implementación, no una página lista para publicar. Los marcadores `{{...}}` deben resolverse en el proceso de compilación. Codex debe utilizar, por ejemplo, `string.Template` adaptando los marcadores o un renderizador propio mínimo, y comprobar que no quedan marcadores en la salida. El JSON se genera con un serializador, no concatenando cadenas manualmente.

```html
<!doctype html>
<html lang="es-SV">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{PAGE_TITLE}}</title>
  <meta name="description" content="{{META_DESCRIPTION}}">
  <meta name="robots" content="index,follow">
  <link rel="canonical" href="{{CANONICAL_URL}}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{{PAGE_TITLE}}">
  <meta property="og:description" content="{{META_DESCRIPTION}}">
  <meta property="og:url" content="{{CANONICAL_URL}}">
  <meta property="og:locale" content="es_SV">
  <link rel="stylesheet" href="{{STYLES_URL}}">
  {{OPTIONAL_FAVICON_AND_OG_IMAGE}}
  <script type="application/ld+json">
  {{JOB_POSTING_JSON}}
  </script>
</head>
<body>
  <a class="skip-link" href="#contenido">Ir al contenido</a>
  <header>
    <a href="{{HOME_URL}}">Garage Car Services</a>
  </header>
  <main id="contenido">
    <nav aria-label="Ruta de navegación">
      <a href="{{HOME_URL}}">Todas las vacantes</a>
    </nav>
    <article>
      <h1>{{JOB_TITLE}}</h1>
      <p>Garage Car Services</p>
      <p>{{LOCATION_TEXT}}</p>
      <p>Modalidad: {{WORK_MODE}}</p>
      <p>Publicación: <time datetime="{{DATE_POSTED_ISO}}">{{DATE_POSTED_LABEL}}</time></p>
      {{OPTIONAL_EMPLOYMENT_TYPE_AND_CLOSING_DATE}}
      <section aria-label="Descripción del puesto">
        {{JOB_DESCRIPTION_HTML}}
      </section>
      {{OPTIONAL_SALARY_HTML}}
      <section aria-labelledby="postulacion">
        <h2 id="postulacion">¿Cómo postularte?</h2>
        {{APPLICATION_CHANNELS_HTML}}
      </section>
    </article>
  </main>
  <footer><p>Garage Car Services · Soyapango, El Salvador</p></footer>
</body>
</html>
```

Ejemplo de estructura de `JOB_POSTING_JSON` (los marcadores se sustituyen con valores reales, o se omiten cuando son opcionales):

```json
{
  "@context": "https://schema.org",
  "@type": "JobPosting",
  "title": "Mecánico automotriz",
  "description": "{{JOB_DESCRIPTION_HTML}}",
  "identifier": {
    "@type": "PropertyValue",
    "name": "Garage Car Services",
    "value": "GCS-MEC-001"
  },
  "datePosted": "{{DATE_POSTED_ISO}}",
  "hiringOrganization": {
    "@type": "Organization",
    "name": "Garage Car Services"
  },
  "jobLocation": {
    "@type": "Place",
    "address": {
      "@type": "PostalAddress",
      "addressLocality": "Soyapango",
      "addressRegion": "San Salvador",
      "addressCountry": "SV"
    }
  },
  "url": "{{CANONICAL_URL}}"
}
```

Añadir condicionalmente `employmentType`, `validThrough`, `directApply`, `baseSalary`, `hiringOrganization.sameAs`, `hiringOrganization.logo`, `streetAddress` y `postalCode` cuando se disponga de datos comprobados. Nunca dejar `null`, cadenas vacías ni marcadores dentro de propiedades de JSON-LD opcionales.

Ejemplo de estructura para salario mensual real, solo cuando se autorice publicar el importe (valores de marcador, no una oferta salarial):

```json
{
  "baseSalary": {
    "@type": "MonetaryAmount",
    "currency": "USD",
    "value": {
      "@type": "QuantitativeValue",
      "minValue": "{{MINIMO_NUMERICO}}",
      "maxValue": "{{MAXIMO_NUMERICO}}",
      "unitText": "MONTH"
    }
  }
}
```

Los valores salariales generados deben ser números JSON, no cadenas. Si hay un único importe usar `value` numérico en vez de `minValue`/`maxValue`. Utilizar unidad válida según el período real (`HOUR`, `DAY`, `WEEK`, `MONTH`, `YEAR`).

### 6.3 Generación segura y coherente

- Construir una sola descripción HTML desde los datos de la oferta y reutilizarla como texto visible y como `description` JSON-LD. Incluir allí el salario/condiciones si se publican. Evitar duplicarlos visualmente si ya se muestran en otra sección.
- Escapar textos y atributos HTML con `html.escape`, validar esquemas de URL y generar el JSON mediante `json.dumps(..., ensure_ascii=False)`. Escapar caracteres `<`, `>` y `&` del JSON como secuencias Unicode para impedir que una cadena cierre el elemento script; el JSON parseado debe preservar el HTML original. No aplicar escape HTML con entidades `&quot;` al JSON serializado.
- Generar títulos, metas y canonical únicos para cada convocatoria. El título SEO sí puede contener puesto, ubicación y empresa; el `title` de `JobPosting` no.
- No generar JSON-LD mediante JavaScript del cliente. `View Page Source` y una solicitud HTTP simple deben mostrar el contenido completo.
- Agregar el token real de Search Console al `<head>` de la portada con `<meta name="google-site-verification" content="TOKEN_REAL">` solo cuando el propietario lo facilite. Preservarlo entre compilaciones.

## 7. Rastreo, sitemap y SEO técnico

Generar `docs/sitemap.xml` en UTF-8 con el espacio de nombres `http://www.sitemaps.org/schemas/sitemap/0.9`, URLs absolutas canónicas de la portada y de las ofertas activas. Incluir `<lastmod>` únicamente con fechas confiables de modificación real. Excluir borradores, cerradas, expiradas, 404, previews, administración y URLs externas de formularios o WhatsApp. Ejemplo ilustrativo:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://USUARIO.github.io/gcs-empleos/</loc></url>
  <url><loc>https://USUARIO.github.io/gcs-empleos/vacantes/mecanico-automotriz/</loc></url>
</urlset>
```

Atención con `robots.txt`: en GitHub Pages de proyecto, la URL empieza por `/gcs-empleos/`. Google solo utiliza el `robots.txt` de la raíz del host (`https://USUARIO.github.io/robots.txt`), no el situado en `/gcs-empleos/robots.txt`. Verificar que el archivo de raíz, si existe, permita rastrear la ruta del portal. Si se controla la raíz del host (o se usa dominio propio), publicar allí un archivo válido, sin sobrescribir reglas de otros sitios. Ejemplo para raíz dedicada exclusivamente al portal:

```text
User-agent: *
Allow: /
Sitemap: https://USUARIO.github.io/gcs-empleos/sitemap.xml
```

No es imprescindible tener robots.txt propio para indexar. En un sitio de proyecto basta con rastreo permitido y envío del sitemap desde Search Console. No declarar que el robots.txt del subdirectorio controla Googlebot. Mantener HTTPS, enlaces HTML rastreables, una sola URL canónica por página, respuestas 200 para vacantes activas, 404 para retiradas y ninguna etiqueta `noindex` en ofertas activas. La página 404 sí puede incluir `noindex` y no debe tener `JobPosting`.

## 8. Pruebas y criterios técnicos

Implementar y documentar estos comandos (o equivalentes si se conserva otra arquitectura):

```bash
python scripts/build.py --preview
python scripts/build.py
python scripts/validate.py
python -m unittest discover -s tests
```

Para simular la ruta del proyecto, preparar un directorio temporal con la salida bajo `gcs-empleos/` y servir su directorio padre mediante `python -m http.server 8000 --directory RUTA_TEMPORAL`. Verificar `http://localhost:8000/gcs-empleos/`. Documentar el comando exacto en README. No limitar la prueba a abrir los archivos con `file://`.

Las pruebas automatizadas deben verificar:

- Datos requeridos y fechas válidas, identificadores y slugs únicos, URL base HTTPS y al menos un CTA válido; omisión de datos opcionales desconocidos.
- Una página por vacante abierta, una sola entidad `JobPosting` por detalle y ninguna en portada/404/borradores.
- JSON-LD sintácticamente válido, propiedades obligatorias completas, correspondencia de descripción, título, fecha, ubicación y salario con lo visible; ausencia de datos falsos o marcadores.
- Enlaces internos y recursos existentes, incluyendo rutas bajo `/gcs-empleos/`; canonical absoluto y coherente con el sitemap; ausencia de `noindex` en activas.
- Fechas y expiración con hora local, cierre manual, eliminación de archivos obsoletos tras recompilar y exclusión del sitemap. Inyectar una fecha de referencia fija en las pruebas para que sean reproducibles.
- Protección contra inyección de HTML/JSON-LD usando textos que contengan caracteres especiales; conservación de la verificación de Search Console al recompilar.
- Diseño móvil y escritorio, navegación por teclado, legibilidad y funcionamiento sin JavaScript. Si no se dispone de navegador automatizado, indicar la prueba manual pendiente.
- Prueba de formulario externo (si está habilitado) desde sesión sin autenticar: confirmar que se abre y permite postular, sin enviar candidaturas de prueba sin autorización.

Crear un flujo CI que ejecute validación, compilación y pruebas ante pull requests y cambios relevantes. La salida no se versiona. Comprobar además el panel con una API simulada según la sección 14. No autorizar despliegues si falla una prueba crítica. Separar fixtures de pruebas de datos productivos.

## 9. Publicación en GitHub Pages

Una vez autorizado por el propietario:

1. Crear o utilizar un repositorio público `gcs-empleos`. Confirmar que su nombre y propietario coinciden con `siteUrl`. Revisar que no se exponga información privada en ningún archivo ni en el historial.
2. Completar datos reales de la plaza, configurar formulario y/o WhatsApp, generar `docs/` localmente y ejecutar pruebas.
3. Subir los cambios a `main`.
4. En GitHub: Settings → Pages → Build and deployment → Source → GitHub Actions. Habilitar y ejecutar el workflow `deploy.yml` definido en la sección 10.3.
5. Activar HTTPS si está disponible y verificar la URL pública proporcionada por GitHub. Ajustar `siteUrl` si difiere y volver a generar.
6. Comprobar la portada, detalles, sitemap, archivos CSS y 404 mediante solicitudes HTTPS reales; revisar robots.txt del host y comprobar los enlaces en móvil.

GitHub Pages ofrece alojamiento estático en repositorios públicos con GitHub Free, sujeto a sus condiciones y límites. Mantener este proyecto como portal informativo de contratación de personal, sin ventas, pagos, SaaS, ni tratamiento de datos de candidatos en GitHub. La adecuación del uso debe revisarse según las condiciones vigentes; si el alcance comercial cambia o el alojamiento no resulta admisible, conservar el mismo sitio y desplegarlo en otro hosting estático autorizado.

## 10. Google Search Console y Google Empleos

### 10.1 Verificación e indexación inicial (necesita la cuenta del propietario)

1. Abrir https://search.google.com/search-console/ con la cuenta que administrará el sitio.
2. Añadir una propiedad de **prefijo de URL** con la URL completa publicada, incluyendo HTTPS, `/gcs-empleos/` y barra final. No elegir una propiedad de dominio `github.io` que no se controla.
3. Elegir verificación por etiqueta HTML: proporcionar el token real al agente para incorporarlo al `<head>` de la portada. Alternativamente, facilitar el archivo de verificación original y copiarlo a la raíz publicada del proyecto mediante `verification/`. No modificar su nombre ni contenido. Volver a desplegar y hacer clic en «Verificar».
4. En Sitemaps, enviar la URL `https://USUARIO.github.io/gcs-empleos/sitemap.xml` (sustituir con URL real). Confirmar que Google puede leerlo.
5. Abrir https://search.google.com/test/rich-results y probar la URL pública individual de la vacante. Debe detectar una oferta de empleo sin errores críticos. Corregir los avisos que puedan resolverse con información auténtica.
6. En Search Console, usar Inspección de URLs para la portada y cada detalle. Ejecutar la prueba de URL publicada, verificar que el HTML y los recursos estén disponibles y solicitar indexación.
7. Supervisar el estado de indexación, el informe de ofertas de empleo/resultados enriquecidos cuando se encuentre disponible, los errores y las acciones manuales. Comprobar búsquedas como «empleo de mecánico en Soyapango» sin considerar una búsqueda aislada como prueba de indexación.

El marcado es condición de elegibilidad para esta experiencia de búsqueda, no garantía de indexación ni de aparición. La solicitud manual y el sitemap son mecanismos de descubrimiento; no sustituyen las políticas de contenido.

### 10.2 Indexing API de Google (integración opcional recomendada)

Google recomienda utilizar la Indexing API para comunicar rápidamente altas, cambios y bajas de páginas de empleos, además de mantener un sitemap general. Preparar instrucciones y, si el usuario autoriza esta fase, un script `scripts/notify_indexing.py` con ejecución local o desde un flujo de CI protegido. No introducir llamadas a esta API en el HTML ni en JavaScript del navegador.

Configuración externa:

- Crear un proyecto de Google Cloud bajo control del propietario y habilitar Web Search Indexing API.
- Crear una cuenta de servicio, concederle acceso de propietario delegado a la propiedad verificada de Search Console según los requisitos oficiales y configurar autenticación OAuth 2.0 con alcance `https://www.googleapis.com/auth/indexing`.
- Preferir credenciales de corta duración/federación de identidad si el entorno lo permite; en caso de usar una clave de cuenta de servicio, guardarla exclusivamente en un almacén seguro o GitHub Actions Secrets, nunca en el repositorio, HTML o logs. No solicitar que el usuario pegue claves privadas en el chat.
- Cualquier dependencia adicional para autenticar (por ejemplo, `google-auth`) debe quedar aislada del generador estático y documentada. Respetar cuotas y permisos vigentes.

Enviar peticiones autenticadas a:

```text
POST https://indexing.googleapis.com/v3/urlNotifications:publish
Content-Type: application/json
Authorization: Bearer <TOKEN_OAUTH>
```

Alta o modificación de una vacante publicada:

```json
{"url":"https://USUARIO.github.io/gcs-empleos/vacantes/mecanico-automotriz/","type":"URL_UPDATED"}
```

Retirada de vacante (solo después de verificar que devuelve 404/410 o que ya no es indexable mediante `noindex`):

```json
{"url":"https://USUARIO.github.io/gcs-empleos/vacantes/mecanico-automotriz/","type":"URL_DELETED"}
```

Si se mantiene una página histórica rastreable e indexable sin `JobPosting`, utilizar `URL_UPDATED`. No llamar a la API para la portada ni para URLs ajenas a las ofertas admitidas. No enviar solicitudes antes de confirmar el despliegue correcto y la accesibilidad real de cada URL; manejar respuestas, reintentos razonables por errores transitorios, límites y registro de estado sin secretos. Una respuesta satisfactoria de la API no confirma que Google ya haya indexado la URL.

Si no hay credenciales o permisos, mantener indexación manual por Search Console y documentar la integración como pendiente. No bloquear el desarrollo del portal por esta opción.

### 10.3 Automatización de publicación y vencimientos (obligatoria)

Crear `deploy.yml` como workflow único de publicación de Pages. Disparadores: `push` a `main`, `workflow_dispatch` y `schedule` diario (por ejemplo, `23 6 * * *`, 00:23 hora de El Salvador; puede retrasarse). Los commits creados desde el panel con el PAT del administrador deben disparar la ejecución por `push`. No usar `GITHUB_TOKEN` para generar commits esperando activar otro workflow automáticamente. No modificar los JSON desde la tarea programada: la expiración se deriva de `validThrough` al compilar y también en el panel. La vacante puede seguir con `status: active` en origen pero debe mostrarse como vencida y quedar fuera de la publicación. El propietario puede cerrarla posteriormente para conservar el historial.

Usar acciones oficiales mantenidas de checkout, setup-python, configure-pages, upload-pages-artifact y deploy-pages; verificar versiones vigentes antes de fijarlas. Job de compilación con `contents: read`; job de despliegue con `pages: write` y `id-token: write`, entorno `github-pages`, `needs` del build y concurrencia para evitar despliegues fuera de orden. No publicar desde pull requests. Ejecutar validación y pruebas, generar salida limpia y subir únicamente `docs/`. No desplegar si hay errores; conservar la última publicación exitosa e informar que los cambios nuevos siguen pendientes. Documentar cómo reintentar desde Actions sin generar commits artificiales.

Tras desplegar, comprobar URLs y sitemap, con reintentos acotados por propagación. Si se habilita Indexing API, detectar altas/cambios/bajas comparando la publicación anterior exitosa y la nueva, no solo el último commit (también hay vencimientos programados). Mantener un manifiesto público exclusivamente de URLs activas y hashes del contenido público, sin información privada, o un mecanismo equivalente durable. Recuperar el manifiesto anterior antes de desplegar, conservar eventos pendientes para reintento si falla la notificación y verificar HTTP antes de `URL_UPDATED`/`URL_DELETED`. Si falta historial, no inventar URLs retiradas. Registrar resultados sin credenciales. Sin API, usar sitemap y Search Console; el panel no debe anunciar que Google ya indexó una oferta.

## 11. Operación cotidiana

El flujo normal se realiza en `/admin/` según la sección 14, sin editar código ni ejecutar Codex:

- Crear: iniciar sesión con PAT, abrir «Nueva vacante», completar campos y guardar borrador. Previsualizar antes de publicar. La publicación cambia el estado a `active` y guarda el JSON; GitHub Actions genera y despliega.
- Editar: conservar identificador, slug y fecha original; actualizar solo datos reales. Mostrar confirmación de commit y estado de despliegue por separado.
- Duplicar: copiar contenido editable con nuevo identificador y slug, estado borrador y fechas nuevas pendientes de confirmar.
- Cerrar: marcar `closed`, conservar en historial, retirar página y sitemap en el siguiente despliegue. Comprobar 404 y notificar retirada si la API está habilitada.
- Reactivar: solo la misma convocatoria real, manteniendo su fecha original y corrigiendo una fecha de cierre vencida si corresponde; para una nueva convocatoria, duplicar con URL distinta y fecha real nueva.
- Eliminar: confirmación explícita con título/ID; retirar el registro del JSON, regenerar y retirar URL. El historial de Git puede conservar el registro eliminado. Recomendar cerrar en vez de eliminar cuando se necesite historial funcional.
- Cambiar datos generales, formulario, WhatsApp y logo desde sus módulos; validar efectos sobre todas las vacantes activas antes de guardar.
- Consultar estado de compilación y despliegue; si falla, corregir desde panel o GitHub. Cerrar sesión borra el token y los datos de sesión de memoria.

Documentar también cómo hacer estas operaciones directamente desde GitHub editando JSON como mecanismo de contingencia, incluyendo recuperación mediante historial Git y reejecución del workflow.

## 12. Plan de desarrollo, entregables y definición de terminado

### Fase 1 — Preparación

Inspeccionar repositorio, definir configuración y datos faltantes, preparar estructura, primer borrador y generador. Mostrar propuesta de interfaz funcional localmente aunque falten datos productivos.

### Fase 2 — Implementación

Construir portada y plantilla individual, estilos responsive, manejo de estados, JSON-LD, sitemap, canonical y 404. Implementar previsualización, validaciones, pruebas y CI. Construir los tres módulos del panel administrativo, integración REST simulada, manejo de sesión y validación de seguridad (sección 14).

### Fase 3 — Revisión del propietario

Solicitar de forma agrupada únicamente los datos todavía faltantes:

- Usuario/organización y repositorio GitHub (o URL final del portal).
- Enlace real del formulario existente, enlace prellenado si aplica, número de WhatsApp autorizado y mensaje general o por vacante.
- Descripción, funciones, requisitos de educación y experiencia, habilidades, jornada, horario, tipo de contratación y condiciones reales de la plaza.
- Fecha original de publicación, fecha de cierre si existe, salario publicable si se desea, dirección exacta si se desea divulgar y logo oficial/colores si están disponibles.
- Autorización para publicar y, tras publicación, token o archivo de verificación de Google Search Console.

No exigir datos opcionales para desarrollar la estructura. Mientras falten datos imprescindibles, dejar la vacante en `draft` y mostrar una previsualización no publicable. No inventar fechas ni utilizar automáticamente la fecha de hoy como fecha original.

### Fase 4 — Despliegue e indexación

Tras autorización, publicar el portal, comprobar HTTP/HTTPS, validar Rich Results Test, verificar Search Console, enviar sitemap, solicitar indexación y documentar pasos que el propietario deba realizar. Configurar cierre automático mediante GitHub Actions como parte del despliegue; integrar Indexing API solo con los permisos correspondientes. El propietario genera su PAT directamente en GitHub y lo prueba en el panel, sin compartirlo con Codex.

### Criterios de aceptación

- Código fuente completo, versionable, sin secretos ni datos personales.
- Panel `/admin/` funcional para los tres módulos, con CRUD JSON mediante REST, token solo en memoria, manejo de conflictos, confirmación de operaciones y seguimiento de despliegue; no requiere backend ni base de datos.
- Sitio estático funcional con diseño responsive y navegación entre portada y vacantes.
- Cada oferta activa tiene una URL pública propia, descripción real visible y postulación operativa.
- `JobPosting` válido presente en el HTML de cada detalle activo; no se incluye en páginas que no representan una vacante abierta.
- Canonical, sitemap, rutas y vencimientos correctos; pruebas automatizadas exitosas.
- README con configuración, previsualización, mantenimiento, publicación, verificación e indexación.
- Validación local comprobada y, cuando se disponga de URL pública, Rich Results Test sin errores críticos de elegibilidad, verificación en Search Console y sitemap procesable. Diferenciar comprobaciones realizadas de las pendientes.
- Entregar al propietario resumen de archivos creados/modificados, resultados reales de pruebas, URL si existe y pasos pendientes. No declarar indexación, verificación ni despliegue exitosos sin evidencia.

## 13. Documentación oficial de referencia

Documentación consultada el 21 de diciembre de 2026. Volver a comprobar antes de desplegar.

- Google — Datos estructurados de ofertas de empleo: https://developers.google.com/search/docs/appearance/structured-data/job-posting?hl=es-419
- Google — Políticas de datos estructurados: https://developers.google.com/search/docs/appearance/structured-data/sd-policies?hl=es
- Google — Crear y enviar sitemap: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap?hl=es
- Google — Especificación de robots.txt: https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec?hl=es-419
- Google — Solicitar nuevo rastreo: https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl?hl=es
- Google — Añadir propiedad en Search Console: https://support.google.com/webmasters/answer/34592?hl=es
- Google — Verificar propiedad: https://support.google.com/webmasters/answer/9008080?hl=es
- Google — Prueba de resultados enriquecidos: https://search.google.com/test/rich-results
- Google — Inicio rápido de Indexing API: https://developers.google.com/search/apis/indexing-api/v3/quickstart?hl=es-419
- Google — Requisitos previos de Indexing API: https://developers.google.com/search/apis/indexing-api/v3/prereqs?hl=es-419
- Google — Uso de Indexing API: https://developers.google.com/search/apis/indexing-api/v3/using-api?hl=es-419
- Schema.org — JobPosting: https://schema.org/JobPosting
- GitHub — GitHub Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages
- GitHub — Crear sitio Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- GitHub — Configurar fuente de publicación: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- GitHub — Límites de Pages: https://docs.github.com/es/pages/getting-started-with-github-pages/github-pages-limits

- GitHub — REST Contents API: https://docs.github.com/en/rest/repos/contents
- GitHub — Personal access tokens: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- GitHub — Workflows personalizados para Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- GitHub — REST Workflow Runs: https://docs.github.com/en/rest/actions/workflow-runs
- GitHub — REST Deployments: https://docs.github.com/en/rest/deployments/deployments

## 14. Panel administrativo GitHub-only (requisito aprobado)

### 14.1 Alcance y acceso

Publicar en `https://USUARIO.github.io/gcs-empleos/admin/`. HTML, CSS y JavaScript nativos, sin bibliotecas externas, scripts de terceros, CDN, analítica, backend ni almacenamiento de sesión persistente. El HTML del panel es accesible públicamente; la autorización de escritura la aplica GitHub, no una contraseña local ni ocultar la URL. Añadir `<meta name="robots" content="noindex,follow">`, excluir del sitemap y no bloquear con robots.txt si se quiere que Google lea `noindex`. No incluir `JobPosting` en el panel ni en sus vistas previas. No publicar información confidencial en el repositorio público.

Pantalla inicial: identificación del portal/repositorio y campo token tipo password, botón «Ingresar» y enlace a instrucciones oficiales para generar y revocar el PAT. No implementar registro de usuarios. El token es un Fine-grained Personal Access Token con acceso al repositorio específico, permiso **Contents: Read and write**, Metadata: Read (automático), y **Actions: Read** para seguimiento; si se consulta Deployments, agregar Deployments: Read solo si hace falta. Sin permisos de Workflows, administración del repositorio ni otros repositorios. Elegir expiración corta razonable; documentar renovación, revocación y posibles restricciones/approval de organización o protección de rama. Contents: write autoriza más archivos del repositorio que los JSON; la lista permitida de rutas del panel es una protección de la aplicación, no una restricción real del PAT. No solicitar el token en el chat, README, consola ni mediante formulario externo.

Verificar token con `GET /user` y acceso al repositorio objetivo con `GET /repos/{owner}/{repo}` y lectura de los tres JSON. Una lectura exitosa de un repo público no confirma permiso de escritura; solo un commit autorizado real confirma capacidad efectiva. Si la API informa permisos, mostrarlos; no simular escritura de prueba ni garantizarla antes de guardar. Mostrar el usuario devuelto y repositorio; bloquear las operaciones al detectar token inválido, caducado, pendiente de aprobación o acceso insuficiente.

Token mantenido exclusivamente en una variable de módulo/closure en memoria. No `localStorage`, `sessionStorage`, IndexedDB, cookies, query strings, URL fragment, archivos, logs, analítica o caché de service worker. Limpiar el input inmediatamente al iniciar sesión y limpiar sesión al salir/recargar; sugerir cierre por inactividad (15 minutos configurable en código), sin prometer borrado físico de memoria. Nunca transmitir el token salvo a `https://api.github.com` por HTTPS; usar `redirect: "error"`, `cache: "no-store"`, URL de destino fija y no seguir enlaces API arbitrarios. No guardar token en el estado visual. Evitar XSS: usar `textContent`, nodos DOM, validación de esquemas URL y escape; prohibir `innerHTML` con datos no confiables, `eval`, scripts inline y dependencias remotas. Añadir CSP restrictiva al HTML del panel (scripts y estilos locales, `connect-src https://api.github.com`, imágenes locales o las expresamente necesarias, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`); documentar límites de CSP por meta y de GitHub Pages, no prometer seguridad equivalente a un backend. No autenticar desde equipos compartidos ni abrir previews externas con credenciales. Mantener separación entre scripts públicos y administrativos.

### 14.2 Tres módulos

1. **Gestión de vacantes:** listado con búsqueda por título/ID, filtros por borrador/activa/cerrada/vencida y contadores; formulario crear/editar; duplicar, previsualizar, publicar, cerrar, reactivar y eliminar. Estado calculado por fecha de cierre en `America/El_Salvador`; historial de cerradas en el propio listado. Confirmación explícita de publicación, cierre y eliminación. Mostrar errores de validación junto al campo. Preservar datos de borradores al navegar dentro de la sesión; advertir cambios sin guardar. Publicación requiere al menos un canal válido. No mostrar sueldo no autorizado ni campos de prueba.
2. **Configuración general:** nombre, logo, ubicación, enlaces sociales, correo, formulario y WhatsApp predeterminados, mensajes. Permitir reemplazos por vacante e indicar herencia. Para logo, seleccionar recurso existente en `src/assets/img/` o subir PNG/JPEG/WebP validado con tamaño acotado (p. ej. 1 MiB, decisión técnica inicial), ruta segura y nombre nuevo sin sobrescribir inadvertidamente. Subir primero la imagen mediante API y después guardar referencia en `empresa.json`; informar si solo se completó la primera operación, permitir reintentar el segundo paso. No borrar activos gráficos automáticamente. Si no se implementa upload en la primera fase, permitir selección de un recurso ya versionado y completar upload antes de considerar terminado el alcance.
3. **Configuración de publicación:** URL pública, etiqueta pública de verificación Search Console, vista previa local de la vacante, checklist de campos `JobPosting`, enlace a Rich Results Test y Search Console, sitemap público, estado de última ejecución del workflow de despliegue y enlace al run. Cambiar `siteUrl` solo con confirmación reforzada y validación de coincidencia con la URL real/dominio aprobado, porque modifica canonical y sitemap. No permitir administrar credenciales Google desde el panel. No confundir validación local con aprobación de Google ni commit con despliegue finalizado.

### 14.3 API REST de GitHub: implementación

Fijar `owner`, `repo` y `branch` por configuración de build, nunca por URL o entrada controlada por un visitante. En local se podrá usar adaptador simulado sin credenciales. Los únicos paths JSON permitidos son `data/empresa.json`, `data/vacantes.json`, `data/configuracion.json`; recursos gráficos limitados a la carpeta indicada. No ofrecer un editor arbitrario de rutas, ramas, código o workflows. Usar versión REST soportada (p. ej. `2022-11-28`, verificar antes de implementar), `Accept: application/vnd.github+json` y `Authorization: Bearer TOKEN`.

Leer archivo con `GET /repos/{owner}/{repo}/contents/{path}?ref={branch}`. Guardar `sha` del blob y contenido original por archivo. Decodificar Base64 → bytes → UTF-8 con `TextDecoder`, comprobar `type: file`, analizar JSON y validar esquema. No confiar en datos de GitHub como HTML. Mantener el tamaño de JSON por debajo de 1 MiB para lectura estándar; informar si se alcanza.

Actualizar con `PUT /repos/{owner}/{repo}/contents/{path}` y cuerpo JSON equivalente a:

```json
{
  "message": "GCS empleos: actualizar vacante GCS-MEC-001",
  "content": "BASE64_DEL_JSON_UTF8",
  "sha": "SHA_DEL_BLOB_LEIDO",
  "branch": "main"
}
```

Codificar con `TextEncoder` y Base64 seguro para tildes/ñ/emojis, no `btoa` sobre Unicode directamente. No incluir token ni datos personales en mensajes de commit. Cada operación de vacante modifica un solo archivo `vacantes.json` mediante PUT; eliminar una oferta no significa llamar DELETE para borrar todo el archivo. La creación del archivo desde cero solo se permite en preparación autorizada, sin `sha`; en operación normal, un JSON ausente es error. Validar el conjunto de datos con las configuraciones actuales antes de guardar. No lanzar escrituras simultáneas desde el panel; deshabilitar botón mientras se procesa. En respuesta exitosa (200/201), obtener SHA actualizado y commit real; mostrar «Cambios guardados en GitHub; publicación pendiente» hasta verificar el despliegue. No efectuar guardados automáticos de cambios sin acción explícita del administrador.

Conflictos: si el archivo cambió respecto a la lectura, `sha` protege de sobrescritura; ante 409/422 u otra señal de conflicto, volver a leer y ofrecer comparar cambios y aplicar de nuevo tras confirmación. No sobrescribir automáticamente. Reconocer que Contents API no da transacciones entre archivos: recargar otros JSON antes de guardar, validar nuevamente en CI y mantener operaciones independientes; evitar dependencias en cambios simultáneos y documentar limitación. Tratar 401, 403 (incluye límites/permisos), 404, 409, 422, 429, red y 5xx con mensajes claros, respetar `Retry-After`/límites y no repetir escrituras ciegamente: si se pierde respuesta, volver a leer y comprobar si se aplicó. No hacer fallback a otro host ni exponer respuestas con credenciales.

Consultar runs con `GET /repos/{owner}/{repo}/actions/workflows/deploy.yml/runs?branch=main&per_page=...`; buscar `head_sha` del commit guardado o una revisión posterior comprobada que lo incluya, no asumir que el último run corresponde al cambio. Usar estados reales: pendiente/no localizado, en cola, en ejecución, fallido, cancelado, exitoso. Distinguir éxito del workflow de verificación HTTP; mostrar la URL de Actions y la fecha. Refrescar manualmente o con sondeo acotado y pausado cuando no se necesite; detener al salir. Si falta Actions: Read, mostrar enlace a Actions y estado desconocido. No iniciar workflows manualmente desde el panel con permisos adicionales: el propietario puede reintentar en GitHub. No solicitar al usuario desactivar protecciones de rama silenciosamente; si una política exige PR, documentar incompatibilidad con guardado directo y solicitar decisión antes de cambiarla.

### 14.4 Pruebas administrativas y criterios adicionales

- Adaptador REST simulado para desarrollar sin PAT y sin tocar repositorios reales. Pruebas de lectura, autenticación, creación, edición, duplicación, cierre, reactivación, borrado, configuración e historial; simular cambios concurrentes, errores HTTP y desconexiones.
- Prueba de UTF-8/Base64 y protección contra XSS con valores que incluyan etiquetas, atributos, `javascript:` y cierre de script. Prueba de que no hay credenciales en DOM tras ingreso, almacenamiento persistente, URL, logs ni peticiones a otros dominios. Probar logout y caducidad.
- Verificar coherencia de validaciones JS/Python, herencia por canal y uso real de la URL WhatsApp; desactivar ambos canales debe bloquear publicación. Verificar que cambiar defaults no invalida una oferta activa. La vista previa es local, no genera página indexable ni envía información a terceros.
- Probar un ciclo real solo tras autorización del propietario: crear borrador de prueba sin publicar, guardar, localizar commit y run, verificar que no figura públicamente, eliminar borrador y comprobar. Probar alta/cierre de oferta real únicamente con datos y autorización. No solicitar credenciales para escribir las pruebas.
- Comprobar que admin está alojado en el mismo GitHub Pages, no está en sitemap y no contiene datos `JobPosting`. Documentar que cualquier persona puede ver el HTML, pero GitHub exige permisos para escribir. No llamar «privado» al alojamiento del panel.
- README con creación y renovación de PAT paso a paso, permisos mínimos, uso de panel, solución de errores, publicación, revisión de Actions y recuperación desde Git. Entregar comprobaciones hechas y pendientes.

---

**Primera instrucción al iniciar en Codex:** lee este archivo completo, inspecciona el repositorio y comienza por las fases 1 y 2. Genera una versión local funcional; no esperes a tener el token de Google ni los datos opcionales. Identifica las decisiones tomadas y los datos indispensables pendientes antes de activar la primera vacante o publicar el portal.
