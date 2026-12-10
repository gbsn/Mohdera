create schema mohdera_stage;
revoke all on schema mohdera_stage from public, anon, authenticated, service_role;
create table mohdera_stage.ritual_state (
  singleton boolean primary key default true check (singleton),
  state jsonb not null check (jsonb_typeof(state) = 'object')
);
insert into mohdera_stage.ritual_state (state) values ('{"active":null,"outbox":[],"pinFailures":[]}');
create table mohdera_stage.activity (
  day date not null, id text collate "C" not null, entry jsonb not null, primary key (day,id)
);
create table mohdera_stage.twitch_connections (
  role text primary key check (role in ('bot','channel')), account jsonb not null
);
revoke all on all tables in schema mohdera_stage from public, anon, authenticated, service_role;
create role mohdera_stage_app nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 12;
grant usage on schema mohdera_stage to mohdera_stage_app;
grant select, update on mohdera_stage.ritual_state to mohdera_stage_app;
grant select, insert on mohdera_stage.activity to mohdera_stage_app;
grant select, insert, update on mohdera_stage.twitch_connections to mohdera_stage_app;

create schema mohdera_live;
revoke all on schema mohdera_live from public, anon, authenticated, service_role;
create table mohdera_live.ritual_state (
  singleton boolean primary key default true check (singleton),
  state jsonb not null check (jsonb_typeof(state) = 'object')
);
insert into mohdera_live.ritual_state (state) values ('{"active":null,"outbox":[],"pinFailures":[]}');
create table mohdera_live.activity (
  day date not null, id text collate "C" not null, entry jsonb not null, primary key (day,id)
);
create table mohdera_live.twitch_connections (
  role text primary key check (role in ('bot','channel')), account jsonb not null
);
revoke all on all tables in schema mohdera_live from public, anon, authenticated, service_role;
create role mohdera_live_app nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 12;
grant usage on schema mohdera_live to mohdera_live_app;
grant select, update on mohdera_live.ritual_state to mohdera_live_app;
grant select, insert on mohdera_live.activity to mohdera_live_app;
grant select, insert, update on mohdera_live.twitch_connections to mohdera_live_app;
