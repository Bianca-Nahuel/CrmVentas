CREATE INDEX "ai_credit_ledger_reservation_idx" ON "ai_credit_ledger" USING btree ("reservation_id");--> statement-breakpoint
-- El tope global falla cerrado (revisión de la 008): estas funciones SECURITY DEFINER leen el libro, que
-- tiene FORCE ROW LEVEL SECURITY y políticas solo para ventas_app. Si en otro entorno su dueño no fuera
-- superusuario ni tuviera BYPASSRLS, sumarían 0 y el tope no cortaría nunca, en silencio. Así devuelve NULL
-- y el AiBudgetGuard lo trata como tope alcanzado.
CREATE OR REPLACE FUNCTION ai_platform_spend_today() RETURNS numeric
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT CASE WHEN (SELECT r.rolsuper OR r.rolbypassrls FROM pg_catalog.pg_roles r WHERE r.rolname = current_user)
      THEN (
        SELECT coalesce(sum(l.usd_cost), 0)
        FROM public.ai_credit_ledger l
        WHERE l.kind = 'settle'
          AND l.created_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
      )
    END
  $$;
