-- Campaña captación · Agregados de leads (MT05).
-- Mismo patrón document jsonb + columnas proyectadas + RLS por tenant.
-- Esquema durable de captación. El ledger de dominio se hidrata y vuelca
-- aquí cuando hay AcquisitionRepository (DATABASE_URL). Sin store, memoria.

create table if not exists acquisition_leads (
  tenant_id text not null references tenants(id),
  id text not null,
  source text not null,
  source_ref text not null,
  dedupe_key text not null,
  organization_name text,
  contact_name text,
  email_ref text,
  phone_ref text,
  linkedin_ref text,
  domain_ref text,
  opportunity_id text,
  captured_by text not null,
  captured_at timestamptz not null default now(),
  document jsonb not null default '{}'::jsonb,
  primary key (tenant_id, id),
  unique (tenant_id, dedupe_key)
);

create table if not exists acquisition_opportunities (
  tenant_id text not null references tenants(id),
  id text not null,
  lead_id text not null,
  stage text not null,
  owner_ref text,
  vertical text,
  score numeric,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  document jsonb not null default '{}'::jsonb,
  primary key (tenant_id, id)
);

create table if not exists acquisition_outreach_consents (
  tenant_id text not null references tenants(id),
  id text not null,
  subject_ref text not null,
  channel text not null,
  purpose text not null,
  action text not null,
  legal_basis text not null,
  evidence_ref text,
  occurred_at timestamptz not null default now(),
  version text not null default '1',
  document jsonb not null default '{}'::jsonb,
  primary key (tenant_id, id)
);

create table if not exists acquisition_sequences (
  tenant_id text not null references tenants(id),
  id text not null,
  key text not null,
  name text not null,
  document jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, key)
);

create table if not exists acquisition_enrollments (
  tenant_id text not null references tenants(id),
  id text not null,
  sequence_id text not null,
  opportunity_id text not null,
  subject_ref text not null,
  current_step integer not null default 0,
  state text not null default 'active',
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  document jsonb not null default '{}'::jsonb,
  primary key (tenant_id, id)
);

create table if not exists acquisition_offers (
  tenant_id text not null references tenants(id),
  id text not null,
  opportunity_id text not null,
  kind text not null,
  title text not null,
  vertical text not null,
  summary_ref text not null,
  state text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  document jsonb not null default '{}'::jsonb,
  primary key (tenant_id, id)
);

create index if not exists acquisition_leads_tenant_dedupe
  on acquisition_leads (tenant_id, dedupe_key);
create index if not exists acquisition_opportunities_tenant_stage
  on acquisition_opportunities (tenant_id, stage);
create index if not exists acquisition_consents_subject
  on acquisition_outreach_consents (tenant_id, subject_ref, channel, purpose, occurred_at);
create index if not exists acquisition_enrollments_opp
  on acquisition_enrollments (tenant_id, opportunity_id, state);
create index if not exists acquisition_offers_opp
  on acquisition_offers (tenant_id, opportunity_id);

grant select, insert, update on acquisition_leads to app_api;
grant select, insert, update on acquisition_opportunities to app_api;
grant select, insert, update on acquisition_outreach_consents to app_api;
grant select, insert, update on acquisition_sequences to app_api;
grant select, insert, update on acquisition_enrollments to app_api;
grant select, insert, update on acquisition_offers to app_api;

grant select, insert, update on acquisition_leads to app_worker;
grant select, insert, update on acquisition_opportunities to app_worker;
grant select, insert, update on acquisition_outreach_consents to app_worker;
grant select, insert, update on acquisition_sequences to app_worker;
grant select, insert, update on acquisition_enrollments to app_worker;
grant select, insert, update on acquisition_offers to app_worker;

do $$
declare t text;
begin
  foreach t in array array[
    'acquisition_leads','acquisition_opportunities','acquisition_outreach_consents',
    'acquisition_sequences','acquisition_enrollments','acquisition_offers'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I_tenant_read on %I', t, t);
    execute format('drop policy if exists %I_tenant_write on %I', t, t);
    execute format('drop policy if exists %I_tenant_update on %I', t, t);
    execute format(
      'create policy %I_tenant_read on %I for select using (tenant_id = current_setting(''app.tenant_id'', true))',
      t, t);
    execute format(
      'create policy %I_tenant_write on %I for insert with check (tenant_id = current_setting(''app.tenant_id'', true))',
      t, t);
    execute format(
      'create policy %I_tenant_update on %I for update using (tenant_id = current_setting(''app.tenant_id'', true)) with check (tenant_id = current_setting(''app.tenant_id'', true))',
      t, t);
  end loop;
end $$;
