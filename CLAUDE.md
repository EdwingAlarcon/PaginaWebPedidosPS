# CLAUDE.md

Guía técnica para Claude Code / Codex al trabajar en este repositorio.
Para pendientes priorizados, ver `NEXT_STEPS.md`. Para instrucciones de
desarrollo/deploy paso a paso, ver `apps/rotulos/README.md`. Este archivo
es el handoff técnico: arquitectura, reglas que no romper y estado
reciente.

## Próxima mejora recomendada

Cuando Edwing pida continuar con las recomendaciones de producto, la
**Bandeja de despacho / Por despachar**, los **reportes más útiles para
negocio**, el **historial unificado por cliente** (pestañas Datos/Historial
en la ficha de cliente, con direcciones/teléfonos históricos y conteo de
rótulos) y las **alertas de clientes inactivos** (tarjeta en `Reportes`,
umbral de días editable, botón directo a WhatsApp) ya están implementados
y desplegados. También quedaron implementados la validación de calidad
antes de generar rótulo, el resumen post-guardar pedido, el fix de fechas
de negocio en zona Colombia, la exportación de resumen de compra por
cliente (WhatsApp/PDF/imagen, con identidad de marca Purple Shop) y el
numero de guía de rastreo por rótulo (envío por WhatsApp).
Pendientes y decisiones vigentes en `NEXT_STEPS.md`.

La recomendación grande post-importación quedó implementada en código el
2026-08-22:

- Spec:
  `docs/superpowers/specs/2026-08-22-operacion-post-importacion-design.md`
- Entregado: vista `/pedidos/importados`, mapa de alias para importación,
  detector de clientes duplicados en `Clientes`, reporte histórico
  2024/2025 en `Reportes`, comparador de backup JSON solo lectura en
  `Configuración`.
- Commits: `f7917be`, `8368d75`, `49699f8`, `ec9dbfe`, `b328576`.
- Restauración controlada Fase 1 implementada el 2026-08-22: preview servidor,
  auditoría en `backup_restore_runs`, backup previo obligatorio y ejecución
  explícita solo para `customers`, `labels` y `settings`. Requiere
  `BACKUP_RESTORE_ENABLED=true` y `BACKUP_RESTORE_ALLOWED_EMAILS` en servidor.
- `order_payments` se sumó a la restauración controlada el 2026-09-22 (aprobación
  explícita de Edwing, mismo mecanismo: `RESTORE_TABLE_CONFIG` en
  `src/lib/backup-restore.ts`). Backups previos a esa tabla (antes de
  `202609210001_create_order_payments.sql`) siguen siendo válidos: se tratan
  como tabla opcional en `validateFullBackupPayload`.
- `product_codes` (catálogo) se sumó a la restauración controlada el 2026-12-14 (aprobado por Edwing).
- **No implementar restauración automática/masiva de JSON** sin aprobación
  nueva de Edwing; pedidos, líneas, inventario y borrados siguen fuera de
  alcance.
- Diseño de restauración controlada:
  `docs/superpowers/specs/2026-08-22-restauracion-controlada-backup-json-design.md`;
  seguirlo por fases y no empezar por "restaurar todo".

Mantener el flujo de cierre preferido por Edwing: verificar, commit, push y
deploy siempre, salvo instrucción contraria explícita.

## Proyecto

Purple Shop — gestion de pedidos, clientes, productos/inventario y
generacion de rotulos de envio. La unica app del repo vive en
`apps/rotulos/` (Next.js 16 + TypeScript + Supabase, desplegada en
Vercel).

**Produccion:** https://purpleshoponline.vercel.app

## Arquitectura general

- **Next.js App Router**, rutas de pagina bajo `apps/rotulos/src/app/(app)/`
  (protegidas por `proxy.ts`) mas `login/`, `auth/callback/` (publicas)
  y `api/` (rutas de servidor, **no** cubiertas por el proxy — cada
  una valida sesion por su cuenta, ver mas abajo).
- **Capa de datos**: dos "stores" con la misma interfaz — uno respaldado en
  Supabase (`createSupabaseBusinessStore` / `createSupabaseInventoryStore`)
  y un fallback en `localStorage` (`createLocalBusinessStore`) que se usa
  solo si faltan las variables de Supabase (desarrollo sin backend). Ver
  `src/lib/business-store.ts` e `src/lib/inventory-store.ts`.
  `product_codes` (catalogo usado en pedidos/rotulos) y `products`
  (inventario con stock real) son tablas **distintas e independientes**.
- **Supabase**: Postgres + Auth (OAuth Microsoft) + RLS en todas las
  tablas, rol `authenticated` unicamente (sin acceso `anon`). Migraciones
  en `apps/rotulos/supabase/migrations/`, aplicadas en orden por nombre
  (timestamp).
- **PDF**: `src/lib/pdf.ts` usa `pdf-lib` (no navegador/Chromium headless).
  Coordenadas sincronizadas manualmente con `src/app/globals.css` para que
  preview y PDF coincidan.

## Convenciones importantes

- **Normalizacion a MAYUSCULA**: todo texto de usuario (nombres, direcciones,
  notas, etc.) se normaliza a mayuscula antes de persistir, via
  `src/lib/normalize.ts`. Riesgo aceptado: datos historicos previos a esa
  normalizacion no se reescriben retroactivamente.
- **Ubicacion Colombia**: Departamento -> Ciudad/Municipio; si la ciudad es
  Bogota, se pide ademas Localidad y Barrio/Sector. Componentes en
  `src/components/location-fields.tsx`.
- **`customer_snapshot`**: cada `order` guarda `customer_id` (FK a
  `customers`) *y* una copia `customer_snapshot` (jsonb) con los datos del
  cliente al momento del pedido. **Si el pedido esta vinculado por
  `customer_id`, la UI debe mostrar siempre el dato actual del cliente
  maestro**, no la copia vieja: `orders-table.tsx` sincroniza
  silenciosamente el snapshot al abrir `Pedidos` si detecta que quedo
  desactualizado, y `customer-edit-form.tsx` sincroniza todos los pedidos
  vinculados al guardar una edicion de cliente. Pedidos sin `customer_id`
  (historicos importados, o el cliente fue borrado) dependen solo del
  snapshot y tienen opciones manuales de sincronizacion por nombre.
- **`orders.source`** distingue pedidos creados en la app (`'app'`) de los
  importados desde Excel (`'excel_import'`, con `import_batch_id` e
  `import_row_key` para idempotencia). Mismo patron en `customers.source`.

## Reglas que no se deben romper

- **No usar `SUPABASE_SERVICE_ROLE_KEY` en codigo cliente** (nada con
  `"use client"`, nada en componentes React). Solo se usa server-side en
  `src/lib/supabase/server.ts` (`createServiceClient`), consumida hoy por
  `src/app/api/export/route.ts` y `scripts/import-excel.ts`.
- **No tocar `customers.source` desde la UI.** Es metadata de trazabilidad
  de importacion, no un campo editable por el usuario.
- **No cambiar el diseno del rotulo sin validar preview y PDF juntos.**
  `globals.css` (preview/impresion navegador) y `src/lib/pdf.ts` (PDF)
  comparten coordenadas a mano; un cambio en uno sin el otro rompe la
  consistencia visual.
- **No automatizar la sincronizacion del Excel real del negocio**
  ("REFERENCIAS", OneDrive del gerente) sin permiso explicito — debe seguir
  siendo `npm run import:excel` corrido a mano.
- **Siempre cerrar cambios con commit, push y deploy** despues de validar,
  salvo que Edwing diga explicitamente que no lo hagas en esa conversacion.

## Rutas API y proteccion de sesion

`proxy.ts` protege todas las rutas de **pagina** (matcher excluye
`api/`, `_next/static`, `_next/image`, `favicon.ico` e imagenes). Por eso
cada ruta bajo `src/app/api/` valida sesion **por su cuenta** con
`src/lib/require-session.ts` (login + presencia en `allowed_users`):

- `POST /api/labels/pdf` — protegida. Genera el PDF a partir del payload
  que manda el cliente (no consulta la base de datos).
- `GET /api/export` — protegida. Requiere ademas `SUPABASE_SERVICE_ROLE_KEY`
  configurada; sin ella responde 500 explicito. `table` solo acepta un
  whitelist fijo (`customers`, `orders`, `order-items`, `productos`); no
  hay forma de pedir una tabla arbitraria.
- `/api/labels/[id]/pdf` **ya no existe** (se elimino 2026-07-20: estaba
  muerta — usaba un cliente sin sesion dentro de una Route Handler, RLS la
  bloqueaba siempre, 404 permanente — y sin uso en la app).

Si agregas una ruta nueva bajo `/api`, agregale `requireSession()` al
inicio salvo que deba ser publica a proposito (documentalo si es asi).

## Exportacion / backup

`GET /api/export` (ver arriba) sirve CSV por tabla o un backup JSON
completo. UI en `Configuracion` (`src/components/data-export.tsx`). Usa el
service role para traer datos completos (incluyendo `labels` de todos los
usuarios, que por RLS normal quedarian limitados a `created_by = auth.uid()`).
No hay backup automatico ni scheduled — es manual, pensado para antes de
operaciones masivas (importar, unificar en lote) o como snapshot periodico.

## Escrituras de pedidos: RPC transaccionales

`saveOrder`, `updateOrder` y `mergeCustomers` en `business-store.ts` llaman
a las funciones `security definer` `save_order`, `update_order` y
`merge_customers` (migracion `202607270002_add_order_transaction_rpcs.sql`
y posteriores), asi que cada operacion es atomica. Las reglas de negocio
de esas escrituras (reusar cliente por nombre, exigir motivo para editar un
pedido completado o pagado, movimientos de stock) viven en SQL: un cambio
ahi es una migracion nueva que Edwing aplica a mano en el SQL Editor.
Diseno original en
`docs/superpowers/specs/2026-07-20-transacciones-rpc-design.md`.

## Validaciones obligatorias antes de cerrar una tarea

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Corre las 4 (no un subconjunto) antes de dar una tarea de codigo por
terminada. Si tocaste UI, ademas probala en el navegador si es posible
(login real requiere credenciales que Claude no tiene — decilo
explicitamente si no pudiste probar con sesion autenticada).

## Estado operativo reciente

- 2026-12-15: pentest manual sin hallazgos explotables (ver `NEXT_STEPS.md`).
  Corregido: formulas de Excel en `/api/export`, dependencias de desarrollo
  vulnerables, segunda barrera en las RPC `security definer` (migracion
  `202612150001_rpc_check_allowlist.sql`, **aplicada en produccion el 2026-12-15**) y
  gestion de `allowed_users` limitada a `bdp_usf@hotmail.com`. Decision: no
  agregar rate limiting (Vercel ya mitiga, login es OAuth sin contrasena
  propia, desproporcionado para el tamano actual de la app).

- 2026-11-25: `202611250001_update_order_integrity.sql` **aplicada en producción**: `update_order` bloquea la
  fila, un pedido cancelado no mueve stock y reactivarlo lo vuelve a descontar; la base rechaza precio,
  descuento y envío negativos.

- 2026-11-25: login Microsoft limitado a cuentas personales (cierra el riesgo nOAuth). El registro en Entra
  quedó en "Solo cuentas personales" y en Supabase la Azure Tenant URL es
  `https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad`. **No usar `.../consumers`**: rompe
  el login (el emisor del token no coincide). Una cuenta de empresa o estudio no puede entrar. El callback
  ahora muestra el error en `/login?error=1` en vez de recargar en silencio.

- 2026-11-17: auditoría de seguridad. Hallazgo crítico: la lista `allowed_users` solo se validaba en la
  app; RLS dejaba pasar a cualquier `authenticated` y Supabase Auth tenía registro por email abierto con
  autoconfirmación (cualquiera podía crear cuenta con la anon key y leer/escribir todo por la API de Supabase).
  Corrección en código (desplegada): `src/lib/supabase/trusted-identity.ts` exige identidad Microsoft en
  `proxy.ts` y `require-session.ts`; cabeceras de seguridad en `next.config.ts`; Next 16.4.6 y zod 4.6.7.
  Corrección en base de datos: migración `202611170001_enforce_allowlist_in_database.sql` (políticas
  restrictivas + guardia `db_pre_request`), **aplicada en producción el 2026-11-17** junto con la desactivación del
  proveedor Email en Supabase Auth (verificado: registro por email responde `email_provider_disabled`, Pedidos
  y Clientes cargan con sesión). No reactivar el proveedor Email. **Toda tabla nueva debe sumarse a la lista de esa migración** (política
  restrictiva `is_allowed_user()`); `using (true)` solo no basta.

- 2026-11-11: celular y limpieza de documentación. En pantallas de menos de 640px Pedidos, Clientes,
  Historial, Importados y Despacho muestran una tarjeta por fila (`DataTable` recibe `mobileCard` y
  agrega "Ordenar por"; hook `src/lib/use-is-mobile.ts`). **Toda tabla nueva debe definir su
  `mobileCard`.** El ítem Inventario del menú solo aparece si hay productos o si ya estás en
  `/inventario`. Documentación depurada: se borraron `docs/_archive/legacy-app-2025/`, los planes ya
  ejecutados (`docs/superpowers/plans/`, `apps/rotulos/plans/`) y el critique viejo de `.impeccable/`
  (todo sigue en el historial de git); quedan los specs en `docs/superpowers/specs/` como registro de
  decisiones. `NEXT_STEPS.md` se reescribió corto: solo pendientes y decisiones vigentes.
  El deploy es automático: push a `main` despliega en Vercel (Root Directory `apps/rotulos`).

- 2026-11-07: manual de marca **v2.0** ("Fresco, con el logo de siempre") aplicado a la app. Manual,
  logos y patrón en `C:\Users\EdwingAlarcon\OneDrive\Docs\PurpleShop\Manual de marca\`; referencia
  para el código en `docs/brand/BRAND.md` (paleta, tokens claro/oscuro, PWA, reglas del logo). **Morado
  oficial `#6E1593`** (el de los logos originales; el `#742F92` de la v1 se descartó). El logo original no se
  toca; sobre fondos morados se usa `public/purple-shop-logo-aro.png`. La app sigue con Inter. El rótulo
  (preview y PDF) no se tocó. Mensajes de WhatsApp y textos visibles ya llevan tildes; `sanitize` de los
  PDF conserva Latin-1. Catálogo PDF con el diseño del manual (portada de marca sin postal; las portadas de perfumes
  `men.jpg`/`women.jpg` se dejan tal cual por decisión de Edwing). CMYK de imprenta definidos en
  `docs/brand/BRAND.md` (morado 70·100·0·0). `settings.brand_colors` en Supabase ya está actualizado; para poder guardar Configuración se aplicó a mano la migración
  `202608250002` (faltaba en producción y el guardado fallaba con 400; ahora el formulario avisa si falla).

- 2026-11-06: listados sin truncar + Inicio orientado a accion. Supabase corta cada
  consulta en 1000 filas SIN error; `src/lib/paginate.ts` (`fetchAllPages`) recorre
  todas las paginas (orden estable con `id` de desempate) y lo usan `listOrders`,
  `listPayments`, `listCustomers`, `listProductCodes`, `listLabels`, `listProducts`,
  `listMovements`. Backup (`buildFullBackupPayload`) y `/api/export` usan
  `selectAllRows` (`src/lib/backup.ts`): antes un backup con >1000 filas (p. ej.
  `order_items`) salia truncado en silencio. **Toda consulta nueva de listado
  completo debe paginar.** Inicio: bloque "Que hacer hoy" (por despachar, por
  cobrar, clientes por reactivar a 45 dias; `src/lib/inactive-customers.ts`
  extraido de Reportes). Menu: "Importados" paso a grupo Sistema, tildes corregidas.

- 2026-10-28: pantalla `/guias` ("Asignar guías") para Interrapidísimo. El
  usuario comparte (share_target del manifest, Android) o pega el texto de la
  página "Ver detalles" del comprobante; `src/lib/interrapidisimo-receipt.ts`
  lee guía/destinatario/destino y `src/lib/tracking-match.ts` busca el rótulo
  sin guía (nombre + ciudad, últimos 30 días). Coincidencia única se guarda
  sola; si hay duda, el usuario elige. `trackingUrl` = link del comprobante
  (decisión de Edwing). **No consultar la API interna de Interrapidísimo**
  (requiere token propio de su sitio); solo se usa el texto que el usuario ve.
  El envío al cliente sigue siendo un link de WhatsApp con un toque.
  **Automatización completa descartada (cerrado por Edwing):** el WhatsApp y el
  correo de Interrapidísimo (`notificaciones@interrapidisimo.com`, botón "Ver
  envíos" → `sms.inter.la/...` → mismo comprobante) no traen guía ni cliente;
  Edwing confirmó con Interrapidísimo que no hay API para clientes, que las
  notificaciones no pueden incluir la guía y que solo avisan al remitente, no
  al destinatario. No volver a proponer Cloud API/MacroDroid/Gmail salvo que
  la transportadora cambie.
- 2026-10-28: links de WhatsApp (`src/lib/whatsapp.ts`) ahora usan
  `https://api.whatsapp.com/send?phone=...&text=...` en vez de `wa.me`: la
  redirección de `wa.me` cambia cada emoji por "�" (U+FFFD). No volver a
  `wa.me`. Verificado por Edwing en su celular (commit `b322409`).
- Tests con Node 26 local: correr con
  `NODE_OPTIONS=--no-experimental-webstorage` (el `localStorage` nativo de Node
  tapa el de jsdom y rompe ~70 tests que no tienen relación).

- 2026-09-21: auditoría de producto y 7 mejoras implementadas (pagos/saldo por
  pedido con tabla `order_payments`, orden y filtros en Pedidos, línea de tiempo,
  clientes sin teléfono, autocompletar por código, lote en Despacho, PWA/a11y).
  Migración `202609210001_create_order_payments.sql` aplicada a mano por Edwing
  el mismo día (verificado: `GET order_payments` responde 200 en prod). Detalle
  en `NEXT_STEPS.md`.
- 2026-08-22: se amplio y corrio el importador contra
  `Copia de REFERENCIAS-2024-2025.xlsx` en produccion. Resultado:
  73 pedidos creados, 2 omitidos por idempotencia; verificacion posterior:
  99 pedidos, 766 lineas, 14 clientes. Cambios versionados:
  `5c9e8e4 fix(rotulos): soportar historicos excel 2024` y
  `35c365b fix(rotulos): ordenar clientes alfabeticamente`.
  Backups locales previos: `backups/backup-before-historical-import-2026-08-22T00-31-43-138Z.json`
  y `backups/backup-before-client-alias-merge-2026-08-22T00-42-18-330Z.json`.
  Se unificaron alias en produccion con `merge_customers`: JOHANNA ->
  JOHANNA CICACHA, ZAIDA -> ZAIDA SUAREZ, LINA -> LINA GONZALEZ,
  PAULA -> PAULA BAJONERO, ANDREA UBAQUE duplicado y PILAR CONGOTE
  duplicado. Clientes queda alfabetico desde `business-store.ts`.
- 2026-08-22: sprint post-importacion implementado. Nuevos modulos:
  `src/lib/imported-orders.ts`, `src/lib/customer-aliases.ts`,
  `src/lib/customer-duplicates.ts`, `src/lib/historical-reports.ts`,
  `src/lib/backup-compare.ts`; componentes:
  `imported-orders-table.tsx`, `customer-duplicate-alerts.tsx`,
  `historical-report-panel.tsx`, `backup-compare.tsx`. La UI no restaura
  backups ni auto-unifica clientes; solo muestra evidencia y abre el flujo
  manual existente de unificacion. Validacion final local: lint con 2
  warnings preexistentes de login, typecheck, 62 archivos/286 tests y build.
  Produccion: push a `main` hasta `d7c0e39`, Vercel deployment
  `purpleshoponline-antgtee2s-edwingalarcons-projects.vercel.app` Ready con
  alias `https://purpleshoponline.vercel.app`.
- 2026-08-19: se agrego numero de guia de rastreo por rotulo (cargable desde
  Historial, envio por WhatsApp). La migracion
  `202608190001_add_labels_tracking.sql` no se pudo aplicar por el CLI
  (sesion sin token — `supabase login` no soporta el flujo interactivo en
  este entorno no-TTY) asi que Edwing la aplico a mano desde el SQL
  Editor de Supabase el mismo dia; columnas `tracking_number`/
  `tracking_url` ya existen en `labels` remota, funcion lista de punta a
  punta.
- 2026-08-15: se limpió el duplicado real visible en Clientes (`PILAR
  CONGOTE`, importado sin teléfono + app con teléfono) usando `merge_customers`
  en producción; verificado 0 grupos duplicados por nombre. La migración
  `202608150002_reuse_empty_phone_customer_by_name.sql` estaba pendiente por
  sesión CLI vencida; **verificada como aplicada el 2026-09-21** (`save_order`
  contiene `v_customer_name`).
- 2026-07-18 noche: formularios de ubicacion Colombia/Bogota desplegados
  (Localidad y Barrio/Sector para Bogota). Supabase remoto tiene
  `customers.locality`.
- Exportar PDF funciona en produccion desde `Crear rotulo` y `Historial`
  (`pdf-lib`, sin Chromium).
- Pie del rotulo compactado y alineado (numero de pedido, fecha,
  transportadora, valor, paquetes, metodo de pago) en preview y PDF.
- 2026-07-19: importador de datos historicos desde Excel
  (`REFERENCIAS.xlsx`) corrido contra produccion (23 pedidos, 9 clientes
  nuevos). Detalle en `NEXT_STEPS.md` y
  `docs/superpowers/specs/2026-07-19-importador-excel-historico-design.md`.
- 2026-07-19 noche: edicion de clientes y pedidos implementada (ver
  "`customer_snapshot`" arriba). Edicion de pedidos permite corregir
  cantidades/precios y eliminar lineas como documento comercial
  (`AJUSTE: ...` en `orders.notes`), sin tocar inventario todavia.
- 2026-07-19 noche: menu por fila en `Clientes` con Editar/Unificar/
  Eliminar. Datalist de `Nuevo pedido` deduplicado por nombre normalizado.
  `Reportes` ya no dibuja barras en cero.
- 2026-07-20: cierre de auditoria tecnica pre-agosto. Se agrego
  exportacion/backup (`/api/export` + UI en Configuracion), se protegio
  `/api/labels/pdf` con sesion, se elimino `/api/labels/[id]/pdf` (muerta).
  Fix de sidebar sin scroll en pantallas bajas. Desplegado y verificado con
  checklist manual completo por Edwing.
- 2026-07-20 (mismo dia, depuracion de docs): se archivo toda la
  documentacion de la app legacy (`docs/*` pre-migracion, `CHANGELOG.md`,
  `CONTRIBUTING.md`, `SECURITY.md`, `project_redesign_status.md`,
  `apps/rotulos/PENDING_QA.md`) en `docs/_archive/legacy-app-2025/` — no
  describe el stack actual y contradecia el flujo de auth real (decian
  "magic link"; es OAuth Microsoft + allowlist). Ese archivo se borro del
  repo el 2026-11-11 (sigue en el historial de git). `README.md` raiz,
  `apps/rotulos/README.md`, `CLAUDE.md` y `NEXT_STEPS.md` quedaron como la
  documentacion vigente.
- Commits recientes relevantes:
  - `91f8847 fix(rotulos): permitir scroll en sidebar cuando el alto de ventana es chico`
  - `b467ea6 fix(rotulos): backup/export de datos y proteger rutas API sin sesion`
  - `4d1bd7c feat(rotulos): unificar y eliminar clientes`
  - `f92a024 fix(rotulos): sincronizar nombres actuales en pedidos`
  - `db9af72 fix(rotulos): evitar clientes duplicados en nuevo pedido`
  - `c69d3b4 fix(rotulos): ocultar barras en cero en reportes`

## Cosas explicitamente fuera de alcance / no tocar sin permiso

- **El Excel real del negocio** ("REFERENCIAS", en OneDrive del gerente)
  ya se importo una vez (2026-07-19) con un importador que entiende su
  estructura real (un worksheet por mes, bloques variables por cliente) —
  ver detalle en `NEXT_STEPS.md`. El importador es idempotente y se puede
  correr de nuevo a mano si hay meses nuevos que cargar. Lo que sigue
  fuera de alcance sin permiso explicito es **automatizar** esa
  sincronizacion (cron, webhook, etc.) — debe seguir siendo manual.

## Historia

Este repositorio alojo hasta 2026-07 una app legacy en la raiz
(HTML/CSS/JS plano con integracion a Excel/OneDrive via MSAL.js, servida
en GitHub Pages). Fue retirada tras migrar toda la funcionalidad a
`apps/rotulos`; el codigo sigue disponible en el historial de git anterior
a ese retiro, igual que su documentacion (obsoleta; se borro del repo el
2026-11-11).
