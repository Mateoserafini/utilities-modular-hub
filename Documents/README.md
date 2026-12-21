# Documentación

| Documento                          | Qué responde                                                                                                      | Cuándo cambia                                           |
| :--------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------ |
| [`intent.md`](./intent.md)         | **Por qué** existe la app, para quién y qué entra en v1                                                           | Casi nunca: solo si cambia la visión                    |
| [`spec.md`](./spec.md)             | **Qué** hace: modelo de datos, API, casos de uso y testing                                                        | Cada vez que cambia una regla. Es la fuente de verdad   |
| [`decisiones.md`](./decisiones.md) | **Qué pasó y por qué**: una sección por sesión de trabajo (commits, decisiones tuyas y del asistente, incidentes) | Al cerrar cada sesión                                   |
| [`pendientes.md`](./pendientes.md) | **Qué falta**: lo abierto, por prioridad                                                                          | En cada sesión, a medida que se resuelve o aparece algo |
| [`PRODUCT.md`](./PRODUCT.md)       | **Contexto de producto** (esquema Impeccable: audiencia, flujos, tono)                                            | Si cambia el posicionamiento o los módulos              |
| [`DESIGN.md`](./DESIGN.md)         | **Sistema visual Hum** (tokens OKLCH, tipografía, superficies, reglas de UI)                                      | Si cambia el diseño o los tokens visuales               |

## Dónde está cada cosa

| Qué buscás                                                                 | Dónde                                  |
| :------------------------------------------------------------------------- | :------------------------------------- |
| Qué es la app, cómo levantarla, cómo se publica y las variables de entorno | [`README.md`](../README.md) de la raíz |
| Reglas para el asistente, cómo agregar un módulo, comandos y publicación   | [`CLAUDE.md`](../CLAUDE.md)            |
| Puente de reglas y convivencia de skills para Antigravity                  | [`AGENTS.md`](../AGENTS.md)            |
| Por qué existe la app y su alcance                                         | [`intent.md`](./intent.md)             |
| Qué hace: datos, API, casos de uso (CU-01 a CU-19) y tests                 | [`spec.md`](./spec.md)                 |
| Contexto de producto para auditoría y pulido UI/UX                         | [`PRODUCT.md`](./PRODUCT.md)           |
| Sistema visual **Hum**, tokens OKLCH y reglas de diseño                    | [`DESIGN.md`](./DESIGN.md)             |
| Qué se hizo y decidió en cada sesión (la más nueva arriba)                 | [`decisiones.md`](./decisiones.md)     |
| Lo que falta, por prioridad, y **cómo retomar la próxima sesión**          | [`pendientes.md`](./pendientes.md)     |
| Seguimiento temporal de un trabajo en curso (ignorado por git)             | `odd/`                                 |

Al resolver un pendiente se borra de `pendientes.md` y se anota en `decisiones.md` con fecha + commit.

## Reglas

- Ante una diferencia entre el código y `spec.md` sin decisión registrada, se pregunta; lo que se decide se anota en `decisiones.md` y se corrige el que estaba mal.
- `decisiones.md` es un historial que solo crece: las sesiones van de la **más nueva a la más vieja** y lo escrito no se reescribe.
- `pendientes.md` es una lista viva: cuando un ítem se resuelve **sale de ahí** y su resolución (fecha + commit) se anota en la sesión de `decisiones.md`.
- El seguimiento temporal de un trabajo en curso (pedido, tareas, log) vive en `odd/`, una carpeta ignorada por git. Al cerrar el trabajo, lo que importa pasa a `decisiones.md` o `pendientes.md` y el archivo se borra.
