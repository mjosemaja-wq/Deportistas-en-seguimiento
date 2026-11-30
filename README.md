# Pulso Nutrición Deportiva · Deportistas en seguimiento

Sistema para que un consultorio de nutrición deportiva y clínica reciba consultas, dé turnos, mida, arme planes y cobre cada prestación, con tres profesionales que comparten agenda, consultorios y pacientes, y donde cada rol ve solo lo que le corresponde.

> **Todos los datos de salud son de ejemplo** (nombres, celulares, mediciones, valores). El sistema **no reemplaza el criterio profesional** y no da indicaciones automáticas: solo registra lo que decide el profesional. «Pulso Nutrición Deportiva» es el alias del negocio.

- **Vista previa:** https://deportistas-en-seguimiento.vercel.app (Vercel, desplegado desde la rama `main` de este repositorio). Pruebas adversas en vivo: https://deportistas-en-seguimiento.vercel.app/demo
- **Stack:** React 18 + Vite + Tailwind CSS + React Router. Persistencia de la demo en `localStorage`.
- **Especificación de dominio:** [`docs/dominio.md`](docs/dominio.md). **SQL para Supabase:** carpeta [`supabase/`](supabase).

## Contenido

1. [Cómo correrlo](#cómo-correrlo) · 2. [Cuentas de prueba](#cuentas-de-prueba) · 3. [Recorrido de demostración](#recorrido-de-demostración-por-etapas) · 4. [Matriz por rol](#matriz-por-rol-de-lectura-y-escritura) · 5. [Operación indivisible](#la-operación-indivisible-que-reserva-un-bloque) · 6. [Cálculos](#cálculos) · 7. [Supabase](#supabase-tablas-políticas-datos-y-usuarios) · 8. [Pruebas](#pruebas) · 9. [Conciliación manual](#conciliación-manual-de-un-caso-completo) · 10. [Decisiones](#decisiones-de-diseño) · 11. [Limitaciones](#limitaciones-de-la-demo)

## Cómo correrlo

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 75 pruebas (Vitest)
npm run build      # genera dist/
npm run seed:sql   # regenera supabase/04_seed.sql desde la misma semilla
```

1. Copiá `.env.example` a `.env` (opcional en la demo: solo cambia la clave de almacenamiento y el alias). Las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` tienen valores de prueba y quedan para la migración; **la clave `service_role` nunca va en el navegador ni en el repositorio**.
2. Los datos sintéticos se cargan solos la primera vez que se abre la app, alrededor de esa fecha. En `/demo` se pueden **restablecer** y correr las **pruebas adversas**.
3. **Vercel:** *Add New → Project → Import* el repositorio; Vercel detecta Vite (`npm run build`, salida `dist`). `vercel.json` incluye la reescritura para que las rutas funcionen al recargar. No hace falta configurar variables.

## Cuentas de prueba

Contraseña de todas: `demo1234`. Ingreso en `/ingresar` (los botones de la derecha completan el formulario). Sin confirmación ni recuperación por correo. Cada cuenta tiene un solo rol, guardado en la tabla de usuarios; el registro público (`/registro`) no tiene campo de rol y crea siempre un paciente.

| Rol | Correo | Pantalla inicial |
|---|---|---|
| Dirección médica (nutrición y medicina del deporte) | direccion@demo.ar | `/equipo` |
| Profesional con certificación de antropometría | camila@demo.ar | `/equipo` |
| Profesional con certificación, orientación basada en plantas | julieta@demo.ar | `/equipo` |
| Recepción | recepcion@demo.ar | `/equipo/solicitudes` |
| Paciente del caso de aceptación (rugby, pretemporada) | tomas@demo.ar | `/portal` |
| Paciente (running) | sofia@demo.ar | `/portal` |

**Crear un usuario de cada rol:** pacientes, desde `/registro`. Personal (dirección, profesional, recepción), desde **Configuración → Personal** con la cuenta de dirección (rol, certificaciones y contraseña inicial; sin correo).

## Recorrido de demostración por etapas

**1. Entrada (público y recepción).** En el celular, el inicio muestra las cuatro prestaciones, la primera consulta, las modalidades y el reintegro sin convenios, con «Solicitar consulta» visible sin scroll. La solicitud tiene 3 pasos (prestación y modalidad, franja horaria, datos con celular de 10 dígitos). Con `recepcion@demo.ar`, la **bandeja** ordena por antigüedad y marca **Vencida** a las 24 h; «Convertir en paciente y dar turno» crea el paciente y reserva la primera consulta de 60 minutos en una sola operación, con el texto de WhatsApp listo para copiar.

**2. Agenda y cobros.** En **Agenda** (día o semana, por profesional o consultorio, con columna Online y bloqueos con motivo) abrí el control de **Tomás Herrera**: «Confirmar» se rechaza porque falta la seña (dos ausencias seguidas). «Registrar seña» genera el recibo 0046 y recién ahí se confirma. Probá reservar un control para un paciente nuevo, una antropometría con dirección o un horario ocupado: la base lo rechaza y la pantalla explica qué hacer. **Cancelar** avisa si hay cargo; **Reprogramar** conserva precio y seña. En la **cuenta del paciente** se cobra con medio y monto, sale el **comprobante para reintegro** (imprimir o descargar) y el recordatorio por WhatsApp. En **Cobros**, «Anular» pide motivo y deja el recibo visible como anulado.

**3. Clínica.** Con `camila@demo.ar` abrí la ficha de Tomás (la apertura queda registrada). En **Mediciones**, «Corregir» la última y cambiá el peso (ej. 87,1 → 78,1 kg): quedan la versión 1 «corregida» y la 2 vigente, el plan no cambia. En **Resumen** pasá el período a **Competencia**: el plan queda «A revisar» y el portal lo sigue mostrando. En **Planes** publicá un borrador nuevo y el anterior pasa a Histórico. En **Interconsultas** compartí la ficha con la dirección; con `direccion@demo.ar` abrila y mirala en **Registro de accesos** («Interconsulta»). Con `julieta@demo.ar`, la ficha de Tomás no abre.

**4. Portal.** Con `tomas@demo.ar`: próximo control, seña pendiente o confirmada, turnos con `.ics` y cancelación con aviso de cargo, plan vigente (o «se está actualizando»), diferencias con la medición anterior, gráficos de evolución, comprobantes descargables y seguimiento online.

**5. Control.** **Informes** (filtro de fechas, CSV por tabla): ocupación por profesional y consultorio, prestaciones por tipo, ingresos por mes con conciliación, ausentismo, tiempo de respuesta y, para dirección, pacientes sin medición reciente. **Cierres y propuestas**: un cierre por día, ajustes vinculados que aprueba dirección (nunca quien propuso). **Configuración**: reglas editables, alta de personal y registro de auditoría (comandos y eventos con antes/después). En `/demo`, **Correr pruebas** ejecuta los casos adversos sobre una base aislada.

## Matriz por rol de lectura y escritura

L = lee · E = escribe (siempre por operación validada en la base) · — = sin acceso

| Recurso | Dirección | Profesional | Recepción | Paciente |
|---|---|---|---|---|
| Prestaciones (vista pública: nombre, duración, modalidad, precio) | L | L | L | L |
| Prestaciones, precios con vigencia, consultorios | L/E | L | L | — |
| Solicitudes | L/E | — | L/E | crea la propia (público) |
| Pacientes: datos administrativos | L/E (asigna) | L/E asignados · L interconsulta | L/E | L propio |
| Agenda y turnos | L/E | L/E propios (atendido/ausente, agenda propia) · ocupado sin datos del resto | L/E | L propio · cancela propio |
| Bloqueos de agenda | L/E | L/E propios | L/E | — |
| Cobros, recibos, anulaciones, cuenta | L/E | — | L/E | L propios (comprobantes) |
| Historia, mediciones, planes, seguimiento | L/E | L/E asignados · L interconsulta vigente | — | L solo lo publicado (versión vigente, plan vigente) |
| Notas internas | L/E | L/E asignados · L interconsulta | — | — nunca |
| Interconsultas | L/E | L/E de sus pacientes | — | — |
| Registro de accesos | L | — | — | — |
| Informes | L (todos) | — | L (sin seguimiento clínico) | — |
| Cierres y propuestas | L/E (decide) | propone | L/E (propone) | — |
| Configuración, personal, auditoría | L/E | — | — | — |

Implementación: `src/db/policies.js` (equivalente a RLS) y `src/db/queries.js` filtran toda lectura; cada operación declara sus roles y valida propietario y estado en `src/db/handlers*.js`. El rol o el propietario nunca se toman del navegador: salen de la sesión. En Supabase: `supabase/02_policies.sql`.

**Prueba con dos profesionales:** Camila (`u-pro1`) abre la ficha de Tomás y queda registrado; Julieta (`u-pro2`) recibe `FORBIDDEN` al intentarlo, la consulta de la ficha devuelve vacío y no queda registro. Con una interconsulta, Julieta lee por 7 días sin poder escribir (`READ_ONLY`) y al vencer vuelve a `FORBIDDEN`. Ver `src/db/clinical.test.js` y la prueba «RLS» de `/demo`.

## La operación indivisible que reserva un bloque

`appointment.book` (también `request.convert` y `appointment.reschedule`) es un comando `{ id, type, data }` que corre en una sola transacción: toma el actor de la sesión, lee el estado vigente, valida primera vez, certificación, modalidad, horario del consultorio, superposición de profesional y de consultorio y bloqueos; congela el precio vigente; escribe el turno, su evento y el registro del comando con la huella de los datos. Si algo falla no se escribe nada.

**Si se repite:** mismo id y mismos datos → devuelve el mismo turno, sin reservar otro (`replayed: true`). Mismo id con otros datos → `IDEMPOTENCY_CONFLICT` sin escrituras. Otra sesión que pide el mismo bloque con otro id → `PRO_BUSY` («Ese bloque se ocupó recién, elegí otro horario»). En Supabase (`supabase/03_functions.sql`, `app.book_appointment`) la misma secuencia usa un candado por id de comando, `FOR UPDATE` y las restricciones de exclusión `no_overlap_professional` y `no_overlap_room` como última barrera.

## Cálculos

Detalle completo en [`docs/dominio.md`](docs/dominio.md#reglas-de-cálculo).

- **Mediciones derivadas** (calculadas en la base al guardar, sin recomendaciones): IMC = peso / talla²; suma de 6 pliegues; % de grasa de Faulkner = 5,783 + 0,153 × (tríceps + subescapular + supraespinal + abdominal), o el del equipo en bioimpedancia; masa grasa = peso × % / 100; masa libre de grasa = peso − masa grasa; cintura/cadera.
- **Cargo por ausencia:** 50 % del precio congelado del turno, redondeado al peso (también al cancelar con menos de 24 h). Dos ausencias seguidas (contadas desde los turnos, sin contadores) exigen seña del 50 % antes de confirmar.
- **Vencimiento de una interconsulta:** creación + 7 días; se verifica en cada apertura y lectura.
- Los porcentajes y plazos son de ejemplo y se editan en **Configuración**; rigen para los cálculos nuevos.

## Supabase: tablas, políticas, datos y usuarios

La demo publicada funciona con `localStorage` (decisión del encargo para revisarla sin configurar servicios). Para llevarla a Supabase, en un proyecto propio y gratuito:

1. **Tablas:** SQL Editor → ejecutar `supabase/01_schema.sql` (tablas, restricciones, exclusión de superposición, una versión vigente por plan/medición, vista pública de prestaciones).
2. **Políticas RLS:** ejecutar `supabase/02_policies.sql` (RLS forzado en todas las tablas, lecturas por rol, escrituras solo por funciones).
3. **Operaciones:** ejecutar `supabase/03_functions.sql` (registro que siempre crea paciente, comandos idempotentes con revisión esperada: reservar, cobrar, anular, abrir ficha, corregir medición).
4. **Datos sintéticos:** ejecutar `supabase/04_seed.sql` (generado con `npm run seed:sql`: 24 pacientes, 12 solicitudes, 70 turnos, 40 mediciones, 30 planes, 45 cobros, interconsulta activa que vence en 2 días, comandos, propuestas y cierre).
5. **Usuarios:** en *Authentication → Users → Add user* crear los seis correos de la tabla de cuentas con *Auto Confirm* (sin envío de correo) y vincular cada uno: `update profiles set auth_user_id = '<uuid>' where email = 'direccion@demo.ar';`.
6. **`.env`:** completar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (clave pública) desde *Project Settings → API*.

> Estos archivos SQL **no se ejecutaron contra un proyecto Supabase real** en esta entrega; la lógica equivalente está implementada y probada en `src/db`. Ver [Limitaciones](#limitaciones-de-la-demo).

## Pruebas

```bash
npm test
```

Resultado observado en la última ejecución: **6 archivos, 75 pruebas aprobadas** (reloj fijo en el lunes 7/12/2026 10:00).

| Archivo | Qué cubre |
|---|---|
| `src/engine/rules.test.js` (17) | Reloj, horario y bloques de 10 min, superposición, primera vez, certificación, precio por vigencia, 50 %, seña tras dos ausencias, saldo con anulados, derivados, seguimiento a 60 días |
| `src/engine/phone.test.js` (3) | Celular de 10 dígitos, enlace de WhatsApp |
| `src/db/db.test.js` (16) | Semilla (conteos, sin superposiciones, 12 solicitudes en todos los estados), registro siempre paciente, filtros por rol, mismo id = un efecto, mismo id con otros datos = conflicto sin escrituras, revisión desactualizada, dos sesiones por el mismo bloque, rollback ante error intermedio |
| `src/db/agenda.test.js` (17) | Bloqueos, seña del caso de aceptación con recibo 0046, cancelación con y sin cargo, cancelación desde el portal solo propia, dos ausencias, reprogramación, aumento futuro sin efecto, rollback de la seña, recibos correlativos, anulación idempotente, catálogo, `.ics` |
| `src/db/clinical.test.js` (12) | **Fixture aislada del caso de dominio** (87,0 → 78,0 kg), corrección sobre versión vieja rechazada, portal con versión vigente, rangos y certificación, plan «A revisar» → publicación → histórico, rollback al publicar, historia versionada, accesos y RLS con dos profesionales, interconsulta que vence, dirección por interconsulta registrada, paciente sin acceso a datos de otro |
| `src/db/admin.test.js` (10) | Reglas editables sin alterar cargos previos, alta de personal solo dirección, propuesta decidida por otra persona y ajuste vinculado sin reescribir el cierre, un cierre por día, ingresos = cobros no anulados y CSV con las mismas filas, indicadores sin datos = null (no 0 %), vencidas en el informe, y la batería de pruebas adversas completa |

Las **pruebas adversas** de `/demo` (`src/db/selftest.js`) corren en el navegador sobre una base en memoria: idempotencia, conflicto de datos, revisión desactualizada, dos sesiones por el último bloque, rollback, RLS de lectura y escritura, conciliación, cierre y ajuste repetidos, y la seña del caso de aceptación. Muestran el resultado observado de cada caso.

## Conciliación manual de un caso completo

**Tomás Herrera (pac-01)**, con la semilla de ancla fija de `supabase/04_seed.sql` (lunes 7/12/2026). En la demo la semilla se genera alrededor del día de la primera carga: importes y estructura son los mismos, pero los números de recibo y el total general pueden variar según el día de la semana. La cuenta del paciente y el informe de ingresos muestran los valores de esa carga.

| Movimiento | Recibo | Cargo | Cobro |
|---|---|---|---|
| Primera consulta deportiva | 0003 | 65.000 | 65.000 |
| Antropometría | 0015 | 35.000 | 35.000 |
| Ausencia (50 % de control de 40.000) | — | 20.000 | — |
| Ausencia (50 % de control de 40.000) | — | 20.000 | — |
| **Totales** | | **140.000** | **100.000** |

Saldo = 140.000 − 100.000 = **40.000**, igual a lo que muestran la cuenta del paciente, su portal y el listado de pacientes. Al registrar la seña del próximo control (50 % de 40.000 = 20.000, recibo 0046) el saldo pasa a 20.000: la seña queda a cuenta del turno confirmado.

**Ingresos totales de la semilla:** 45 cobros, uno anulado (recibo 0012, 65.000, visible como anulado) → 44 válidos = **2.202.500**. El informe de ingresos con el período completo da ese total, la suma por meses coincide y el CSV del detalle trae 44 filas. **Cierre de ejemplo:** un día con 1 cobro de 65.000 y una propuesta de ajuste de −2.000 pendiente; al aprobarla, el cierre conserva 65.000 y el conciliado pasa a 63.000 con el ajuste vinculado. Si hubiera una diferencia contra los cobros actuales de ese día, la pantalla la muestra (no la oculta).

## Decisiones de diseño

- **Base como autoridad:** reglas en `src/engine` (puras, con reloj inyectable) y operaciones en `src/db` con transacción, revisión esperada, idempotencia y eventos. La interfaz nunca valida sola: muestra lo que la base rechaza.
- **Sin contadores que puedan divergir:** vencidas, saldo, ausencias seguidas, recibos y ocupación se derivan siempre de los registros de origen.
- **Historial que no se pisa:** precios con vigencia, mediciones, historia y planes versionados, cobros anulados que siguen visibles, cierres con ajustes vinculados.
- **Privacidad:** recepción no ve la historia; los profesionales ven el resto de la agenda como «Ocupado»; las notas internas nunca llegan al portal.
- **Sin servicios externos:** WhatsApp abre un enlace con el texto armado (el envío lo hace la persona, con «Copiar texto» como alternativa), los turnos se descargan en `.ics`, el enlace de videollamada se pega a mano, no hay pagos reales.
- **Identidad visual:** verde `#0B6E4F` y azul `#13315C` sobre fondo `#E4EDF2`, ámbar `#F2A541` y rojo `#C0392B` reservados para estados y alertas; Montserrat en títulos y Work Sans en texto; gráficos de una sola medida, sin doble eje, con vista de tabla.

## Limitaciones de la demo

- **Persistencia en `localStorage`:** los datos viven en cada navegador. La concurrencia entre pestañas se resuelve con la revisión global de la base y la ejecución síncrona; entre dispositivos distintos no hay datos compartidos. La versión multiusuario real requiere ejecutar los archivos de `supabase/` (que **no se probaron** contra un proyecto real) y adaptar `src/db/store.js` a llamadas RPC.
- **Autenticación de demo:** contraseñas con huella simple guardada localmente; en producción, Supabase Auth.
- Fechas de la semilla relativas a la primera carga; restablecer en `/demo` genera una semilla nueva.
- Kodarvia se encarga del pulido final: conexiones reales, dominio, políticas legales y contenidos definitivos.
