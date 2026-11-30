// Catálogo: prestaciones (alta, edición, baja), precios con vigencia y consultorios con horario.
// Los precios nunca se editan: cada cambio es un registro nuevo con fecha de vigencia,
// así los turnos ya agendados conservan su precio congelado.
import { DomainError } from './store.js'
import { newId } from '../engine/hash.js'
import { toMs, iso, startOfDay, formatDate } from '../engine/clock.js'
import { SERVICE_LINES, SERVICE_KINDS, CERTIFICATIONS } from '../engine/catalog.js'
import { occupies, roomOpen } from '../engine/rules.js'
import { clean, invalid, find, snapshot } from './booking.js'

const DIR = ['direccion']
const SERVICE_KEYS = ['name', 'line', 'kind', 'modality', 'duration', 'requiresCert', 'prep', 'includes', 'active', 'rev']

function validateService(d) {
  const f = {}
  if (clean(d.name, 80).length < 3) f.name = 'Escribí el nombre de la prestación.'
  if (!Object.values(SERVICE_LINES).includes(d.line) && d.line !== 'Seguimiento') f.line = 'Elegí la línea de la prestación.'
  if (!SERVICE_KINDS[d.kind]) f.kind = 'Elegí el tipo.'
  if (!['presencial', 'online'].includes(d.modality)) f.modality = 'Elegí la modalidad.'
  const dur = Number(d.duration)
  if (!Number.isInteger(dur) || dur < 10 || dur > 120 || dur % 10 !== 0) f.duration = 'La duración va de 10 a 120 minutos, en bloques de 10.'
  if (d.kind === 'primera' && dur !== 60) f.duration = 'La primera consulta dura 60 minutos.'
  if (['antropometria', 'bioimpedancia'].includes(d.kind) && d.modality === 'online') f.modality = 'La antropometría y la bioimpedancia no se pueden hacer online.'
  if (d.requiresCert && !CERTIFICATIONS[d.requiresCert]) f.requiresCert = 'Certificación desconocida.'
  if (Object.keys(f).length) invalid(f)
}

export const catalogHandlers = {
  'service.save': {
    roles: DIR, entity: 'service',
    run(db, ctx) {
      const d = ctx.data
      validateService(d)
      const values = {
        name: clean(d.name, 80), line: d.line, kind: d.kind, modality: d.modality, duration: Number(d.duration),
        requiresCert: d.requiresCert || null, prep: clean(d.prep, 400) || null, includes: clean(d.includes, 300) || null,
      }
      if (db.services.some((s) => s.name.toLowerCase() === values.name.toLowerCase() && s.id !== ctx.cmd.entityId))
        invalid({ name: 'Ya existe una prestación con ese nombre.' })
      if (!ctx.cmd.entityId) {
        const amount = Number(d.price)
        if (!Number.isInteger(amount) || amount <= 0) invalid({ price: 'Cargá el precio inicial en pesos.' })
        const svc = { id: newId('s'), ...values, active: true, rev: 1, createdAt: ctx.nowIso }
        db.services.push(svc)
        db.prices.push({ id: newId('pr'), serviceId: svc.id, amount, validFrom: iso(startOfDay(ctx.now)), createdBy: ctx.actor.id, createdAt: ctx.nowIso })
        ctx.emit('service', svc.id, null, snapshot(svc, SERVICE_KEYS), `Alta de prestación: ${svc.name}`)
        return { entityId: svc.id, rev: 1 }
      }
      const svc = find(db.services, ctx.cmd.entityId, 'la prestación')
      ctx.expectRev(svc, 'prestación')
      const before = snapshot(svc, SERVICE_KEYS)
      Object.assign(svc, values)
      svc.rev += 1
      ctx.emit('service', svc.id, before, snapshot(svc, SERVICE_KEYS), `Prestación editada: ${svc.name}`)
      return { entityId: svc.id, rev: svc.rev }
    },
  },

  /* Baja (o reactivación): la prestación deja de ofrecerse, pero los turnos ya agendados siguen. */
  'service.set_active': {
    roles: DIR, entity: 'service',
    run(db, ctx) {
      const svc = find(db.services, ctx.cmd.entityId, 'la prestación')
      ctx.expectRev(svc, 'prestación')
      const active = !!ctx.data.active
      if (svc.active === active) throw new DomainError('NO_CHANGE', active ? 'La prestación ya está activa.' : 'La prestación ya está dada de baja.')
      const before = snapshot(svc, SERVICE_KEYS)
      svc.active = active
      svc.rev += 1
      ctx.emit('service', svc.id, before, snapshot(svc, SERVICE_KEYS), active ? 'Prestación reactivada' : 'Prestación dada de baja')
      return { entityId: svc.id, rev: svc.rev }
    },
  },

  /* Precio con vigencia desde una fecha (hoy o futura). No modifica turnos ya agendados. */
  'price.add': {
    roles: DIR, entity: 'price',
    run(db, ctx) {
      const d = ctx.data
      const svc = find(db.services, d.serviceId, 'la prestación')
      const amount = Number(d.amount)
      const from = toMs(d.validFrom)
      const f = {}
      if (!Number.isInteger(amount) || amount <= 0) f.amount = 'Ingresá el precio en pesos enteros.'
      if (!Number.isFinite(from)) f.validFrom = 'Elegí desde qué fecha rige.'
      else if (startOfDay(from) < startOfDay(ctx.now)) f.validFrom = 'La vigencia no puede empezar en el pasado.'
      if (Object.keys(f).length) invalid(f)
      const validFrom = iso(startOfDay(from))
      if (db.prices.some((p) => p.serviceId === svc.id && p.validFrom === validFrom))
        invalid({ validFrom: `Ya hay un precio que rige desde el ${formatDate(validFrom)}. Elegí otra fecha.` })
      const price = { id: newId('pr'), serviceId: svc.id, amount, validFrom, createdBy: ctx.actor.id, createdAt: ctx.nowIso }
      db.prices.push(price)
      ctx.emit('price', price.id, null, { serviceId: svc.id, amount, validFrom }, `Nuevo precio de ${svc.name} desde el ${formatDate(validFrom)}`)
      return { entityId: price.id }
    },
  },

  /* Consultorio: nombre y horario por día. No se puede cerrar un horario con turnos futuros dentro. */
  'room.save': {
    roles: DIR, entity: 'room',
    run(db, ctx) {
      const room = find(db.rooms, ctx.cmd.entityId, 'el consultorio')
      ctx.expectRev(room, 'consultorio')
      const name = clean(ctx.data.name, 40)
      if (name.length < 3) invalid({ name: 'Escribí el nombre del consultorio.' })
      const hours = {}
      for (let day = 1; day <= 6; day++) {
        const r = ctx.data.hours?.[day]
        if (!r) continue
        const [a, b] = r.map(Number)
        if (!(a >= 7 * 60 && b <= 22 * 60 && a < b && a % 10 === 0 && b % 10 === 0)) invalid({ hours: 'Cada día abre y cierra entre las 7 y las 22, en bloques de 10 minutos.' })
        hours[day] = [a, b]
      }
      const draft = { ...room, hours }
      const clash = db.appointments.find((a) => a.roomId === room.id && occupies(a) && toMs(a.start) > ctx.now &&
        !roomOpen(draft, toMs(a.start), (toMs(a.end) - toMs(a.start)) / 60000))
      if (clash) throw new DomainError('ROOM_HOURS_CLASH', `Hay un turno el ${formatDate(clash.start)} que quedaría fuera del nuevo horario. Reprogramalo primero.`)
      const before = snapshot(room, ['name', 'hours', 'rev'])
      room.name = name
      room.hours = hours
      room.rev += 1
      ctx.emit('room', room.id, before, snapshot(room, ['name', 'hours', 'rev']), `Consultorio actualizado: ${name}`)
      return { entityId: room.id, rev: room.rev }
    },
  },
}
