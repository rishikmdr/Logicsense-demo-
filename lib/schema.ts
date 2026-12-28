/** Database schema. Each entry runs once, in order, and is recorded in schema_migrations. Never edit an entry that has shipped: add a new one. */
export const migrations: { id: string; sql: string }[] = [
  {
    id: "001_core",
    sql: `
create sequence ref_enquiry start 1001;
create sequence ref_load start 1001;
create sequence ref_quote start 1001;
create sequence ref_invoice start 1001;
create sequence ref_booking start 1001;
create sequence ref_claim start 1001;

create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());

create table branches (id serial primary key, name text not null unique, city text not null default '', active boolean not null default true);

create table personas (
  id serial primary key, name text not null unique, description text not null default '',
  permissions jsonb not null default '[]', limits jsonb not null default '{}',
  home text not null default 'loads', active boolean not null default true, created_at timestamptz not null default now());

create table users (
  id serial primary key, name text not null, email text not null unique, phone text not null default '',
  password_hash text not null, branch_id int references branches(id), active boolean not null default true,
  must_change_password boolean not null default false, failed_logins int not null default 0, locked_until timestamptz,
  last_login_at timestamptz, created_at timestamptz not null default now());
create table user_personas (user_id int references users(id) on delete cascade, persona_id int references personas(id) on delete restrict, primary key (user_id, persona_id));
create table sessions (token_hash text primary key, user_id int not null references users(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, user_agent text not null default '');
create index on sessions(user_id);

create table rules (
  key text primary key, name text not null, description text not null, area text not null,
  mode text not null check (mode in ('off','warn','approval','stop')), params jsonb not null default '{}',
  override_permission text not null default '', fixed boolean not null default false, position int not null default 0);

create table cargo_types (
  id serial primary key, name text not null unique, category text not null, default_unit text not null,
  questions jsonb not null default '[]', documents jsonb not null default '[]', checks jsonb not null default '[]',
  tags jsonb not null default '[]', temp_min numeric, temp_max numeric, modes jsonb not null default '[]',
  notes text not null default '', active boolean not null default true);

create table locations (
  id serial primary key, name text not null, country text not null, kind text not null, code text not null default '',
  lat numeric not null, lon numeric not null, aliases jsonb not null default '[]', active boolean not null default true, unique(name, country, kind));

create table vendors (
  id serial primary key, name text not null unique, contact text not null default '', email text not null default '', phone text not null default '',
  kind text not null default 'Forwarder', city text not null default '', credit_limit numeric not null default 0, credit_days int not null default 0,
  preferred boolean not null default false, status text not null default 'active', notes text not null default '', created_at timestamptz not null default now());
create table clients (id serial primary key, name text not null unique, country text not null default '', contact text not null default '', created_at timestamptz not null default now());

create table partners (
  id serial primary key, name text not null unique, kinds jsonb not null default '[]', contact text not null default '', email text not null default '', phone text not null default '',
  city text not null default '', tracking text not null default 'whatsapp', status text not null default 'active',
  checks jsonb not null default '{}', notes text not null default '', created_at timestamptz not null default now());
create table partner_documents (
  id serial primary key, partner_id int not null references partners(id) on delete cascade, kind text not null, number text not null default '',
  expires_on date, created_at timestamptz not null default now());

create table voyages (
  id serial primary key, name text not null, mode text not null, partner_id int references partners(id), imo text not null default '', mmsi text not null default '',
  stops jsonb not null, capacity_t numeric not null, capacity_cbm numeric not null, committed_t numeric not null default 0, committed_cbm numeric not null default 0,
  cost_per_t numeric not null, min_cost numeric not null default 0, tags_refused jsonb not null default '[]', on_time_pct numeric not null default 90,
  status text not null default 'open', lat numeric, lon numeric, position_at timestamptz, position_source text not null default 'sample', created_at timestamptz not null default now());

create table loads (
  id serial primary key, ref text not null unique, title text not null, cargo_type_id int references cargo_types(id), cargo_text text not null default '',
  origin_id int references locations(id), dest_id int references locations(id), qty_min numeric, qty_max numeric, qty_confirmed numeric, unit text not null default 'tonne',
  weight_t numeric, volume_cbm numeric, packages int, ready_on date, deliver_by date, mode_pref text not null default '',
  stage text not null default 'enquiry' check (stage in ('enquiry','quoted','booked','planned','moving','delivered','invoiced','closed','lost','cancelled')),
  branch_id int references branches(id), owner_id int references users(id), supervisor_id int references users(id), parent_id int references loads(id),
  preferred_vendor_id int references vendors(id), vendor_id int references vendors(id), client_id int references clients(id), price numeric, currency text not null default 'INR',
  lost_reason text not null default '', heavy boolean not null default false, answers jsonb not null default '{}', sample boolean not null default false,
  created_at timestamptz not null default now(), booked_at timestamptz, delivered_at timestamptz, closed_at timestamptz, updated_at timestamptz not null default now());
create index on loads(stage); create index on loads(branch_id); create index on loads(owner_id); create index on loads(created_at);

create table messages (
  id serial primary key, channel text not null, direction text not null default 'in', account text not null default 'company', external_id text,
  sender_name text not null default '', sender_address text not null default '', recipient text not null default '', subject text not null default '', body text not null default '',
  attachments jsonb not null default '[]', purpose text not null default 'enquiry', status text not null default 'new',
  delivery text not null default '', vendor_id int references vendors(id), partner_id int references partners(id), load_id int references loads(id), leg_id int,
  enquiry_id int, reply_to_id int references messages(id), owner_id int references users(id), branch_id int references branches(id),
  reply_by timestamptz, answered_at timestamptz, extraction jsonb, created_by int references users(id), received_at timestamptz not null default now(), created_at timestamptz not null default now());
create unique index messages_external on messages(channel, external_id) where external_id is not null;
create index on messages(status); create index on messages(load_id); create index on messages(received_at);
create table files (
  id serial primary key, name text not null, mime text not null, size int not null, sha256 text not null, data bytea not null,
  message_id int references messages(id), load_id int references loads(id), kind text not null default 'attachment', uploaded_by int references users(id), created_at timestamptz not null default now());

create table enquiries (
  id serial primary key, ref text not null unique, message_id int references messages(id), vendor_id int references vendors(id), load_id int references loads(id),
  owner_id int references users(id), branch_id int references branches(id), cargo_type_id int references cargo_types(id), cargo_text text not null default '',
  quantity numeric, unit text not null default 'tonne', weight_t numeric, volume_cbm numeric, packages int, origin_id int references locations(id), dest_id int references locations(id),
  origin_text text not null default '', dest_text text not null default '', ready_on date, deliver_by date, mode_pref text not null default '',
  target_price numeric, target_currency text not null default 'INR', intent text not null default 'firm' check (intent in ('budget','firm')),
  heavy boolean not null default false, answers jsonb not null default '{}', missing jsonb not null default '[]', raw_text text not null default '',
  status text not null default 'new' check (status in ('new','matched','quoted','won','lost','withdrawn')), read_by text not null default 'person', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on enquiries(load_id); create index on enquiries(vendor_id); create index on enquiries(created_at);

create table matches (
  id serial primary key, enquiry_id int not null references enquiries(id), load_id int references loads(id), verdict text not null check (verdict in ('same','different','unsure')),
  sureness text not null, summary text not null default '', reasons_for jsonb not null default '[]', reasons_against jsonb not null default '[]', ask text not null default '',
  judged_by text not null, status text not null default 'open' check (status in ('open','same','different','superseded')), escalated boolean not null default false,
  decided_by int references users(id), decided_at timestamptz, decision_reason text not null default '', created_at timestamptz not null default now());
create index on matches(status); create index on matches(enquiry_id);

create table rates (
  id serial primary key, partner_id int references partners(id), mode text not null, origin_id int references locations(id), dest_id int references locations(id), category text not null default 'any',
  unit text not null, band_from numeric not null default 0, band_to numeric, rate numeric not null, currency text not null default 'INR', min_charge numeric not null default 0,
  valid_from date not null, valid_to date not null, transit_days numeric not null default 1, note text not null default '', active boolean not null default true);
create index on rates(origin_id, dest_id);
create table surcharges (
  id serial primary key, name text not null unique, kind text not null check (kind in ('percent','per_unit','fixed')), value numeric not null, applies_to jsonb not null default '[]',
  mode text not null default '', active boolean not null default true);

create table quotes (
  id serial primary key, ref text not null unique, load_id int not null references loads(id), version int not null, quantity numeric not null, unit text not null, total numeric not null, currency text not null default 'INR',
  fx numeric not null default 1, total_inr numeric not null, cost_inr numeric not null, margin_pct numeric not null, breakdown jsonb not null default '[]', valid_until date not null,
  status text not null default 'ready' check (status in ('ready','sent','accepted','expired','superseded')), created_by int references users(id), reason text not null default '', created_at timestamptz not null default now(), unique (load_id, version));
create table quote_recipients (
  id serial primary key, quote_id int not null references quotes(id), vendor_id int not null references vendors(id), enquiry_id int references enquiries(id), total numeric not null, total_inr numeric not null, special_reason text not null default '',
  message_id int references messages(id), response text not null default 'waiting' check (response in ('waiting','accepted','declined','negotiating')), response_note text not null default '', counter_price numeric, sent_at timestamptz, responded_at timestamptz, unique(quote_id, vendor_id));

create table bookings (
  id serial primary key, ref text not null unique, load_id int not null references loads(id), vendor_id int not null references vendors(id), quote_id int references quotes(id), client_id int references clients(id),
  shipper_name text not null default '', identifiers jsonb not null default '{}', acceptance text not null default '', payment_basis text not null default 'credit', advance_required numeric not null default 0,
  price_inr numeric not null, status text not null default 'active' check (status in ('active','cancelled')), override_reason text not null default '', created_by int references users(id), created_at timestamptz not null default now());
create unique index one_active_booking on bookings(load_id) where status = 'active';

create table legs (
  id serial primary key, load_id int not null references loads(id), seq int not null, mode text not null, partner_id int references partners(id), voyage_id int references voyages(id),
  from_id int not null references locations(id), to_id int not null references locations(id), planned_start timestamptz, planned_end timestamptz, eta timestamptz, actual_start timestamptz, actual_end timestamptz,
  status text not null default 'planned' check (status in ('planned','released','moving','held','done','cancelled')), agreed_cost numeric not null default 0, currency text not null default 'INR',
  vehicle_no text not null default '', driver_name text not null default '', driver_phone text not null default '', quantity numeric, last_update_at timestamptz, lat numeric, lon numeric, position_source text not null default '',
  update_every_hours numeric not null default 12, sample boolean not null default false, created_at timestamptz not null default now(), unique (load_id, seq));
create index on legs(status); create index on legs(partner_id); create index on legs(voyage_id);
create table allocations (
  id serial primary key, voyage_id int not null references voyages(id), load_id int not null references loads(id), leg_id int references legs(id), weight_t numeric not null, volume_cbm numeric not null default 0,
  status text not null default 'proposed' check (status in ('proposed','approved','released')), cost_inr numeric not null default 0, saving_inr numeric not null default 0, reasons jsonb not null default '[]',
  proposed_by int references users(id), approved_by int references users(id), created_at timestamptz not null default now());
create unique index one_live_allocation on allocations(voyage_id, load_id) where status <> 'released';

create table tracking_events (
  id serial primary key, load_id int not null references loads(id), leg_id int references legs(id), type text not null, at timestamptz not null default now(), place text not null default '', lat numeric, lon numeric,
  temperature numeric, source text not null default 'person', note text not null default '', message_id int references messages(id), created_by int references users(id), created_at timestamptz not null default now());
create index on tracking_events(load_id, at);

create table alerts (
  id serial primary key, dedupe text not null, area text not null, severity text not null check (severity in ('info','warning','serious','critical')), title text not null, detail text not null default '', suggestion text not null default '',
  load_id int references loads(id), leg_id int references legs(id), partner_id int references partners(id), message_id int references messages(id), voyage_id int references voyages(id), branch_id int references branches(id),
  status text not null default 'open' check (status in ('open','working','resolved')), owner_id int references users(id), resolution text not null default '', raised_by text not null default 'system',
  created_at timestamptz not null default now(), resolved_at timestamptz);
create unique index one_open_alert on alerts(dedupe) where status <> 'resolved';
create index on alerts(status);

create table load_documents (
  id serial primary key, load_id int not null references loads(id), kind text not null, legal boolean not null default true, phase text not null default 'dispatch', number text not null default '', expires_on date,
  status text not null default 'missing' check (status in ('missing','received','verified','rejected')), file_id int references files(id), note text not null default '', updated_by int references users(id), updated_at timestamptz not null default now(), unique(load_id, kind));
create table load_checks (
  id serial primary key, load_id int not null references loads(id), name text not null, phase text not null default 'dispatch', done boolean not null default false, note text not null default '', done_by int references users(id), done_at timestamptz, unique(load_id, name));

create table invoices (
  id serial primary key, ref text not null unique, load_id int not null references loads(id), vendor_id int not null references vendors(id), kind text not null default 'freight', lines jsonb not null default '[]', subtotal numeric not null,
  tax_pct numeric not null default 0, total numeric not null, paid numeric not null default 0, issued_on date not null default current_date, due_on date not null, status text not null default 'open' check (status in ('open','paid','cancelled')),
  created_by int references users(id), created_at timestamptz not null default now());
create index on invoices(status);
create table partner_bills (
  id serial primary key, load_id int not null references loads(id), leg_id int references legs(id), partner_id int not null references partners(id), number text not null, agreed numeric not null, billed numeric not null, approved numeric, paid numeric not null default 0,
  due_on date, status text not null default 'received' check (status in ('received','approved','disputed','paid')), note text not null default '', created_by int references users(id), created_at timestamptz not null default now(), unique(partner_id, number));
create table payments (
  id serial primary key, direction text not null check (direction in ('in','out')), invoice_id int references invoices(id), bill_id int references partner_bills(id), load_id int references loads(id), vendor_id int references vendors(id), partner_id int references partners(id),
  amount numeric not null check (amount > 0), method text not null default 'bank', reference text not null default '', paid_on date not null default current_date, created_by int references users(id), created_at timestamptz not null default now());
create table charges (
  id serial primary key, load_id int not null references loads(id), leg_id int references legs(id), kind text not null, amount numeric not null, bill_vendor boolean not null default false, note text not null default '', invoiced boolean not null default false, created_by int references users(id), created_at timestamptz not null default now());
create table claims (
  id serial primary key, ref text not null unique, load_id int not null references loads(id), kind text not null, against text not null, amount numeric not null default 0, settled numeric, description text not null default '',
  status text not null default 'open' check (status in ('open','reviewing','settled','rejected')), created_by int references users(id), created_at timestamptz not null default now(), closed_at timestamptz);

create table approvals (
  id serial primary key, rule_key text not null, command text not null, args jsonb not null, approved_rules jsonb not null default '[]', title text not null, detail text not null default '', reason text not null default '', load_id int references loads(id),
  requested_by int not null references users(id), needs_permission text not null, status text not null default 'waiting' check (status in ('waiting','approved','refused','failed')), decided_by int references users(id), decided_at timestamptz, decision_note text not null default '', created_at timestamptz not null default now());
create index on approvals(status);

create table notes (id serial primary key, load_id int not null references loads(id), user_id int not null references users(id), body text not null, created_at timestamptz not null default now());
create index on notes(load_id);
create table handovers (id serial primary key, user_id int not null references users(id), to_user_id int references users(id), branch_id int references branches(id), body jsonb not null, note text not null default '', read_at timestamptz, created_at timestamptz not null default now());
create table targets (year int not null, quarter int not null check (quarter between 1 and 4), revenue numeric not null, margin_pct numeric not null, primary key (year, quarter));
create table ask_log (id serial primary key, user_id int not null references users(id), question text not null, answer jsonb not null, answered_by text not null, created_at timestamptz not null default now());
create table api_keys (id serial primary key, name text not null, key_hash text not null unique, active boolean not null default true, last_used_at timestamptz, created_by int references users(id), created_at timestamptz not null default now());

create table vehicles (id serial primary key, number text not null unique, kind text not null default 'Truck', capacity_t numeric not null default 0, driver_name text not null default '', driver_score numeric, status text not null default 'free', next_service_on date, odometer_km numeric not null default 0, notes text not null default '');
create table fuel_entries (id serial primary key, vehicle_id int not null references vehicles(id), filled_on date not null, litres numeric not null, amount numeric not null, odometer_km numeric not null, created_at timestamptz not null default now());
create table maintenance (id serial primary key, vehicle_id int not null references vehicles(id), kind text not null, due_on date, done_on date, cost numeric not null default 0, notes text not null default '', created_at timestamptz not null default now());

create table history (
  id bigserial primary key, at timestamptz not null default now(), user_id int references users(id), actor text not null, action text not null, entity text not null, entity_id int, load_id int, summary text not null, reason text not null default '', data jsonb not null default '{}');
create index on history(load_id); create index on history(at); create index on history(entity, entity_id);
create function history_is_permanent() returns trigger language plpgsql as $$ begin raise exception 'The decision history cannot be changed or erased'; end $$;
create trigger history_no_change before update or delete on history for each row execute function history_is_permanent();
create trigger history_no_truncate before truncate on history for each statement execute function history_is_permanent();
`,
  },
  {
    id: "002_money",
    sql: `
create view load_money as
select l.id load_id, l.price + coalesce(ch.billable,0) revenue,
  (case when coalesce(g.n,0)=0 then coalesce(q.cost_inr,0)
        when l.stage in ('delivered','invoiced','closed') or (g.starts and g.ends) then g.cost + coalesce(q.extras,0)
        else greatest(coalesce(q.cost_inr,0), g.cost + coalesce(q.extras,0)) end) + coalesce(ch.spent,0) + coalesce(cl.lost,0) cost
from loads l
left join lateral (select cost_inr, (select coalesce(sum((e->>'amount')::numeric),0) from jsonb_array_elements(breakdown->'extras') e) extras from quotes where load_id=l.id and status='accepted' order by version desc limit 1) q on true
left join lateral (select count(*) n, sum(coalesce((select sum(coalesce(b.approved,b.billed)) from partner_bills b where b.leg_id=x.id and b.status<>'disputed'), x.agreed_cost)) cost, bool_or(x.from_id=l.origin_id) and l.stage<>'booked' starts, bool_or(x.to_id=l.dest_id) ends from legs x where x.status<>'cancelled' and (x.load_id=l.id or x.load_id in (select id from loads k where k.parent_id=l.id))) g on true
left join lateral (select sum(amount) spent, sum(amount) filter (where bill_vendor) billable from charges c where c.load_id=l.id or c.load_id in (select id from loads k where k.parent_id=l.id)) ch on true
left join lateral (select sum(settled) lost from claims where load_id=l.id and against='us' and status='settled') cl on true
where l.parent_id is null and l.price is not null;
create index on loads(parent_id);
create index on loads(delivered_at);
create index on messages(enquiry_id);
create index on partner_bills(leg_id);
create index on charges(load_id);
create index on quotes(load_id);
create index on invoices(load_id);
create index on alerts(load_id);
create index on allocations(voyage_id);
create index on quote_recipients(vendor_id);
create index on handovers(created_at);
`,
  },
  {
    id: "003_agents",
    sql: `
create table agent_runs (
  id serial primary key, trace text not null, agent text not null, task text not null, load_id int references loads(id) on delete set null,
  message_id int references messages(id) on delete set null, user_id int references users(id) on delete set null,
  worker text not null, qa text not null check (qa in ('passed','corrected','held')), qa_by text not null, attempts int not null, checks int not null default 0,
  notes jsonb not null default '[]', ms int not null default 0, created_at timestamptz not null default now());
create index on agent_runs(load_id); create index on agent_runs(created_at); create index on agent_runs(trace);
alter table matches add column stamp jsonb;
alter table ask_log add column stamp jsonb;
alter table alerts add column run_id int;
alter table messages add column run_id int;
`,
  },
];
