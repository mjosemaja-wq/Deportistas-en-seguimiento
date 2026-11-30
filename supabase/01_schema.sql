-- ════════════════════════════════════════════════════════════════════════════
-- Pulso Nutrición Deportiva · Esquema de referencia para Supabase (PostgreSQL 15)
-- La demo publicada usa localStorage; este archivo traduce el mismo modelo a SQL
-- para la migración. NO fue ejecutado contra un proyecto Supabase real.
-- Orden: 01_schema.sql → 02_policies.sql → 03_functions.sql → 04_seed.sql
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists btree_gist;
create schema if not exists app;

-- ── Usuarios y equipo ───────────────────────────────────────────────────────
create table profiles (
  id            text primary key,                         -- 'u-dir', 'u-pro1'…
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  email         text not null unique,
  role          text not null check (role in ('direccion','profesional','recepcion','paciente')),
  name          text not null,
  created_at    timestamptz not null default now()
);

create table professionals (
  id             text primary key,
  profile_id     text not null unique references profiles(id),
  name           text not null,
  title          text not null,
  focus          text not null default '',
  certifications text[] not null default '{}',             -- 'antropometria'
  rev            int not null default 1
);

create table settings (
  id                text primary key default 'settings' check (id = 'settings'),
  cancel_free_hours int not null check (cancel_free_hours between 1 and 72),
  late_fee_pct      int not null check (late_fee_pct between 0 and 100),
  deposit_pct       int not null check (deposit_pct between 0 and 100),
  share_days        int not null check (share_days between 1 and 30),
  follow_up_days    int not null check (follow_up_days between 7 and 365),
  rev               int not null default 1
);

-- ── Catálogo ────────────────────────────────────────────────────────────────
create table rooms (
  id      text primary key,
  name    text not null,
  hours   jsonb not null,                                   -- {"1":[540,1200],…} minutos desde 00:00
  active  boolean not null default true,
  rev     int not null default 1
);

create table services (
  id            text primary key,
  name          text not null unique,
  line          text not null,
  kind          text not null check (kind in ('primera','control','antropometria','bioimpedancia')),
  modality      text not null check (modality in ('presencial','online')),
  duration      int  not null check (duration between 10 and 120 and duration % 10 = 0),
  requires_cert text,
  prep          text,
  includes      text,
  active        boolean not null default true,
  rev           int not null default 1,
  check (kind <> 'primera' or duration = 60),
  check (kind not in ('antropometria','bioimpedancia') or modality = 'presencial')
);

-- Precio con vigencia: nunca se edita, cada cambio es una fila nueva.
create table prices (
  id          text primary key,
  service_id  text not null references services(id),
  amount      int  not null check (amount > 0),             -- pesos enteros
  valid_from  timestamptz not null,
  created_by  text references profiles(id),
  created_at  timestamptz not null default now(),
  proposal_id text,
  unique (service_id, valid_from)
);

-- ── Pacientes y solicitudes ─────────────────────────────────────────────────
create table patients (
  id              text primary key,
  profile_id      text unique references profiles(id),
  name            text not null,
  phone           text check (phone ~ '^\d{10}$'),           -- celular de 10 dígitos
  email           text,
  birth_year      int,
  sport           text,
  level           text check (level in ('recreativo','competitivo','alto')),
  objective       text,
  season          text check (season in ('pretemporada','competencia','transicion')),
  online_only     boolean not null default false,
  city            text,
  professional_id text references professionals(id),
  status          text not null default 'activo' check (status in ('activo','inactivo')),
  created_at      timestamptz not null default now(),
  rev             int not null default 1
);

create table requests (
  id             text primary key,
  name           text not null,
  phone          text not null check (phone ~ '^\d{10}$'),
  email          text,
  sport          text not null,
  service_line   text check (service_line in ('deportiva','clinica','antropometria','online')),
  time_slot      text check (time_slot in ('manana','tarde','ultima','sabado')),
  objective      text,
  modality       text not null check (modality in ('presencial','online')),
  message        text,
  created_at     timestamptz not null default now(),
  status         text not null check (status in ('Nueva','Contactada','Agendada','Descartada')), -- «Vencida» es derivado
  responded_at   timestamptz,
  responded_by   text references profiles(id),
  patient_id     text references patients(id),
  discard_reason text,
  contact_note   text,
  rev            int not null default 1
);

-- ── Agenda ──────────────────────────────────────────────────────────────────
create table appointments (
  id                  text primary key,
  patient_id          text not null references patients(id),
  service_id          text not null references services(id),
  professional_id     text not null references professionals(id),
  room_id             text references rooms(id),           -- null = online
  modality            text not null check (modality in ('presencial','online')),
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  status              text not null check (status in ('Reservado','Confirmado','Atendido','Ausente','Cancelado','Reprogramado')),
  price               int  not null,                        -- instantánea: precio congelado al agendar
  price_id            text references prices(id),
  booked_at           timestamptz not null default now(),
  booked_by           text references profiles(id),
  video_link          text,
  requires_deposit    boolean not null default false,
  deposit_movement_id text,
  cancelled_at        timestamptz,
  cancel_reason       text,
  rescheduled_from    text references appointments(id),
  rescheduled_to      text references appointments(id),
  attended_at         timestamptz,
  rev                 int not null default 1,
  check (ends_at > starts_at),
  check ((modality = 'online') = (room_id is null))
);

-- Regla 1 en la base: un profesional no tiene dos turnos superpuestos; un consultorio tampoco.
alter table appointments add constraint no_overlap_professional
  exclude using gist (professional_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (status in ('Reservado','Confirmado','Atendido','Ausente'));
alter table appointments add constraint no_overlap_room
  exclude using gist (room_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (room_id is not null and status in ('Reservado','Confirmado','Atendido','Ausente'));

create table blocks (
  id              text primary key,
  professional_id text references professionals(id),
  room_id         text references rooms(id),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  reason          text not null,
  created_by      text references profiles(id),
  created_at      timestamptz not null default now(),
  lifted_at       timestamptz,
  lifted_by       text references profiles(id),
  rev             int not null default 1,
  check (ends_at > starts_at),
  check ((professional_id is null) <> (room_id is null))
);

-- ── Cobros: movimientos que no se borran ────────────────────────────────────
create table movements (
  id             text primary key,
  kind           text not null check (kind in ('cargo','cobro','anulacion')),
  patient_id     text not null references patients(id),
  appointment_id text references appointments(id),
  concept        text not null,
  amount         int  not null check (amount > 0),
  method         text check (method in ('Efectivo','Transferencia','Débito','Crédito')),
  receipt_no     text unique,                               -- correlativo 0001…, solo cobros
  at             timestamptz not null default now(),
  actor_id       text references profiles(id),
  professional_id text references professionals(id),
  service_id     text references services(id),
  service_date   timestamptz,
  is_deposit     boolean not null default false,
  void_of        text references movements(id),
  voided         boolean not null default false,
  voided_at      timestamptz,
  void_reason    text,
  voided_by      text references profiles(id),
  reason         text,
  note           text,
  check ((kind = 'cobro') = (receipt_no is not null)),
  check (not voided or kind = 'cobro')
);

-- ── Clínica (versionada) ────────────────────────────────────────────────────
create table measurements (
  id                text primary key,
  group_id          text not null,                          -- medición lógica
  version           int  not null,
  status            text not null check (status in ('vigente','corregida')),
  supersedes        text references measurements(id),
  superseded_by     text references measurements(id),
  patient_id        text not null references patients(id),
  appointment_id    text references appointments(id),
  taken_at          timestamptz not null,
  protocol          text not null check (protocol in ('pliegues','bioimpedancia','basica')),
  units             jsonb not null,                         -- {"peso":"kg","talla":"cm","pliegues":"mm",…}
  "values"          jsonb not null,                         -- datos cargados
  derived           jsonb not null,                         -- calculados en la base (ver README)
  author_id         text not null references profiles(id),
  created_at        timestamptz not null default now(),
  self_reported     boolean not null default false,
  correction_reason text,
  rev               int not null default 1,
  unique (group_id, version)
);
create unique index one_current_measurement_version on measurements(group_id) where status = 'vigente';

create table history (
  id            text primary key,
  patient_id    text not null references patients(id),
  version       int not null,
  status        text not null check (status in ('vigente','histórica')),
  author_id     text not null references profiles(id),
  created_at    timestamptz not null default now(),
  superseded_at timestamptz,
  content       jsonb not null,                             -- {clinica, alimentaria, deportiva, entrenamiento}
  rev           int not null default 1,
  unique (patient_id, version)
);
create unique index one_current_history on history(patient_id) where status = 'vigente';

create table notes (
  id         text primary key,
  patient_id text not null references patients(id),
  author_id  text not null references profiles(id),
  created_at timestamptz not null default now(),
  text       text not null,
  internal   boolean not null default true check (internal)   -- nunca visibles para el paciente
);

create table plans (
  id              text primary key,
  patient_id      text not null references patients(id),
  version         int not null,
  status          text not null check (status in ('Borrador','Publicado','A revisar','Histórico')),
  title           text not null,
  season          text,
  kcal            int,
  protein_gkg     numeric(3,1),
  cho_gkg         numeric(3,1),
  meals           jsonb,
  sections        jsonb,
  patient_message text,
  author_id       text references profiles(id),
  created_at      timestamptz not null default now(),
  published_at    timestamptz,
  archived_at     timestamptz,
  review_reason   text,
  rev             int not null default 1,
  unique (patient_id, version)
);
-- Regla 8: una sola versión vigente (Publicado o A revisar) por paciente; un solo borrador.
create unique index one_current_plan on plans(patient_id) where status in ('Publicado','A revisar');
create unique index one_draft_plan   on plans(patient_id) where status = 'Borrador';

create table followups (
  id             text primary key,
  patient_id     text not null references patients(id),
  kind           text not null check (kind in ('videollamada','plan_enviado','nota')),
  date           timestamptz not null,
  text           text,
  link           text,
  appointment_id text references appointments(id),
  plan_id        text references plans(id),
  author_id      text references profiles(id),
  created_at     timestamptz not null default now()
);

-- ── Accesos ─────────────────────────────────────────────────────────────────
create table shares (
  id                   text primary key,
  patient_id           text not null references patients(id),
  from_professional_id text references professionals(id),
  to_professional_id   text not null references professionals(id),
  reason               text not null,
  created_at           timestamptz not null default now(),
  expires_at           timestamptz not null,               -- created_at + settings.share_days
  revoked_at           timestamptz,
  created_by           text references profiles(id)
);

create table access_log (
  id         text primary key,
  patient_id text not null references patients(id),
  user_id    text not null references profiles(id),
  at         timestamptz not null default now(),
  via        text not null check (via in ('asignado','interconsulta','direccion')),
  share_id   text references shares(id)
);

-- ── Trazabilidad ────────────────────────────────────────────────────────────
create table commands (
  id           text primary key,                            -- id de comando (idempotencia)
  type         text not null,
  entity       text not null,
  entity_id    text,
  actor_id     text references profiles(id),
  at           timestamptz not null default now(),
  expected_rev int,
  data         jsonb not null,
  fingerprint  text not null,                               -- huella de los datos: mismo id + otros datos = conflicto
  status       text not null check (status in ('aplicado','rechazado')),
  result       jsonb,
  error        jsonb,
  event_ids    text[] not null default '{}',
  seed         boolean not null default false
);

create table events (
  id         text primary key,
  command_id text not null references commands(id),
  type       text not null,
  entity     text not null,
  entity_id  text,
  actor_id   text references profiles(id),
  at         timestamptz not null default now(),
  before     jsonb,
  after      jsonb,
  effect     text not null,
  reason     text,
  rev_from   int,
  rev_to     int
);

create table proposals (
  id             text primary key,
  type           text not null check (type in ('price.change','patient.reassign','closure.adjust')),
  entity         text not null,
  entity_id      text not null,
  base_rev       int not null,
  base_record_id text,
  changes        jsonb not null,
  reason         text not null,
  created_by     text not null references profiles(id),
  created_at     timestamptz not null default now(),
  status         text not null check (status in ('pendiente','aprobada','rechazada')),
  decided_by     text references profiles(id),
  decided_at     timestamptz,
  decision_note  text,
  effect         jsonb,
  check (decided_by is null or decided_by <> created_by)
);

create table closures (
  id           text primary key,
  date         timestamptz not null unique,                -- un cierre por día
  movement_ids text[] not null,
  count        int not null,
  total        int not null,                                -- instantánea: no se reescribe
  closed_by    text references profiles(id),
  closed_at    timestamptz not null default now(),
  rev          int not null default 1
);

create table closure_adjustments (
  id          text primary key,
  closure_id  text not null references closures(id),
  amount      int not null check (amount <> 0),
  concept     text not null,
  proposal_id text not null references proposals(id),
  created_at  timestamptz not null default now(),
  approved_by text references profiles(id)
);

-- Vista pública: solo nombre, duración, modalidad y precio vigente.
create view services_public with (security_invoker = false) as
  select s.name, s.duration, s.modality,
         (select p.amount from prices p where p.service_id = s.id and p.valid_from <= now() order by p.valid_from desc limit 1) as price
  from services s where s.active;

create index on appointments (patient_id);
create index on appointments (professional_id, starts_at);
create index on movements (patient_id);
create index on measurements (patient_id, taken_at);
create index on access_log (patient_id, at);
