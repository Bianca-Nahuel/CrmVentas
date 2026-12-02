-- Permisos, RLS, funciones y cola de los créditos de la IA (tarea 008). Las tablas están en 0029 (generada
-- desde apps/api/src/db/schema/billing.ts).
--
-- Quién escribe qué:
-- - tenant_ai_billing y los grant/adjust del libro: solo un administrador de la plataforma, con los scripts
--   npm run admin:billing / admin:credits, que se conectan con DATABASE_URL_MIGRATIONS (ventas_owner). La
--   app nunca tiene esa URL (ver docs/decisiones.md, tarea 008).
-- - El grant mensual lo dispara la app, pero con ai_billing_grant_current(): no elige el monto (sale de
--   tenant_ai_billing) ni el mes (el actual en la zona horaria de la empresa).
-- - reserve/settle/release: la app (AiBudgetGuard), con la RLS de abajo.

-- 1. Privilegios ----------------------------------------------------------------------------------------
-- Los default privileges le dan DML completo a ventas_app: se revoca y se da lo justo. ventas_auth nada.
-- Sin UPDATE ni DELETE en ninguna de las tres: el libro es solo de agregado y la configuración la cambia
-- el administrador.
REVOKE ALL ON tenant_ai_billing, ai_credit_ledger, ai_billing_alerts FROM ventas_app, ventas_auth, PUBLIC;
--> statement-breakpoint
GRANT SELECT ON tenant_ai_billing TO ventas_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON ai_credit_ledger, ai_billing_alerts TO ventas_app;
--> statement-breakpoint
CREATE TRIGGER tenant_ai_billing_set_updated_at BEFORE UPDATE ON tenant_ai_billing
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

-- 2. RLS por empresa -----------------------------------------------------------------------------------
ALTER TABLE tenant_ai_billing ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenant_ai_billing FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_credit_ledger ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_credit_ledger FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_billing_alerts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_billing_alerts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tenant_ai_billing FOR SELECT TO ventas_app
  USING (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ai_credit_ledger TO ventas_app
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ai_billing_alerts TO ventas_app
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
--> statement-breakpoint

-- 3. Qué puede insertar la app en el libro ---------------------------------------------------------------
-- Los grants no restringen por valor de columna, así que va como política RESTRICTIVE (se suma con AND a
-- tenant_isolation): solo reserve, settle y release, y settle/release solo de una reserva que exista en la
-- misma empresa y el mismo período. Alcanza porque, además, el CHECK ai_credit_ledger_shape_check obliga a
-- que esas tres filas tengan créditos <= 0 (release = 0): con lo único que la app puede insertar, el saldo
-- solo baja o se libera una reserva propia, nunca sube por encima de grant + adjust.
CREATE POLICY app_kinds_only ON ai_credit_ledger AS RESTRICTIVE FOR INSERT TO ventas_app
  WITH CHECK (
    kind = 'reserve'
    OR (kind IN ('settle', 'release') AND EXISTS (
      SELECT 1 FROM ai_credit_ledger r
      WHERE r.kind = 'reserve'
        AND r.reservation_id = ai_credit_ledger.reservation_id
        AND r.tenant_id = ai_credit_ledger.tenant_id
        AND r.period = ai_credit_ledger.period
    ))
  );
--> statement-breakpoint

-- 4. Asignación mensual ---------------------------------------------------------------------------------
-- La llaman el trabajo horario ai-billing-hourly y el AiBudgetGuard (por si el trabajo todavía no pasó),
-- siempre con la empresa activa. SECURITY DEFINER (mismo criterio que purge_expired_catalog_import_files en
-- 0027): inserta el grant del mes actual en la zona horaria de la empresa, por monthly_credits de su
-- configuración. Idempotente por ai_credit_ledger_grant_unique. Para otra empresa que la del contexto, o
-- en modo byok, no hace nada. Devuelve si insertó.
CREATE FUNCTION ai_billing_grant_current(p_tenant uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
  DECLARE
    inserted integer;
  BEGIN
    IF p_tenant IS NULL OR p_tenant IS DISTINCT FROM public.app_tenant_id() THEN
      RETURN false;
    END IF;
    INSERT INTO public.ai_credit_ledger (tenant_id, period, kind, credits, created_by)
      SELECT b.tenant_id, date_trunc('month', now() AT TIME ZONE t.timezone)::date, 'grant',
             b.monthly_credits, 'system:monthly'
      FROM public.tenant_ai_billing b
      JOIN public.tenants t ON t.id = b.tenant_id
      WHERE b.tenant_id = p_tenant AND b.billing_mode = 'platform' AND t.status = 'active'
    ON CONFLICT (tenant_id, period) WHERE kind = 'grant' DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    RETURN inserted > 0;
  END
  $$;
--> statement-breakpoint

-- 5. Tope diario de la plataforma -----------------------------------------------------------------------
-- Costo real (settle) de TODAS las empresas en el día UTC, para AI_PLATFORM_DAILY_USD_CAP. Solo devuelve
-- el total: ningún dato por empresa. Solo el libro de créditos: las empresas byok no escriben en él.
CREATE FUNCTION ai_platform_spend_today() RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT coalesce(sum(l.usd_cost), 0)
    FROM public.ai_credit_ledger l
    WHERE l.kind = 'settle'
      AND l.created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION ai_billing_grant_current(uuid), ai_platform_spend_today() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION ai_billing_grant_current(uuid), ai_platform_spend_today() TO ventas_app;
--> statement-breakpoint

-- 6. Cola ----------------------------------------------------------------------------------------------
-- Un trabajo por hora para todo el sistema (singletonSeconds = 3600): grant del mes de cada empresa y
-- liberación de reservas huérfanas.
SELECT pgboss.create_queue('ai-billing-hourly', '{
  "policy": "standard",
  "retryLimit": 2,
  "retryDelay": 300,
  "expireInSeconds": 600,
  "retentionSeconds": 7200,
  "deleteAfterSeconds": 7200
}'::jsonb);
