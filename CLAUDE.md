# Braier CRM

CRM instalable (PWA) de Braier Propiedades (inmobiliaria, Córdoba, Argentina). Gestiona propiedades, leads (personas), cruces lead↔propiedad (matches), publicaciones en portales, faltantes por propiedad y cambios.

> **El repo es PÚBLICO.** No subir acá: nombres de propietarios, teléfonos, claves (service_role, CRM_SECRET), ni el documento de traspaso completo. Lo privado vive en Google Drive: Google Doc **"Traspaso braier-crm"** (raíz del Drive de Uriel). Leerlo con el conector de Drive cuando haga falta contexto de negocio, propietarios, nombres de propiedades o pendientes detallados.

## Stack y archivos

- JS plano, sin build: `index.html`, `app.js` (constantes `VERSION`, `ZONAS`, `PUB_L`, `waNumber`), `leadparse.js` (parser de leads por texto/dictado), `lavoz.js` (import CSV de La Voz), `sw.js` (service worker, nombre de caché `CACHE`), `manifest.webmanifest`.
- Publicado en GitHub Pages desde `main`: https://braieruriel.github.io/braier-crm/
- Base de datos: **Supabase**, proyecto "paginaweb" (fuente de verdad). El CRM habla directo con la clave **anon** (pública, está bien en `app.js`) + login de usuario admin. Tablas `crm_*` solo para admins (RLS con `is_braier_admin()`).
- Web pública (https://braierpropiedades.com) vive en otro repo y lee `braier_properties` / `braier_property_images`. **No renombrar columnas** de esas tablas.
- Planilla "Base de Datos" y Google Docs por propiedad son **copias** generadas por Apps Script; nunca se editan a mano. **El CRM manda.**

## Cómo publicar un cambio

1. Subir `VERSION` en `app.js` y el nombre de caché en `sw.js` (hoy `crm-braier-v59`, versión 1.43.0).
2. Probar con datos falsos (mocks), **nunca contra la base real**.
3. Commit y push. Trabajar en la rama `claude/...` de la sesión; a `main` solo con OK explícito de Uriel (publica solo en GitHub Pages).

## Reglas obligatorias

- Idioma: **español rioplatense (voseo)**. Respuestas cortas y directas; tablas o esquemas antes que texto corrido.
- Uriel **no entiende código, GitHub ni Supabase**: explicar con palabras simples, paso a paso. Dicta por voz desde iPad (puede venir sin mayúsculas ni puntuación): interpretar con criterio.
- **Nunca nombrar propiedades por códigos internos** (V01, BP-0031, A32...). Usar el nombre interno ("Sarmiento 3G", "departamento 6 de Tamar", "casa de Puerto del Águila"). Lista de nombres en el Doc de Drive.
- **Pedir confirmación explícita** antes de escribir en la base real, borrar o hacer cambios masivos.
- **Evitar pasos manuales** para Uriel (pegar scripts, SQL, Apps Script). Resolver solo o decir qué falta.
- Nunca pedirle contraseñas. Nunca poner `service_role` ni secretos en el código.
- Propietarios: **solo interno**, jamás visibles en la web ni para clientes. Al externo nunca se le pasan nombre ni teléfono del lead.
- Barrios, no zonas: cada propiedad lleva su **barrio**; "Noroeste/Sur/Centro" son solo botones atajo que tildan varios barrios.
- Publicaciones y Faltantes: solo propiedades Disponibles y Reservadas.
- "Cartera propia" siempre es la primera sección de Propiedades.
- **Datos inciertos: nunca suponer ni inventar.** Si un dato no está confirmado, poner "Consultar" o dejar el campo vacío (decisión de Uriel, 11/12/2026). Mascotas en alquileres: "Consultar" salvo que esté confirmado.

## Modelo de datos (resumen)

`crm_offer_details` (1 fila por propiedad+operación), `crm_people` (leads), `crm_person_offers`, `crm_person_notes`, `crm_external_listings` (captaciones externas), `crm_matches`, `crm_changes`, `crm_publications`, `crm_drive_fotos`, `crm_sync_*` (sincronización planilla/Docs). `crm_push_subs` (celulares con avisos activados). `crm_ad_map` (reglas título/código de aviso → propiedad; un trigger de `crm_people` vincula solo los leads nuevos en `crm_person_offers`: para sumar un aviso o un código de Zona Prop alcanza con agregar una fila, sin tocar la app). Funciones: `crm_update_offer`, `crm_ingest_lead`, `crm_match_run`, `crm_sync_pull/ack`, `is_braier_admin()`.

## Pendientes (por prioridad; detalle en el Doc de Drive)

1. **Barrios** (listo para empezar acá): sumar "Las Palmas", "Alto Alberdi", "General Paz" a `ZONAS`; pasar Propiedades, Ficha y Personas a barrios con botones atajo; revisar leads que buscan "Zona Sur".
2. Pantalla **Propietarios** (CRM 1.18.0) hecha en la rama `claude/project-thread-pa2hq0` (commit 13832b4), sin publicar; falta crear la tabla `crm_owners` + `crm_offer_details.owner_id` en la base.
3. Tasaciones de la web al CRM; responsable por cuenta (SQL pendientes).
4. Zona Prop: leer "Tu contacto busca", correr cada 15 min.
5. Backup diario de leads y notas; seguridad (usuario propio para Bernardo, funciones ejecutables por anon).
6. Ideas CRM: agenda de visitas, respuestas guardadas de WhatsApp, reactivación de leads (los que ya tuvieron 5 contactos y quedan sin fecha), gráficos de origen y oferta vs demanda.

**Seguimiento automático de leads (1.27.0):** la base le pone sola la próxima acción y la fecha a cada lead (`crm_people.proxima_accion` / `proxima_fecha`, con `proxima_auto=true` si la puso el sistema). Reglas en la función `crm_agenda_next`: nuevo → "Escribirle" el mismo día; contactado → "Seguimiento" a los 3, 7 y 14 días según cuántos WhatsApp/llamadas se anotaron; visita → "Preguntarle cómo le fue" al día siguiente; cerrado/descartado/duplicado/no interesado → nada. Se reprograma con triggers (lead nuevo, cambio de estado, nota de tipo whatsapp/llamada); una fecha puesta a mano se respeta. A las 9:00 (pg_cron `crm-agenda-9am`) `crm_agenda_push()` manda a cada celular, por `crm-push` (v6, categoría "Agenda"), los leads vencidos o de hoy de su responsable (los sin responsable van a Uriel). Inicio ("Para hoy") muestra solo lo de quien usa el celular (sus leads y los sin responsable si es Uriel) y hasta 15.

**Avisos de cambios (1.19.0):** notificaciones push silenciosas cuando el otro usuario cambia algo. Ajustes → "Avisos de cambios" (solo anda con el CRM instalado en la pantalla de inicio en iPhone/iPad). Cada dispositivo guarda quién lo usa (`crm-viewer`: uriel/papa) y la app manda la cabecera `x-crm-viewer`; un trigger de `crm_changes` anota `viewer` y otro llama por `pg_net` a la Edge Function `crm-push`, que manda el aviso a los demás dispositivos. Las claves (VAPID y la clave interna del trigger) las genera la función y viven en la bóveda de Supabase: no están en el repo. Cambios muestra "Nuevo" y un número en la pestaña.

**Avisos de revisión (1.24.0):** la caja "Revisá los números" de la Ficha (controles `numCheck` en `app.js`: alquiler, primer mes, gestión 5% de 24 meses y expensas del texto de Condiciones) tiene un botón "Avisarle a Bernardo/Uriel". Inserta una fila en `crm_changes` con `categoria='Aviso'`; el mismo trigger de siempre la manda a `crm-push` (v2), que muestra "te pide que revises algo" y abre la ficha en Condiciones. Para que le llegue, el otro celular tiene que tener activados los avisos y elegido su nombre.

**Info nueva y Ficha compacta (1.25.0):** arriba de cada Ficha hay una caja "Info nueva" donde Bernardo o Uriel pegan o dictan lo que les pasaron. Se guarda al instante en `crm_info_nueva` (`estado` pendiente/ordenada/descartada, `resultado`, `autor` uriel/papa) y muestra "Recibido". Si lo manda Bernardo se inserta además una fila en `crm_changes` con `categoria='Info nueva'` y `crm-push` (v3) le avisa a Uriel. Claude ordena lo pendiente a demanda o programado: lee `crm_info_nueva` con `estado='pendiente'`, lee el estado actual de la propiedad, aplica solo lo que el texto dice (sin pisar ediciones manuales), anota antes→después en `crm_changes`, marca `ordenada` con un `resultado` corto y le avisa a Bernardo. Lo dudoso queda "Consultar". Rutina paso a paso: `docs/ordenar-info-nueva.md`; se aplica con `crm_info_apply(id, oferta, detalle, resultado[, estado])` (solo service_role/base), que registra antes→después firmado "Claude · Info nueva" y avisa a quien la mandó (`crm-push` v4, categoría 'Info ordenada'). Programada 8:43, 15:43 y 19:43 (hora Córdoba). La Ficha se compactó: línea única de datos principales (se abre con "Editar"), Descripción comercial y Condiciones con botón grande de Copiar y "Ver todo", y "Más datos" plegable (Comodidades, Mascotas, Propietario, Notas, Publicación).

**Preguntas importantes (1.26.0):** Claude le deja a Bernardo (o a Uriel) una pregunta con botones cuando una duda puede hacer que se le diga algo falso a un cliente (precio, expensas, requisitos, fecha en que se libera, datos publicados; no por detalles menores). Vive en `crm_preguntas` (`pendiente → respondida → aplicada`); se crea con `crm_pregunta_crear` y se aplica la respuesta con `crm_pregunta_aplicar` (solo service_role/base, firmado "Claude · Pregunta"). La app la muestra en una caja arriba de la Ficha, en Inicio y con "❓ Pregunta" en la lista; al contestar se anota una fila `categoria='Respuesta'` en `crm_changes` y `crm-push` (v5) avisa a la otra persona. Reglas de cuándo preguntar: `docs/ordenar-info-nueva.md`.

**Consultas de la web (19/12/2026):** la web (repo `Moises-dev08/braier`, Netlify) llama a `braier_web_contacto(p jsonb)` (anon, security definer, tope 30/h) cuando alguien consulta por una propiedad (pide nombre y WhatsApp antes de abrir WhatsApp), pide tasación o deja su propiedad. Crea o suma a la persona en `crm_people` (origen "Web", `created_by='web'`, tasación/propietario con tipo "Propietario"), la vincula en `crm_person_offers` y avisa a todos por `crm-push` (v7, categoría "Web"). La tasación también queda en `braier_appraisals`. La web oculta lo que en el CRM está "A confirmar", filtra por barrios con atajos y arma `/sitemap.xml` sola.

**Rediseño de la web (19/12/2026):** portada con Alquilar/Comprar y tipos en botones, tarjetas grandes con efecto vidrio, una tarjeta por propiedad (venta+alquiler juntas), ficha con íconos y barra fija "Consultar". `braier_web_facets()` (v2) le da a la web mascotas, antigüedad, `ingreso_inmediato` (si `disponible_desde` dice "Inmediato") y `bajo_precio` (último cambio de 'Precio' de los últimos 30 días fue una baja): con eso salen los cartelitos "Nueva", "Bajó de precio" e "Ingreso inmediato". `braier_web_contacto` acepta además `tipo='busqueda'` ("Avisame si aparece algo así"): crea la persona con su búsqueda cargada (tipos, barrios, dormitorios, presupuesto; si ya existía solo completa lo vacío) y avisa "Pidió aviso de búsqueda (web)". **Barrio en las tarjetas:** título = tipo + barrio solo si el barrio del CRM es claro; si es una zona general ("Zona Sur…", "Parque Industrial / Monte Cristo"), "Otra" o vacío, va la calle o el lugar (nunca inventar). Por eso conviene cargar en el CRM el barrio real de cada propiedad. Ficha de la web: recuadro de datos compacto de vidrio montado sobre la foto, descripción con secciones plegables armadas desde los títulos en MAYÚSCULAS y las viñetas (•) del texto del CRM, mapa con etiquetas de vidrio. Portada: Todas/Alquilar/Comprar/Temporario en una fila, tipos en 2 renglones con botón "Filtros", y redes en una barrita lateral al bajar.

Los puntos que requieren aplicar SQL en Supabase pueden fallar desde sesiones web (el aviso de permiso de DDL se cancela solo): probar primero con un cambio chico.

**Vidrio líquido oscuro del CRM (1.43.0, 20/12/2026):** en modo oscuro, fondo gris con celeste petróleo difuminado (`.bgfx::before`) y luces suaves quietas (`.bgfx::after`) para que el vidrio cambie al deslizar. Burbujas de vidrio **gris ahumado, más oscuras que el fondo**, según importancia: paneles grandes (`.fpanel`) los más transparentes, tarjetas y cajas (`.g`/`.card`) intermedias, botones y filtros los más oscuros; lo elegido va en vidrio claro; botones principales e interesados en petróleo oscuro. Decisión de Uriel: las burbujas nunca del mismo color que el fondo y nunca celestes. Encabezado: franja de vidrio oscuro con línea de luz abajo; menú de abajo oscuro con buen contraste. Propiedades, Captaciones, Publicaciones, Faltantes, Propietarios y Personas tienen secciones, buscador y filtros dentro de un panel flotante (`.fpanel`); en Propiedades, "Propietario" va al lado del buscador. Ficha: foto de portada arriba (`fotoUrl`, achicada por el servicio de imágenes de Netlify de la web) con el panel de datos montado encima (operación, estado, Fotos, interesados, nombre, ubicación, precio y expensas), fondo con los colores de la foto difuminados (`.famb`) y, al deslizar, la foto y su color se mueven más lento que los paneles (parallax en `app.js`; no corre en modo liviano ni con movimiento reducido). Si la foto no carga, la ficha queda sin foto. El modo claro no cambia de colores.
