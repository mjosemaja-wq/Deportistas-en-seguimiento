# Especificación de dominio · Deportistas en seguimiento

Consultorio de nutrición deportiva y clínica con tres profesionales, dos consultorios y atención presencial y online. Todos los datos de salud son de ejemplo. El sistema registra lo que decide el profesional y **no reemplaza su criterio**: no da indicaciones automáticas.

## Entidades y relaciones

```
profiles (rol único) ─┬─ professionals (certificaciones) ──< patients (profesional asignado)
                      └─ patients (cuenta del paciente)
requests ──> patients (al convertirse)
patients ──< appointments >── services ──< prices (vigencia)
             appointments >── professionals, rooms (null si online)
patients ──< movements (cargo | cobro | anulación) >── appointments
patients ──< measurements (versiones por group_id) ──> appointments
patients ──< history (versiones) · notes (internas) · plans (versiones) · followups
patients ──< shares (interconsulta) · access_log (cada apertura)
commands ──< events          proposals ──> registro y revisión de partida
closures ──< closure_adjustments ──> proposals
blocks (profesional o consultorio) · settings (reglas editables)
```

| Entidad | Identificador | Editable | Derivado (no se guarda) | Instantánea histórica |
|---|---|---|---|---|
| Solicitud | `sol-…` | estado, nota | *Vencida*, tiempo de respuesta | `respondedAt` |
| Paciente | `pac-…` | datos, período, profesional (con `rev`) | seguimiento pendiente | — |
| Turno | `tur-…` | estado (con `rev`) | ocupación, ausencias seguidas | `price`, `priceId` congelados |
| Movimiento | `mov-…` | solo la marca de anulación | saldo, pendiente por turno, próximo recibo | importe, recibo |
| Medición | `med-…` | nunca: se corrige con versión nueva | diferencia con la anterior | valores y derivados de cada versión |
| Historia | `his-…` | nunca: versión nueva | — | cada versión |
| Plan | `plan-…` | solo el borrador | — | versiones publicadas e históricas |
| Cierre | `cie-…` | nunca: ajuste vinculado | conciliado (total + ajustes) | total, cobros incluidos |

## Estados y transiciones válidas

| Entidad | Estados | Transiciones |
|---|---|---|
| Solicitud | Nueva, Contactada, Agendada, Vencida, Descartada | Nueva → Contactada · Agendada · Descartada; Contactada → Agendada · Descartada. *Vencida* = Nueva con 24 h sin respuesta (se puede seguir atendiendo; queda fuera de plazo). |
| Turno | Reservado, Confirmado, Atendido, Ausente, Cancelado, Reprogramado | Reservado → Confirmado · Cancelado · Reprogramado · Ausente; Confirmado → Atendido · Ausente · Cancelado · Reprogramado. Atendido, Ausente, Cancelado y Reprogramado son finales. |
| Plan | Borrador, Publicado, A revisar, Histórico | Borrador → Publicado; Publicado → A revisar (cambio de período) · Histórico; A revisar → Histórico. Una sola versión vigente (Publicado o A revisar). |
| Medición | vigente, corregida | vigente → corregida (al crear la versión siguiente). |
| Propuesta | pendiente, aprobada, rechazada | pendiente → aprobada · rechazada; decide dirección, distinta de quien creó. |

## Unidades

Dinero en **pesos enteros**. Peso en kg (1 decimal), talla y perímetros en cm, pliegues en mm, diámetros óseos en cm, grasa en %. Horario en hora local del consultorio (Buenos Aires), bloques de 10 minutos: lunes a viernes 9 a 20, sábados 9 a 13. Rangos válidos: peso 30–200 kg, talla 120–220 cm, pliegues 2–60 mm, perímetros 15–200 cm, diámetros 3–15 cm, grasa por bioimpedancia 3–60 %.

## Reglas de cálculo

- **IMC** = peso / (talla en m)², 1 decimal.
- **Suma de 6 pliegues** = tríceps + subescapular + supraespinal + abdominal + muslo + pantorrilla.
- **% de grasa (Faulkner, 1968)** = 5,783 + 0,153 × (tríceps + subescapular + supraespinal + abdominal). Con bioimpedancia, el valor del equipo.
- **Masa grasa** = peso × % / 100; **masa libre de grasa** = peso − masa grasa. **Cintura/cadera** con 2 decimales.
- **Cargo por ausencia o cancelación tardía** = `lateFeePct` (50 %) del precio congelado del turno, redondeado al peso. Cancelar con más de `cancelFreeHours` (24 h) no genera cargo.
- **Ausencias seguidas** = cantidad de turnos cerrados al final del historial (ordenados por fecha) que son Ausente, contando hasta el primer Atendido. Con 2 o más, el próximo turno exige seña del `depositPct` (50 %) registrada antes de confirmarse.
- **Saldo** = cargos − cobros no anulados. **Pendiente de un turno** = cargos del turno − cobros del turno no anulados.
- **Recibo** = mayor número de recibo existente + 1 (los anulados conservan su número).
- **Vencimiento de interconsulta** = creación + `shareDays` (7 días). Lectura mientras `ahora < vencimiento` y no esté revocada.
- **Seguimiento pendiente** = paciente activo sin medición vigente en los últimos `followUpDays` (60 días).
- **Ingresos del período** = suma de cobros no anulados con fecha en el período.

Las reglas entre paréntesis son las de ejemplo y se editan en Configuración; un cambio rige para los cálculos nuevos y no altera cargos, señas ni cierres ya registrados.

## Medición versionada sin prescripción automática

Una medición se carga con fecha de toma, unidades, autor y protocolo; los valores derivados se calculan en la base al guardarla. Para corregirla **no se edita la fila**: se crea una versión nueva con el mismo `groupId`, número de versión siguiente, `supersedes` apuntando a la anterior y el motivo. La anterior queda `corregida` con `supersededBy`, conservando sus valores originales. El evento registra estado anterior, nuevo y motivo.

La corrección no toca el plan aceptado, ni los cobros, ni genera notas o recomendaciones: si el profesional considera que hay que ajustar el plan, publica una versión nueva a mano. El portal del paciente muestra solo la versión vigente (marcada como corregida). Si la corrección parte de una versión que ya no es la vigente, se rechaza sin escribir nada. Prueba: `src/db/clinical.test.js` (fixture de 87,0 → 78,0 kg).

## Por qué cada operación se confirma o se rechaza completa

Cada acción que cambia agenda, saldo, permisos o estado es un **comando** con id, actor (de la sesión), revisión esperada y datos. Se ejecuta en una sola transacción: lee el estado vigente, valida todas las reglas, escribe el cambio de negocio, sus eventos y el registro del comando, y recién entonces guarda. Si cualquier regla falla —o se produce un error a mitad— no queda nada escrito: ni reserva, ni cargo, ni cambio de estado, ni evento. Así no puede haber, por ejemplo, un paciente creado sin su turno, un cobro sin recibo o un plan nuevo publicado con el anterior todavía vigente.

Repetir el mismo id con los mismos datos devuelve el resultado guardado sin otro efecto (un corte de conexión después de confirmar no duplica cobros ni turnos). El mismo id con otros datos se rechaza. Una revisión anterior a la vigente se rechaza sin pisar lo que otra sesión confirmó. Dos sesiones que compiten por el último bloque: la primera reserva y la segunda recibe «Ese bloque se ocupó recién», porque la validación ocurre dentro de la transacción (en Supabase, además, la restricción de exclusión de la base lo garantiza).
