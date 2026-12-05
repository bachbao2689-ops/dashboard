-- Ensure authenticated users can read, upload, update, and delete files in public dashboard buckets ('attachments', 'avatars').
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'attachments_public_read'
  ) THEN
    CREATE POLICY "attachments_public_read"
      ON storage.objects FOR SELECT
      TO public
      USING (bucket_id IN ('attachments', 'avatars'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'attachments_auth_insert'
  ) THEN
    CREATE POLICY "attachments_auth_insert"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id IN ('attachments', 'avatars'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'attachments_auth_update'
  ) THEN
    CREATE POLICY "attachments_auth_update"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (bucket_id IN ('attachments', 'avatars'))
      WITH CHECK (bucket_id IN ('attachments', 'avatars'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'attachments_auth_delete'
  ) THEN
    CREATE POLICY "attachments_auth_delete"
      ON storage.objects FOR DELETE
      TO authenticated
      USING (bucket_id IN ('attachments', 'avatars'));
  END IF;
END $$;
