-- ============================================================================
-- Migration 0004: Private Supabase Storage Buckets & Owner-Only RLS Policies
-- Buckets: generated-documents, generated-images, uploaded-documents
-- Path convention: {user_id}/{uuid}-{safe_filename}
-- ============================================================================

-- Ensure private buckets exist with strict file size & MIME type allowlists
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'generated-documents',
    'generated-documents',
    false,
    26214400, -- 25 MB
    array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ]
  ),
  (
    'generated-images',
    'generated-images',
    false,
    15728640, -- 15 MB
    array['image/png', 'image/jpeg', 'image/webp']
  ),
  (
    'uploaded-documents',
    'uploaded-documents',
    false,
    15728640, -- 15 MB
    array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/csv',
      'text/markdown'
    ]
  )
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Owner-only Storage RLS policies (folder[1] must equal authenticated user UUID)
-- Note: INSERT + SELECT + UPDATE + DELETE cover uploads, signed reads, upserts, and cleanup.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can read their own quintech storage objects'
  ) then
    create policy "Users can read their own quintech storage objects"
      on storage.objects for select to authenticated
      using (
        bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents')
        and (select auth.uid())::text = (storage.foldername(name))[1]
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can upload to their own quintech storage folder'
  ) then
    create policy "Users can upload to their own quintech storage folder"
      on storage.objects for insert to authenticated
      with check (
        bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents')
        and (select auth.uid())::text = (storage.foldername(name))[1]
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can update their own quintech storage objects'
  ) then
    create policy "Users can update their own quintech storage objects"
      on storage.objects for update to authenticated
      using (
        bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents')
        and (select auth.uid())::text = (storage.foldername(name))[1]
      )
      with check (
        bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents')
        and (select auth.uid())::text = (storage.foldername(name))[1]
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Users can delete their own quintech storage objects'
  ) then
    create policy "Users can delete their own quintech storage objects"
      on storage.objects for delete to authenticated
      using (
        bucket_id in ('generated-documents', 'generated-images', 'uploaded-documents')
        and (select auth.uid())::text = (storage.foldername(name))[1]
      );
  end if;
end $$;
