-- Sutram Migration 017: Phase 1 Autonomous AI Core
-- Adds agency AI QC governance settings, ai_usage_logs telemetry table, and update_ai_preferences RPC.

BEGIN;

ALTER TABLE public.agencies
  ADD COLUMN IF NOT EXISTS ai_auto_advance_qc boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ai_auto_advance_threshold integer NOT NULL DEFAULT 90;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agencies_ai_threshold_check'
  ) THEN
    ALTER TABLE public.agencies
      ADD CONSTRAINT agencies_ai_threshold_check CHECK (ai_auto_advance_threshold BETWEEN 85 AND 98);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  client_id uuid,
  user_id uuid,
  task_type text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('tier_1', 'tier_2')),
  model_requested text NOT NULL,
  model_used text NOT NULL,
  fallback_triggered boolean NOT NULL DEFAULT false,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  latency_ms integer NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('success', 'fallback', 'error')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_logs_agency_created_idx
  ON public.ai_usage_logs (agency_id, created_at DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_usage_agency_read ON public.ai_usage_logs;
CREATE POLICY ai_usage_agency_read ON public.ai_usage_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = ai_usage_logs.agency_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.platform_owners o WHERE o.user_id = auth.uid()
    )
  );

GRANT SELECT ON public.ai_usage_logs TO authenticated;
GRANT SELECT, INSERT ON public.ai_usage_logs TO service_role;

CREATE OR REPLACE FUNCTION public.update_ai_preferences(
  a uuid,
  enabled boolean,
  threshold integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  is_admin boolean := false;
  updated_row jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    JOIN public.account_profiles u ON u.user_id = m.user_id
    WHERE m.agency_id = a
      AND m.user_id = actor
      AND m.role = 'super_admin'
      AND m.status = 'active'
      AND u.active
  ) OR EXISTS (
    SELECT 1 FROM public.platform_owners o WHERE o.user_id = actor
  ) INTO is_admin;

  IF NOT is_admin THEN
    RAISE EXCEPTION 'Agency administrator access required';
  END IF;

  IF threshold < 85 OR threshold > 98 THEN
    RAISE EXCEPTION 'Minimum auto-advance score must be between 85 and 98';
  END IF;

  UPDATE public.agencies
  SET ai_auto_advance_qc = enabled,
      ai_auto_advance_threshold = threshold,
      updated_at = now()
  WHERE id = a
  RETURNING jsonb_build_object(
    'id', id,
    'ai_auto_advance_qc', ai_auto_advance_qc,
    'ai_auto_advance_threshold', ai_auto_advance_threshold
  ) INTO updated_row;

  IF updated_row IS NULL THEN
    RAISE EXCEPTION 'Agency not found';
  END IF;

  RETURN updated_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_ai_preferences(uuid, boolean, integer) FROM public, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_ai_preferences(uuid, boolean, integer) TO authenticated;

COMMIT;
