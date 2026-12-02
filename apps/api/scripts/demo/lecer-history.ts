// Historial de la demo de Lecer (tarea 031): ocho semanas de conversaciones cerradas, armadas con plantillas
// y una semilla fija (salen igual en cada corrida). Alimentan Rendimiento (tiempos de respuesta de cada
// vendedor, revisiones de calidad) y Métricas (embudo, resultados, productos más consultados).
// Diego (Lecer Centro) responde rápido y ofrece los complementarios; Carolina (Lecer Norte) arrancó más lenta
// y mejora semana a semana, y a veces no ofrece pegamento ni pastina (lo marcan las revisiones).
import type { PlannedConversation, PlannedMessage } from './types.js';

const WEEKS = 8;
const PER_WEEK = 15;
const HANDOFF =
  'Gracias por escribirnos. Ya le paso tu consulta a un vendedor, que sigue la conversación por acá.';

const FIRST = [
  'Agustina',
  'Bruno',
  'Carla',
  'Damián',
  'Elena',
  'Facundo',
  'Graciela',
  'Héctor',
  'Inés',
  'Javier',
  'Karina',
  'Leandro',
  'Melina',
  'Norberto',
  'Olga',
  'Patricio',
  'Rocío',
  'Santiago',
  'Teresa',
  'Ulises',
  'Vanesa',
  'Walter',
  'Yanina',
  'Adrián',
  'Belén',
  'Cristian',
  'Débora',
  'Emiliano',
  'Fernanda',
  'Gonzalo',
  'Julieta',
  'Lautaro',
  'Marcela',
  'Matías',
  'Noelia',
  'Omar',
  'Priscila',
  'Ramiro',
  'Soledad',
  'Diego',
  'Luciana',
  'Esteban',
  'Mónica',
  'Franco',
  'Celeste',
  'Gastón',
  'Lorena',
  'Maximiliano',
  'Sabrina',
  'Claudio',
];
const LAST = [
  'Álvarez',
  'Bustos',
  'Coronel',
  'Díaz',
  'Escobar',
  'Figueroa',
  'Godoy',
  'Ledesma',
  'Luna',
  'Maidana',
  'Ojeda',
  'Peralta',
  'Quiroga',
  'Ríos',
  'Suárez',
  'Toledo',
  'Villalba',
  'Zapata',
  'Arias',
  'Bravo',
  'Correa',
  'Domínguez',
  'Ferreyra',
  'Gutiérrez',
  'Juárez',
  'Lucero',
  'Moreno',
  'Núñez',
  'Ponce',
  'Sosa',
  'Vera',
  'Acuña',
  'Cáceres',
  'Funes',
  'Garay',
  'Herrera',
  'Insaurralde',
  'Martínez',
  'Paredes',
  'Rivas',
];

interface Item {
  product: string;
  short: string;
  places: string[];
  glue: string;
  grout: string;
}
const ITEMS: Item[] = [
  {
    product: 'Porcelanato Bare Gris 1era 60x60 Rectificado',
    short: 'Bare Gris 60x60',
    places: ['living', 'comedor', 'cocina'],
    glue: 'Klaukol Porcellanato Fluido 30kg',
    grout: 'Pastina Gris Claro Performance 1kg',
  },
  {
    product: 'Porcelanato Suburban Light Grey Nat 1era 60x120 Rectificado',
    short: 'Suburban Light Grey 60x120',
    places: ['living', 'local', 'oficina'],
    glue: 'Klaukol Porcellanato Fluido 30kg',
    grout: 'Pastina Gris Claro Performance 1kg',
  },
  {
    product: 'Porcelanato City Marfil Fit 1era 58x58 Rectificado',
    short: 'City Marfil 58x58',
    places: ['dormitorio', 'cocina', 'pasillo'],
    glue: 'Klaukol Porcellanato Fluido 30kg',
    grout: 'Pastina Marfil Performance 1kg',
  },
  {
    product: 'Porcelanato Pietra Natura Sabbia 1era 80x80 Rectificado',
    short: 'Pietra Natura Sabbia 80x80',
    places: ['living', 'comedor'],
    glue: 'Klaukol Porcellanato Fluido 30kg',
    grout: 'Pastina Marfil Performance 1kg',
  },
  {
    product: 'Porcelanato Clinker Gris 1era 80x80 Rectificado',
    short: 'Clinker Gris 80x80',
    places: ['local', 'oficina', 'living'],
    glue: 'Klaukol Porcellanato Fluido 30kg',
    grout: 'Pastina Gris Plomo Performance 1kg',
  },
  {
    product: 'Porcelanato Rocca Black Grip 1era 80x80 Rectificado',
    short: 'Rocca Black Grip 80x80',
    places: ['patio', 'quincho', 'galería'],
    glue: 'Klaukol Flex 30kg',
    grout: 'Pastina Negro Performance 1kg',
  },
  {
    product: 'Porcelanato Natura Out Ivory 1era 60x120 Rectificado',
    short: 'Natura Out Ivory 60x120',
    places: ['galería', 'patio'],
    glue: 'Klaukol Flex 30kg',
    grout: 'Pastina Boreal Clásica 5kg',
  },
  {
    product: 'Cerámica Snow 1era 30x62 Rectificado',
    short: 'Snow 30x62',
    places: ['baño', 'pared de la cocina'],
    glue: 'Klaukol Blanco Pro 30kg',
    grout: 'Pastina Talco Clásica 1kg',
  },
  {
    product: 'Cerámica Brick Sand 1era 34x58',
    short: 'Brick Sand 34x58',
    places: ['pared de la cocina', 'quincho'],
    glue: 'Klaukol Blanco Pro 30kg',
    grout: 'Pastina Bruma Clásica 5kg',
  },
];

/** Cómo nombra un vendedor cada producto (tipo, marca, color, medida), sin el nombre completo del catálogo. */
const SAY: Record<string, string> = {
  'Porcelanato Bare Gris 1era 60x60 Rectificado': 'el Bare gris de San Lorenzo, en 60x60',
  'Porcelanato Suburban Light Grey Nat 1era 60x120 Rectificado': 'el Suburban gris claro de Vite, en 60x120',
  'Porcelanato City Marfil Fit 1era 58x58 Rectificado': 'el City marfil de San Lorenzo, en 58x58',
  'Porcelanato Pietra Natura Sabbia 1era 80x80 Rectificado': 'el Pietra Natura color arena, en 80x80',
  'Porcelanato Clinker Gris 1era 80x80 Rectificado': 'el Clinker gris en 80x80',
  'Porcelanato Rocca Black Grip 1era 80x80 Rectificado': 'el Rocca negro antideslizante de Vite, en 80x80',
  'Porcelanato Natura Out Ivory 1era 60x120 Rectificado': 'el Natura Out marfil de Vite, en 60x120',
  'Cerámica Snow 1era 30x62 Rectificado': 'la cerámica Snow blanca de 30x62',
  'Cerámica Brick Sand 1era 34x58': 'la cerámica Brick color arena, en 34x58',
  'Klaukol Porcellanato Fluido 30kg': 'Klaukol para porcelanato',
  'Klaukol Flex 30kg': 'el Klaukol Flex de 30 kilos',
  'Klaukol Blanco Pro 30kg': 'el Klaukol blanco de 30 kilos',
  'Pastina Gris Claro Performance 1kg': 'pastina Klaukol gris claro',
  'Pastina Marfil Performance 1kg': 'pastina Klaukol marfil',
  'Pastina Gris Plomo Performance 1kg': 'pastina Klaukol gris plomo',
  'Pastina Negro Performance 1kg': 'pastina Klaukol negra',
  'Pastina Boreal Clásica 5kg': 'pastina Klaukol color boreal',
  'Pastina Talco Clásica 1kg': 'pastina Klaukol color talco',
  'Pastina Bruma Clásica 5kg': 'pastina Klaukol color bruma',
};
const cite = (name: string) => `{cita:${name}|${SAY[name] ?? name}}`;

const FAQ: [question: string, answer: string][] = [
  [
    'Hola, a qué hora cierran hoy?',
    '¡Hola! Hoy estamos hasta las 18, en Casa Central y en la Sucursal Norte.',
  ],
  [
    'Buenas, dónde están ubicados?',
    '¡Hola! Casa Central está en Av. Juan B. Justo 2850 y la Sucursal Norte en Av. Constitución 5400.',
  ],
  [
    'Hacen colocación?',
    '¡Hola! No hacemos colocación, pero te podemos pasar contactos de colocadores de la zona.',
  ],
  [
    'Tienen cuotas sin interés?',
    '¡Hola! Sí, con bancos seleccionados según la promoción del mes. Un vendedor te dice cuáles están vigentes.',
  ],
  [
    'Si me sobra una caja la puedo cambiar?',
    '¡Hola! Sí, dentro de los 30 días con el ticket y la caja cerrada y en buen estado.',
  ],
  [
    'Llegan con el envío a Sierra de los Padres?',
    '¡Hola! Sí, llegamos con camión propio. El día y el costo los coordina un vendedor.',
  ],
];

const SELLERS = {
  centro: { name: 'Diego', proactive: 0.9 },
  norte: { name: 'Carolina', proactive: 0.45 },
} as const;

/** Nivel según el puntaje, con los umbrales de la configuración de la demo (caliente 70, tibio 40). */
const tierFor = (score: number): PlannedConversation['tier'] =>
  score >= 70 ? 'hot' : score >= 40 ? 'warm' : 'cold';

export function buildHistory(now: number, random: () => number): PlannedConversation[] {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const usedNames = new Set<string>();
  const name = () => {
    for (;;) {
      const candidate = `${pick(FIRST)} ${pick(LAST)}`;
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
  };
  /** Minutos que tarda el vendedor: Carolina mejora semana a semana (week 1 = la más reciente). */
  const sellerDelay = (channel: 'centro' | 'norte', week: number) =>
    channel === 'centro' ? between(4, 22) : between(12, 25) + week * between(4, 9);

  const scored = (score: number) => ({ score, tier: tierFor(score) });
  /** Un cierre nunca queda en el futuro. */
  const notAfterNow = (date: Date) => new Date(Math.min(date.getTime(), now));

  const plans: PlannedConversation[] = [];
  for (let week = 1; week <= WEEKS; week++) {
    for (let index = 0; index < PER_WEEK; index++) {
      // Lunes a viernes, entre las 9 y las 14 (hora de Argentina = UTC-3): la respuesta del vendedor más lenta
      // (unas 2 h y media) sigue cayendo dentro del horario de atención (hasta las 18).
      const daysAgo = week * 7 - between(0, 5) - 1;
      const start = new Date(now - daysAgo * 86_400_000);
      start.setUTCHours(12 + between(0, 5), between(0, 59), 0, 0);
      const weekday = start.getUTCDay();
      if (weekday === 6) start.setUTCDate(start.getUTCDate() - 1);
      if (weekday === 0) start.setUTCDate(start.getUTCDate() - 2);
      const t0 = start.getTime();
      const at = (minutes: number) => new Date(t0 + minutes * 60_000);
      const channel = random() < 0.55 ? 'centro' : 'norte';
      const seller = SELLERS[channel];
      const person = name();
      const firstName = person.split(' ')[0]!;
      const item = pick(ITEMS);
      const place = pick(item.places);
      const m2 = between(8, 70);
      const roll = random();
      const kind =
        roll < 0.3
          ? 'sold'
          : roll < 0.48
            ? 'not_sold'
            : roll < 0.6
              ? 'no_response'
              : roll < 0.82
                ? 'info'
                : 'ghost';

      if (kind === 'info') {
        const [question, answer] = pick(FAQ);
        plans.push({
          name: person,
          channel,
          ...scored(between(8, 30)),
          extracted: {},
          handoff: null,
          pausedUntil: null,
          closed: { outcome: 'not_a_lead', at: notAfterNow(at(between(60, 600))), bySeller: true },
          read: true,
          messages: [
            { who: 'c', at: at(0), text: question },
            { who: 'ia', at: at(1), text: answer },
            { who: 'c', at: at(between(3, 20)), text: pick(['Gracias!', 'Genial, gracias', 'Perfecto 👍']) },
          ],
        });
        continue;
      }

      const opening: PlannedMessage[] = [
        {
          who: 'c',
          at: at(0),
          text: `Hola! Busco ${item.short} para ${place === 'baño' ? 'el baño' : `el ${place}`}, son unos ${m2} m2`,
        },
        {
          who: 'ia',
          at: at(1),
          text: `¡Hola ${firstName}! Buenísimo, ${cite(item.product)} queda muy bien para eso. Para colocarlo te recomiendo ${cite(item.glue)}, ${cite(item.grout)} y sistema de nivelación con clips y cuñas. ¿Lo retirás o necesitás envío?`,
        },
      ];
      const delivery = random() < 0.5 ? 'retiro' : 'envio';
      const extracted = { producto_ambiente: place, m2, entrega: delivery };

      if (kind === 'ghost') {
        // Calificó con la IA y dejó de responder: se cerró sola por inactividad.
        const closedAt = t0 + 14 * 86_400_000;
        plans.push({
          name: person,
          channel,
          ...scored(between(40, 62)),
          extracted: { producto_ambiente: place, m2 },
          handoff: null,
          pausedUntil: null,
          closed:
            closedAt < now
              ? { outcome: 'auto_inactive', at: new Date(closedAt), bySeller: false }
              : { outcome: 'no_response', at: at(between(1440, 2880)), bySeller: true },
          read: true,
          messages: opening,
        });
        continue;
      }

      const askAt = between(6, 40);
      const messages: PlannedMessage[] = [
        ...opening,
        {
          who: 'c',
          at: at(askAt),
          text:
            delivery === 'retiro'
              ? pick([
                  'Lo retiro. Me lo pueden separar?',
                  'Lo paso a buscar, cómo lo pago?',
                  'Quiero comprarlo, puedo hablar con alguien?',
                ])
              : pick([
                  'Envío por favor. Me pasás el total con el envío?',
                  'Necesito envío, me llama alguien?',
                  'Si llevo todo me hacen precio?',
                ]),
        },
        { who: 'ia', at: at(askAt + 1), text: HANDOFF },
      ];
      const reason = /precio/.test(messages[2]!.text ?? '')
        ? 'price_negotiation'
        : /alguien|llama/.test(messages[2]!.text ?? '')
          ? 'asks_human'
          : 'payment_or_reservation';
      const summary = `${place[0]!.toUpperCase()}${place.slice(1)}, ${m2} m² de ${item.short}, ${delivery === 'retiro' ? 'retira en el local' : 'con envío'}.`;

      if (kind === 'no_response') {
        plans.push({
          name: person,
          channel,
          ...scored(between(62, 84)),
          extracted,
          handoff: { reason, summary },
          pausedUntil: null,
          closed: {
            outcome: 'no_response',
            at: notAfterNow(at(askAt + between(2880, 4320))),
            bySeller: true,
          },
          read: true,
          messages,
        });
        continue;
      }

      const replyAt = askAt + 1 + sellerDelay(channel, week);
      const offersExtras = random() < seller.proactive;
      const sellerText = offersExtras
        ? `Hola ${firstName}, soy ${seller.name} de Lecer. Te armo el presupuesto del ${item.short} con el pegamento, la pastina y la nivelación incluidos.`
        : `Hola ${firstName}, soy ${seller.name} de Lecer. Te paso el presupuesto del ${item.short}.`;
      messages.push({ who: 'v', at: at(replyAt), text: sellerText });
      const sold = kind === 'sold';
      const answerAt = replyAt + between(10, 180);
      messages.push({
        who: 'c',
        at: at(answerAt),
        text: sold
          ? pick([
              'Perfecto, lo cierro así. Gracias!',
              'Dale, avanzamos. Muchas gracias',
              'Genial, gracias por la atención',
            ])
          : pick([
              'Gracias, lo voy a pensar',
              'Gracias, al final lo compré en otro lado',
              'Me queda un poco caro, gracias igual',
            ]),
      });
      if (sold) {
        messages.push({
          who: 'v',
          at: at(answerAt + between(3, 30)),
          text: '¡Gracias por elegirnos! Cualquier cosa escribinos por acá.',
        });
      }
      const closedAt = notAfterNow(at(answerAt + between(60, 300)));
      plans.push({
        name: person,
        channel,
        ...scored(sold ? between(74, 95) : between(55, 78)),
        extracted,
        handoff: { reason, summary },
        pausedUntil: null,
        closed: { outcome: sold ? 'sold' : 'not_sold', at: closedAt, bySeller: true },
        read: true,
        messages,
        // Revisión de calidad de ejemplo en las últimas cinco semanas. Las citas son textuales.
        review:
          week <= 5
            ? (ids) => {
                const evidence = (message: number, quote: string) => ({
                  message,
                  quote,
                  messageId: ids[message]!,
                });
                const sellerIndex = 4;
                const greeting = evidence(sellerIndex, `soy ${seller.name} de Lecer`);
                const budget = evidence(
                  sellerIndex,
                  offersExtras ? 'con el pegamento, la pastina y la nivelación' : 'Te paso el presupuesto',
                );
                const customer = evidence(5, messages[5]!.text!.split(/[,.!]/)[0]!);
                return {
                  customerOutcome: sold ? 'satisfied' : 'neutral',
                  resolved: sold ? 'yes' : 'no',
                  output: {
                    customer_outcome: { value: sold ? 'satisfied' : 'neutral', evidence: customer },
                    resolved: sold ? 'yes' : 'no',
                    criteria: {
                      tone: { score: between(4, 5), evidence: greeting },
                      clarity: { score: between(3, 5), evidence: budget },
                      answers_question: { score: sold ? 5 : between(3, 4), evidence: budget },
                      proactivity: { score: offersExtras ? between(4, 5) : 2, evidence: budget },
                      follow_up: sold
                        ? { score: 4, evidence: evidence(6, 'Cualquier cosa escribinos por acá') }
                        : { score: null, evidence: null },
                    },
                    issues: offersExtras
                      ? []
                      : [
                          {
                            type: 'oportunidad_perdida',
                            description: 'No ofreció pegamento, pastina ni nivelación con el porcelanato.',
                            evidence: budget,
                          },
                        ],
                    highlights: [
                      {
                        description: 'Se presenta y responde con un presupuesto concreto.',
                        evidence: greeting,
                      },
                    ],
                    coaching_tip: offersExtras
                      ? 'Buen trabajo: sumar un seguimiento al día siguiente si el cliente no confirma.'
                      : 'Sumar los complementarios (pegamento, pastina y nivelación) al pasar el presupuesto.',
                    summary: sold
                      ? 'Atención correcta y rápida: el cliente cerró la compra.'
                      : 'Respondió con el presupuesto, pero el cliente no avanzó.',
                  },
                };
              }
            : undefined,
      });
    }
  }
  return plans;
}
