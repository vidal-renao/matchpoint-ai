# Plan técnico — Fase 1: MVP seguro

- **Estado:** Proposed — **PENDIENTE DE APROBACIÓN DEL PROPIETARIO** (depende de `docs/spec/phase-1-mvp-security.md`).
- **Rama:** `ccr-58ba7e0f-7hb9v6`

## 1. Arquitectura afectada

| Capa | Ubicación | Cambio |
|---|---|---|
| Base de datos | `sql/001`–`007`, `tests/db/` | Migración 007 (RLS, auditoría, bucket privado). Corrección F-07 de recursión en agencias. |
| Validación | `src/lib/validations/` | Sin cambio de contrato. Se añaden fixtures sintéticos y pruebas. |
| Autorización | `src/lib/auth/`, `src/lib/actions/` | Sin cambio de contrato. Se añaden pruebas con dobles. |
| Matching | `src/lib/matching/engine.ts` | Sin cambio de código. Pruebas con dobles (caracterización). |
| Subida de CV | `src/lib/actions/candidates.ts` | Sin cambio de código. Pruebas con dobles (caracterización). |
| Documentación | `MEMORY.md`, `docs/spec`, `docs/plan`, `docs/tasks`, `docs/qa`, `CHANGELOG.md` | Trazabilidad. |

No se cambia arquitectura, versiones de dependencias ni el stack. No se introducen abstracciones nuevas.

## 2. Cambios de base de datos

- Migración 007 ya escrita. Cambios desde la última revisión: funciones `current_agency_ids()` y `current_owned_agency_ids()` (SECURITY DEFINER, `EXECUTE` solo para `authenticated`), políticas de agencias reescritas.
- **No se aplica a ningún entorno real** en esta fase. La aplicación a Supabase requiere autorización explícita (P-01) y revisión de datos con `user_id IS NULL`.

## 3. Dependencias

- Añadidas como devDependencies: `pg`, `@types/pg`, `vitest` (ya existente), `zod` (ya existente).
- Ninguna dependencia de producción nueva.

## 4. Tareas (máximo 10; esta fase tiene 6)

| ID | Tarea | Requisitos | Estado |
|---|---|---|---|
| T1 | Esquemas Zod y fixtures sintéticos | EARS-VAL-001, EARS-VAL-002 | Pending (aprobación) |
| T2 | Migraciones DB y RLS: RED → corrección → GREEN | EARS-SEC-001…004, EARS-AUD-001 | **Implemented + Verified** (commit `c48039c`, 19/19 RLS) |
| T3 | Motor de matching con dobles | EARS-MAT-001, EARS-MAT-002 | Pending (aprobación) |
| T4 | Subida de CV con dobles | EARS-UP-001 | Pending (aprobación) |
| T5 | Autorización de server actions con dobles | EARS-AUTHZ-001…003 | Pending (aprobación) |
| T6 | Documentación y trazabilidad (MEMORY, CHANGELOG, QA) | Todas | Pending |

### Detalle de T1
- Escribir fixtures en `tests/fixtures/` con marca explícita `"synthetic": true`.
- Pruebas por esquema: entradas válidas, límites (longitud, rangos), rechazos (tipos, enums), normalización (email, teléfono, `top_skills` ≤ 3).
- Criterio de salida: `npx vitest run` en verde; cada esquema con al menos un caso de rechazo.

### Detalle de T3–T5
- Escritura **posterior** a la implementación existente. Se declaran como **pruebas de caracterización**. Se confirma que fallan si se rompe la regla (mutación manual documentada) cuando sea viable.
- Dobles: Supabase (cliente con método `from`/`rpc`/`auth`), Claude (`requestJson`), email/WhatsApp, `notification_log`.

### Detalle de T6
- `MEMORY.md`: estado, tarea activa, commit, evidencias, bloqueos, siguiente paso.
- `docs/qa/PHASE-1-QA.md`: resultados por requisito, comandos ejecutados, salida resumida.
- `CHANGELOG.md`: entrada de la fase.

## 5. Verificación

| Nivel | Comando | Cuándo |
|---|---|---|
| Focalizado | `npx vitest run tests/unit/<archivo>` | Durante cada tarea |
| RLS | `npm run test:db` con `TEST_DATABASE_URL` | T2, y tras cualquier cambio en `sql/` |
| Global | `npm test`, `npm run test:db`, `npx tsc --noEmit`, `npm run build` | Antes de cerrar la fase |
| E2E | Playwright | **No incluido** en esta fase (P-08) |

## 6. Riesgos

| Riesgo | Mitigación |
|---|---|
| Pruebas de caracterización pueden fijar comportamiento incorrecto | Revisión de cada aserción contra la spec; mutación manual cuando sea viable |
| Dobles de Supabase divergen del SDK real | Limitar dobles a los métodos usados; validar contrato en T5 |
| Migración 007 aplicada a datos reales con `user_id IS NULL` | No aplicar sin revisión (P-01, ADR 0001) |
| Recursión o regresión de RLS | Suite RLS en CI local (`npm run test:db`) |

## 7. Rollback

- Código: revertir commits de la fase en la rama. No hay force push.
- Base de datos: la 007 no está aplicada a entornos reales. Si se aplica y falla, restaurar políticas previas desde 006 con script de rollback a redactar y aprobar antes de aplicar.
