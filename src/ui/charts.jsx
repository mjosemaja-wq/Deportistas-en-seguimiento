import { useId, useState } from 'react'
import { formatDate } from '../engine/clock.js'
import { cx } from './components.jsx'

const fmt = (n, dec) => n.toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec })

/**
 * Evolución de una sola medida (un gráfico por medida: nunca dos ejes).
 * Línea de 2 px, puntos de 8 px, grilla tenue, tooltip al pasar el mouse o con el teclado,
 * y vista de tabla para lectores de pantalla o impresión.
 */
export function EvolutionChart({ title, unit, points, decimals = 1, height = 160 }) {
  const [hover, setHover] = useState(null)
  const [table, setTable] = useState(false)
  const id = useId()
  const pts = points.filter((p) => typeof p.y === 'number')
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]

  if (!pts.length) {
    return (
      <figure className="card p-4">
        <figcaption className="text-sm font-semibold text-tinta">{title}</figcaption>
        <p className="mt-6 pb-4 text-center text-sm text-tinta/60">Sin datos de esta medida todavía.</p>
      </figure>
    )
  }

  const W = 320
  const H = height
  const pad = { l: 36, r: 12, t: 12, b: 22 }
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  let yMin = Math.min(...ys)
  let yMax = Math.max(...ys)
  const span = Math.max(yMax - yMin, Math.abs(yMax) * 0.04 || 1)
  yMin -= span * 0.25
  yMax += span * 0.25
  const xMin = Math.min(...xs)
  const xMax = Math.max(...xs)
  const sx = (x) => (xMax === xMin ? (pad.l + W - pad.r) / 2 : pad.l + ((x - xMin) / (xMax - xMin)) * (W - pad.l - pad.r))
  const sy = (y) => pad.t + (1 - (y - yMin) / (yMax - yMin)) * (H - pad.t - pad.b)
  const ticks = [0, 0.5, 1].map((t) => yMin + t * (yMax - yMin))
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')
  const active = hover !== null ? pts[hover] : null
  const delta = last && prev ? Math.round((last.y - prev.y) * 10 ** decimals) / 10 ** decimals : null

  return (
    <figure className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <figcaption className="text-sm font-semibold text-tinta">{title}</figcaption>
        <button type="button" className="text-xs font-semibold text-azul underline" onClick={() => setTable(!table)} aria-expanded={table} aria-controls={`${id}-t`}>
          {table ? 'Ver gráfico' : 'Ver tabla'}
        </button>
      </div>
      <p className="mt-1">
        <span className="num font-titulo text-3xl font-bold text-azul">{fmt(last.y, decimals)}</span>
        <span className="ml-1 text-sm text-tinta/60">{unit}</span>
        {delta !== null && <span className="num ml-2 text-sm font-semibold text-tinta/70">{delta > 0 ? '+' : ''}{fmt(delta, decimals)} {unit} vs. anterior</span>}
      </p>
      {table ? (
        <table id={`${id}-t`} className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-xs text-tinta/60"><th className="py-1 font-medium">Fecha</th><th className="text-right font-medium">{title} ({unit})</th></tr></thead>
          <tbody>{pts.map((p) => <tr key={p.x} className="border-t border-azul/10"><td className="py-1">{formatDate(p.x)}</td><td className="num text-right">{fmt(p.y, decimals)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="relative mt-2">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${title}: ${pts.length} mediciones, la última ${fmt(last.y, decimals)} ${unit}`}
            onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} stroke="#13315C" strokeOpacity="0.08" />
                <text x={pad.l - 6} y={sy(t) + 3} textAnchor="end" fontSize="9" fill="#1C2B36" fillOpacity="0.55">{fmt(t, decimals)}</text>
              </g>
            ))}
            <text x={pad.l} y={H - 6} fontSize="9" fill="#1C2B36" fillOpacity="0.55">{formatDate(xMin)}</text>
            {xMax !== xMin && <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="9" fill="#1C2B36" fillOpacity="0.55">{formatDate(xMax)}</text>}
            {active && <line x1={sx(active.x)} x2={sx(active.x)} y1={pad.t} y2={H - pad.b} stroke="#13315C" strokeOpacity="0.25" strokeDasharray="3 3" />}
            {pts.length > 1 && <path d={path} fill="none" stroke="#0B6E4F" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
            {pts.map((p, i) => (
              <g key={p.x}>
                <circle cx={sx(p.x)} cy={sy(p.y)} r={hover === i ? 5 : 4} fill="#0B6E4F" stroke="#fff" strokeWidth="2" />
                <circle cx={sx(p.x)} cy={sy(p.y)} r="14" fill="transparent" tabIndex={0} role="button"
                  aria-label={`${formatDate(p.x)}: ${fmt(p.y, decimals)} ${unit}`}
                  onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="cursor-pointer outline-none focus:stroke-ambar focus:stroke-2" />
              </g>
            ))}
          </svg>
          {active && (
            <div className={cx('pointer-events-none absolute top-0 rounded-lg bg-tinta px-2 py-1 text-xs text-white shadow')}
              style={{ left: `${Math.min(70, Math.max(0, (sx(active.x) / W) * 100 - 10))}%` }}>
              <span className="block opacity-80">{formatDate(active.x)}</span>
              <span className="num font-semibold">{fmt(active.y, decimals)} {unit}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  )
}

/** Diferencia mostrada como dato, sin juicio de valor ni colores de "bien/mal". */
export function Delta({ value, unit, decimals = 1 }) {
  if (typeof value !== 'number') return <span className="text-tinta/40">—</span>
  return <span className="num text-tinta/80">{value > 0 ? '+' : ''}{fmt(value, decimals)} {unit}</span>
}
