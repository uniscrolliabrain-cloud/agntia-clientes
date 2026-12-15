-- AG4: immutable causal binding; written in the same transaction as the case.
create table if not exists case_openings (
  tenant_id text not null references tenants(id),
  event_id text not null,
  case_id text not null,
  input_digest text not null check (input_digest ~ '^[0-9a-f]{64}$'),
  actor_id text not null,
  correlation_id text not null,
  receipt jsonb not null,
  primary key (tenant_id, event_id),
  unique (tenant_id, case_id),
  foreign key (tenant_id, case_id) references cases(tenant_id,id) deferrable initially deferred
);
alter table case_openings enable row level security;
alter table case_openings force row level security;
drop policy if exists case_openings_read on case_openings;
drop policy if exists case_openings_insert on case_openings;
create policy case_openings_read on case_openings for select
  using (tenant_id = current_setting('app.tenant_id', true));
create policy case_openings_insert on case_openings for insert
  with check (tenant_id = current_setting('app.tenant_id', true));
grant select, insert on case_openings to app_api;
grant select, insert on case_openings to app_worker;
