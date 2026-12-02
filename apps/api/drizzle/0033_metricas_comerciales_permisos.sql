-- Tarea 029 (revisión): 0022 dejó a ventas_app con UPDATE solo por columna en conversation_metrics, y el
-- ON CONFLICT DO UPDATE de refreshConversationMetrics ahora también escribe inbox y handoff_reason (0032). Sin
-- este grant, todo refresco fallaba con permission denied.
GRANT UPDATE (inbox, handoff_reason) ON conversation_metrics TO ventas_app;
