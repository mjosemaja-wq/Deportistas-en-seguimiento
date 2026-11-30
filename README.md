# Pulso Nutrición Deportiva · Deportistas en seguimiento

Sistema para que un consultorio de nutrición deportiva reciba consultas, dé turnos, mida, arme planes y cobre cada prestación, con tres profesionales que comparten agenda, consultorios y pacientes.

> **Demo con datos de ejemplo.** Todos los nombres, celulares, valores y mediciones son inventados. El sistema no da indicaciones automáticas: solo registra lo que decide el profesional. «Pulso Nutrición Deportiva» es el alias del negocio.

- **Stack:** React 18 + Vite + Tailwind CSS + React Router.
- **Persistencia:** `localStorage` del navegador (demo local, sin servicios externos). La capa `src/db` cumple el papel de la base: transacciones atómicas, permisos por rol, comandos idempotentes y eventos.
- **Despliegue:** Vercel (ver abajo).

## Estado por fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Modelo de datos, motor de reglas, base con comandos y semilla completa. Inicio público (cuatro prestaciones, primera consulta, modalidades, reintegro, «Solicitar consulta» sin scroll), solicitud en 3 pasos con celular de 10 dígitos, ingreso por rol, bandeja de solicitudes con vencidas, alta de paciente con primera consulta, listado de pacientes y portal (próximo turno, seña, saldo) | Hecha |
| 2 | Agenda diaria y semanal por profesional y consultorio con bloqueos y reprogramación; cancelación con aviso de cargo, ausencias y seña; cobros con recibo, comprobante y anulación; cuenta del paciente con WhatsApp y `.ics`; ABM de prestaciones (precio con vigencia) y consultorios | Hecha |
| 3 | Ficha con línea de tiempo; historia por secciones con versiones y notas internas; mediciones (pliegues, perímetros, diámetros, bioimpedancia) con rangos, derivados, comparación y corrección versionada; planes con energía y g/kg; seguimiento online; interconsultas y registro de aperturas; portal «Mi seguimiento» completo | **Lista para revisar** |
| 4 | Informes con filtro y CSV (ocupación, prestaciones, ingresos, ausentismo, respuesta, sin medición); configuración de personal y reglas; auditoría; propuestas, ajustes y cierre; archivos SQL de referencia; especificación de dominio y README final | Pendiente |

## Cuentas de prueba

Contraseña de todas: `demo1234`. Ingreso en `/ingresar` (los botones de la derecha completan el formulario). Sin confirmación ni recuperación por correo.

| Rol | Correo | Qué ve |
|---|---|---|
| Dirección médica | direccion@demo.ar | Todo, incluido el registro de accesos |
| Profesional (antropometría) | camila@demo.ar | Sus pacientes asignados y los compartidos por interconsulta vigente |
| Profesional (antropometría, plantas) | julieta@demo.ar | Ídem |
| Recepción | recepcion@demo.ar | Solicitudes, agenda, pacientes y cobros; nunca la historia clínica |
| Paciente (caso de aceptación, rugby) | tomas@demo.ar | Solo lo propio y publicado |
| Paciente (running) | sofia@demo.ar | Solo lo propio y publicado |

El registro público (`/registro`) no tiene campo de rol: la operación `auth.register` crea siempre un usuario `paciente`, aunque se le envíe otro rol.

## Cómo correrlo

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # pruebas del motor de reglas y de la base
npm run build    # genera dist/
```

`/demo` muestra el estado de las fases y permite **restablecer los datos de ejemplo**. Copiá `.env.example` a `.env` solo si querés cambiar la clave de almacenamiento.

## Despliegue en Vercel

1. En Vercel: **Add New → Project → Import** este repositorio.
2. Framework: Vite (lo detecta solo). Build `npm run build`, salida `dist`. `vercel.json` ya incluye la reescritura para que las rutas de la SPA funcionen al recargar.
3. No hace falta configurar variables de entorno.
4. La URL de previsualización es la que aparece en **Domains** del proyecto.

## Recorrido de la fase 2

1. **Recepción → Agenda** (`/equipo/agenda`): vista Día o Semana, agrupada por profesional o por consultorio (con columna Online). Los bloqueos se ven rayados y el sábado a la tarde, cerrado.
2. Abrí el control de **Tomás Herrera** (marca «SEÑA»). «Confirmar» se rechaza: falta la seña del 50 % por dos ausencias seguidas. «Registrar seña» genera el recibo siguiente (0046) y después se puede confirmar.
3. **Nuevo turno**: probá un control para un paciente nuevo (pide primera consulta), una antropometría con la dirección (falta certificación) o un horario bloqueado: la base rechaza y la pantalla explica el motivo.
4. **Cancelar** muestra antes si hay cargo (menos de 24 h = 50 %). **Reprogramar** conserva el precio congelado y la seña, y libera el bloque anterior.
5. **Cuenta del paciente** (desde Pacientes o Cobros): prestaciones sin cobrar, cobro con medio y monto, recibo correlativo, comprobante para reintegro (imprimir o descargar) y recordatorio por WhatsApp con el texto armado.
6. **Cobros**: filtro por fechas y búsqueda; «Anular» pide motivo, deja el cobro visible como anulado, agrega el movimiento vinculado y corrige el saldo.
7. **Dirección → Prestaciones y consultorios**: alta, edición y baja de prestaciones; precio nuevo con vigencia futura (los turnos ya agendados no cambian); horario de cada consultorio (el 2 cierra los sábados).
8. **Portal del paciente**: lista de turnos con «Agregar al calendario» (.ics), cancelación con aviso de cargo y comprobantes descargables.

### Operación indivisible que reserva un bloque

`appointment.book` (y `request.convert`, `appointment.reschedule`) corren en una sola transacción: leen el estado vigente, eligen consultorio libre y abierto, validan primera vez, certificación, modalidad, superposición de profesional y consultorio, y bloqueos; congelan el precio vigente; escriben el turno, su evento y el registro del comando. Si cualquier regla falla no se escribe nada. Repetir el mismo id de comando devuelve el turno ya reservado sin reservar otro; el mismo id con otros datos se rechaza.

### Cargo por ausencia y seña

- Ausente o cancelación con menos de 24 h: cargo = 50 % del precio congelado del turno, redondeado al peso.
- Ausencias seguidas = cantidad de turnos cerrados (Atendido o Ausente) al final del historial que son Ausente. Se calcula siempre desde los turnos, sin contadores. Con 2 o más, los turnos reservados a futuro quedan marcados «exige seña» y no se pueden confirmar hasta registrar la seña (50 %, con recibo).

## Recorrido de la fase 3

1. **Profesional** (`camila@demo.ar`) → Pacientes → **Tomás Herrera**. Abrir la ficha queda registrado (usuario y hora) en la base.
2. **Mediciones**: última medición con números grandes y diferencia contra la anterior, gráficos de evolución (peso, % de grasa, suma de 6 pliegues; un gráfico por medida, con tooltip y vista de tabla). «Nueva medición» con pliegues, perímetros, diámetros o bioimpedancia, con validación de rangos.
3. **Caso de dominio**: «Corregir» la última medición, cambiar el peso (ej. de 87,1 a 78,1 kg) y escribir el motivo. Queda la versión 1 identificada como «corregida» con su valor original y la versión 2 vigente con los derivados recalculados. El plan publicado y los cobros no cambian.
4. **Resumen → Período de temporada**: pasar a Competencia. El plan vigente queda «A revisar»; el portal lo sigue mostrando con un aviso. En **Planes** se arma un borrador (energía, g/kg de proteína y carbohidratos, plantilla de comidas) y al publicarlo la versión anterior pasa a Histórico.
5. **Historia**: secciones clínica, alimentaria, deportiva y entrenamiento; cada guardado es una versión nueva. **Notas internas**: nunca llegan al portal.
6. **Interconsultas**: compartir la ficha con la dirección por 7 días. **Dirección** (`direccion@demo.ar`) la abre y en **Registro de accesos** aparece la apertura vía «Interconsulta». Con `julieta@demo.ar` la ficha de Tomás no abre (no asignado).
7. **Seguimiento online** (ej. Lautaro Giménez, paciente online de dirección): registrar la videollamada con el enlace pegado a mano, descargar y registrar el envío del plan, y notas remotas con fecha.
8. **Portal** (`tomas@demo.ar`): plan vigente (con aviso si está «A revisar»), diferencias con la medición anterior, gráficos de evolución, descarga del plan y seguimiento online.

### Medición versionada sin prescripción automática

Cada medición guarda fecha de toma, unidades (kg, cm, mm, %), autor y valores cargados; los derivados se calculan en la base al guardar. Una corrección **no edita** la fila: crea una versión nueva con el mismo `groupId`, `supersedes` apuntando a la anterior y el motivo, y marca la anterior como `corregida` con `supersededBy`. Todo ocurre en una sola transacción con su evento (estado anterior y nuevo). El sistema no recomienda nada ni modifica planes o cobros: si el profesional quiere ajustar el plan, publica una versión nueva a mano. Si la corrección parte de una versión que ya no es la vigente, se rechaza sin escribir nada.

### Vencimiento de una interconsulta

`expiresAt = momento de creación + 7 días` (configurable en `CONFIG.shareDays`). La lectura vale mientras `ahora < expiresAt` y no fue revocada; se verifica en la base en cada apertura (`chart.open`) y en cada consulta de la ficha. La interconsulta da solo lectura: cualquier escritura clínica devuelve `READ_ONLY`.

## Arquitectura

```
src/
  engine/   reglas puras, sin React ni almacenamiento (reloj, dinero, catálogo, rules)
  db/       "base de datos": store (transacciones), commands (RPC), handlers, policies (RLS), queries, seed, auth
  ui/       componentes, hooks y layouts
  pages/    pantallas públicas, del equipo y del portal
```

### Módulos y entidades

Pacientes es el centro. Cada tabla tiene `id` y, si es editable, `rev` (revisión).

| Módulo | Tablas | Relaciones |
|---|---|---|
| Usuarios | `users` (rol único), `professionals` (certificaciones) | `professionals.userId → users` |
| Pacientes | `patients` (profesional asignado, deporte, objetivo, período) | `userId → users`, `professionalId → professionals` |
| Solicitudes | `requests` | `patientId → patients` al convertirse |
| Agenda | `appointments`, `services`, `prices`, `rooms` | turno → paciente, prestación, profesional, consultorio (null si online), `priceId` congelado |
| Historia y mediciones | `history`, `measurements`, `notes` (internas) | versiones encadenadas por `groupId`, `supersedes`, `supersededBy` |
| Planes | `plans` | una sola versión vigente por paciente |
| Cobros | `movements` (`cargo`, `cobro`, `anulacion`), `closures` | `appointmentId`, `voidOf`; recibo correlativo `receiptNo` |
| Accesos | `shares` (interconsultas con vencimiento), `accessLog` | paciente, profesional destino |
| Trazabilidad | `commands`, `events`, `proposals` | evento → comando origen |

### Dato editable, cálculo derivado e instantánea histórica

- **Editable** (con `rev`): datos del paciente, estado de solicitud y turno, plan en borrador.
- **Derivado** (nunca se guarda como contador): estado *Vencida*, saldo del paciente (cargos − cobros no anulados), ausencias seguidas, próximo recibo, seguimiento pendiente, valores derivados de cada medición (se calculan al guardar la versión y quedan con ella).
- **Instantánea histórica**: precio congelado en el turno (`price`, `priceId`), totales del cierre de caja, versiones anteriores de mediciones, historia y planes, eventos con estado anterior y nuevo.

### Transiciones válidas (`src/engine/catalog.js`)

| Entidad | Desde → hacia |
|---|---|
| Solicitud | Nueva → Contactada, Agendada, Descartada · Contactada → Agendada, Descartada · *Vencida* = Nueva con 24 h sin respuesta (derivado, se puede seguir atendiendo) |
| Turno | Reservado → Confirmado, Cancelado, Reprogramado, Ausente · Confirmado → Atendido, Ausente, Cancelado, Reprogramado · el resto son finales |
| Plan | Borrador → Publicado · Publicado → A revisar, Histórico · A revisar → Histórico |

### Reglas que nunca se rompen

1. Un profesional no tiene dos turnos superpuestos; un consultorio tampoco. Los turnos online no ocupan consultorio. Cancelado y Reprogramado liberan el bloque.
2. Un paciente sin primera consulta atendida solo puede reservar una primera consulta de 60 min.
3. Antropometría solo con profesional certificado; antropometría y bioimpedancia nunca online; la bioimpedancia muestra la preparación.
4. Solicitud sin respuesta a las 24 h → Vencida.
5. Cancelar con más de 24 h: sin cargo. Con menos o ausencia: cargo del 50 %. Dos ausencias seguidas: seña del 50 % antes de confirmar.
6. El precio se congela al agendar; un cambio con vigencia futura solo afecta turnos nuevos.
7. Los cobros no se borran: la anulación marca el cobro, lo deja visible y corrige el saldo. Recibos correlativos desde 0001.
8. Una sola versión vigente del plan; cambiar el período la marca «A revisar».
9. Las mediciones se versionan; corregir crea una versión nueva y no toca planes ni cobros.
10. Un profesional abre solo fichas asignadas o compartidas (7 días). Cada apertura queda registrada. Las notas internas nunca llegan al portal.

## Consistencia (equivalente a la base)

Toda operación que cambia estado es un **comando** `{ id, type, entityId, expectedRev, data }` que se ejecuta en `src/db/commands.js`:

- **Actor:** sale de la sesión guardada, nunca del payload. Cada tipo de comando declara qué roles lo pueden ejecutar.
- **Transacción:** `transact()` trabaja sobre una copia del estado y guarda todo junto (escritura de negocio + eventos + registro del comando). Si algo falla a mitad, no se guarda nada.
- **Idempotencia:** se guarda la huella (`fingerprint`) de los datos. Mismo id + mismos datos → devuelve el resultado guardado sin otro efecto. Mismo id + otros datos → `IDEMPOTENCY_CONFLICT` sin escrituras.
- **Revisión esperada:** si `expectedRev` no coincide con la revisión vigente → `STALE_REVISION`; el estado confirmado queda intacto y la pantalla ofrece «Actualizar datos».
- **Concurrencia:** la validación del recurso (bloque libre) se hace dentro de la transacción contra el estado recién leído. En el navegador `localStorage` es síncrono, así que dos pestañas no pueden intercalar lectura y escritura; además `meta.dbRev` rechaza guardar sobre un estado que cambió (`CONCURRENT_WRITE`).
- **Rechazos de negocio:** quedan registrados como comando `rechazado`, sin evento de dominio.
- **Doble clic:** `useCommand` reusa el mismo id mientras los datos del formulario no cambien.

> Sobre Supabase: el briefing lo pide, pero esta entrega usa `localStorage` por indicación del encargo de trabajo. `policies.js` y `handlers.js` están escritos como lo estarían las políticas RLS y las funciones RPC; las variables de Supabase en `.env.example` son solo nombres con valores de prueba.

## Permisos (equivalente a RLS)

`src/db/policies.js` define el acceso y `src/db/queries.js` filtra cada lectura. La interfaz nunca lee el estado sin pasar por esas consultas.

| Dato | Dirección | Profesional | Recepción | Paciente |
|---|---|---|---|---|
| Solicitudes | Sí | No | Sí | No |
| Datos administrativos y agenda | Todos | Asignados o con interconsulta vigente | Todos | Solo propios |
| Historia, mediciones, notas | Todos | Asignados (total) o interconsulta (lectura) | **No** | Solo lo publicado, sin notas internas |
| Registro de accesos | Sí | No | No | No |

La vista pública de prestaciones (`publicServices`) expone solo nombre, duración, modalidad y precio vigente.

## Fórmulas de las mediciones (`deriveMeasurement`)

Unidades: peso en kg, talla y perímetros en cm, pliegues en mm. Redondeo a 1 decimal salvo el índice cintura/cadera (2).

- IMC = peso / (talla en m)²
- Σ6 pliegues = tríceps + subescapular + supraespinal + abdominal + muslo + pantorrilla
- % grasa (Faulkner, 1968) = 5,783 + 0,153 × (tríceps + subescapular + supraespinal + abdominal)
- % grasa por bioimpedancia = valor leído del equipo
- Masa grasa (kg) = peso × % grasa / 100 · Masa libre de grasa = peso − masa grasa
- Índice cintura/cadera = cintura / cadera

Son cálculos descriptivos; no generan recomendaciones.

## Semilla de ejemplo

Se genera en la primera carga, alrededor de esa fecha, y es determinista. Incluye: 6 usuarios, 3 profesionales, 2 consultorios, 7 prestaciones con precios (y un aumento del control presencial con vigencia futura), 24 pacientes con deporte, nivel y período, 12 solicitudes en todos los estados (4 nuevas, 3 vencidas, 2 contactadas, 2 agendadas, 1 descartada), 70 turnos en unos dos meses sin superposiciones, 40 mediciones, 30 planes, 45 cobros con recibo desde 0001 (uno anulado), cargos por ausencia y cancelación tardía, 2 interconsultas (una activa que vence en 2 días y una vencida), 6 comandos de antecedentes (5 aplicados con revisiones 0→5 sobre el paciente del caso de aceptación y 1 rechazado sin evento), 2 propuestas (pendiente y rechazada, con creador y decisor distintos), 1 cierre de caja y 1 propuesta de ajuste sin aplicar.

**Caso de aceptación precargado:** Tomás Herrera (rugby, pretemporada) tiene dos ausencias seguidas con sus cargos del 50 % y su próximo control exige seña antes de confirmarse (se ve en su portal).

## Pruebas

`npm test` corre 65 pruebas con reloj fijo (resultado observado: 65 aprobadas):

- Clínica (`src/db/clinical.test.js`): fixture aislada del caso de dominio (87,0 → 78,0 kg: ambas versiones identificadas, derivados recalculados, plan, cobros y notas sin cambios, evento con antes/después y motivo); corrección sobre versión ya corregida rechazada sin escrituras; portal con solo la versión vigente; rangos y certificación; caso de aceptación del plan «A revisar» → publicación → histórico; rollback al publicar; historia versionada con revisión desactualizada; apertura de ficha registrada solo si hay acceso (dos profesionales: uno no abre la ficha del paciente del otro); interconsulta de lectura que vence a los 7 días; dirección por interconsulta registrada; paciente sin acceso a fichas, turnos, mediciones ni notas de otro; reasignación solo por dirección.

- Agenda y cobros (`src/db/agenda.test.js`): superposición, bloqueos, certificación, seña obligatoria del caso de aceptación con recibo 0046, cancelación con y sin cargo, cancelación desde el portal solo de turnos propios, dos ausencias con cargos y seña exigida, reprogramación que libera el bloque y conserva el precio, aumento futuro sin efecto en turnos agendados, rollback de la seña ante error intermedio, recibos correlativos, cobro que no supera lo pendiente, anulación idempotente que corrige el saldo, cuenta invisible para otro paciente, validaciones del catálogo y permisos de dirección, formato `.ics`.

- Celular: normalización a 10 dígitos (+54 9, 54, 0 inicial), rechazo de números cortos o con 15, enlace de WhatsApp.
- Motor: vencimiento a las 24 h, horario y bloques de 10 min, superposición de profesional y consultorio, primera vez, certificación, precio por vigencia, cargo del 50 %, seña tras dos ausencias, saldo con anulaciones, derivados y diferencias, seguimiento a 60 días.
- Base: conteos de la semilla sin superposiciones, 12 solicitudes en los cinco estados e interconsulta que vence en 2 días; validación de la solicitud sin escrituras; registro que siempre crea pacientes; filtros por rol; mismo id = un solo efecto; mismo id con otros datos = conflicto sin escrituras; revisión desactualizada; dos reservas del mismo bloque (una sola gana, sin paciente a medias); error simulado a mitad del procedimiento con rollback total y reintento exitoso.
