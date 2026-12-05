# Guía de ejecución — VIDAL ECOSYSTEM

AGENTS.md es la fuente normativa. Esta guía desarrolla sus procedimientos sin sustituir las reglas obligatorias.

## Selección por plataforma
| Plataforma | Implementación habitual | Auditoría especializada |
|---|---|---|
| Claude Code | Sonnet disponible, esfuerzo medio o equivalente | Opus disponible para riesgo alto |
| Codex CLI/Web | Modelo Codex adecuado disponible, medium | Modelo de razonamiento alto disponible |
| Gemini | Modelo equilibrado disponible | Modelo de razonamiento avanzado disponible |
| OpenCode | Modelo configurado de coste/competencia equilibrados | Modelo especializado disponible |

No fijar versiones obsoletas ni inventar capacidades. Comprueba selector/configuración real. Si el cliente no carga AGENTS.md, usa su mecanismo nativo de referencia. En Claude Code, CLAUDE.md importa @AGENTS.md. No cambies configuración global sin autorización.

## Delegación
Coordinator, planner, implementer y docs-keeper son roles lógicos del principal por defecto. Activa db-architect, frontend-designer o reviewer como subagentes cuando el alcance lo justifique. Cada delegación define objetivo, requisito, archivos pertinentes, límites de escritura, QA y formato breve de evidencias. Evita que dos agentes escriban los mismos archivos; usa aislamiento de ramas/worktrees cuando corresponda. Revisa e integra resultados. En cambios críticos busca revisión independiente; declara su ausencia si no está disponible.

## Presupuesto de consumo
Usa métricas reales disponibles, no estimaciones inventadas. Umbrales orientativos, no límites del proveedor:
- 40–100% restante: desarrollo normal, delegación selectiva.
- 20–39%: limitar delegación y priorizar bloques completos.
- 10–19%: no abrir módulos nuevos; reservar QA y cierre.
- 0–9%: preparar continuidad segura, guardar evidencia y estado sin afirmar verificaciones inexistentes.

Lee únicamente archivos pertinentes y logs acotados. Reutiliza evidencias vigentes. Ejecuta tests focalizados durante TDD y suite global requerida antes de cerrar. Si una verificación no puede ejecutarse, registra bloqueo y conserva tarea abierta.

## Continuidad entre sesiones
MEMORY.md indica tarea activa, commit/branch, evidencia verificable, bloqueos y próximo paso. Mantén el índice breve y traslada historial extenso a journal/changelog. No copies reglas allí. Prompt opcional: «Continúa desde el último estado verificado».
