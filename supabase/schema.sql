-- Single migration for a new Supabase project. Only the RPC belongs in public.
-- One random 128-bit bearer code per player, passed only in a POST body.
-- No email, password, or service-role token is used by the web client.
create schema vivi_private;
revoke all on schema vivi_private from public, anon, authenticated;
grant usage on schema vivi_private to anon;

create table vivi_private.players (
  owner_hash bytea primary key check (octet_length(owner_hash) = 32),
  name text not null check (char_length(btrim(name)) between 1 and 32),
  food numeric not null check (food between 0 and 100),
  fun numeric not null check (fun between 0 and 100),
  clean numeric not null check (clean between 0 and 100),
  love numeric not null check (love between 0 and 100),
  changed_ms bigint not null check (changed_ms > 0)
);
create table vivi_private.letters (
  owner_hash bytea not null references vivi_private.players(owner_hash) on delete cascade,
  id uuid not null,
  seq bigint generated always as identity,
  author text not null check (char_length(author) between 1 and 60),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 12000),
  written_at timestamptz not null,
  primary key (owner_hash, id)
);
create unique index vivi_letters_by_player on vivi_private.letters (owner_hash,seq);

-- The transaction-scoped owner is derived inside vivi_sync, never accepted as a client hash.
create function vivi_private.current_player() returns bytea
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.decode(nullif(pg_catalog.current_setting('vivi.owner',true),''),'hex') $$;
revoke all on function vivi_private.current_player() from public, anon, authenticated;
grant execute on function vivi_private.current_player() to anon;
alter table vivi_private.players enable row level security;
alter table vivi_private.letters enable row level security;
create policy player_read on vivi_private.players for select to anon
  using (owner_hash = (select vivi_private.current_player()));
create policy player_create on vivi_private.players for insert to anon
  with check (owner_hash = (select vivi_private.current_player()));
create policy player_edit on vivi_private.players for update to anon
  using (owner_hash = (select vivi_private.current_player()))
  with check (owner_hash = (select vivi_private.current_player()));
create policy letter_read on vivi_private.letters for select to anon
  using (owner_hash = (select vivi_private.current_player()));
create policy letter_append on vivi_private.letters for insert to anon
  with check (owner_hash = (select vivi_private.current_player()));
revoke all on all tables in schema vivi_private from public, anon, authenticated;
grant select, insert, update (name, food, fun, clean, love, changed_ms)
  on vivi_private.players to anon;
grant select, insert on vivi_private.letters to anon;

create function public.vivi_sync(
  p_code text, p_create boolean default false, p_profile jsonb default null,
  p_letters jsonb default '[]'::jsonb, p_after bigint default 0
) returns jsonb language plpgsql volatile security invoker set search_path = ''
as $$
declare
  owner_id bytea;
  profile vivi_private.players%rowtype;
  batch jsonb;
  stamp bigint;
  clock_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if p_code is null or p_code !~ '^[a-f0-9]{32}$'
     or jsonb_typeof(p_letters) is distinct from 'array'
     or jsonb_array_length(p_letters) > 20 or p_after is null or p_after < 0 then
    raise exception 'Invalid sync input' using errcode='22023';
  end if;
  owner_id := sha256(convert_to(p_code, 'UTF8'));
  perform set_config('vivi.owner',encode(owner_id,'hex'),true);
  if p_profile is not null then
    stamp := least((p_profile->>'updated')::bigint, clock_ms + 60000);
    if p_profile->>'updated' is null or stamp < 1 then
      raise exception 'Invalid player time' using errcode='22023';
    end if;
  end if;

  -- Serialize writes for one player so a new letter cannot slip behind the read cursor.
  if p_create and p_profile is not null then
    insert into vivi_private.players(owner_hash,name,food,fun,clean,love,changed_ms)
    values(owner_id, p_profile->>'name',(p_profile#>>'{stats,food}')::numeric,
      (p_profile#>>'{stats,fun}')::numeric,(p_profile#>>'{stats,clean}')::numeric,
      (p_profile#>>'{stats,love}')::numeric,stamp)
    on conflict (owner_hash) do nothing;
  end if;
  select * into profile from vivi_private.players where owner_hash=owner_id for update;
  if not found then
    perform set_config('vivi.owner','',true);
    return jsonb_build_object('found', false);
  end if;
  if stamp > profile.changed_ms then
    update vivi_private.players set
      name=p_profile->>'name',food=(p_profile#>>'{stats,food}')::numeric,
      fun=(p_profile#>>'{stats,fun}')::numeric,clean=(p_profile#>>'{stats,clean}')::numeric,
      love=(p_profile#>>'{stats,love}')::numeric,changed_ms=stamp
    where owner_hash=owner_id returning * into profile;
  end if;

  insert into vivi_private.letters(owner_hash,id,author,title,body,written_at)
  select owner_id,(item->>'id')::uuid,item->>'author',item->>'title',
    item->>'body',(item->>'at')::timestamptz
  from jsonb_array_elements(p_letters) as item
  on conflict (owner_hash,id) do nothing;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.seq),'[]'::jsonb) into batch from (
    select id,seq,author,title,body,written_at as "at" from vivi_private.letters
    where owner_hash=owner_id and seq > p_after order by seq limit 40
  ) m;
  perform set_config('vivi.owner','',true);
  return jsonb_build_object('found',true,'name',profile.name,'updated',profile.changed_ms,
    'stats',jsonb_build_object('food',profile.food,'fun',profile.fun,'clean',profile.clean,'love',profile.love),
    'letters',batch);
end
$$;
revoke all on function public.vivi_sync(text,boolean,jsonb,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.vivi_sync(text,boolean,jsonb,jsonb,bigint) to anon;
