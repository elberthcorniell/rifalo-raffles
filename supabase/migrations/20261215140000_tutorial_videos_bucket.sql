-- Public MP4s for tutorial links the superadmin pastes into blog posts.
-- Reads are public. There is no insert policy: the superadmin API signs
-- uploads with the service role, which bypasses storage RLS.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tutorials',
  'tutorials',
  true,
  52428800, -- 50 MB
  ARRAY['video/mp4']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS tutorials_public_read ON storage.objects;
CREATE POLICY tutorials_public_read ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'tutorials');
