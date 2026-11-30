import { useId } from 'react'
import { Link } from 'react-router-dom'

export function cx(...c) { return c.filter(Boolean).join(' ') }

const BTN = {
  primary: 'bg-verde text-white hover:bg-verde-700 disabled:bg-verde/50',
  secondary: 'bg-white text-azul border border-azul/20 hover:bg-azul-50 disabled:text-azul/40',
  dark: 'bg-azul text-white hover:bg-azul-700 disabled:bg-azul/50',
  danger: 'bg-white text-rojo border border-rojo/30 hover:bg-rojo-50',
  ghost: 'text-azul hover:bg-azul-50',
  accent: 'bg-ambar text-tinta hover:bg-ambar-700 hover:text-white',
  onDark: 'border border-white/40 text-white hover:bg-white/10',
}

export function Button({ variant = 'primary', size = 'md', className, as, to, href, ...props }) {
  const cls = cx('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed',
    size === 'sm' ? 'px-3 py-1.5 text-sm' : size === 'lg' ? 'px-6 py-3.5 text-base' : 'px-4 py-2.5 text-sm', BTN[variant], className)
  if (to) return <Link to={to} className={cls} {...props} />
  if (href) return <a href={href} className={cls} {...props} />
  return <button type="button" className={cls} {...props} />
}

const STATUS = {
  // solicitudes
  Nueva: 'bg-azul-50 text-azul border-azul/20',
  Contactada: 'bg-ambar-50 text-ambar-700 border-ambar/40',
  Agendada: 'bg-verde-50 text-verde-700 border-verde/30',
  Vencida: 'bg-rojo text-white border-rojo',
  Descartada: 'bg-gray-100 text-gray-600 border-gray-200',
  // turnos
  Reservado: 'bg-azul-50 text-azul border-azul/20',
  Confirmado: 'bg-verde text-white border-verde',
  Atendido: 'bg-verde-50 text-verde-700 border-verde/30',
  Ausente: 'bg-rojo-50 text-rojo-700 border-rojo/30',
  Cancelado: 'bg-gray-100 text-gray-600 border-gray-200',
  Reprogramado: 'bg-ambar-50 text-ambar-700 border-ambar/40',
  // planes
  Borrador: 'bg-gray-100 text-gray-700 border-gray-200',
  Publicado: 'bg-verde text-white border-verde',
  'A revisar': 'bg-ambar text-tinta border-ambar',
  Histórico: 'bg-gray-100 text-gray-500 border-gray-200',
}

export function Badge({ children, status, className }) {
  return (
    <span className={cx('inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold', STATUS[status || children] || 'bg-niebla text-azul border-azul/10', className)}>
      {children}
    </span>
  )
}

export function Card({ className, children, ...props }) {
  return <section className={cx('card p-4 sm:p-6', className)} {...props}>{children}</section>
}

export function Field({ label, error, hint, children, className }) {
  const id = useId()
  const errId = `${id}-err`
  const hintId = `${id}-hint`
  const child = typeof children === 'function'
    ? children({ id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': cx(error && errId, hint && hintId) || undefined })
    : children
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}</label>}
      {child}
      {hint && !error && <p id={hintId} className="mt-1 text-xs text-tinta/60">{hint}</p>}
      {error && <p id={errId} className="mt-1 text-sm font-medium text-rojo">{error}</p>}
    </div>
  )
}

export function Alert({ tone = 'info', title, children, action }) {
  const tones = {
    info: 'border-azul/20 bg-azul-50 text-azul',
    success: 'border-verde/30 bg-verde-50 text-verde-800',
    warning: 'border-ambar/50 bg-ambar-50 text-tinta',
    error: 'border-rojo/30 bg-rojo-50 text-rojo-700',
  }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-xl border px-4 py-3 text-sm', tones[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-tinta/60">{label}</p>
      <p className={cx('num mt-1 font-titulo text-3xl font-bold', tone === 'alert' ? 'text-rojo' : 'text-azul')}>{value}</p>
      {sub && <p className="mt-0.5 text-sm text-tinta/70">{sub}</p>}
    </div>
  )
}

export function Empty({ title, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-azul/20 bg-white/60 p-6 text-center">
      <p className="font-titulo font-semibold text-azul">{title}</p>
      {children && <p className="mt-1 text-sm text-tinta/70">{children}</p>}
    </div>
  )
}

export function Logo({ light }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill={light ? '#FFFFFF' : '#0B6E4F'} />
        <path d="M5 17h6l3-7 4 13 3-6h6" fill="none" stroke={light ? '#0B6E4F' : '#fff'} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={cx('font-titulo text-lg font-bold leading-none', light ? 'text-white' : 'text-azul')}>
        Pulso<span className={light ? 'text-ambar' : 'text-verde'}>.</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] opacity-70">Nutrición deportiva</span>
      </span>
    </span>
  )
}

const PATHS = {
  run: 'M13 4a2 2 0 1 0 0 .01M7 21l3-6 3 2v5M10 15l1-5 4 2 3-1M8 10l3-2',
  bike: 'M5.5 17.5a3.5 3.5 0 1 0 0-.01M18.5 17.5a3.5 3.5 0 1 0 0-.01M5.5 17.5 9 10h6l3.5 7.5M12 10 9.5 5H7M15 10l-2.5 7.5',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 3v4l-4 3 1.5 5h5l1.5-5-4-3M3.5 9.5 8 10M20.5 9.5 16 10M9.5 15l-2 4.5M14.5 15l2 4.5',
  swim: 'M3 18c2 0 2-1.5 4.5-1.5S9.5 18 12 18s2.5-1.5 4.5-1.5S19 18 21 18M7 13l4-4 3 3 3-2M16 6a1.5 1.5 0 1 0 0-.01',
  chart: 'M4 19h16M7 16v-5M12 16V8M17 16v-8',
  scale: 'M5 20h14l-2-11H7L5 20M12 9V5M9 5h6M12 13l2-2',
  calendar: 'M5 6h14v14H5zM5 10h14M9 3v5M15 3v5',
  video: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  shield: 'M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z',
  users: 'M9 11a3.5 3.5 0 1 0 0-.01M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16.5 4.5a3 3 0 0 1 0 6M18.5 14.5c1.8.6 3 2.4 3.3 5.5',
  inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5',
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  clipboard: 'M8 4h8v3H8zM6 6H5v15h14V6h-1M9 12h6M9 16h4',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  whatsapp: 'M4 20l1.3-4A8 8 0 1 1 8 18.8zM9 8.5c0 3 2.5 6 6 6.5l1.5-1.5-2-1-1 1c-1-.4-2.6-2-3-3l1-1-1-2z',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  alert: 'M12 3 2 20h20zM12 9v5M12 17v.01',
  check: 'M5 12l4 4 10-10',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  pin: 'M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11M12 8a2 2 0 1 0 0 .01',
}

export function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

export function PageTitle({ title, sub, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-tinta/70">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function ErrorBox({ error, onRefresh }) {
  if (!error) return null
  const refreshable = ['STALE_REVISION', 'CONCURRENT_WRITE', 'PRO_BUSY', 'ROOM_BUSY', 'ROOM_FULL', 'INVALID_TRANSITION', 'IDEMPOTENCY_CONFLICT', 'NOT_FOUND', 'ALREADY_CONVERTED']
  return (
    <Alert tone="error" title="No se aplicó el cambio" action={onRefresh && refreshable.includes(error.code) ? <Button size="sm" variant="secondary" onClick={onRefresh}>Actualizar datos</Button> : null}>
      <p>{error.message}</p>
      {error.fails?.length > 1 && (
        <ul className="mt-1 list-disc pl-5">{error.fails.slice(1).map((f) => <li key={f.code}>{f.message}</li>)}</ul>
      )}
      <p className="mt-1 text-xs opacity-80">No se guardó nada a medias: todo sigue como estaba.</p>
    </Alert>
  )
}
