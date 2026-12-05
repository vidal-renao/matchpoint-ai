# MEMORY — MatchPoint AI

## Estado
- **Fase:** 1 — MVP seguro.
- **Gates:** Gate 0 (casos reales anonimizados) **abierto** — solo fixtures sintéticos. Gate 1 (revisión humana) **abierto**. **Producción bloqueada.**
- **Especificación:** `docs/spec/phase-1-mvp-security.md` — **Proposed, pendiente de aprobación del propietario.**
- **Plan:** `docs/plan/phase-1-plan.md` — **Proposed, pendiente de aprobación del propietario.**

## Tarea activa
- Ninguna implementación autorizada hasta aprobar spec y plan.
- Última tarea completada: **T2** (migraciones DB y RLS).

## Evidencias verificadas
| Fecha | Commit | Evidencia |
|---|---|---|
| 2026-12-05 | `49fd56e` | Auditoría y hardening inicial. 59 tests unitarios. |
| 2026-12-05 | `c48039c` | RLS en PostgreSQL 16: RED 12/19 fallos con 001–006; GREEN 19/19 con 001–007. Corrección F-07 (recursión en políticas de agencias). `npm test` 59/59. |

Comandos de referencia:
- `npm test`
- `npm run test:db` (requiere `TEST_DATABASE_URL`)
- `tests/db/setup-test-db.sh` (recrea la base de pruebas)

## Decisiones
- Autorización de agencias mediante funciones `SECURITY DEFINER` (ADR 0001, migración 007).
- La migración 007 no se aplica a ningún entorno real sin autorización explícita.

## Bloqueos y pendientes del propietario
- P-01: aplicar 007 a Supabase real y revisar `candidates` con `user_id IS NULL`.
- P-03: actualizar Next.js a ≥ 16.4.5.
- P-05: retención de filas anónimas heredadas.
- P-06: base jurídica nDSG para compartir datos con agencias. No se declara cumplimiento.
- P-07: coste de re-ejecución del matching.
- Aprobación de spec y plan (ver arriba).

## Siguiente paso
1. El propietario aprueba o corrige `docs/spec/phase-1-mvp-security.md` y `docs/plan/phase-1-plan.md`.
2. Con aprobación: T1 (esquemas y fixtures sintéticos).
