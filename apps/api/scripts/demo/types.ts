// Tipos compartidos de la demo de Lecer (tarea 031).

export interface PlannedMessage {
  who: 'c' | 'ia' | 'v';
  at: Date;
  /** Texto con {link:Nombre} / {cita:Nombre} para productos del catálogo; null si es audio o foto. */
  text: string | null;
  media?: 'audio' | 'image';
}

export interface DemoReview {
  customerOutcome: string;
  resolved: string;
  output: Record<string, unknown>;
}

export interface PlannedConversation {
  name: string;
  channel: 'centro' | 'norte';
  score: number;
  tier: 'hot' | 'warm' | 'cold';
  extracted: Record<string, string | number>;
  handoff: { reason: string; summary: string } | null;
  pausedUntil: Date | null;
  closed: { outcome: string; at: Date; bySeller: boolean } | null;
  read: boolean;
  messages: PlannedMessage[];
  /** Revisión de calidad de ejemplo (solo historial); recibe los ids de los mensajes insertados. */
  review?: (ids: string[]) => DemoReview | null;
}
