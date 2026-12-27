# MEMORY — MatchPoint AI

## Estado
- **Fase:** 1 — MVP seguro.
- **Gates:** Gate 0 (casos reales anonimizados) **abierto** — solo fixtures sintéticos. Gate 1 (revisión humana) **abierto**. **Producción bloqueada.**
- **Especificación:** `docs/spec/phase-1-mvp-security.md` — **Approved** por el propietario.
- **Plan:** `docs/plan/phase-1-plan.md` — **Approved** por el propietario.

## Tarea activa
- Fase 1 ejecutada: T1–T6 completadas. Sin tarea activa.
- Evidencia y matriz requisito → test: `docs/qa/PHASE-1-QA.md`.

## Evidencias verificadas
| Fecha | Commit | Evidencia |
|---|---|---|
| 2026-12-05 | `49fd56e` | Auditoría y hardening inicial. 59 tests unitarios. |
| 2026-12-05 | `c48039c` | RLS en PostgreSQL 16: RED 12/19 fallos con 001–006; GREEN 19/19 con 001–007. Corrección F-07. |
| 2026-12-05 | `4e7b63c` | T1 esquemas y fixtures sintéticos. |
| 2026-12-05 | `98759a1` | T3 motor de matching con dobles. |
| 2026-12-05 | `8fa791b` | T4 subida de CV con dobles. |
| 2026-12-05 | `f9c4f66` | T5 autorización de acciones con dobles. Corrige tipos de T3/T4. |
| 2026-12-05 | `896ae5c`, `3e78d0d` | T6 documentación. |
| 2026-12-05 | `7ff25dc`, `7fa8ca3`, `0c70427`, `551e300`, `c7d402f`, `73a6119`, `f0e2805` | Correcciones de auditoría A-06, A-07, A-09, A-02, A-03, A-08 y ajuste de cuota. Ver `docs/qa/PHASE-1-QA.md` §8. | `docs/qa/PHASE-1-QA.md`, CHANGELOG, MEMORY. |
| 2026-12-05 | pendiente | Esquema `matchpoint`: 007 mueve tablas desde public (idempotente); clientes Supabase con `db.schema`; test:db 23/23 con 007 en el flujo; vitest 158/158; tsc exit 0. Requiere `matchpoint` en Exposed schemas (Settings → API). |

| 2026-12-27 | pendiente | Migración 011 (`sql/011_least_privilege_grants.sql`): mínimo privilegio (revoca TRUNCATE/TRIGGER/REFERENCES y escrituras de `authenticated`/`anon`), fija search_path de helpers SECURITY DEFINER y revoca EXECUTE del trigger de audit. **NO aplicada en Supabase** (solo Postgres local). |
| 2026-12-27 | pendiente | Migración 010 (`sql/010_agencies_column_grants.sql`): revoca UPDATE de tabla a `authenticated` en agencies y concede solo `name, website, description, updated_at`. Cierra escalada de plan/billing por owner. **NO aplicada en Supabase** (solo probada en Postgres local). |

Verificación global tras correcciones de auditoría: `npx vitest run` 154/154; `npm run test:db` 21/21; `npx tsc --noEmit` exit 0. Build verificado al cierre de T5 (exit 0).

Comandos de referencia:
- `npx vitest run`
- `npm run test:db` (requiere `TEST_DATABASE_URL`)
- `tests/db/setup-test-db.sh` (recrea la base de pruebas)

## Decisiones
- Autorización de agencias mediante funciones `SECURITY DEFINER` (ADR 0001, migración 007).
- La migración 007 no se aplica a ningún entorno real sin autorización explícita.

## Decisiones abiertas del propietario (auditoría)
- A-01: exposición de candidatos a agencias, alta de agencias, límites de ofertas y trial.
- A-05: revisión humana antes de emparejar o marcar `ready_for_hire` (HITL).
- A-04 y A-10: retención de CVs huérfanos y supresión de perfiles antiguos.
- TOCTOU de la cuota de subidas (requiere lock o contador atómico).
- `getAgencyCandidates` permite leer candidatos a rol `viewer`. ¿Es intencionado?
- `getAgencyForUser` usa `.limit(1)` sin orden (usuario con varias agencias).
- Transferencias fuera de Suiza (CV a Anthropic; nombre a WhatsApp).
- Supabase real: revisar `pg_policies` de `storage` y la configuración de Confirm email antes de aplicar 007.

## Bloqueos y pendientes del propietario
- P-01: aplicar 007 a Supabase real y revisar `candidates` con `user_id IS NULL`.
- P-03: actualizar Next.js a ≥ 16.4.5.
- P-05: retención de filas anónimas heredadas.
- P-06: base jurídica nDSG para compartir datos con agencias. No se declara cumplimiento.
- P-07: coste de re-ejecución del matching.

## Estado en Supabase (2026-12-07)
- Proyecto `upuhppsbolpdpaighzfq`: migración 007 aplicada (`matchpoint_007_security_hardening`). Tablas en schema `matchpoint`. Copias de respaldo en `matchpoint_backup_20261205` y `matchpoint_backup_20261207`.
- Exposición de `matchpoint` en Settings → API → Exposed schemas: confirmada por el propietario (2026-12-07). No verificada por el agente.
- **Pendiente:** prueba E2E real contra la API y decisión sobre candidatos sin `user_id` (P-05).
- Detalle en `docs/qa/PHASE-1-QA.md` §9.

## Siguiente paso
1. Añadir `matchpoint` en Exposed schemas del proyecto (acción del propietario) y probar la API desde un entorno con acceso.
2. Responder las decisiones abiertas de auditoría (sección anterior).
3. E2E con Playwright y contratos reales (P-08), solo con autorización de credenciales.
4. Gate 0 y Gate 1 antes de cualquier despliegue.
