// Configuración del agente de la demo de Lecer (tarea 031). Datos del negocio INVENTADOS pero creíbles
// (sucursales, horarios, pagos): se cambian desde Configuración del agente. La sección `catalog` se copia de
// la empresa que tiene cargado el Excel real (ver demo-lecer.ts).

const weekdays = [{ open: '08:00', close: '18:00' }];
const saturday = [{ open: '08:30', close: '13:00' }];
const HOURS = {
  mon: weekdays,
  tue: weekdays,
  wed: weekdays,
  thu: weekdays,
  fri: weekdays,
  sat: saturday,
  sun: [],
};

export function lecerConfig(channelIds: string[], catalog: unknown) {
  return {
    schema_version: 1,
    ai: { enabled: true, channel_ids: channelIds },
    business: {
      name: 'Lecer',
      industry:
        'cerámicos, porcelanatos, revestimientos, sanitarios, grifería y amoblamientos de baño y cocina',
      language: 'es',
      branches: [
        {
          name: 'Casa Central',
          address: 'Av. Juan B. Justo 2850, Mar del Plata',
          hours: HOURS,
          notes: 'Showroom con ambientes armados y estacionamiento para clientes.',
        },
        {
          name: 'Sucursal Norte',
          address: 'Av. Constitución 5400, Mar del Plata',
          hours: HOURS,
          notes: 'Depósito con playa de carga: ideal para retirar pedidos grandes.',
        },
      ],
      service_hours: HOURS,
      payment_methods: [
        'Efectivo',
        'Transferencia bancaria',
        'Tarjetas de débito y crédito',
        'Cuotas sin interés con bancos seleccionados, según la promoción vigente',
      ],
      shipping:
        'Envíos a domicilio en Mar del Plata, Batán y Sierra de los Padres con camión propio; al resto del país, por expreso. El costo y el día los coordina un vendedor según el volumen y la zona.',
      website: 'https://lecer.com.ar',
      email: null,
    },
    knowledge: {
      faqs: [
        {
          question: '¿Hacen envíos?',
          answer:
            'Sí, en Mar del Plata, Batán y Sierra de los Padres con camión propio, y al resto del país por expreso. El costo y el día los coordina un vendedor.',
        },
        {
          question: '¿Puedo retirar en el local?',
          answer:
            'Sí, en Casa Central o en la Sucursal Norte, que tiene playa de carga para pedidos grandes.',
        },
        {
          question: '¿Venden pegamento y pastina?',
          answer:
            'Sí: pegamentos para cada material, pastinas de todos los colores, espaciadores y perfiles de terminación.',
        },
        {
          question: '¿Hacen colocación?',
          answer: 'No hacemos colocación, pero te podemos pasar contactos de colocadores de la zona.',
        },
        {
          question: '¿Cuántos m² tengo que comprar?',
          answer:
            'Medí largo por ancho de cada ambiente y sumá un 10 % por los cortes (15 % si se coloca en diagonal).',
        },
        {
          question: '¿Los precios de la web son los mismos que en el local?',
          answer:
            'Sí, la web muestra el precio de lista vigente. Las promociones bancarias se consultan con un vendedor.',
        },
      ],
      policies: {
        returns:
          'Cambios dentro de los 30 días con el ticket, en cajas cerradas y en buen estado. Los cortes a medida no tienen cambio.',
        warranty:
          'Los productos tienen la garantía del fabricante. Ante cualquier problema, un vendedor revisa el caso.',
        shipping: null,
        financing: 'Cuotas sin interés con bancos seleccionados, según la promoción vigente del mes.',
      },
    },
    agent: {
      persona: {
        name: null,
        tone: 'cordial, cercano y breve, tuteando, como un vendedor de mostrador de Mar del Plata',
      },
      custom_instructions:
        'Muchos clientes no saben cuántos metros necesitan: si no lo saben, explicales cómo calcularlo (está en las preguntas frecuentes). Nombrá los productos como lo diría un vendedor: tipo de producto, marca, color y medida (por ejemplo "el porcelanato Bare gris de San Lorenzo, en 60x60"), nunca el nombre completo del catálogo. No mandes links de productos.',
      sales_guidance:
        'Cuando el cliente quiere comprar cerámicos, porcelanatos o revestimientos, recomendá siempre lo necesario para colocarlos: el pegamento adecuado al material y al formato, la pastina del color que combine y el sistema de nivelación (clips o arcos y cuñas niveladoras) para que quede parejo, sobre todo en formatos grandes. Las "cuñas" Brisas del catálogo son bordes de pileta: no las ofrezcas como cuñas de nivelación. Si es para un baño, mencioná también los perfiles o guardacantos de terminación.',
      business_rules: [
        { id: 'sin_descuentos', text: 'No ofrecer descuentos ni bonificaciones: eso lo ve un vendedor.' },
        { id: 'sin_colocacion', text: 'No prometer colocación: no la hacemos.' },
      ],
      offers: [
        {
          id: 'showroom',
          description: 'Visita al showroom de Casa Central para ver los modelos colocados',
          when: 'Cuando el cliente duda entre modelos, colores o formatos',
        },
        {
          id: 'asesoramiento',
          description: 'Asesoramiento de un vendedor para elegir el material',
          when: 'Cuando el cliente no sabe qué material le conviene',
        },
      ],
      must_not: ['Recomendar marcas de la competencia', 'Opinar sobre el trabajo de un colocador'],
    },
    qualification: {
      fields: [
        {
          key: 'producto_ambiente',
          label: 'Producto o ambiente',
          type: 'string',
          how_to_ask: '¿Para qué ambiente es o qué producto estás buscando?',
          required: true,
          priority: 1,
        },
        {
          key: 'm2',
          label: 'Metros cuadrados',
          type: 'number',
          how_to_ask: '¿Cuántos m² necesitás, más o menos?',
          required: true,
          priority: 2,
        },
        {
          key: 'fecha_compra',
          label: 'Para cuándo',
          type: 'string',
          how_to_ask: '¿Para cuándo lo necesitás?',
          required: true,
          priority: 3,
        },
        {
          key: 'entrega',
          label: 'Retiro o envío',
          type: 'enum',
          options: ['retiro', 'envio'],
          how_to_ask: '¿Lo retirarías por el local o necesitás envío?',
          required: true,
          priority: 4,
        },
        {
          key: 'zona_entrega',
          label: 'Zona de entrega',
          type: 'string',
          how_to_ask: '¿En qué zona sería la entrega?',
          required: false,
          priority: 5,
          ask_when_score_gte: 40,
        },
        {
          key: 'nombre',
          label: 'Nombre',
          type: 'string',
          how_to_ask: '¿Cómo es tu nombre?',
          required: false,
          priority: 6,
          ask_when_score_gte: 60,
        },
      ],
      discovery_guidance:
        'Si ves la oportunidad, averiguá si es una obra desde cero o si le faltan unas cajas para terminar un trabajo (en ese caso importa el mismo lote y tono: pedile el código o una foto de la caja). Averiguá también si ya tiene pegamento, pastina y sistema de nivelación.',
      max_questions_per_message: 2,
      max_qualification_turns: 6,
      max_turns_when_hot: 2,
    },
    scoring: {
      dimensions: [
        {
          key: 'intent',
          description: 'intención de compra: quiere comprar, pide presupuesto o habla de una obra concreta',
          weight: 3,
        },
        {
          key: 'urgency',
          description: 'urgencia: lo necesita esta semana, tiene fecha o la obra ya empezó',
          weight: 2,
        },
        {
          key: 'volume',
          description: 'volumen o ticket: muchos m², varios productos o una obra grande',
          weight: 2,
        },
        {
          key: 'fit',
          description: 'encaja con lo que vende el negocio (cerámicos, porcelanatos, sanitarios, grifería)',
          weight: 1,
        },
      ],
      completeness_weight: 2,
      thresholds: { hot: 70, warm: 40 },
    },
    handoff: {
      triggers: {
        asks_human: { enabled: true, mode: { type: 'immediate' } },
        availability: { enabled: true, mode: { type: 'immediate' } },
        payment_or_reservation: { enabled: true, mode: { type: 'immediate' } },
        price_negotiation: { enabled: true, mode: { type: 'immediate' } },
        complaint: { enabled: true, mode: { type: 'immediate' } },
        frustration: { enabled: true, mode: { type: 'immediate' } },
        cannot_answer: { enabled: true, mode: { type: 'immediate' } },
      },
      custom_triggers: [
        {
          id: 'custom_obra_grande',
          description:
            'Pedido de más de 100 m², o cliente constructor, arquitecto o de una obra con varias unidades',
          mode: {
            type: 'after_fields',
            fields: ['fecha_compra', 'nombre'],
            intro: {
              es: '¡Buenísimo! Para que un vendedor te arme la propuesta de la obra, necesito un par de datos.',
            },
          },
        },
      ],
      message_in_hours:
        'Gracias por escribirnos. Ya le paso tu consulta a un vendedor, que sigue la conversación por acá.',
      message_after_hours:
        'Gracias por escribirnos. Ahora estamos cerrados; un vendedor sigue la conversación por acá cuando abramos.',
      qualify_after_hours: true,
      unsupported_media: {
        mode: 'ask_text',
        message: 'Todavía no puedo escuchar audios ni ver fotos. ¿Me lo podés escribir?',
      },
    },
    catalog,
    inbox: { sellers_see_all_channels: false, auto_close_after_days: 14 },
    // Apagada: con la IA prendida, el análisis diario correría de verdad sobre los chats de la demo (y
    // gastaría). Las revisiones de ejemplo ya están cargadas; se puede prender desde Configuración.
    review: { enabled: false },
  };
}
