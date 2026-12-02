// Conversaciones activas de la demo de Lecer (tarea 031), escritas a mano. Clientes, teléfonos y chats son
// INVENTADOS. Los productos son del catálogo real: {cita:Nombre exacto|cómo lo dice} muestra el texto natural
// (tipo de producto, marca, color, medida; sin links) y cuenta el producto para el top de Métricas.
// Tiempos en minutos de horario de atención hacia atrás desde que corre el script (ver businessClock en
// demo-lecer.ts): así los tiempos de respuesta se ven reales aunque el script corra de noche.

export type Who = 'c' | 'ia' | 'v';
export type Line =
  [who: Who, minutesAgo: number, text: string] | [who: 'c', minutesAgo: number, media: 'audio' | 'image'];

export interface DemoChat {
  name: string;
  channel: 'centro' | 'norte';
  score: number;
  tier: 'hot' | 'warm' | 'cold';
  extracted?: Record<string, string | number>;
  handoff?: { reason: string; summary: string };
  /** Horas que la IA queda pausada desde ahora (respondió una persona). */
  pausedHours?: number;
  closed?: 'sold' | 'not_sold' | 'no_response' | 'not_a_lead';
  /** El dueño y el vendedor del número ya la vieron. */
  read?: boolean;
  /** Escribió fuera de horario: el chat se ubica la noche anterior (los minutos cuentan desde ahí). */
  afterHours?: boolean;
  lines: Line[];
}

const H = 60;
const D = 24 * H;
const HANDOFF =
  'Gracias por escribirnos. Ya le paso tu consulta a un vendedor, que sigue la conversación por acá.';
const AFTER_HOURS =
  'Gracias por escribirnos. Ahora estamos cerrados; un vendedor sigue la conversación por acá cuando abramos.';
const NO_MEDIA = 'Todavía no puedo escuchar audios ni ver fotos. ¿Me lo podés escribir?';

export const DEMO_CHATS: DemoChat[] = [
  // ── Lecer Centro (Diego) ─────────────────────────────────────────────────────────────────────────
  {
    name: 'Valeria Domínguez',
    channel: 'centro',
    score: 86,
    tier: 'hot',
    extracted: {
      producto_ambiente: 'living comedor',
      m2: 38,
      fecha_compra: 'este mes',
      entrega: 'envio',
      zona_entrega: 'Los Troncos',
    },
    handoff: {
      reason: 'payment_or_reservation',
      summary:
        'Quiere porcelanato gris 60x60 para living comedor, 38 m², con envío a Los Troncos este mes. Le interesó el Bare Gris y pidió reservarlo. Se le recomendó Klaukol Porcellanato, pastina y nivelación.',
    },
    lines: [
      ['c', 95, 'Hola buenas tardes! Estoy buscando porcelanato gris 60x60 para el living comedor'],
      [
        'ia',
        94,
        '¡Hola! Uno de los más elegidos es {cita:Porcelanato Bare Gris 1era 60x60 Rectificado|el Bare gris de San Lorenzo, en 60x60}, que queda muy prolijo.\n¿Cuántos m² necesitás, más o menos?',
      ],
      ['c', 80, 'Son 38 m2 más o menos. Me encanta ese! Lo necesito para este mes'],
      [
        'ia',
        79,
        'Buenísimo. Para 38 m² sumale un 10 % por los cortes. Para colocarlo te recomiendo {cita:Klaukol Porcellanato Fluido 30kg|el Klaukol para porcelanato, que viene en bolsa de 30 kilos}, {cita:Pastina Gris Claro Performance 1kg|pastina Klaukol gris claro} y sistema de nivelación con clips y cuñas para que el 60x60 quede bien parejo. ¿Lo retirás o necesitás envío?',
      ],
      ['c', 30, 'Envío a Los Troncos. Me lo pueden reservar así lo pago mañana?'],
      ['ia', 29, HANDOFF],
    ],
  },
  {
    name: 'Martín Acosta',
    channel: 'centro',
    score: 58,
    tier: 'warm',
    extracted: { producto_ambiente: 'baño', m2: 18 },
    read: true,
    lines: [
      ['c', 3 * H + 10, 'Hola, estoy por reformar el baño. Qué tienen en revestimiento?'],
      [
        'ia',
        3 * H + 9,
        '¡Hola Martín! Trabajamos cerámicos y porcelanatos para pared y piso. ¿Cuántos m² son entre piso y paredes, más o menos?',
      ],
      ['c', 2 * H, 'Unos 18 entre piso y paredes'],
      [
        'ia',
        2 * H - 1,
        'Para un baño de ese tamaño te recomiendo {cita:Cerámica Snow 1era 30x62 Rectificado|la cerámica Snow blanca de 30x62}. Si te gusta, para pared va bien {cita:Klaukol Blanco Pro 30kg|el Klaukol blanco de 30 kilos} y para terminar las esquinas {cita:Guardacanto Quadra Color Arena Stone 10x2500 3428txa Aluminio|un guardacanto de aluminio color arena}. ¿Para cuándo lo necesitás?',
      ],
    ],
  },
  {
    name: 'Lucía Fernández',
    channel: 'centro',
    score: 78,
    tier: 'hot',
    extracted: {
      producto_ambiente: 'cocina',
      m2: 14,
      fecha_compra: 'la semana que viene',
      entrega: 'retiro',
    },
    handoff: {
      reason: 'asks_human',
      summary:
        'Cocina de 14 m², retira la semana que viene. Duda entre dos porcelanatos claros y pidió hablar con un vendedor.',
    },
    pausedHours: 20,
    read: true,
    lines: [
      ['c', 5 * H, 'Hola! Necesito piso para la cocina, 14 m2. Algo claro que no se note la mugre jaja'],
      [
        'ia',
        5 * H - 1,
        '¡Hola Lucía! Jaja, entiendo. Te paso dos opciones claras: {cita:Porcelanato City Marfil Fit 1era 58x58 Rectificado|el City marfil de San Lorenzo, en 58x58}, o {cita:Porcelanato Pietra Natura Sabbia 1era 80x80 Rectificado|el Pietra Natura color arena, en 80x80}. ¿Para cuándo lo necesitás?',
      ],
      [
        'c',
        4 * H + 40,
        'La semana que viene, lo retiro yo. Me gustan los dos, puedo hablar con alguien que me asesore?',
      ],
      ['ia', 4 * H + 39, HANDOFF],
      [
        'v',
        4 * H + 20,
        'Hola Lucía, soy Diego de Lecer. Para cocina te recomiendo el City Marfil: el 58x58 es más fácil de colocar y disimula mejor. ¿Querés pasar a verlos colocados en Casa Central?',
      ],
      ['c', 4 * H, 'Dale, paso el jueves a la tarde. Gracias Diego!'],
      ['v', 3 * H + 55, 'Te espero. Preguntá por mí cuando llegues 👍'],
    ],
  },
  {
    name: 'Jorge Benítez',
    channel: 'centro',
    score: 92,
    tier: 'hot',
    extracted: {
      producto_ambiente: 'edificio de 6 departamentos',
      m2: 180,
      fecha_compra: 'febrero',
      nombre: 'Jorge Benítez',
      entrega: 'envio',
      zona_entrega: 'Güemes',
    },
    handoff: {
      reason: 'custom_obra_grande',
      summary:
        'Constructor. Obra de 6 departamentos en Güemes, unos 180 m² de porcelanato para pisos, para febrero, con envío. Pide propuesta por volumen.',
    },
    pausedHours: 30,
    read: true,
    lines: [
      [
        'c',
        2 * D + 3 * H,
        'Buen día. Soy constructor, estoy con una obra de 6 deptos en Güemes y necesito porcelanato para pisos, unos 180 m2',
      ],
      [
        'ia',
        2 * D + 3 * H - 1,
        '¡Buenísimo! Para que un vendedor te arme la propuesta de la obra, necesito un par de datos. ¿Para cuándo lo necesitás? ¿Y cómo es tu nombre?',
      ],
      ['c', 2 * D + 2 * H, 'Para febrero. Jorge Benítez'],
      ['ia', 2 * D + 2 * H - 1, HANDOFF],
      [
        'v',
        2 * D + H,
        'Hola Jorge, soy Diego. Para obra te conviene {cita:Porcelanato Clinker Gris 1era 80x80 Rectificado|el Clinker gris de 80x80}, que tenemos con buen volumen. Te preparo la propuesta con pegamento, pastina y nivelación incluidos.',
      ],
      ['c', 2 * D, 'Perfecto, mandame todo por acá así lo veo con el arquitecto'],
      ['v', D + 5 * H, 'Te mandé la propuesta por mail. Cualquier cosa me escribís por acá.'],
      ['c', 3 * H, 'Recibido. El arquitecto pregunta si se puede ir entregando en dos veces'],
    ],
  },
  {
    name: 'Paula Giménez',
    channel: 'centro',
    score: 18,
    tier: 'cold',
    read: true,
    lines: [
      ['c', 6 * H, 'Hola, a qué hora abren los sábados?'],
      [
        'ia',
        6 * H - 1,
        '¡Hola Paula! Los sábados abrimos de 8:30 a 13, en Casa Central (Av. Juan B. Justo 2850) y en la Sucursal Norte (Av. Constitución 5400).',
      ],
      ['c', 5 * H, 'Gracias!!'],
    ],
  },
  {
    name: 'Ricardo Molina',
    channel: 'centro',
    score: 47,
    tier: 'warm',
    extracted: { producto_ambiente: 'quincho' },
    lines: [
      ['c', 50, 'audio'],
      ['ia', 49, NO_MEDIA],
      ['c', 35, 'Perdón jaja. Quería saber si tienen algo para el piso del quincho, que aguante la parrilla'],
      [
        'ia',
        34,
        '¡Dale! Para quincho conviene un porcelanato resistente y antideslizante, como {cita:Porcelanato Rocca Black Grip 1era 80x80 Rectificado|el Rocca negro de Vite, en 80x80, que tiene terminación grip}. ¿Cuántos m² son, más o menos?',
      ],
    ],
  },
  {
    name: 'Florencia Ruiz',
    channel: 'centro',
    score: 80,
    tier: 'hot',
    extracted: {
      producto_ambiente: 'planta baja completa',
      m2: 60,
      entrega: 'envio',
      zona_entrega: 'Punta Mogotes',
    },
    handoff: {
      reason: 'price_negotiation',
      summary:
        'Planta baja de 60 m² con Suburban Light Grey 60x120, envío a Punta Mogotes. Pidió descuento por cantidad.',
    },
    closed: 'sold',
    read: true,
    lines: [
      ['c', D + 6 * H, 'Hola, me pasás info del Suburban Light Grey 60x120?'],
      [
        'ia',
        D + 6 * H - 1,
        '¡Hola Florencia! {cita:Porcelanato Suburban Light Grey Nat 1era 60x120 Rectificado|El Suburban gris claro de Vite} viene en 60x120 y queda muy lindo en ambientes grandes. Para ese formato te recomiendo {cita:Klaukol Porcellanato Fluido 30kg|Klaukol para porcelanato} y sistema de nivelación, que en formatos grandes es clave. ¿Cuántos m² necesitás?',
      ],
      ['c', D + 5 * H, 'Son 60 m2, toda la planta baja. Si llevo todo me hacen algún descuento?'],
      ['ia', D + 5 * H - 1, HANDOFF],
      [
        'v',
        D + 4 * H,
        'Hola Florencia, soy Diego. Por 60 m² te puedo hacer un precio especial pagando por transferencia. Te paso el presupuesto con envío a Punta Mogotes.',
      ],
      ['c', D + 3 * H, 'Genial, cerramos así. Gracias!'],
      ['v', D + 3 * H - 5, 'Excelente. El jueves te llega. ¡Gracias por elegirnos!'],
    ],
  },
  {
    name: 'Sebastián Castro',
    channel: 'centro',
    score: 66,
    tier: 'warm',
    extracted: { producto_ambiente: 'patio', m2: 25, entrega: 'envio' },
    lines: [
      ['c', 4 * H + 30, 'Hola! Busco algo para el patio que no resbale'],
      [
        'ia',
        4 * H + 29,
        '¡Hola! Para exterior te recomiendo {cita:Porcelanato Natura Out Ivory 1era 60x120 Rectificado|el Natura Out marfil de Vite, en 60x120}, que es para exterior y no resbala. ¿Cuántos m² son?',
      ],
      ['c', 4 * H, '25 m2. Me lo mandan?'],
      [
        'ia',
        4 * H - 1,
        'Sí, hacemos envíos con camión propio. Para exterior va {cita:Klaukol Flex 30kg|el Klaukol Flex de 30 kilos} y {cita:Pastina Boreal Clásica 5kg|pastina Klaukol color boreal, en bolsa de 5 kilos}. ¿En qué zona sería la entrega?',
      ],
    ],
  },
  {
    name: 'Camila Herrera',
    channel: 'centro',
    score: 71,
    tier: 'hot',
    extracted: { producto_ambiente: 'dormitorios', m2: 30 },
    handoff: {
      reason: 'availability',
      summary:
        'Busca un símil madera para dormitorios, unos 30 m². Mandó foto de uno que vio y pregunta si hay stock.',
    },
    lines: [
      ['c', 3 * H + 20, 'image'],
      ['ia', 3 * H + 19, NO_MEDIA],
      [
        'c',
        3 * H + 10,
        'Es un porcelanato símil madera clarito, para los dormitorios. Son 30 m2. Lo tienen en stock?',
      ],
      ['ia', 3 * H + 9, HANDOFF],
    ],
  },
  {
    name: 'Gabriel Ortiz',
    channel: 'centro',
    score: 40,
    tier: 'warm',
    handoff: {
      reason: 'complaint',
      summary: 'Compró la semana pasada y una caja llegó con piezas partidas. Pide el cambio.',
    },
    pausedHours: 18,
    read: true,
    lines: [
      ['c', 7 * H, 'Hola, compré porcelanato la semana pasada y una caja vino con 3 piezas partidas'],
      ['ia', 7 * H - 1, HANDOFF],
      [
        'v',
        6 * H + 30,
        'Hola Gabriel, perdón por el inconveniente. Traé la caja a Casa Central con el ticket y te la cambiamos en el momento.',
      ],
      ['c', 6 * H, 'Ok, voy mañana a la mañana'],
    ],
  },
  {
    name: 'Andrea Vega',
    channel: 'centro',
    score: 41,
    tier: 'warm',
    extracted: { producto_ambiente: 'galería', fecha_compra: 'marzo' },
    read: true,
    lines: [
      ['c', D + 2 * H, 'Hola, estamos pensando en hacer la galería para marzo. Qué me recomiendan?'],
      [
        'ia',
        D + 2 * H - 1,
        '¡Hola Andrea! Para galería va muy bien un porcelanato para exterior como {cita:Porcelanato Natura Out Ivory 1era 60x120 Rectificado|el Natura Out marfil de Vite, en 60x120}. Si querés verlo colocado, tenemos ambientes armados en el showroom de Casa Central. ¿Cuántos m² son?',
      ],
      ['c', D + H, 'Todavía no medimos, te escribo cuando tenga las medidas'],
      ['ia', D + H - 1, '¡Dale! Medí largo por ancho y sumale un 10 % por los cortes. Acá estamos.'],
    ],
  },
  {
    name: 'Nicolás Rojas',
    channel: 'centro',
    score: 55,
    tier: 'warm',
    extracted: { producto_ambiente: 'baño', m2: 9 },
    closed: 'not_sold',
    read: true,
    lines: [
      ['c', 3 * D + 4 * H, 'Hola, precio del Bare Gris 60x60?'],
      [
        'ia',
        3 * D + 4 * H - 1,
        '¡Hola! {cita:Porcelanato Bare Gris 1era 60x60 Rectificado|El Bare gris de San Lorenzo, en 60x60}, muy buena elección. ¿Para qué ambiente es y cuántos m²? Así te paso el total.',
      ],
      ['c', 3 * D + 3 * H, 'Baño, 9 m2. Me pueden hacer algo mejor de precio?'],
      ['ia', 3 * D + 3 * H - 1, HANDOFF],
      [
        'v',
        3 * D + 2 * H,
        'Hola Nicolás, soy Diego. Pagando por transferencia tenés un 10 % menos. ¿Te paso el presupuesto?',
      ],
      ['c', 2 * D, 'Gracias, al final lo conseguí en otro lado'],
    ],
  },
  {
    name: 'Mariana López',
    channel: 'centro',
    score: 74,
    tier: 'hot',
    extracted: { producto_ambiente: 'local comercial', m2: 45 },
    handoff: {
      reason: 'availability',
      summary:
        'Local comercial de 45 m², le interesa el Clinker Gris 80x80 y pregunta si hay stock para esta semana.',
    },
    lines: [
      ['c', 40, 'Hola! Tienen el clinker gris 80x80?'],
      [
        'ia',
        39,
        '¡Hola Mariana! {cita:Porcelanato Clinker Gris 1era 80x80 Rectificado|El Clinker gris en 80x80} va muy bien para mucho tránsito. ¿Para qué ambiente es y cuántos m²?',
      ],
      ['c', 26, 'Es para un local comercial, 45 m2. Hay stock para esta semana?'],
      ['ia', 25, HANDOFF],
    ],
  },

  // ── Lecer Norte (Carolina) ───────────────────────────────────────────────────────────────────────
  {
    name: 'Silvina Torres',
    channel: 'norte',
    score: 74,
    tier: 'hot',
    extracted: { producto_ambiente: 'pared de la cocina', m2: 12, entrega: 'retiro' },
    handoff: {
      reason: 'asks_human',
      summary:
        'Revestimiento para pared de cocina, 12 m², retira. Le gustó el Brick Sand y quiere hablar con alguien para ver el color en persona.',
    },
    pausedHours: 22,
    read: true,
    lines: [
      ['c', 8 * H, 'Hola! Quiero cambiar los azulejos de la cocina, algo tipo ladrillito'],
      [
        'ia',
        8 * H - 1,
        '¡Hola Silvina! Te recomiendo {cita:Cerámica Brick Sand 1era 34x58|la cerámica Brick color arena, en 34x58}, que tiene ese estilo de ladrillito. ¿Cuántos m² son, más o menos?',
      ],
      ['c', 7 * H + 30, 'Unos 12. Lo puedo ver con alguien? Quiero estar segura del color'],
      ['ia', 7 * H + 29, HANDOFF],
      [
        'v',
        6 * H,
        'Hola Silvina, soy Carolina de la Sucursal Norte. Tengo una caja abierta para que lo veas. ¿Te queda cómodo pasar mañana?',
      ],
      ['c', 5 * H + 40, 'Sí, a las 10 paso. Gracias Caro!'],
    ],
  },
  {
    name: 'Hernán Aguirre',
    channel: 'norte',
    score: 61,
    tier: 'warm',
    extracted: { producto_ambiente: 'baño completo', fecha_compra: 'fin de mes' },
    lines: [
      ['c', 2 * H + 15, 'Buenas! Estoy armando el baño de cero. Necesito vanitory y grifería'],
      [
        'ia',
        2 * H + 14,
        '¡Hola Hernán! Un vanitory muy pedido es {cita:Nouveau Tabaco Vanitory Bacha Loza 60 Cm 3ag (conjunto)|el Nouveau de Watervan color tabaco, de 60 cm con bacha de loza}, y para la ducha {cita:Margot Lever Bañera C/t|la grifería Margot de FV}. ¿Para cuándo lo necesitás?',
      ],
      ['c', 2 * H, 'Para fin de mes. Y el piso también lo tengo que comprar'],
      [
        'ia',
        2 * H - 1,
        '¡Genial! Para el piso del baño queda muy bien {cita:Porcelanato City Marfil Fit 1era 58x58 Rectificado|el City marfil de 58x58}, con {cita:Klaukol Porcellanato Fluido 30kg|Klaukol para porcelanato} y pastina al tono. ¿Cuántos m² tiene el baño?',
      ],
    ],
  },
  {
    name: 'Romina Sánchez',
    channel: 'norte',
    score: 81,
    tier: 'hot',
    extracted: { producto_ambiente: 'dormitorio', m2: 22, entrega: 'retiro', nombre: 'Romina' },
    handoff: {
      reason: 'payment_or_reservation',
      summary: 'Dormitorio de 22 m² con City Marfil 58x58, retira en Sucursal Norte. Quiere pagar y retirar.',
    },
    closed: 'sold',
    read: true,
    lines: [
      ['c', 9 * H, 'Hola, quiero el City Marfil 58x58 para un dormitorio de 22 m2'],
      [
        'ia',
        9 * H - 1,
        '¡Hola! Perfecto, {cita:Porcelanato City Marfil Fit 1era 58x58 Rectificado|el City marfil} es un golazo para dormitorio. Para 22 m² sumale un 10 % por los cortes. Te recomiendo también {cita:Klaukol Porcellanato Fluido 30kg|Klaukol para porcelanato} y {cita:Pastina Marfil Performance 1kg|pastina Klaukol marfil}. ¿Lo retirás o necesitás envío?',
      ],
      ['c', 8 * H + 30, 'Lo retiro. Cómo hago para pagarlo?'],
      ['ia', 8 * H + 29, HANDOFF],
      [
        'v',
        8 * H,
        'Hola Romina, soy Carolina. Podés pagar en el local con débito, crédito o efectivo. Te lo dejo preparado con el pegamento y la pastina.',
      ],
      ['c', 7 * H, 'Listo, voy en un rato'],
      ['v', 4 * H, '¡Gracias por tu compra, Romina! Cualquier cosa escribinos.'],
    ],
  },
  {
    name: 'Ezequiel Medina',
    channel: 'norte',
    score: 52,
    tier: 'warm',
    extracted: { producto_ambiente: 'borde de pileta', zona_entrega: 'Chapadmalal' },
    read: true,
    lines: [
      ['c', D + 4 * H, 'Hola, necesito losetas atérmicas para el borde de la pileta, en Chapadmalal'],
      [
        'ia',
        D + 4 * H - 1,
        '¡Hola Ezequiel! Para el borde van muy bien {cita:Brisas Cuña Concava Radio 1 Atermico|los bordes atérmicos Brisas}, que no levantan temperatura, y para las juntas {cita:Pastina Atérmicos Marfil Bb045p 5kg|pastina para atérmicos color marfil, de 5 kilos}. ¿Cuántos metros lineales de borde son?',
      ],
      ['c', D + 3 * H, 'No sé, la pileta es de 8x4. Mañana mido bien'],
    ],
  },
  {
    name: 'Natalia Ramos',
    channel: 'norte',
    score: 28,
    tier: 'cold',
    read: true,
    lines: [
      ['c', 10 * H, 'Hola, ustedes hacen la colocación?'],
      [
        'ia',
        10 * H - 1,
        '¡Hola Natalia! No hacemos colocación, pero te podemos pasar contactos de colocadores de la zona. ¿Qué estás pensando colocar?',
      ],
      ['c', 9 * H, 'Por ahora averiguo, gracias'],
    ],
  },
  {
    name: 'Federico Silva',
    channel: 'norte',
    score: 88,
    tier: 'hot',
    extracted: {
      producto_ambiente: 'oficinas',
      m2: 95,
      fecha_compra: 'lo antes posible',
      entrega: 'envio',
      zona_entrega: 'Centro',
    },
    handoff: {
      reason: 'asks_human',
      summary:
        'Oficinas de 95 m² en el centro, lo antes posible, con envío. Le interesa el Suburban Light Grey 60x120 y pidió que lo llame un vendedor.',
    },
    lines: [
      [
        'c',
        2 * H + 30,
        'Hola, estamos remodelando unas oficinas en el centro, 95 m2. Algo gris claro grande',
      ],
      [
        'ia',
        2 * H + 29,
        '¡Hola Federico! Para oficinas queda muy bien {cita:Porcelanato Suburban Light Grey Nat 1era 60x120 Rectificado|el Suburban gris claro de Vite, en 60x120}. Para ese formato van {cita:Klaukol Porcellanato Fluido 30kg|Klaukol para porcelanato} y sistema de nivelación con clips y cuñas. ¿Para cuándo lo necesitan?',
      ],
      ['c', 2 * H + 10, 'Lo antes posible. Me puede llamar alguien?'],
      ['ia', 2 * H + 9, HANDOFF],
    ],
  },
  {
    name: 'Daniela Morales',
    channel: 'norte',
    score: 72,
    tier: 'hot',
    extracted: { producto_ambiente: 'terraza', m2: 20 },
    handoff: {
      reason: 'asks_human',
      summary: 'Terraza de 20 m², escribió fuera de horario y pidió que la contacte un vendedor.',
    },
    afterHours: true,
    lines: [
      ['c', 13 * H, 'Hola! Necesito cerámico para una terraza de 20 m2, me contacta alguien mañana?'],
      ['ia', 13 * H - 1, AFTER_HOURS],
    ],
  },
  {
    name: 'Tomás Navarro',
    channel: 'norte',
    score: 45,
    tier: 'warm',
    extracted: { producto_ambiente: 'arreglo de juntas' },
    read: true,
    lines: [
      ['c', 5 * H + 20, 'Hola, necesito pastina gris plomo, es para arreglar unas juntas'],
      [
        'ia',
        5 * H + 19,
        '¡Hola Tomás! Para eso te sirve {cita:Pastina Gris Plomo Performance 1kg|la pastina Klaukol gris plomo, que viene en bolsita de 1 kilo}. ¿La retirás por el local?',
      ],
      ['c', 5 * H, 'Sí, paso hoy'],
      ['ia', 5 * H - 1, '¡Perfecto! Te esperamos en la Sucursal Norte, Av. Constitución 5400, hasta las 18.'],
    ],
  },
  {
    name: 'Gisela Romero',
    channel: 'norte',
    score: 63,
    tier: 'warm',
    extracted: { producto_ambiente: 'living', m2: 28 },
    closed: 'no_response',
    read: true,
    lines: [
      ['c', 4 * D, 'Hola, info del Pietra Natura Sabbia 80x80'],
      [
        'ia',
        4 * D - 1,
        '¡Hola Gisela! {cita:Porcelanato Pietra Natura Sabbia 1era 80x80 Rectificado|El Pietra Natura color arena de 80x80} es de los más lindos para living. ¿Para qué ambiente y cuántos m²?',
      ],
      ['c', 4 * D - 30, 'Living, 28 m2'],
      [
        'ia',
        4 * D - 31,
        'Para 80x80 te recomiendo {cita:Klaukol Porcellanato Fluido 30kg|Klaukol para porcelanato} y nivelación con clips y cuñas. ¿Lo retirás o necesitás envío?',
      ],
    ],
  },
  {
    name: 'Alejandro Paz',
    channel: 'norte',
    score: 55,
    tier: 'warm',
    extracted: { producto_ambiente: 'comedor', m2: 24 },
    lines: [
      ['c', 70, 'Hola, cuántas cajas tengo que comprar para un comedor de 4 x 5,5?'],
      [
        'ia',
        69,
        '¡Hola Alejandro! 4 x 5,5 son 22 m²; con el 10 % por los cortes, calculá unos 24 m². Las cajas dependen del modelo: ¿ya elegiste cuál?',
      ],
      ['c', 60, 'Todavía no, algo beige'],
      [
        'ia',
        59,
        'Hay uno beige muy lindo: {cita:Porcelanato Pietra Natura Sabbia 1era 80x80 Rectificado|el Pietra Natura color arena, en 80x80}. Si querés verlo colocado, está armado en el showroom de Casa Central.',
      ],
    ],
  },
  {
    name: 'Verónica Cabrera',
    channel: 'norte',
    score: 50,
    tier: 'warm',
    extracted: { producto_ambiente: 'patio', entrega: 'envio', zona_entrega: 'Batán' },
    lines: [
      ['c', 20, 'Hola, hacen envíos a Batán?'],
      [
        'ia',
        19,
        '¡Hola Verónica! Sí, llegamos a Batán con camión propio; el día y el costo los coordina un vendedor. ¿Qué producto estás buscando?',
      ],
      ['c', 12, 'Losetas para el patio'],
      [
        'ia',
        11,
        'Para patio te recomiendo {cita:Loseta Granitica Recta 64 Panes Gris Bardiglio C124-ar 40x40|las losetas graníticas grises de Blangino, de 40x40}. ¿Cuántos m² es el patio?',
      ],
    ],
  },
  {
    name: 'Pablo Ibáñez',
    channel: 'norte',
    score: 69,
    tier: 'warm',
    extracted: { producto_ambiente: 'baño', m2: 7 },
    handoff: {
      reason: 'frustration',
      summary: 'Baño de 7 m². Está molesto porque esperaba la llamada de un vendedor.',
    },
    pausedHours: 16,
    read: true,
    lines: [
      ['c', 3 * H + 30, 'Hola, ayer pedí que me llamen por el porcelanato del baño y nadie me llamó'],
      ['ia', 3 * H + 29, HANDOFF],
      [
        'v',
        3 * H,
        'Hola Pablo, soy Carolina. Tenés razón, perdón por la demora. ¿Te llamo ahora al número de este WhatsApp?',
      ],
      ['c', 2 * H + 50, 'Sí, dale'],
    ],
  },
];
