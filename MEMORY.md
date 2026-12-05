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
| 2026-12-05 | T6 (commit de docs de esta entrada) | `docs/qa/PHASE-1-QA.md`, CHANGELOG, MEMORY. |

Verificación global al cierre de T5: `npx vitest run` 143/143; `npm run test:db` 19/19; `npx tsc --noEmit` exit 0; `npm run build` exit 0. Siete mutaciones detectadas y revertidas.

Comandos de referencia:
- `npx vitest run`
- `npm run test:db` (requiere `TEST_DATABASE_URL`)
- `tests/db/setup-test-db.sh` (recrea la base de pruebas)

## Decisiones
- Autorización de agencias mediante funciones `SECURITY DEFINER` (ADR 0001, migración 007).
- La migración 007 no se aplica a ningún entorno real sin autorización explícita.

## Preguntas abiertas nuevas (QA fase 1)
- `getAgencyCandidates` permite leer candidatos a rol `viewer`. ¿Es intencionado?
- `getAgencyForUser` usa `.limit(1)` sin orden: usuario con varias agencias obtiene una arbitraria.

## Bloqueos y pendientes del propietario
- P-01: aplicar 007 a Supabase real y revisar `candidates` con `user_id IS NULL`.
- P-03: actualizar Next.js a ≥ 16.4.5.
- P-05: retención de filas anónimas heredadas.
- P-06: base jurídica nDSG para compartir datos con agencias. No se declara cumplimiento.
- P-07: coste de re-ejecución del matching.
- Aprobación de spec y plan (ver arriba).

## Siguiente paso
1. Decidir si se aplica la migración 007 a Supabase (P-01), con revisión de `user_id IS NULL`.
2. Responder las preguntas abiertas de agencias.
3. E2E con Playwright y contratos reales (P-08), solo con autorización de credenciales.
4. Gate 0 y Gate 1 antes de cualquier despliegue.
