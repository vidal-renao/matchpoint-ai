# QA — Fase 1: MVP seguro

- **Spec:** `docs/spec/phase-1-mvp-security.md` — aprobada por el propietario.
- **Plan:** `docs/plan/phase-1-plan.md` — aprobado por el propietario.
- **Rama:** `ccr-58ba7e0f-7hb9v6`
- **Fecha de verificación:** 2026-12-05
- **Alcance de los datos:** todos los fixtures son sintéticos. No hay evidencia de Gate 0 (casos reales anonimizados).

Etiquetas: **Verified** (ejecutado y comprobado) · **Implemented** (código escrito, no validado en entorno real) · **Pending** (sin hacer) · **Unknown** (no comprobado).

---

## 1. Tareas y commits

| Tarea | Commit | Naturaleza de los tests | Estado |
|---|---|---|---|
| T1 Esquemas Zod y fixtures | `4e7b63c` | Caracterización (escritos después del código) | **Verified** |
| T2 Migraciones DB y RLS | `c48039c` | RED → corrección → GREEN | **Verified** |
| T3 Motor de matching | `98759a1` | Caracterización con dobles | **Verified** |
| T4 Subida de CV | `8fa791b` | Caracterización con dobles | **Verified** |
| T5 Autorización de acciones | `f9c4f66` | Caracterización con dobles | **Verified** |
| T6 Documentación | este commit | — | **Verified** (revisión documental) |

> **Caracterización:** los tests de T1, T3, T4 y T5 se escribieron después de existir el código. Pasaron a la primera. Para comprobar que realmente detectan regresiones se hicieron mutaciones temporales (sección 4). No se afirma un ciclo RED previo para ellos.

---

## 2. Matriz requisito → evidencia

| Requisito | Tests | Resultado | Estado |
|---|---|---|---|
| EARS-SEC-001 aislamiento de candidatos | `tests/db/rls.test.ts`, bloque `candidates` (6) | 6/6 | **Verified** (PostgreSQL 16 + shim) |
| EARS-SEC-002 campos `tags` / `user_id` no escribibles | `rls.test.ts`, `candidates` | incluido arriba | **Verified** |
| EARS-SEC-002b matches y applications | `rls.test.ts`, `matches and applications` (5) | 5/5 | **Verified** |
| EARS-SEC-003 agencias y roles | `rls.test.ts`, `agencies` (4) | 4/4 | **Verified** (tras corrección F-07) |
| EARS-SEC-004 bucket privado | `rls.test.ts`, `storage and audit` | 1/1 | **Verified** (en shim, no en Supabase real) |
| EARS-AUD-001 auditoría inmutable | `rls.test.ts`, `storage and audit` (2) | 2/2 | **Verified** (en shim) |
| EARS-AUTHZ-001 identidad desde sesión | `tests/unit/authorisation.test.ts` (sección AUTHZ-001, 15) | 15/15 | **Verified** (dobles) |
| EARS-AUTHZ-002 admin fail-closed | `tests/unit/authorisation.test.ts` (7) + `security.test.ts` | 7/7 + existentes | **Verified** (dobles) |
| EARS-AUTHZ-003 cambio de etapa | `tests/unit/authorisation.test.ts` (9) | 9/9 | **Verified** (dobles) |
| EARS-UP-001 subida de CV | `tests/unit/cv-upload.test.ts` (15) | 15/15 | **Verified** (dobles) |
| EARS-MAT-001 motor de matching | `tests/unit/matching.test.ts` (10) | 10/10 | **Verified** (dobles) |
| EARS-MAT-002 notificaciones ≥ 90 | `tests/unit/matching.test.ts` (5) | 5/5 | **Verified** (dobles) |
| EARS-VAL-001 validación Zod | `tests/unit/schemas.test.ts` (18) + `validation.test.ts` | todos | **Verified** |
| EARS-VAL-002 búsqueda y redirecciones | `schemas.test.ts` (sanitizeSearchTerm) + `security.test.ts` | todos | **Verified** |
| EARS-NFR-001 tipos estrictos | `npx tsc --noEmit` | exit 0 | **Verified** |
| EARS-NFR-001 compilación | `npm run build` | exit 0 | **Verified** |
| EARS-NFR-002 sin claves de servicio en cliente | Revisión de `NEXT_PUBLIC_*` y grep en bundle | no ejecutado en esta fase | **Pending** |
| EARS-NFR-003 sin secretos ni PII en logs | Revisión de `console.*` | no ejecutado en esta fase | **Pending** |
| EARS-NFR-004 retención | Decisión del propietario (P-05) | — | **Pending** |

### Totales
- **Unitarios (Vitest):** 143 tests en 8 ficheros — **Verified** (`npx vitest run`).
- **RLS (PostgreSQL 16):** 19 tests — **Verified** (`npm run test:db` con `TEST_DATABASE_URL`).
- **TypeScript:** `npx tsc --noEmit` exit 0 — **Verified**.
- **Build:** `npm run build` exit 0 — **Verified**.

---

## 3. Hallazgos durante la fase

| ID | Hallazgo | Acción | Estado |
|---|---|---|---|
| F-07 | Políticas de agencias consultaban `agency_members` desde dentro de `agency_members` (recursión infinita). Un miembro no podía leer su agencia. | Funciones `SECURITY DEFINER` en migración 007. Detectado por el RED de T2. | **Implemented, Verified** (19/19) |
| QA-01 | Test de nombre de fichero: la aserción esperaba que `..` no apareciera. Es texto dentro del nombre, no segmentos de ruta: los `/` se sustituyen por `_`. | Aserción corregida para comprobar que el nombre no contiene separadores. El código no cambió. | **Verified** |
| QA-02 | `tsc` reportaba errores de tipos en tests de T3 y T4. | Mocks tipados y copia de bytes a `Uint8Array<ArrayBuffer>`. | **Verified** |
| QA-03 | `npm run test:db` sin `TEST_DATABASE_URL` falla con "no tests". | Comportamiento deseado (falla explícita). Documentado. | **Verified** |

---

## 4. Mutaciones (comprobación de que los tests detectan regresiones)

Cada mutación se aplicó sobre el código, se ejecutó la suite y después se revirtió con `git checkout`.

| Mutación | Fichero | Suite | Resultado |
|---|---|---|---|
| Umbral alta puntuación 90 → 89 | `src/lib/matching/scoring.ts` | `matching.test.ts` | 1 fallo — **detectada** |
| Concurrencia 4 → 8 | `src/lib/matching/engine.ts` | `matching.test.ts` | 1 fallo — **detectada** |
| Límite de cuota 5 → 6 | `src/lib/actions/candidates.ts` | `cv-upload.test.ts` | 1 fallo — **detectada** |
| Auditoría de subida no fatal | `src/lib/actions/candidates.ts` | `cv-upload.test.ts` | 1 fallo — **detectada** |
| Eliminar bypass de admin en cambio de etapa | `src/lib/actions/applications.ts` | `authorisation.test.ts` | 1 fallo — **detectada** |
| Eliminar comprobación de propiedad del match | `src/lib/actions/applications.ts` | `authorisation.test.ts` | 1 fallo — **detectada** |
| Recortar esquema de skills a 4 | `src/lib/validations/candidate.ts` | `schemas.test.ts` | 1 fallo — **detectada** |

Tras revertir: `git status` sin cambios en `src/` — **Verified**.

---

## 5. Lo que NO está verificado

| Elemento | Motivo | Estado |
|---|---|---|
| Migración 007 en Supabase real | Requiere autorización (P-01). El RLS se probó sobre PostgreSQL 16 con un shim que reproduce `auth.uid()`, roles y storage. | **Pending** |
| Flujo E2E (registro → CV → match → aplicación → pipeline) | Sin credenciales de servicios ni Playwright en esta fase (P-08). | **Pending** |
| Contratos reales de Anthropic, Resend, WhatsApp | Dobles en tests. Sin llamadas reales. | **Unknown** |
| Diseño responsive, accesibilidad, rendimiento | Fuera del alcance de la spec de esta fase. | **Pending** |
| Gate 0 (casos reales anonimizados) | No hay datos reales validados. | **Pending** |
| Gate 1 (revisión humana) | Pendiente. | **Pending** |
| Revisión independiente | No se ha usado ningún subagente ni revisor externo. Ninguna afirmación de revisión independiente. | **Pending** |

---

## 6. Preguntas abiertas detectadas

1. **Viewers de agencia pueden leer candidatos.** `getAgencyCandidates` acepta cualquier rol (`owner`, `recruiter`, `viewer`). Está codificado y testeado como comportamiento actual, pero la spec no lo fija. Decisión pendiente del propietario.
2. **Usuario con varias agencias.** `getAgencyForUser` usa `.limit(1)` sin orden explícito; devuelve una agencia arbitraria. No es una fuga de datos, pero sí un comportamiento no determinista. No se ha testeado como requisito.
3. **Retención de filas sin `user_id`** (P-05), antes de aplicar 007 a datos reales.

---

## 7. Comandos de reproducción

```bash
npx vitest run                                    # 143 unitarios
DB_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres \
  MIGRATIONS="001_initial_schema 002_applications 003_seed_jobs_multisector 004_indeed_jobs 005_agencies 006_fix_schema 007_security_hardening" \
  tests/db/setup-test-db.sh                       # recrea matchpoint_test
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/matchpoint_test npm run test:db   # 19 RLS
npx tsc --noEmit                                  # exit 0
npm run build                                     # exit 0
```

---

## 8. Auditoría independiente post-fase (Opus 5.5, lectura) y correcciones

Auditoría realizada por un subagente Opus 5.5 en solo lectura, con revisión de código y comandos. Las correcciones las implementó un subagente Sonnet 5.5 con TDD, y yo verifiqué los resultados y corregí el cálculo de cuota.

| ID | Severidad | Estado | Commit | Corrección o motivo |
|---|---|---|---|---|
| A-01 | Crítica | **Pending (decisión del propietario)** | — | Cualquier usuario crea agencias sin límite ni aprobación; los candidatos emparejados se exponen con contacto completo; `active_jobs_limit`/`trial` no se aplican. Requiere decidir exposición, alta y límites. |
| A-02 | Media | Verified | `551e300` | Escape HTML en plantilla de email y saneado del asunto (CR/LF, 200 caracteres). |
| A-03 | Media | Verified (parcial) | `c7d402f`, `f0e2805` | Los intentos fallidos cuentan para la cuota (`cv.upload_attempted`, fail-closed). **TOCTOU pendiente**: la comprobación y el registro no son atómicos (decisión del propietario). |
| A-04 | Media | **Pending (decisión)** | — | Retención de CVs huérfanos y perfiles fallidos. |
| A-05 | Media | **Pending (decisión, HITL)** | — | El emparejamiento y la etiqueta `ready_for_hire` se disparan sin revisión humana. |
| A-06 | Baja | Verified | `7ff25dc` | `search_path = public, pg_temp`. Test: tabla temporal `agency_members` no altera la visibilidad (RED confirmado, GREEN 21/21). |
| A-07 | Media | Verified (guarda de regresión) | `7fa8ca3` | 007 elimina `cv_upload_auth` y `cv_read_own` si existen. El shim no las crea; se verificó que el test falla si existen. **Revisar `pg_policies` en Supabase real antes de aplicar.** |
| A-08 | Media | Verified | `73a6119` | Admin requiere `email_confirmed_at` (test RED→GREEN). Depende de la configuración real de Auth. |
| A-09 | Baja | Verified | `0c70427` | Los errores de IA registran solo clase (`parse`) o rutas de `schema`, no texto del modelo (RED confirmado con `Maria`). |
| A-10 | Baja | **Pending (decisión)** | — | Perfiles anteriores siguen emparejados y visibles; falta supresión. |

**Verificación tras las correcciones (ejecutada por mí):**
- `npx vitest run`: 9 ficheros, **154/154**.
- `npm run test:db` con 001–007: **21/21**.
- `npx tsc --noEmit`: exit 0.

**Decisiones para el propietario:** A-01, A-04, A-05, A-10, TOCTOU de la cuota, transferencias fuera de Suiza (CV a Anthropic, nombre a WhatsApp), y auditoría de Supabase real (`pg_policies` de storage y configuración de Confirm email).

---

## 9. Aplicación en Supabase (2026-12-07)

Proyecto: `vidal-renao's Project` (`upuhppsbolpdpaighzfq`), compartido con otros subproyectos. Acciones realizadas por MCP con verificación posterior de solo lectura.

| Paso | Resultado | Estado |
|---|---|---|
| Copia de respaldo `matchpoint_backup_20261207` (7 tablas) | Recuentos iguales al original: candidates 6, jobs 80, matches 27, applications 1, agencies 1, agency_members 1, notification_log 0 | **Verified** |
| Comprobación de políticas `cv_upload_auth` / `cv_read_own` | No existen; el `drop` de la 007 no cambia nada | **Verified** |
| Permiso de schema `matchpoint` | `authenticated` y `service_role` con USAGE; `anon` sin USAGE | **Verified** |
| Migración 007 (`apply_migration`, `matchpoint_007_security_hardening`) | Aplicada sin error | **Verified** |
| Políticas en `matchpoint` | candidates/matches/applications/agencies/agency_members por rol authenticated; `_deny_api_by_default` en notification_log | **Verified** |
| RLS en las 8 tablas | Activo | **Verified** |
| Permisos de tabla de `anon` en `matchpoint` | 0 | **Verified** |
| Triggers de `audit_events` | Update/delete y truncate rechazados | **Verified** (existencia; el rechazo lo cubre el test RLS en local) |
| Recuentos tras la migración | Sin cambios | **Verified** |
| Bucket `matchpoint-cvs` | `public = false` | **Verified** |
| Advisor de seguridad: `search_path` de `audit_events_reject_mutation` | Corregido (`pg_catalog, pg_temp`); también en repositorio | **Verified** |
| Exposición del schema `matchpoint` en la API | **No aplicada.** La configuración de schemas expuestos no está en SQL (la lista no aparece en la configuración de `authenticator`) y no hay herramienta MCP para cambiarla. Hay que añadir `matchpoint` en Settings → API → Exposed schemas, sin sustituir la lista existente. | **Pending (acción del propietario)** |

**Avisos del advisor que no son de MatchPoint:** SECURITY DEFINER ejecutables por `anon` o `authenticated` en `reservafacil`, `flowpilot`, `jobpilot` y `public.bill_*`; protección de contraseñas filtradas desactivada en Auth (ajuste del panel, afecta también a MatchPoint). Son de otros subproyectos o de configuración de Auth; no los he tocado.

**Pendiente:** exposición del schema en la API; prueba de la API desde Vercel o un entorno con acceso a `supabase.co`; decisión sobre los 3 candidatos sin `user_id` (retención, P-05); revisión de transferencias fuera de Suiza. Borrar `matchpoint_backup_20261205` y `matchpoint_backup_20261207` cuando se confirme.
