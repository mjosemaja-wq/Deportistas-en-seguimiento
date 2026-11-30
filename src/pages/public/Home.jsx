import { Button, Icon } from '../../ui/components.jsx'
import { useDb, useNow } from '../../ui/hooks.js'
import { publicServices, publicTeam } from '../../db/queries.js'
import { formatARS } from '../../engine/money.js'

// Texto comercial de cada línea (contenido del sitio, no datos de la base).
const LINES = [
  { key: 'deportiva', icon: 'run', title: 'Nutrición deportiva', text: 'Para deportistas recreativos o competitivos: consulta, plan alimentario y antropometría.', services: ['Primera consulta deportiva', 'Control presencial'] },
  { key: 'clinica', icon: 'clipboard', title: 'Nutrición clínica', text: 'Sobrepeso, diabetes, hipertensión, tiroides y otras condiciones: anamnesis, bioimpedancia y plan.', services: ['Primera consulta clínica', 'Bioimpedancia'] },
  { key: 'antropometria', icon: 'scale', title: 'Antropometría', text: 'Evaluación de composición corporal sola, con protocolo de pliegues y perímetros.', services: ['Antropometría'] },
  { key: 'online', icon: 'video', title: 'Consulta online', text: 'Primera consulta o control por videollamada, con el plan por descarga y seguimiento remoto.', services: ['Primera consulta online', 'Control online'] },
]

const STEPS = [
  ['Dejás tu consulta', 'Contanos qué deporte hacés y te respondemos en el día.'],
  ['Primera consulta de 60 minutos', 'Historia, mediciones y diseño de tu plan con el profesional adecuado.'],
  ['Tu plan en el celular', 'Lo ves en tu portal junto con tus turnos y comprobantes.'],
  ['Controles y evolución', 'Volvés a medirte y ves cuánto cambió, en números y gráficos simples.'],
]

export default function Home() {
  const db = useDb()
  const now = useNow()
  const services = publicServices(db, now)
  const team = publicTeam(db)
  const byName = Object.fromEntries(services.map((s) => [s.name, s]))

  return (
    <>
      <section className="relative overflow-hidden bg-azul text-white">
        <div className="absolute inset-y-0 right-0 hidden w-1/2 lg:block" aria-hidden="true">
          <svg viewBox="0 0 400 400" className="h-full w-full opacity-90">
            <rect x="40" y="250" width="40" height="90" rx="8" fill="#0B6E4F" />
            <rect x="110" y="200" width="40" height="140" rx="8" fill="#0B6E4F" />
            <rect x="180" y="160" width="40" height="180" rx="8" fill="#0B6E4F" />
            <rect x="250" y="110" width="40" height="230" rx="8" fill="#F2A541" />
            <path d="M40 230 120 180 200 140 270 90 360 60" fill="none" stroke="#E4EDF2" strokeWidth="4" strokeLinecap="round" />
            <circle cx="360" cy="60" r="10" fill="#F2A541" />
          </svg>
        </div>
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ambar">
            <Icon name="clock" className="h-4 w-4" /> Respuesta dentro de las 24 h
          </p>
          <h1 className="mt-4 max-w-xl text-3xl font-extrabold leading-tight text-white sm:text-5xl">Tu rendimiento, medido y acompañado.</h1>
          <p className="mt-4 max-w-lg text-base text-white/85 sm:text-lg">Nutrición deportiva y clínica con mediciones que podés seguir mes a mes. Presencial o online.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button to="/solicitud" size="lg" variant="accent">Solicitar consulta</Button>
            <Button href="#prestaciones" size="lg" variant="onDark">Ver prestaciones</Button>
          </div>
        </div>
      </section>

      <section id="prestaciones" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="text-2xl font-bold sm:text-3xl">Prestaciones</h2>
        <p className="mt-2 max-w-2xl text-tinta/75">Precios de referencia vigentes. El precio se fija cuando agendás tu turno.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {LINES.map((l) => (
            <article key={l.title} className="card flex flex-col p-5">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-verde-50 p-2.5 text-verde"><Icon name={l.icon} className="h-6 w-6" /></span>
                <h3 className="text-lg font-bold">{l.title}</h3>
              </div>
              <p className="mt-3 text-sm text-tinta/80">{l.text}</p>
              <ul className="mt-4 divide-y divide-azul/10 border-t border-azul/10">
                {l.services.map((name) => byName[name] && (
                  <li key={name} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span>
                      <span className="font-medium">{name}</span>
                      <span className="block text-xs text-tinta/60">{byName[name].duration} min · {byName[name].modality === 'online' ? 'Online' : 'Presencial'}</span>
                    </span>
                    <span className="num font-titulo font-bold text-azul">{byName[name].price ? formatARS(byName[name].price) : 'Consultar'}</span>
                  </li>
                ))}
              </ul>
              <Button to={`/solicitud?prestacion=${l.key}`} variant="secondary" size="sm" className="mt-4 self-start">Solicitar {l.title.toLowerCase()}</Button>
            </article>
          ))}
        </div>
        <p className="mt-4 text-xs text-tinta/60">Valores de ejemplo en pesos argentinos.</p>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-14">
        <div className="grid gap-4 md:grid-cols-3">
          <article className="card p-5">
            <span className="inline-flex rounded-xl bg-verde p-2.5 text-white"><Icon name="clipboard" className="h-6 w-6" /></span>
            <h2 className="mt-3 text-lg font-bold">Cómo es la primera consulta</h2>
            <p className="mt-2 text-sm text-tinta/80">Dura 60 minutos. Repasamos tu historia clínica, alimentaria y deportiva, te medimos y diseñamos tu plan. Es el punto de partida: después siguen los controles.</p>
          </article>
          <article className="card p-5">
            <span className="inline-flex rounded-xl bg-azul p-2.5 text-white"><Icon name="video" className="h-6 w-6" /></span>
            <h2 className="mt-3 text-lg font-bold">Presencial u online</h2>
            <p className="mt-2 text-sm text-tinta/80">Presencial en Belgrano, en dos consultorios. Online por videollamada, con el plan para descargar y seguimiento remoto. La antropometría y la bioimpedancia son solo presenciales.</p>
          </article>
          <article className="card p-5">
            <span className="inline-flex rounded-xl bg-ambar p-2.5 text-tinta"><Icon name="receipt" className="h-6 w-6" /></span>
            <h2 className="mt-3 text-lg font-bold">Reintegro sin convenios</h2>
            <p className="mt-2 text-sm text-tinta/80">No trabajamos con prepagas ni obras sociales. Cada cobro trae un comprobante con la prestación, la fecha y el profesional, para que pidas el reintegro. Lo descargás desde tu portal.</p>
          </article>
        </div>
      </section>

      <section id="como-funciona" className="scroll-mt-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold sm:text-3xl">Cómo funciona</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="rounded-2xl bg-niebla p-5">
                <span className="num font-titulo text-3xl font-extrabold text-verde">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="mt-2 font-bold">{t}</h3>
                <p className="mt-1 text-sm text-tinta/75">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="equipo" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="text-2xl font-bold sm:text-3xl">Equipo</h2>
        <p className="mt-2 text-tinta/75">Tres profesionales que comparten tu seguimiento cuando hace falta.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {team.map((p, i) => (
            <article key={p.name} className="card p-5">
              <span className={['bg-azul', 'bg-verde', 'bg-ambar'][i] + ' flex h-12 w-12 items-center justify-center rounded-2xl text-white'}>
                <Icon name={['shield', 'scale', 'run'][i]} className="h-6 w-6" />
              </span>
              <h3 className="mt-4 font-bold">{p.name}</h3>
              <p className="text-sm font-medium text-verde">{p.title}</p>
              <p className="mt-1 text-sm text-tinta/75">{p.focus}</p>
              {p.certifications.includes('antropometria') && <p className="mt-3 inline-block rounded-full bg-niebla px-2.5 py-0.5 text-xs font-semibold text-azul">Certificación en antropometría</p>}
            </article>
          ))}
        </div>
      </section>

      <section className="bg-verde">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-10 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-bold text-white">¿Entrenás para algo?</h2>
            <p className="mt-1 text-white/85">Contanos qué deporte hacés y te respondemos en el día.</p>
          </div>
          <Button to="/solicitud" size="lg" variant="accent">Solicitar consulta</Button>
        </div>
      </section>
    </>
  )
}
