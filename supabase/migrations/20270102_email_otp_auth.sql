-- ScoreWizard email + six-digit OTP authentication
-- Run this entire file in the Supabase SQL Editor for your project.
-- The tables live in a private schema and are accessed only through
-- SECURITY DEFINER RPC functions using the server-only service role key.

create schema if not exists scorewizard_private;
revoke all on schema scorewizard_private from public, anon, authenticated;
grant usage on schema scorewizard_private to service_role;

create table if not exists scorewizard_private.sw_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  email_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_login_at timestamptz not null default now()
);
create unique index if not exists sw_users_email_lower_uidx
  on scorewizard_private.sw_users (lower(email));

create table if not exists scorewizard_private.sw_auth_otps (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  resend_after timestamptz not null,
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists scorewizard_private.sw_auth_rate_limits (
  bucket_key text not null,
  action text not null,
  window_started_at timestamptz not null,
  hit_count integer not null default 0,
  primary key (bucket_key, action, window_started_at)
);

create table if not exists scorewizard_private.sw_auth_sessions (
  session_hash text primary key,
  user_id uuid not null references scorewizard_private.sw_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip_hash text not null,
  user_agent text not null default ''
);
create index if not exists sw_auth_sessions_user_idx
  on scorewizard_private.sw_auth_sessions(user_id, expires_at desc);

create or replace function public.sw_consume_auth_rate_limit(
  p_bucket_key text,
  p_action text,
  p_limit integer,
  p_window_seconds integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window integer := greatest(1, p_window_seconds);
  v_window_start timestamptz;
  v_hits integer;
  v_retry integer;
begin
  if p_bucket_key is null or p_action is null or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid rate-limit parameters';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / v_window) * v_window
  );

  insert into scorewizard_private.sw_auth_rate_limits
    (bucket_key, action, window_started_at, hit_count)
  values (p_bucket_key, p_action, v_window_start, 1)
  on conflict (bucket_key, action, window_started_at)
  do update set hit_count = scorewizard_private.sw_auth_rate_limits.hit_count + 1
  returning hit_count into v_hits;

  v_retry := greatest(1, ceil(extract(epoch from
    (v_window_start + make_interval(secs => v_window) - v_now)
  ))::integer);

  delete from scorewizard_private.sw_auth_rate_limits
    where window_started_at < v_now - interval '48 hours';

  return jsonb_build_object(
    'allowed', v_hits <= p_limit,
    'retry_after_seconds', v_retry
  );
end;
$$;

create or replace function public.sw_issue_email_otp(
  p_email text,
  p_code_hash text,
  p_email_key text,
  p_ip_key text,
  p_pair_key text,
  p_expires_at timestamptz,
  p_resend_after timestamptz,
  p_ip_hash text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
declare
  v_old_resend timestamptz;
  v_limit jsonb;
begin
  if p_email is null or length(p_email) > 254 or p_code_hash is null
     or length(p_code_hash) <> 64 or p_expires_at <= clock_timestamp()
     or p_resend_after <= clock_timestamp() then
    return jsonb_build_object('status', 'invalid_request');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(lower(p_email), 0));

  select resend_after into v_old_resend
    from scorewizard_private.sw_auth_otps
    where email = lower(p_email)
    for update;

  if found and v_old_resend > clock_timestamp() then
    return jsonb_build_object(
      'status', 'cooldown',
      'retry_after_seconds', greatest(1, ceil(extract(epoch from (v_old_resend - clock_timestamp())))::integer)
    );
  end if;

  v_limit := public.sw_consume_auth_rate_limit(p_email_key, 'otp-email', 4, 3600);
  if coalesce((v_limit->>'allowed')::boolean, false) = false then
    return jsonb_build_object('status', 'rate_limited', 'retry_after_seconds', (v_limit->>'retry_after_seconds')::integer);
  end if;

  v_limit := public.sw_consume_auth_rate_limit(p_ip_key, 'otp-ip', 10, 3600);
  if coalesce((v_limit->>'allowed')::boolean, false) = false then
    return jsonb_build_object('status', 'rate_limited', 'retry_after_seconds', (v_limit->>'retry_after_seconds')::integer);
  end if;

  v_limit := public.sw_consume_auth_rate_limit(p_pair_key, 'otp-pair', 3, 900);
  if coalesce((v_limit->>'allowed')::boolean, false) = false then
    return jsonb_build_object('status', 'rate_limited', 'retry_after_seconds', (v_limit->>'retry_after_seconds')::integer);
  end if;

  insert into scorewizard_private.sw_auth_otps
    (email, code_hash, expires_at, resend_after, attempt_count, ip_hash, created_at)
  values
    (lower(p_email), p_code_hash, p_expires_at, p_resend_after, 0, p_ip_hash, clock_timestamp())
  on conflict (email) do update set
    code_hash = excluded.code_hash,
    expires_at = excluded.expires_at,
    resend_after = excluded.resend_after,
    attempt_count = 0,
    ip_hash = excluded.ip_hash,
    created_at = clock_timestamp();

  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.sw_invalidate_email_otp(
  p_email text,
  p_code_hash text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
begin
  delete from scorewizard_private.sw_auth_otps
    where email = lower(p_email) and code_hash = p_code_hash;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.sw_verify_otp_and_create_session(
  p_email text,
  p_code_hash text,
  p_email_key text,
  p_ip_key text,
  p_session_hash text,
  p_session_expires_at timestamptz,
  p_user_agent text,
  p_ip_hash text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
declare
  v_otp scorewizard_private.sw_auth_otps%rowtype;
  v_user scorewizard_private.sw_users%rowtype;
  v_limit jsonb;
begin
  if p_email is null or p_code_hash is null or length(p_code_hash) <> 64
     or p_session_hash is null or length(p_session_hash) <> 64
     or p_session_expires_at <= clock_timestamp() then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_limit := public.sw_consume_auth_rate_limit(p_ip_key, 'otp-verify-ip', 20, 900);
  if coalesce((v_limit->>'allowed')::boolean, false) = false then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  v_limit := public.sw_consume_auth_rate_limit(p_email_key, 'otp-verify-email', 8, 900);
  if coalesce((v_limit->>'allowed')::boolean, false) = false then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(lower(p_email), 0));

  select * into v_otp
    from scorewizard_private.sw_auth_otps
    where email = lower(p_email)
    for update;

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_otp.expires_at <= clock_timestamp() then
    delete from scorewizard_private.sw_auth_otps where email = lower(p_email);
    return jsonb_build_object('status', 'expired');
  end if;

  if v_otp.attempt_count >= 5 then
    return jsonb_build_object('status', 'attempts_exceeded');
  end if;

  if v_otp.code_hash <> p_code_hash then
    update scorewizard_private.sw_auth_otps
      set attempt_count = least(5, attempt_count + 1)
      where email = lower(p_email);
    if v_otp.attempt_count + 1 >= 5 then
      return jsonb_build_object('status', 'attempts_exceeded');
    end if;
    return jsonb_build_object('status', 'invalid');
  end if;

  delete from scorewizard_private.sw_auth_otps where email = lower(p_email);

  insert into scorewizard_private.sw_users(email, email_verified_at, created_at, last_login_at)
  values (lower(p_email), clock_timestamp(), clock_timestamp(), clock_timestamp())
  on conflict (lower(email)) do update set last_login_at = clock_timestamp()
  returning * into v_user;

  insert into scorewizard_private.sw_auth_sessions
    (session_hash, user_id, expires_at, ip_hash, user_agent)
  values
    (p_session_hash, v_user.id, p_session_expires_at, p_ip_hash, left(coalesce(p_user_agent, ''), 500));

  delete from scorewizard_private.sw_auth_sessions
    where expires_at < clock_timestamp() - interval '60 days'
       or revoked_at < clock_timestamp() - interval '7 days';

  return jsonb_build_object(
    'status', 'ok',
    'user', jsonb_build_object(
      'id', v_user.id,
      'email', v_user.email,
      'email_verified_at', v_user.email_verified_at
    )
  );
end;
$$;

create or replace function public.sw_get_auth_session(
  p_session_hash text
) returns jsonb
language sql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'email_verified_at', u.email_verified_at
  )
  from scorewizard_private.sw_auth_sessions s
  join scorewizard_private.sw_users u on u.id = s.user_id
  where s.session_hash = p_session_hash
    and s.revoked_at is null
    and s.expires_at > clock_timestamp()
  limit 1;
$$;

create or replace function public.sw_revoke_auth_session(
  p_session_hash text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, scorewizard_private
as $$
begin
  update scorewizard_private.sw_auth_sessions
    set revoked_at = clock_timestamp()
    where session_hash = p_session_hash and revoked_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.sw_consume_auth_rate_limit(text,text,integer,integer) from public, anon, authenticated;
revoke all on function public.sw_issue_email_otp(text,text,text,text,text,timestamptz,timestamptz,text) from public, anon, authenticated;
revoke all on function public.sw_invalidate_email_otp(text,text) from public, anon, authenticated;
revoke all on function public.sw_verify_otp_and_create_session(text,text,text,text,text,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.sw_get_auth_session(text) from public, anon, authenticated;
revoke all on function public.sw_revoke_auth_session(text) from public, anon, authenticated;

grant execute on function public.sw_issue_email_otp(text,text,text,text,text,timestamptz,timestamptz,text) to service_role;
grant execute on function public.sw_invalidate_email_otp(text,text) to service_role;
grant execute on function public.sw_verify_otp_and_create_session(text,text,text,text,text,timestamptz,text,text) to service_role;
grant execute on function public.sw_get_auth_session(text) to service_role;
grant execute on function public.sw_revoke_auth_session(text) to service_role;

-- Tables are not exposed through PostgREST; only the service-role RPC functions can access them.
revoke all on all tables in schema scorewizard_private from public, anon, authenticated, service_role;
