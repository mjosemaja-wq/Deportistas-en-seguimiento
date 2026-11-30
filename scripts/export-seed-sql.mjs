// Genera supabase/04_seed.sql con los mismos datos sintéticos de la demo (ancla fija).
// Uso: node scripts/export-seed-sql.mjs
import { writeFileSync } from 'node:fs'
import { buildSeed } from '../src/db/seed.js'

process.env.TZ = 'America/Argentina/Buenos_Aires' // horario del consultorio
const ANCHOR = new Date('2026-12-07T13:00:00Z').getTime() // lunes 7/12/2026 10:00 (Buenos Aires)
const db = buildSeed(ANCHOR)

const q = (v) => {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v.length ? `array[${v.map(q).join(',')}]::text[]` : `'{}'::text[]`
  if (typeof v === 'object') return `${q(JSON.stringify(v))}::jsonb`
  return `'${String(v).replace(/'/g, "''")}'`
}
const insert = (table, rows, map) => {
  if (!rows.length) return ''
  const cols = Object.keys(map)
  const values = rows.map((r) => `  (${cols.map((c) => q(typeof map[c] === 'function' ? map[c](r) : r[map[c]])).join(', ')})`)
  return `insert into ${table} (${cols.map((c) => (c === 'values' ? '"values"' : c)).join(', ')}) values\n${values.join(',\n')};\n\n`
}

let sql = `-- Datos sintéticos generados por scripts/export-seed-sql.mjs (ancla ${new Date(ANCHOR).toISOString()}).
-- Todos los nombres, celulares y valores son inventados. Referencia: no ejecutado contra un proyecto real.
-- Las cuentas de Supabase Auth se crean aparte (ver README) y se vinculan con profiles.auth_user_id.
begin;
set constraints all deferred;

`
sql += insert('profiles', db.users, { id: 'id', email: 'email', role: 'role', name: 'name', created_at: 'createdAt' })
sql += insert('professionals', db.professionals, { id: 'id', profile_id: 'userId', name: 'name', title: 'title', focus: 'focus', certifications: 'certifications', rev: 'rev' })
sql += insert('settings', [db.settings], { id: () => 'settings', cancel_free_hours: 'cancelFreeHours', late_fee_pct: 'lateFeePct', deposit_pct: 'depositPct', share_days: 'shareDays', follow_up_days: 'followUpDays', rev: 'rev' })
sql += insert('rooms', db.rooms, { id: 'id', name: 'name', hours: (r) => Object.fromEntries(Object.entries(r.hours).map(([k, v]) => [k === '0' ? '7' : k, v])), active: 'active', rev: 'rev' })
sql += insert('services', db.services, { id: 'id', name: 'name', line: 'line', kind: 'kind', modality: 'modality', duration: 'duration', requires_cert: 'requiresCert', prep: 'prep', includes: 'includes', active: 'active', rev: 'rev' })
sql += insert('prices', db.prices, { id: 'id', service_id: 'serviceId', amount: 'amount', valid_from: 'validFrom', created_by: 'createdBy', created_at: 'createdAt' })
sql += insert('patients', db.patients, { id: 'id', profile_id: 'userId', name: 'name', phone: 'phone', email: 'email', birth_year: 'birthYear', sport: 'sport', level: 'level', objective: 'objective', season: 'season', online_only: 'onlineOnly', city: 'city', professional_id: 'professionalId', status: 'status', created_at: 'createdAt', rev: 'rev' })
sql += insert('requests', db.requests, { id: 'id', name: 'name', phone: 'phone', email: 'email', sport: 'sport', service_line: 'serviceLine', time_slot: 'timeSlot', objective: 'objective', modality: 'modality', message: 'message', created_at: 'createdAt', status: 'status', responded_at: 'respondedAt', responded_by: 'respondedBy', patient_id: 'patientId', discard_reason: 'discardReason', contact_note: 'contactNote', rev: 'rev' })
sql += insert('appointments', db.appointments, { id: 'id', patient_id: 'patientId', service_id: 'serviceId', professional_id: 'professionalId', room_id: 'roomId', modality: 'modality', starts_at: 'start', ends_at: 'end', status: 'status', price: 'price', price_id: 'priceId', booked_at: 'bookedAt', booked_by: 'bookedBy', video_link: 'videoLink', requires_deposit: 'requiresDeposit', deposit_movement_id: 'depositMovementId', cancelled_at: 'cancelledAt', cancel_reason: 'cancelReason', attended_at: 'attendedAt', rev: 'rev' })
sql += insert('blocks', db.blocks, { id: 'id', professional_id: 'professionalId', room_id: 'roomId', starts_at: 'start', ends_at: 'end', reason: 'reason', created_by: 'createdBy', created_at: 'createdAt', rev: 'rev' })
const moves = [...db.movements].sort((a, b) => (a.voidOf ? 1 : 0) - (b.voidOf ? 1 : 0))
sql += insert('movements', moves, { id: 'id', kind: 'kind', patient_id: 'patientId', appointment_id: 'appointmentId', concept: 'concept', amount: 'amount', method: 'method', receipt_no: 'receiptNo', at: 'at', actor_id: 'actorId', professional_id: 'professionalId', service_id: 'serviceId', service_date: 'serviceDate', void_of: 'voidOf', voided: 'voided', voided_at: 'voidedAt', void_reason: 'voidReason', voided_by: 'voidedBy' })
sql += insert('measurements', db.measurements, { id: 'id', group_id: 'groupId', version: 'version', status: 'status', patient_id: 'patientId', appointment_id: 'appointmentId', taken_at: 'takenAt', protocol: 'protocol', units: 'units', values: 'values', derived: 'derived', author_id: 'authorId', created_at: 'createdAt', self_reported: 'selfReported', rev: 'rev' })
sql += insert('history', db.history, { id: 'id', patient_id: 'patientId', version: 'version', status: 'status', author_id: 'authorId', created_at: 'createdAt', content: 'content', rev: 'rev' })
sql += insert('notes', db.notes, { id: 'id', patient_id: 'patientId', author_id: 'authorId', created_at: 'createdAt', text: 'text', internal: 'internal' })
sql += insert('plans', db.plans, { id: 'id', patient_id: 'patientId', version: 'version', status: 'status', title: 'title', season: 'season', kcal: 'kcal', protein_gkg: 'proteinGkg', cho_gkg: 'choGkg', meals: 'meals', patient_message: 'patientMessage', author_id: 'authorId', created_at: 'createdAt', published_at: 'publishedAt', archived_at: 'archivedAt', review_reason: 'reviewReason', rev: 'rev' })
sql += insert('followups', db.followups, { id: 'id', patient_id: 'patientId', kind: 'kind', date: 'date', text: 'text', link: 'link', appointment_id: 'appointmentId', author_id: 'authorId', created_at: 'createdAt' })
sql += insert('shares', db.shares, { id: 'id', patient_id: 'patientId', from_professional_id: 'fromProfessionalId', to_professional_id: 'toProfessionalId', reason: 'reason', created_at: 'createdAt', expires_at: 'expiresAt', revoked_at: 'revokedAt', created_by: 'createdBy' })
sql += insert('access_log', db.accessLog, { id: 'id', patient_id: 'patientId', user_id: 'userId', at: 'at', via: 'via', share_id: 'shareId' })
sql += insert('commands', db.commands, { id: 'id', type: 'type', entity: 'entity', entity_id: 'entityId', actor_id: 'actorId', at: 'at', expected_rev: 'expectedRev', data: 'data', fingerprint: 'fingerprint', status: 'status', result: 'result', error: 'error', event_ids: 'eventIds', seed: 'seed' })
sql += insert('events', db.events, { id: 'id', command_id: 'commandId', type: 'type', entity: 'entity', entity_id: 'entityId', actor_id: 'actorId', at: 'at', before: 'before', after: 'after', effect: 'effect', reason: 'reason', rev_from: 'revFrom', rev_to: 'revTo' })
sql += insert('proposals', db.proposals, { id: 'id', type: 'type', entity: 'entity', entity_id: 'entityId', base_rev: 'baseRev', base_record_id: 'baseRecordId', changes: 'changes', reason: 'reason', created_by: 'createdBy', created_at: 'createdAt', status: 'status', decided_by: 'decidedBy', decided_at: 'decidedAt', decision_note: 'decisionNote' })
sql += insert('closures', db.closures, { id: 'id', date: 'date', movement_ids: 'movementIds', count: 'count', total: 'total', closed_by: 'closedBy', closed_at: 'closedAt', rev: 'rev' })
sql += 'commit;\n'

writeFileSync(new URL('../supabase/04_seed.sql', import.meta.url), sql)
console.log(`04_seed.sql: ${db.patients.length} pacientes, ${db.appointments.length} turnos, ${db.measurements.length} mediciones, ${db.plans.length} planes, ${db.movements.filter((m) => m.kind === 'cobro').length} cobros, ${db.requests.length} solicitudes`)
