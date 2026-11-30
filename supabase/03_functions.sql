-- ════════════════════════════════════════════════════════════════════════════
-- Operaciones indivisibles (RPC) · referencia, no ejecutado contra un proyecto real.
-- Patrón de cada comando, igual que src/db/commands.js:
--   1. Actor = auth.uid() → profiles (nunca del payload). Rol verificado acá.
--   2. Idempotencia: se toma un candado sobre el id de comando. Mismo id + misma huella → devuelve el
--      resultado guardado. Mismo id + otra huella → error IDEMPOTENCY_CONFLICT sin escrituras.
--   3. Se bloquean con FOR UPDATE las filas a modificar y se compara la revisión esperada.
--   4. Escritura de negocio + evento + registro del comando en la MISMA transacción.
--      Cualquier excepción revierte todo (PostgreSQL ejecuta la función en una sola transacción).
--   5. Las restricciones de exclusión (no_overlap_*) son la última barrera ante dos sesiones concurrentes.
-- Los rechazos de negocio se informan con SQLSTATE 'P0001' y MESSAGE = código, DETAIL = texto para la pantalla.
-- ════════════════════════════════════════════════════════════════════════════

-- ── Registro público: siempre crea un paciente (el rol no se acepta del cliente) ──
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id text := 'u-' || replace(new.id::text, '-', '');
begin
  insert into profiles (id, auth_user_id, email, role, name)
  values (v_id, new.id, new.email, 'paciente', coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)));
  insert into patients (id, profile_id, name, email, status)
  values ('pac-' || replace(new.id::text, '-', ''), v_id, coalesce(new.raw_user_meta_data->>'name', new.email), new.email, 'activo');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.handle_new_user();

-- ── Infraestructura de comandos ─────────────────────────────────────────────
create or replace function app.fail(p_code text, p_message text) returns void
language plpgsql as $$ begin raise exception using errcode = 'P0001', message = p_code, detail = p_message; end $$;

-- Devuelve el resultado guardado si el comando ya existe (o falla por conflicto). Null si es nuevo.
create or replace function app.begin_command(p_id text, p_type text, p_entity_id text, p_expected_rev int, p_data jsonb, p_roles text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_fp   text := md5(jsonb_build_object('type', p_type, 'entityId', p_entity_id, 'expectedRev', p_expected_rev, 'data', p_data, 'actorId', app.me())::text);
  v_prev commands%rowtype;
begin
  if app.me() is null then perform app.fail('UNAUTHENTICATED', 'Tu sesión terminó. Ingresá de nuevo.'); end if;
  if not (app.my_role() = any (p_roles)) then perform app.fail('FORBIDDEN', 'Tu rol no tiene permiso para esta operación.'); end if;
  perform pg_advisory_xact_lock(hashtext(p_id));          -- dos reintentos simultáneos del mismo id se serializan
  select * into v_prev from commands where id = p_id;
  if found then
    if v_prev.fingerprint <> v_fp then perform app.fail('IDEMPOTENCY_CONFLICT', 'Este envío ya se registró con otros datos.'); end if;
    if v_prev.status = 'aplicado' then return v_prev.result || '{"replayed": true}'; end if;
    perform app.fail(v_prev.error->>'code', v_prev.error->>'message');
  end if;
  return null;
end $$;

create or replace function app.end_command(p_id text, p_type text, p_entity text, p_entity_id text, p_expected_rev int, p_data jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  insert into commands (id, type, entity, entity_id, actor_id, expected_rev, data, fingerprint, status, result, event_ids)
  values (p_id, p_type, p_entity, p_entity_id, app.me(), p_expected_rev, p_data,
          md5(jsonb_build_object('type', p_type, 'entityId', p_entity_id, 'expectedRev', p_expected_rev, 'data', p_data, 'actorId', app.me())::text),
          'aplicado', p_result, coalesce((select array_agg(id) from events where command_id = p_id), '{}'));
  return p_result;
end $$;

create or replace function app.emit(p_command text, p_type text, p_entity text, p_entity_id text, p_before jsonb, p_after jsonb, p_effect text, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  insert into events (id, command_id, type, entity, entity_id, actor_id, before, after, effect, reason)
  values ('evt-' || gen_random_uuid(), p_command, p_type, p_entity, p_entity_id, app.me(), p_before, p_after, p_effect, p_reason)
$$;
-- Nota: events.command_id referencia commands(id); declarar esa FK como DEFERRABLE INITIALLY DEFERRED
-- (el comando se inserta al final de la misma transacción).

-- ── Reserva de un bloque de agenda ──────────────────────────────────────────
create or replace function app.book_appointment(p_command_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_prev jsonb; v_pat patients%rowtype; v_svc services%rowtype; v_pro professionals%rowtype;
  v_start timestamptz := (p_data->>'start')::timestamptz; v_end timestamptz; v_room text; v_price prices%rowtype;
  v_id text := 'tur-' || gen_random_uuid(); v_first_done boolean; v_noshows int; v_res jsonb;
begin
  v_prev := app.begin_command(p_command_id, 'appointment.book', null, null, p_data, array['recepcion','direccion','profesional']);
  if v_prev is not null then return v_prev; end if;

  select * into v_pat from patients where id = p_data->>'patientId' for update;        -- serializa reservas del mismo paciente
  select * into v_svc from services where id = p_data->>'serviceId';
  select * into v_pro from professionals where id = p_data->>'professionalId';
  if v_pat.id is null or v_svc.id is null or v_pro.id is null then perform app.fail('NOT_FOUND', 'Paciente, prestación o profesional inexistente.'); end if;
  if app.my_role() = 'profesional' and v_pat.professional_id <> app.my_professional() then perform app.fail('FORBIDDEN', 'Solo podés agendar a tus pacientes asignados.'); end if;
  if not v_svc.active then perform app.fail('SERVICE_INACTIVE', 'Esta prestación está dada de baja.'); end if;
  if v_start <= now() then perform app.fail('PAST_SLOT', 'Ese horario ya pasó. Elegí uno a futuro.'); end if;
  v_end := v_start + make_interval(mins => v_svc.duration);

  -- Regla 2: primera vez
  select exists (select 1 from appointments a join services s on s.id = a.service_id
                 where a.patient_id = v_pat.id and a.status = 'Atendido' and s.kind = 'primera') into v_first_done;
  if v_svc.kind = 'primera' and v_first_done then perform app.fail('FIRST_ALREADY_DONE', 'Ya tuvo su primera consulta. Agendá un control.'); end if;
  if v_svc.kind <> 'primera' and not v_first_done then perform app.fail('FIRST_VISIT_REQUIRED', 'Un paciente nuevo empieza con la primera consulta de 60 minutos.'); end if;
  -- Regla 3: certificación
  if v_svc.requires_cert is not null and not (v_svc.requires_cert = any (v_pro.certifications)) then
    perform app.fail('CERT_REQUIRED', 'El profesional no tiene cargada la certificación de antropometría.'); end if;

  -- Bloqueos
  if exists (select 1 from blocks b where b.lifted_at is null and b.professional_id = v_pro.id and tstzrange(b.starts_at, b.ends_at) && tstzrange(v_start, v_end)) then
    perform app.fail('PRO_BLOCKED', 'La agenda del profesional está bloqueada en ese horario. Elegí otro.'); end if;

  -- Consultorio libre y abierto (solo presencial)
  if v_svc.modality = 'presencial' then
    select r.id into v_room from rooms r
    where r.active
      and (r.hours ->> extract(isodow from v_start)::int::text) is not null
      and extract(hour from v_start) * 60 + extract(minute from v_start) >= ((r.hours -> extract(isodow from v_start)::int::text) ->> 0)::int
      and extract(hour from v_start) * 60 + extract(minute from v_start) + v_svc.duration <= ((r.hours -> extract(isodow from v_start)::int::text) ->> 1)::int
      and not exists (select 1 from appointments a where a.room_id = r.id and a.status in ('Reservado','Confirmado','Atendido','Ausente') and tstzrange(a.starts_at, a.ends_at) && tstzrange(v_start, v_end))
      and not exists (select 1 from blocks b where b.room_id = r.id and b.lifted_at is null and tstzrange(b.starts_at, b.ends_at) && tstzrange(v_start, v_end))
    order by r.id limit 1;
    if v_room is null then perform app.fail('ROOM_FULL', 'No queda consultorio libre y abierto en ese horario. Elegí otro.'); end if;
  end if;

  -- Regla 6: precio vigente, congelado en el turno
  select * into v_price from prices where service_id = v_svc.id and valid_from <= now() order by valid_from desc limit 1;
  if v_price.id is null then perform app.fail('NO_PRICE', 'La prestación no tiene precio vigente.'); end if;

  -- Regla 5: ausencias seguidas al final del historial (sin contadores)
  select count(*) into v_noshows from (
    select status, row_number() over (order by starts_at desc) rn,
           sum(case when status = 'Atendido' then 1 else 0 end) over (order by starts_at desc) seen_attended
    from appointments where patient_id = v_pat.id and status in ('Atendido','Ausente')) t
  where t.status = 'Ausente' and t.seen_attended = 0;

  begin
    insert into appointments (id, patient_id, service_id, professional_id, room_id, modality, starts_at, ends_at, status, price, price_id, booked_by, video_link, requires_deposit)
    values (v_id, v_pat.id, v_svc.id, v_pro.id, v_room, v_svc.modality, v_start, v_end, 'Reservado', v_price.amount, v_price.id, app.me(), p_data->>'videoLink', v_noshows >= 2);
  exception when exclusion_violation then
    -- Otra sesión tomó el bloque entre la lectura y la escritura: se rechaza sin efectos parciales.
    perform app.fail('PRO_BUSY', 'Ese bloque se ocupó recién. Elegí otro horario.');
  end;

  perform app.emit(p_command_id, 'appointment.book', 'appointment', v_id, null,
                   jsonb_build_object('status', 'Reservado', 'start', v_start, 'price', v_price.amount), 'Turno reservado: ' || v_svc.name);
  v_res := jsonb_build_object('entityId', v_id, 'rev', 1, 'requiresDeposit', v_noshows >= 2);
  return app.end_command(p_command_id, 'appointment.book', 'appointment', v_id, null, p_data, v_res);
end $$;

-- ── Cobro con recibo correlativo ────────────────────────────────────────────
create or replace function app.register_payment(p_command_id text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prev jsonb; v_appt appointments%rowtype; v_pending int; v_amount int := (p_data->>'amount')::int; v_no text; v_id text := 'mov-' || gen_random_uuid(); v_res jsonb;
begin
  v_prev := app.begin_command(p_command_id, 'payment.create', null, null, p_data, array['recepcion','direccion']);
  if v_prev is not null then return v_prev; end if;
  select * into v_appt from appointments where id = p_data->>'appointmentId' and patient_id = p_data->>'patientId' for update;
  if v_appt.id is null then perform app.fail('NOT_FOUND', 'La prestación no corresponde a este paciente.'); end if;
  select coalesce(sum(case when kind = 'cargo' then amount when kind = 'cobro' then -amount else 0 end), 0) into v_pending
    from movements where appointment_id = v_appt.id and not voided;
  if v_amount is null or v_amount <= 0 or v_amount > v_pending then perform app.fail('VALIDATION', 'El monto tiene que ser mayor a cero y no superar lo pendiente.'); end if;
  lock table movements in share row exclusive mode;           -- el correlativo no se duplica entre sesiones
  select lpad((coalesce(max(receipt_no::int), 0) + 1)::text, 4, '0') into v_no from movements where kind = 'cobro';
  insert into movements (id, kind, patient_id, appointment_id, concept, amount, method, receipt_no, actor_id, professional_id, service_id, service_date)
  values (v_id, 'cobro', v_appt.patient_id, v_appt.id, 'Prestación', v_amount, p_data->>'method', v_no, app.me(), v_appt.professional_id, v_appt.service_id, v_appt.starts_at);
  perform app.emit(p_command_id, 'payment.create', 'movement', v_id, null, jsonb_build_object('receiptNo', v_no, 'amount', v_amount), 'Cobro, recibo ' || v_no);
  v_res := jsonb_build_object('entityId', v_id, 'receiptNo', v_no);
  return app.end_command(p_command_id, 'payment.create', 'movement', v_id, null, p_data, v_res);
end $$;

-- ── Anulación: marca el cobro y crea el movimiento vinculado; nunca borra ───
create or replace function app.void_payment(p_command_id text, p_movement_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prev jsonb; v_mv movements%rowtype; v_res jsonb;
begin
  v_prev := app.begin_command(p_command_id, 'payment.void', p_movement_id, null, jsonb_build_object('reason', p_reason), array['recepcion','direccion']);
  if v_prev is not null then return v_prev; end if;
  select * into v_mv from movements where id = p_movement_id for update;
  if v_mv.kind is distinct from 'cobro' then perform app.fail('NOT_A_PAYMENT', 'Solo se pueden anular cobros.'); end if;
  if v_mv.voided then perform app.fail('ALREADY_VOIDED', 'El recibo ya estaba anulado.'); end if;
  if length(coalesce(p_reason, '')) < 5 then perform app.fail('VALIDATION', 'Escribí el motivo de la anulación.'); end if;
  update movements set voided = true, voided_at = now(), void_reason = p_reason, voided_by = app.me() where id = v_mv.id;
  insert into movements (id, kind, patient_id, appointment_id, concept, amount, void_of, reason, actor_id)
  values ('mov-' || gen_random_uuid(), 'anulacion', v_mv.patient_id, v_mv.appointment_id, 'Anulación del recibo ' || v_mv.receipt_no, v_mv.amount, v_mv.id, p_reason, app.me());
  perform app.emit(p_command_id, 'payment.void', 'movement', v_mv.id, '{"voided": false}', '{"voided": true}', 'Recibo ' || v_mv.receipt_no || ' anulado', p_reason);
  v_res := jsonb_build_object('entityId', v_mv.id);
  return app.end_command(p_command_id, 'payment.void', 'movement', v_mv.id, null, jsonb_build_object('reason', p_reason), v_res);
end $$;

-- ── Apertura de ficha con registro (solo con acceso clínico) ───────────────
create or replace function app.open_chart(p_command_id text, p_patient_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prev jsonb; v_share text; v_via text; v_res jsonb;
begin
  v_prev := app.begin_command(p_command_id, 'chart.open', p_patient_id, null, '{}', array['direccion','profesional']);
  if v_prev is not null then return v_prev; end if;
  if not app.can_read_clinical(p_patient_id) then perform app.fail('FORBIDDEN', 'No tenés acceso a esta ficha.'); end if;
  v_share := app.active_share(p_patient_id);
  v_via := case when v_share is not null then 'interconsulta' when app.my_role() = 'direccion' then 'direccion' else 'asignado' end;
  insert into access_log (id, patient_id, user_id, via, share_id) values ('acc-' || gen_random_uuid(), p_patient_id, app.me(), v_via, v_share);
  v_res := jsonb_build_object('entityId', p_patient_id, 'via', v_via);
  return app.end_command(p_command_id, 'chart.open', 'patient', p_patient_id, null, '{}', v_res);
end $$;

-- ── Corrección de medición: versión nueva, la anterior queda «corregida» ───
-- Los derivados se recalculan con app.derive_measurement (mismas fórmulas que el README).
create or replace function app.derive_measurement(p_protocol text, v jsonb) returns jsonb
language plpgsql immutable as $$
declare w numeric := (v->>'weightKg')::numeric; h numeric := (v->>'heightCm')::numeric; s jsonb := v->'skinfolds'; fat numeric; out jsonb := '{}';
begin
  if w is not null and h is not null then out := out || jsonb_build_object('bmi', round(w / ((h / 100) ^ 2), 1)); end if;
  if p_protocol = 'pliegues' and s is not null then
    out := out || jsonb_build_object('sum6', round((s->>'triceps')::numeric + (s->>'subescapular')::numeric + (s->>'supraespinal')::numeric + (s->>'abdominal')::numeric + (s->>'muslo')::numeric + (s->>'pantorrilla')::numeric, 1));
    fat := round(5.783 + 0.153 * ((s->>'triceps')::numeric + (s->>'subescapular')::numeric + (s->>'supraespinal')::numeric + (s->>'abdominal')::numeric), 1);
  elsif p_protocol = 'bioimpedancia' then fat := round((v->>'bioFatPct')::numeric, 1);
  end if;
  if fat is not null then out := out || jsonb_build_object('fatPct', fat, 'fatKg', round(w * fat / 100, 1), 'leanKg', round(w - round(w * fat / 100, 1), 1)); end if;
  if (v->'perimeters'->>'cintura') is not null and (v->'perimeters'->>'cadera') is not null then
    out := out || jsonb_build_object('whr', round((v->'perimeters'->>'cintura')::numeric / (v->'perimeters'->>'cadera')::numeric, 2)); end if;
  return out;
end $$;

create or replace function app.correct_measurement(p_command_id text, p_measurement_id text, p_expected_version int, p_values jsonb, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_prev jsonb; v_old measurements%rowtype; v_id text := 'med-' || gen_random_uuid(); v_res jsonb;
begin
  v_prev := app.begin_command(p_command_id, 'measurement.correct', p_measurement_id, p_expected_version, jsonb_build_object('values', p_values, 'reason', p_reason), array['direccion','profesional']);
  if v_prev is not null then return v_prev; end if;
  select * into v_old from measurements where id = p_measurement_id for update;
  if v_old.id is null then perform app.fail('NOT_FOUND', 'No encontramos la medición.'); end if;
  -- Escritura clínica: asignado o dirección (la interconsulta es solo lectura).
  if not (app.my_role() = 'direccion' or exists (select 1 from patients where id = v_old.patient_id and professional_id = app.my_professional())) then
    perform app.fail('FORBIDDEN', 'No podés modificar esta ficha.'); end if;
  if v_old.status <> 'vigente' or v_old.version <> p_expected_version then
    perform app.fail('STALE_REVISION', 'La medición cambió mientras la editabas. Actualizá; no se guardó nada.'); end if;
  if length(coalesce(p_reason, '')) < 5 then perform app.fail('VALIDATION', 'Escribí el motivo de la corrección.'); end if;
  if v_old.protocol = 'pliegues' and not exists (select 1 from professionals where id = app.my_professional() and 'antropometria' = any (certifications)) then
    perform app.fail('CERT_REQUIRED', 'Solo un profesional certificado carga pliegues.'); end if;
  update measurements set status = 'corregida', superseded_by = v_id where id = v_old.id;
  insert into measurements (id, group_id, version, status, supersedes, patient_id, appointment_id, taken_at, protocol, units, "values", derived, author_id, correction_reason)
  values (v_id, v_old.group_id, v_old.version + 1, 'vigente', v_old.id, v_old.patient_id, v_old.appointment_id, v_old.taken_at, v_old.protocol, v_old.units,
          p_values, app.derive_measurement(v_old.protocol, p_values), app.me(), p_reason);
  -- Sin efectos sobre planes ni cobros: no se genera ninguna indicación automática.
  perform app.emit(p_command_id, 'measurement.correct', 'measurement', v_id,
    jsonb_build_object('id', v_old.id, 'version', v_old.version, 'values', v_old."values"), jsonb_build_object('id', v_id, 'version', v_old.version + 1, 'values', p_values),
    'Medición corregida', p_reason);
  v_res := jsonb_build_object('entityId', v_id, 'version', v_old.version + 1, 'previousId', v_old.id);
  return app.end_command(p_command_id, 'measurement.correct', 'measurement', v_id, p_expected_version, jsonb_build_object('values', p_values, 'reason', p_reason), v_res);
end $$;

-- El resto de los comandos (confirmar, seña, atender, ausente, cancelar, reprogramar, bloqueos, planes,
-- interconsultas, cierres y propuestas) sigue el mismo patrón; su lógica de negocio está implementada y
-- probada en src/db/handlers*.js.

revoke all on all functions in schema app from public;
grant execute on function app.book_appointment, app.register_payment, app.void_payment, app.open_chart, app.correct_measurement, app.busy_slots to authenticated;
