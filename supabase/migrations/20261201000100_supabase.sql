-- Only the two invoker wrappers are exposed by the Supabase Data API.
create table nda.members (user_id uuid primary key references auth.users on delete cascade);
revoke all on schema nda from public, anon, authenticated;
revoke all on all tables in schema nda from public, anon, authenticated;
revoke all on all functions in schema nda from public, anon, authenticated;

create function nda.check_member() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from nda.members where user_id = auth.uid()) then
    raise exception 'Нет доступа к отчёту NDA' using errcode = '42501';
  end if;
end $$;

create function nda.member_report(p_start date, p_end date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform nda.check_member();
  return nda.report(p_start,p_end);
end $$;

create function nda.member_add(op jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform nda.check_member();
  perform nda.add_operation(op);
end $$;

create function public.nda_report(p_start date, p_end date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select nda.member_report(p_start,p_end);
$$;
create function public.nda_add(op jsonb) returns void
language sql security invoker set search_path = '' as $$
  select nda.member_add(op);
$$;

revoke execute on function public.nda_report(date,date), public.nda_add(jsonb),
  nda.check_member(), nda.member_report(date,date), nda.member_add(jsonb) from public, anon, authenticated;
grant usage on schema nda to authenticated;
grant execute on function public.nda_report(date,date), public.nda_add(jsonb),
  nda.member_report(date,date), nda.member_add(jsonb) to authenticated;
