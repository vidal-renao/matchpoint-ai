# Playbook Maestro: Desarrollo Escalable con Harness (Whiteboard + Claude Code + Codex)

**Propietario:** VIDAL ECOSYSTEM
**Propósito:** Metodología estándar para llevar una idea de software desde la conceptualización visual hasta una aplicación escalable, auditada y probada con agentes autónomos (**Claude Code** y **OpenAI Codex CLI**).

---

## FASE 0: Conceptualización, Recorte MVP y Pizarra (Claude Whiteboard)
1. **Documento de Propuesta y Adenda:** Define problema, usuarios y **Guardrails** (reglas que nunca se violan). Separa el MVP v1.0 de funciones futuras (v1.1 / v2).
2. **Orquestación en Claude Whiteboard:**
   * Abre **Claude -> Artifacts -> Whiteboard**, adjunta tus documentos y usa este prompt:
   > "Actúa como Arquitecto de Software Principal. Analiza los documentos adjuntos y organiza el sistema en 6 zonas conectadas con flechas de flujo: (1) Guardrails y Alcance MVP en rojo, (2) Pipeline de Ingesta y Datos en azul, (3) Motor de Lógica Determinista en verde, (4) Entregables y Seguridad en cian, (5) Matriz de Pruebas EARS -> QA en morado, y (6) Gobernanza y Gates en amarillo."

---

## FASE 1: Creación del Harness (Estructura del Repositorio)
Ejecuta el script `init-new-project.ps1` para generar este árbol estándar:
- `AGENTS.md`: Fuente única de verdad (Codex y Claude).
- `CLAUDE.md`: Importación automática de `@AGENTS.md` en Claude Code.
- `MEMORY.md`: Índice vivo de estado entre sesiones.
- `docs/guide/execution.md`: Procedimientos de modelos, delegación y consumo bajo demanda.
- `.mcp.json`: Servidores MCP (Supabase, Playwright, Context7).
- `docs/spec/ears.md`: Requisitos codificados (`EARS-XXX-000`).
- `docs/plan/architecture.md`: Esquema DB, RLS y fronteras de módulos.
- `docs/tasks/phase-1.md`: Máximo 10 tareas atómicas ordenadas.
- `tests/fixtures/`: Casos reales anonimizados en JSON.

---

## FASE 2: Especificación EARS y Fronteras de Arquitectura
1. **Requisitos EARS:** Usa siempre **`WHEN / IF`** *(condición)*, **`THE SYSTEM SHALL [NOT]`** *(acción)* + código `EARS-DOM-000` + criterio QA.
2. **Fronteras Estrictas:** Separa `src/domain/` (lógica pura determinista sin IA) de `src/services/` (IA con validación Zod y confirmación humana). Aplica RLS en PostgreSQL desde la primera migración.

---

## FASE 3: Ejecución Autónoma con TDD Estricto
Las reglas obligatorias de inicio, modelos, agentes y consumo viven en [AGENTS.md](./AGENTS.md). Los procedimientos ampliados se consultan bajo demanda en [docs/guide/execution.md](./docs/guide/execution.md). Claude Code importa `@AGENTS.md` desde CLAUDE.md; Codex usa AGENTS.md. En otras plataformas verifica la carga de las instrucciones del repositorio.

Prompt opcional de continuidad: «Aplica AGENTS.md y continúa autónomamente desde el último estado verificado en MEMORY.md, dentro del alcance aprobado».

El flujo TDD y los Gates de AGENTS.md siguen siendo obligatorios. No se requiere repetir las reglas en cada prompt.

---

## FASE 4: Gates de Control y Multi-Dispositivo
1. **Gate 0:** Validar datos reales antes de cerrar especificaciones.
2. **Gate 1:** Revisar tests en local antes de desplegar a producción.
3. **Multi-dispositivo:** Sube el repositorio a **GitHub privado** tras la Fase 1 local para continuar desde tus otros PCs o móvil en **Claude Cloud** o **Codex Web**.
