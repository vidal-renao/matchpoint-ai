# AGENTS.md — VIDAL ECOSYSTEM
Estado: DRAFT. Producción bloqueada hasta Gate 1 y autorización aplicable.
Fuente oficial: https://github.com/vidal-renao/vidal-harness-template

## Inicio y autonomía
- Lee MEMORY.md, instrucciones locales y únicamente las specs, plan, ADR y tareas pertinentes. Contrasta el estado Git y las evidencias antes de continuar.
- Continúa por la primera tarea pendiente del alcance aprobado. Conserva los contratos específicos del proyecto; no sincronices reglas sobrescribiendo archivos ni cambies arquitectura sin aprobación.
- Consulta al propietario solo ante decisiones sustanciales, bloqueos que requieran su intervención, riesgos críticos, costes adicionales o producción no autorizada. El silencio no es aprobación.

## Reglas obligatorias
- Cero declaraciones legales/médicas automáticas; incertidumbre explícita; Human-in-the-Loop obligatorio.
- Separa lógica determinista de propuestas IA validadas con Zod. RLS desde las migraciones, mínimo privilegio y secretos fuera de código/logs.
- EARS → QA de spec → plan aprobado → tareas (máximo 10 por fase) → RED → GREEN → Verify → MEMORY. Ejecuta tests focalizados y la verificación global exigida; no reduzcas seguridad ni QA para ahorrar consumo.
- Gate 0: casos reales anonimizados validados. Gate 1: revisión humana del MVP y pruebas antes de producción. Respeta gates adicionales.
- No declares completado, probado o desplegado sin evidencia. MEMORY.md registra estado, decisiones, tarea activa, evidencias, bloqueos y siguiente paso, no reglas duplicadas.

## Modelos y agentes
- Un agente principal por defecto; razonamiento medio o equivalente disponible. Bajo para tareas rutinarias de bajo riesgo; alto para SQL/RLS, identidad, seguridad y arquitectura compleja.
- Usa subagentes reales solo para trabajo independiente o revisión especializada; máximo dos simultáneos salvo excepción justificada. No simules revisión independiente.
- Evita lecturas duplicadas, logs extensos y tareas solapadas. Extra alto solo para bloqueos críticos tras dos intentos razonados, si existe y el presupuesto lo permite.
- No actives modos de coste adicional ni compres cuota sin permiso. No afirmes cambiar modelos, esfuerzo o cuota si el entorno no ofrece ese control.
- Para selección por plataforma, delegación y umbrales de cuota, consulta [docs/guide/execution.md](docs/guide/execution.md) solo cuando corresponda.

## Referencias bajo demanda
- [Playbook oficial](PLAYBOOK_HARNESS_VIDAL_ECOSYSTEM.md): metodología completa, proyectos nuevos y gates.
- [Guía de ejecución](docs/guide/execution.md): modelos, subagentes y gestión de consumo.
