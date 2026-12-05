# Especificación EARS — Fase 1: MVP seguro de MatchPoint AI

- **Estado:** Proposed — **PENDIENTE DE APROBACIÓN DEL PROPIETARIO** (Gate de especificación). No autoriza implementación hasta aprobarse.
- **Rama:** `ccr-58ba7e0f-7hb9v6`
- **Base de referencia:** `docs/qa/AUDIT-2026-12-05.md` (hallazgos F-xx y pendientes P-xx), `docs/adr/0001-authorization-model.md`.
- **Datos:** todos los ejemplos y fixtures son **sintéticos**. No hay datos reales validados (Gate 0 abierto).

Formato: EARS (`WHEN … THE SYSTEM SHALL …`, `IF … THEN THE SYSTEM SHALL …`). Cada requisito incluye criterio de aceptación verificable, casos límite y estrategia de validación.

---

## 1. Requisitos de seguridad y autorización (base de datos)

### EARS-SEC-001 — Aislamiento de candidatos
- **Requisito:** WHEN un cliente con rol `anon` o `authenticated` consulta `candidates`, THE SYSTEM SHALL devolver únicamente la fila cuyo `user_id` coincide con `auth.uid()`, y ninguna fila si el rol es `anon`.
- **Aceptación:** tests `candidates (EARS-SEC-001)` en `tests/db/rls.test.ts` pasan.
- **Casos límite:** filas anónimas (`user_id IS NULL`) no visibles para ningún usuario autenticado.
- **Validación:** PostgreSQL 16 con shim Supabase, migraciones 001–007.

### EARS-SEC-002 — Integridad de campos sensibles
- **Requisito:** IF un candidato autenticado intenta modificar `tags` o `user_id` de su propia fila desde el cliente de navegador, THEN THE SYSTEM SHALL rechazar la operación.
- **Aceptación:** tests "cannot add the ready_for_hire tag" y "cannot reassign ownership" pasan.
- **Nota:** las escrituras de candidatos se realizan por server actions con service role tras validar sesión.

### EARS-SEC-002b — Matches y solicitudes
- **Requisito:** WHEN un cliente `anon` o `authenticated` consulta `matches` o `applications`, THE SYSTEM SHALL devolver solo filas cuyo candidato pertenece a `auth.uid()`. Las filas sin propietario no son visibles para ningún cliente de navegador.
- **Aceptación:** tests `matches and applications (EARS-SEC-002)` pasan.

### EARS-SEC-003 — Agencias
- **Requisito:** WHEN un miembro de agencia consulta `agencies` o `agency_members`, THE SYSTEM SHALL devolver solo las agencias a las que pertenece.
- **Requisito:** IF un miembro con rol `recruiter` intenta renombrar la agencia, THEN THE SYSTEM SHALL rechazar la operación. WHEN un `owner` renombra su agencia, THE SYSTEM SHALL permitirlo.
- **Aceptación:** tests `agencies (EARS-SEC-003)` pasan. Las políticas no consultan `agency_members` de forma recursiva (F-07, corregido en 007).

### EARS-SEC-004 — Almacenamiento de CVs
- **Requisito:** THE SYSTEM SHALL mantener el bucket `matchpoint-cvs` privado (`public = false`). El acceso a ficheros se realiza solo mediante service role desde el servidor.
- **Aceptación:** test "the CV bucket is private" pasa.

### EARS-AUD-001 — Registro de auditoría inmutable
- **Requisito:** THE SYSTEM SHALL almacenar eventos de auditoría en `audit_events` mediante INSERT únicamente.
- **Requisito:** IF cualquier rol (incluido service role) intenta UPDATE, DELETE o TRUNCATE sobre `audit_events`, THEN THE SYSTEM SHALL rechazar la operación.
- **Requisito:** `audit_events` no es legible por `anon` ni `authenticated`.
- **Aceptación:** tests de `storage and audit` pasan.

---

## 2. Requisitos de aplicación (servidor)

### EARS-AUTHZ-001 — Identidad desde sesión
- **Requisito:** WHEN una server action requiere identidad de candidato, THE SYSTEM SHALL derivar el candidato de la sesión (`getSessionUser`) y nunca de parámetros de entrada.
- **Requisito:** IF no hay sesión válida, THEN THE SYSTEM SHALL devolver error de autorización sin ejecutar la operación.
- **Aceptación:** tests unitarios con dobles de Supabase para `applyToJob`, `enhanceProfileWithAI`, `getMatchesForCurrentCandidate`, `getCurrentCandidate` (sin sesión, sesión de otro candidato).

### EARS-AUTHZ-002 — Administración fail-closed
- **Requisito:** IF `ADMIN_EMAILS` está vacío o ausente, THEN THE SYSTEM SHALL denegar acceso a todas las rutas de administración.
- **Requisito:** WHEN un usuario autenticado no está en la lista, THE SYSTEM SHALL redirigir fuera de `/admin` sin renderizar contenido.
- **Aceptación:** tests de `parseAdminEmails` / `isAdminEmail` (ya en `security.test.ts`) más tests de `getAdminUser` con doble de sesión.

### EARS-AUTHZ-003 — Actualización de etapas
- **Requisito:** WHEN se invoca `updateApplicationStage`, THE SYSTEM SHALL permitirlo solo a administradores o a miembros `owner`/`recruiter` de la agencia propietaria de la oferta; THE SYSTEM SHALL registrar el evento en auditoría antes de persistir.
- **Requisito:** IF la auditoría falla, THEN THE SYSTEM SHALL no modificar la etapa.
- **Aceptación:** tests con doble de Supabase para cada rol y para fallo de auditoría.

### EARS-UP-001 — Subida de CV
- **Requisito:** WHEN un candidato sube un CV, THE SYSTEM SHALL aceptar solo PDF, DOCX o imagen cuyos bytes mágicos coincidan con el tipo declarado, con tamaño ≤ 10 MB.
- **Requisito:** IF el candidato ha superado 5 subidas en las últimas 24 h, THEN THE SYSTEM SHALL rechazar la subida con mensaje genérico.
- **Requisito:** IF la extracción con IA falla o devuelve JSON inválido, THEN THE SYSTEM SHALL devolver un error genérico sin exponer el texto del proveedor.
- **Aceptación:** tests con dobles de storage, auditoría y Claude para: firma incorrecta, tamaño excedido, cuota excedida, JSON inválido, éxito.

### EARS-MAT-001 — Motor de matching
- **Requisito:** WHEN se ejecuta `runMatchingForCandidate`, THE SYSTEM SHALL evaluar como máximo 50 ofertas activas con concurrencia 4, persistir cada resultado con upsert y calcular la puntuación global con pesos 0.4 / 0.3 / 0.15 / 0.15.
- **Requisito:** IF el análisis de una oferta falla, THEN THE SYSTEM SHALL continuar con las demás ofertas y registrar el fallo sin interrumpir el lote.
- **Aceptación:** tests con dobles (Claude, Supabase) para límite de 50, concurrencia, upsert y aislamiento de fallos.

### EARS-MAT-002 — Notificación de alta puntuación
- **Requisito:** WHEN una puntuación global es ≥ 90, THE SYSTEM SHALL notificar una vez por par candidato-oferta (deduplicación en `notification_log`).
- **Requisito:** THE SYSTEM SHALL no incluir el email del candidato en mensajes de WhatsApp.
- **Aceptación:** tests con dobles de email, WhatsApp y `notification_log`: umbral exacto 90 y 89, dedupe en segunda ejecución, ausencia de email en WhatsApp.

### EARS-VAL-001 — Validación de entradas en límites
- **Requisito:** THE SYSTEM SHALL validar con Zod todas las entradas de server actions y de respuestas de IA antes de usarlas.
- **Requisito:** IF una entrada no cumple el esquema, THEN THE SYSTEM SHALL rechazarla sin ejecutar efectos secundarios.
- **Aceptación:** tests existentes en `validation.test.ts` más casos para cada esquema de `src/lib/validations/`.

### EARS-VAL-002 — Búsqueda y redirecciones seguras
- **Requisito:** THE SYSTEM SHALL sanear términos de búsqueda antes de enviarlos a PostgREST y SHALL permitir redirecciones únicamente a rutas relativas internas.
- **Aceptación:** tests existentes en `security.test.ts`.

---

## 3. Requisitos no funcionales

| ID | Requisito | Verificación |
|---|---|---|
| EARS-NFR-001 | WHEN se compila el proyecto, THE SYSTEM SHALL no producir errores de tipos en modo estricto. | `npx tsc --noEmit` |
| EARS-NFR-002 | THE SYSTEM SHALL no exponer claves de servicio en el bundle del cliente. | Revisión de `NEXT_PUBLIC_*` y grep de `SERVICE_ROLE` en `.next/static` |
| EARS-NFR-003 | THE SYSTEM SHALL no registrar secretos, CVs completos ni emails en logs de servidor. | Revisión de `console.*` en `src/lib` |
| EARS-NFR-004 | THE SYSTEM SHALL cumplir la política de retención documentada en ADR (pendiente de decisión, P-05). | Pendiente |

---

## 4. Fuera de alcance de esta fase

- Aplicar migraciones a un proyecto Supabase real (requiere autorización explícita, P-01).
- Actualizar Next.js a ≥ 16.4.5 (requiere aprobación, P-03).
- Base jurídica nDSG para compartir datos con agencias (P-06). Este documento no declara cumplimiento legal.
- Pruebas E2E con Playwright contra entorno real (P-08).
- Despliegue en producción (bloqueado hasta Gate 1).

---

## 5. Preguntas abiertas para el propietario

1. ¿Apruebas esta especificación (EARS-SEC, EARS-AUTHZ, EARS-UP, EARS-MAT, EARS-VAL, EARS-NFR)?
2. ¿Confirmas que las pruebas de matching, subida y autorización (T3–T5) se escriben **después** de la implementación existente. Serán pruebas de caracterización y se declararán así en QA.
3. ¿Quieres que los tests de aplicación (T3–T5) usen dobles de Supabase, o prefieres también PostgreSQL local para ellos?
