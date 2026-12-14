-- ApplyMate AI - migration 3 of 4: resume metadata and private resume storage.
--
-- Creates new objects only. Resume files live in a private Storage bucket,
-- under a folder named after the owner's user id:  resumes/<user_id>/<file>.pdf
-- Storage policies let each user touch only their own folder.

-- ---------------------------------------------------------------------------
-- resumes: metadata and parsed content for each uploaded file.
-- ---------------------------------------------------------------------------
create table public.resumes (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  file_name      text not null check (char_length(btrim(file_name)) between 1 and 255),
  storage_path   text not null unique check (char_length(storage_path) <= 500),
  extracted_text text check (char_length(extracted_text) <= 200000),
  parsed_data    jsonb check (parsed_data is null or jsonb_typeof(parsed_data) = 'object'),
  upload_date    timestamptz not null default now(),
  is_active      boolean not null default false,
  updated_at     timestamptz not null default now(),
  -- The file must sit in the owner's own folder.
  constraint resumes_storage_path_in_owner_folder_check
    check (split_part(storage_path, '/', 1) = user_id::text)
);

comment on column public.resumes.storage_path is 'Path inside the "resumes" bucket: <user_id>/<file name>.';
comment on column public.resumes.parsed_data is 'Structured fields extracted from the resume, awaiting or after user review.';
comment on column public.resumes.is_active is 'The resume used for autofill. At most one per user.';

create index resumes_user_id_upload_date_idx on public.resumes (user_id, upload_date desc);
create unique index resumes_one_active_per_user_idx on public.resumes (user_id) where is_active;

create trigger set_updated_at before update on public.resumes
  for each row execute function public.set_updated_at();

alter table public.resumes enable row level security;

create policy "resumes: owners read" on public.resumes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "resumes: owners insert" on public.resumes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "resumes: owners update" on public.resumes
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "resumes: owners delete" on public.resumes
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on table public.resumes from anon, authenticated;
grant select, insert, update, delete on table public.resumes to authenticated;
grant all on table public.resumes to service_role;

-- ---------------------------------------------------------------------------
-- Private Storage bucket: PDF only, 5 MB per file.
-- "on conflict do nothing" leaves an existing bucket untouched.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Storage policies: users can only use resumes/<their own user id>/...
-- ---------------------------------------------------------------------------
create policy "resumes bucket: owners read their files"
  on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "resumes bucket: owners upload to their folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "resumes bucket: owners replace their files"
  on storage.objects for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "resumes bucket: owners delete their files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
