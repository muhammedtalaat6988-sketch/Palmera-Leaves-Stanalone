-- Profile reads are self-only; administrative service operations use the server-side service role.
-- Remove the public RPC exposure of the internal admin predicate.
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles
for select to authenticated
using (id = (select auth.uid()));
revoke all on function public.is_admin() from public, anon, authenticated;
