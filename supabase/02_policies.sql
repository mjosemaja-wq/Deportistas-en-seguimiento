-- ════════════════════════════════════════════════════════════════════════════
-- Políticas RLS por rol (referencia, no ejecutado contra un proyecto real).
-- Principio: el navegador SOLO lee con RLS; toda escritura pasa por funciones
-- security definer de 03_functions.sql que validan rol, propietario, estado y revisión.
-- El rol y el propietario salen siempre de auth.uid() → profiles, nunca del cliente.
-- ════════════════════════════════════════════════════════════════════════════

-- ── Funciones auxiliares (search_path fijo, mínimo privilegio) ──────────────
create or replace function app.me() returns text
language sql stable security definer set search_path = public as $$
  select id from profiles where auth_user_id = auth.uid()
$$;

create or replace function app.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where auth_user_id = auth.uid()
$$;

create or replace function app.my_professional() returns text
language sql stable security definer set search_path = public as $$
  select pr.id from professionals pr join profiles p on p.id = pr.profile_id where p.auth_user_id = auth.uid()
$$;

-- Interconsulta vigente hacia el profesional actual.
create or replace function app.active_share(p_patient text) returns text
language sql stable security definer set search_path = public as $$
  select s.id from shares s
  where s.patient_id = p_patient and s.to_professional_id = app.my_professional()
    and s.revoked_at is null and s.expires_at > now()
  limit 1
$$;

-- Datos administrativos (nombre, contacto, agenda, cuenta).
create or replace function app.can_read_admin(p_patient text) returns boolean
language sql stable security definer set search_path = public as $$
  select case app.my_role()
    when 'direccion'   then true
    when 'recepcion'   then true
    when 'paciente'    then exists (select 1 from patients where id = p_patient and profile_id = app.me())
    when 'profesional' then exists (select 1 from patients where id = p_patient and professional_id = app.my_professional())
                            or app.active_share(p_patient) is not null
    else false end
$$;

-- Historia, mediciones, planes y notas. Recepción nunca.
create or replace function app.can_read_clinical(p_patient text) returns boolean
language sql stable security definer set search_path = public as $$
  select case app.my_role()
    when 'direccion'   then true
    when 'profesional' then exists (select 1 from patients where id = p_patient and professional_id = app.my_professional())
                            or app.active_share(p_patient) is not null
    else false end
$$;

create or replace function app.is_own_patient(p_patient text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from patients where id = p_patient and profile_id = app.me())
$$;

revoke all on schema app from public;
grant usage on schema app to authenticated;
grant execute on all functions in schema app to authenticated;

-- ── Activar RLS en todas las tablas expuestas ───────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['profiles','professionals','settings','rooms','services','prices','patients','requests',
    'appointments','blocks','movements','measurements','history','notes','plans','followups','shares','access_log',
    'commands','events','proposals','closures','closure_adjustments']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke insert, update, delete on %I from anon, authenticated', t);  -- escrituras solo por RPC
  end loop;
end $$;

grant select on services_public to anon, authenticated;

-- ── Lecturas ────────────────────────────────────────────────────────────────
create policy profiles_self   on profiles for select to authenticated using (id = app.me() or app.my_role() in ('direccion','recepcion'));
create policy pros_read       on professionals for select to authenticated using (true);
create policy settings_read   on settings for select to authenticated using (app.my_role() in ('direccion','recepcion','profesional'));
create policy rooms_read      on rooms for select to authenticated using (true);
create policy services_read   on services for select to authenticated using (true);
create policy prices_read     on prices for select to authenticated using (app.my_role() <> 'paciente');

create policy patients_read   on patients for select to authenticated using (app.can_read_admin(id));
create policy requests_read   on requests for select to authenticated using (app.my_role() in ('recepcion','direccion'));

-- Agenda: el profesional ve los bloques ocupados de todos (para no superponer) pero
-- la fila completa solo si puede leer al paciente. Para la grilla se expone app.busy_slots().
create policy appts_read      on appointments for select to authenticated using (app.can_read_admin(patient_id));
create policy blocks_read     on blocks for select to authenticated using (app.my_role() <> 'paciente');

create policy moves_read      on movements for select to authenticated
  using (app.my_role() in ('recepcion','direccion') or app.is_own_patient(patient_id));

-- Clínica: el paciente solo ve lo publicado para él; nunca notas ni borradores ni versiones corregidas.
create policy meas_read       on measurements for select to authenticated
  using (app.can_read_clinical(patient_id) or (app.is_own_patient(patient_id) and status = 'vigente'));
create policy history_read    on history for select to authenticated using (app.can_read_clinical(patient_id));
create policy notes_read      on notes for select to authenticated using (app.can_read_clinical(patient_id));   -- paciente: nunca
create policy plans_read      on plans for select to authenticated
  using (app.can_read_clinical(patient_id) or (app.is_own_patient(patient_id) and status in ('Publicado','A revisar')));
create policy followups_read  on followups for select to authenticated
  using (app.can_read_clinical(patient_id) or app.is_own_patient(patient_id));

create policy shares_read     on shares for select to authenticated
  using (app.my_role() = 'direccion' or from_professional_id = app.my_professional() or to_professional_id = app.my_professional());
create policy access_read     on access_log for select to authenticated using (app.my_role() = 'direccion');

create policy commands_read   on commands for select to authenticated using (app.my_role() = 'direccion' or actor_id = app.me());
create policy events_read     on events for select to authenticated using (app.my_role() = 'direccion');
create policy proposals_read  on proposals for select to authenticated using (app.my_role() in ('direccion','recepcion','profesional'));
create policy closures_read   on closures for select to authenticated using (app.my_role() in ('direccion','recepcion'));
create policy cadj_read       on closure_adjustments for select to authenticated using (app.my_role() in ('direccion','recepcion'));

-- Ocupación anónima de agenda (sin datos del paciente) para elegir horarios.
create or replace function app.busy_slots(p_from timestamptz, p_to timestamptz)
returns table (professional_id text, room_id text, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.professional_id, a.room_id, a.starts_at, a.ends_at from appointments a
  where a.status in ('Reservado','Confirmado','Atendido','Ausente') and a.starts_at < p_to and a.ends_at > p_from
    and app.my_role() in ('direccion','recepcion','profesional')
  union all
  select b.professional_id, b.room_id, b.starts_at, b.ends_at from blocks b
  where b.lifted_at is null and b.starts_at < p_to and b.ends_at > p_from and app.my_role() in ('direccion','recepcion','profesional')
$$;
