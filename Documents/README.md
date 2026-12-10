# Documentación

Leela en este orden: es el mismo orden en que se escribió.

| # | Documento | Qué responde | Cuándo cambia |
| :--- | :--- | :--- | :--- |
| 1 | [`intent.md`](./intent.md) | **Por qué** existe la app, para quién y qué entra en v1 | Casi nunca: solo si cambia la visión |
| 2 | [`spec.md`](./spec.md) | **Qué** hace: modelo de datos, API, casos de uso y testing | Cada vez que cambia una regla. Es la fuente de verdad |
| 3 | [`design/`](./design/) | **Cómo** se divide el trabajo: diseño de los módulos de implementación | Al planificar una etapa grande |
| 4 | [`plans/`](./plans/) | Plan paso a paso de un módulo concreto | Uno por módulo planificado en detalle |
| 5 | [`sesiones/`](./sesiones/) | **Qué pasó**: registro de cada sesión de trabajo y lo que quedó pendiente | Al cerrar cada sesión |
| 6 | [`tareas/`](./tareas/) | Seguimiento de trabajos puntuales (pedido, decisiones, evidencia y commits) | Mientras dura el trabajo |

Regla práctica: si el código y `spec.md` no coinciden, gana `spec.md` (o se lo actualiza a propósito). Los planes, las sesiones y las tareas son históricos: no se reescriben, se agregan nuevos.

Los archivos fechados usan el prefijo `AAAA-MM-DD-` para que se ordenen solos.
