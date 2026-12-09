-- Ensure a trader KYC document can only be attached after the server has
-- successfully written the corresponding private Storage object.
-- The caller cannot create Storage objects directly; service_role performs uploads.

create or replace function public.trc_trader_attach_document(
  p_doc_type text,
  p_storage_path text,
  p_mime_type text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.trc_trader_profiles;
  v_id uuid;
  v_prefix text;
  v_object_mime text;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;
  if nullif(btrim(p_doc_type), '') is null then
    raise exception 'document type required';
  end if;

  v_prefix := 'trader/' || auth.uid()::text || '/';
  if p_storage_path is null
     or p_storage_path !~ ('^' || v_prefix)
     or p_storage_path ~* '^https?://'
     or position('..' in p_storage_path) > 0 then
    raise exception 'document path must stay inside the private trader prefix';
  end if;

  -- Check the actual private bucket object, not merely the caller-supplied path.
  select o.metadata ->> 'mimetype'
    into v_object_mime
  from storage.objects o
  where o.bucket_id = 'trc-trader-kyc'
    and o.name = p_storage_path;

  if not found then
    raise exception 'uploaded KYC object does not exist in the private bucket';
  end if;

  if nullif(btrim(p_mime_type), '') is not null
     and v_object_mime is not null
     and lower(btrim(p_mime_type)) <> lower(v_object_mime) then
    raise exception 'KYC MIME type does not match the stored object metadata';
  end if;

  select * into v_profile
  from public.trc_trader_profiles
  where user_id = auth.uid();

  if not found then
    raise exception 'submit a trader application before uploading documents';
  end if;
  if v_profile.status not in ('draft', 'submitted', 'pending_review', 'rejected') then
    raise exception 'documents cannot be changed in the current application status';
  end if;

  insert into public.trc_trader_documents
    (trader_profile_id, doc_type, storage_path, mime_type)
  values
    (v_profile.id, btrim(p_doc_type), p_storage_path,
     coalesce(nullif(btrim(p_mime_type), ''), v_object_mime))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.trc_trader_attach_document(text, text, text)
  from public, anon;
grant execute on function public.trc_trader_attach_document(text, text, text)
  to authenticated, service_role;
