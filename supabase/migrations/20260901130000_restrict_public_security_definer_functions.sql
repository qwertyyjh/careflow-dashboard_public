-- These helpers are consumed only by server-side Edge Functions that use the
-- service role.  Public execution would expose allow-list and username checks
-- through PostgREST, so keep the functions available only to that server role.
revoke execute on function public.is_email_allowed(text) from public;
revoke execute on function public.is_email_allowed(text) from anon;
revoke execute on function public.is_email_allowed(text) from authenticated;

revoke execute on function public.is_username_available(text) from public;
revoke execute on function public.is_username_available(text) from anon;
revoke execute on function public.is_username_available(text) from authenticated;

grant execute on function public.is_email_allowed(text) to service_role;
grant execute on function public.is_username_available(text) to service_role;
