ALTER TABLE "conversation_metrics" ADD COLUMN "inbox" text DEFAULT 'sales' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation_metrics" ADD COLUMN "handoff_reason" text;--> statement-breakpoint
ALTER TABLE "conversation_metrics" ADD CONSTRAINT "conversation_metrics_inbox_check" CHECK ("conversation_metrics"."inbox" IN ('sales', 'other'));--> statement-breakpoint
ALTER TABLE "conversation_metrics" ADD CONSTRAINT "conversation_metrics_handoff_reason_check" CHECK ("conversation_metrics"."handoff_reason" ~ '^[a-z0-9_:]{1,80}$');--> statement-breakpoint
-- Tarea 029 (Métricas comerciales). Las filas que ya existen toman la bandeja y el motivo de su conversación
-- (refreshConversationMetrics los mantiene de acá en adelante). El motivo, solo si la métrica tiene derivación.
UPDATE conversation_metrics m
  SET inbox = c.inbox,
      handoff_reason = CASE WHEN m.handed_off_at IS NOT NULL THEN c.handoff_reason END
  FROM conversations c
  WHERE c.id = m.conversation_id;
--> statement-breakpoint
-- Productos más consultados: el viewer no lee ai_runs (0015), así que van por una función que devuelve solo
-- SKU y cantidad de conversaciones (ninguna fila, texto ni dato del cliente). SECURITY DEFINER, mismo criterio
-- que app_reads_performance_totals (0023): solo la empresa activa y solo owner, admin o viewer (los roles con
-- metrics.read). Cuenta las corridas de la IA del período (citado en una respuesta o abierto con ver_producto),
-- de conversaciones de la bandeja de ventas.
CREATE FUNCTION metrics_top_products(p_from timestamptz, p_to timestamptz, p_channel uuid, p_limit integer)
  RETURNS TABLE (sku text, conversations integer)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT s.sku, count(DISTINCT r.conversation_id)::integer AS conversations
    FROM public.ai_runs r
    JOIN public.conversations c ON c.id = r.conversation_id AND c.tenant_id = r.tenant_id
    CROSS JOIN LATERAL (
      SELECT x->>'sku' AS sku
      FROM jsonb_array_elements(coalesce(r.catalog_citations->'cited', '[]'::jsonb)) x
      UNION
      SELECT x->>'sku'
      FROM jsonb_array_elements(coalesce(r.catalog_citations->'consulted', '[]'::jsonb)) x
      WHERE x->>'tool' = 'ver_producto'
    ) s
    WHERE public.app_tenant_id() IS NOT NULL
      AND r.tenant_id = public.app_tenant_id()
      AND public.app_reads_performance_totals()
      AND r.catalog_citations IS NOT NULL
      AND r.created_at >= p_from AND r.created_at < p_to
      AND c.inbox = 'sales'
      AND (p_channel IS NULL OR c.channel_id = p_channel)
      AND s.sku IS NOT NULL
    GROUP BY s.sku
    ORDER BY 2 DESC, 1
    LIMIT least(greatest(coalesce(p_limit, 10), 1), 50)
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION metrics_top_products(timestamptz, timestamptz, uuid, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION metrics_top_products(timestamptz, timestamptz, uuid, integer) TO ventas_app;
--> statement-breakpoint
-- Para el rango de fechas de la función (ai_runs solo tenía el índice por conversación).
CREATE INDEX ai_runs_tenant_catalog_created_idx ON ai_runs (tenant_id, created_at)
  WHERE catalog_citations IS NOT NULL;
