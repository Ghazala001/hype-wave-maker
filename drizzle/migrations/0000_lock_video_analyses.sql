DROP POLICY IF EXISTS "Anyone can create analyses" ON public.video_analyses;
DROP POLICY IF EXISTS "Anyone can view analyses" ON public.video_analyses;
REVOKE ALL ON public.video_analyses FROM anon, authenticated;
GRANT ALL ON public.video_analyses TO service_role;