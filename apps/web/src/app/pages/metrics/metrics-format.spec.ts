import { describe, expect, it } from 'vitest';
import { OUTCOME_LABELS, countLabel, percentLabel, reasonLabel, stepWidth } from './metrics-format';

describe('números', () => {
  it('conteos y porcentajes en es-AR', () => {
    expect(countLabel(1234)).toBe('1.234');
    expect(percentLabel(10.7)).toBe('10,7 %');
    expect(percentLabel(50)).toBe('50 %');
    expect(percentLabel(null)).toBe('—');
  });

  it('ancho del paso del embudo relativo a los leads', () => {
    expect(stepWidth(0, 0)).toBe(0);
    expect(stepWidth(3, 4)).toBe(75);
    expect(stepWidth(5, 4)).toBe(100);
  });
});

describe('reasonLabel', () => {
  it('los motivos conocidos con nombre legible', () => {
    expect(reasonLabel('asks_human')).toBe('Pidió hablar con una persona');
    expect(reasonLabel('qualified')).toBe('Calificó con todos los datos');
    expect(reasonLabel('blocked:suggestion_limit')).toBe('Llegó al máximo de sugerencias');
    expect(reasonLabel('blocked:price')).toBe('Respuesta frenada por un control');
  });

  it('todos los disparadores predefinidos tienen nombre (no la clave cruda)', () => {
    expect(reasonLabel('price_negotiation')).toBe('Quiso negociar el precio');
    expect(reasonLabel('complaint')).toBe('Hizo un reclamo');
    expect(reasonLabel('frustration')).toBe('Se mostró molesto');
    expect(reasonLabel('cannot_answer')).toBe('El asistente no tenía la respuesta');
  });

  it('reglas propias y aclaraciones', () => {
    expect(reasonLabel('custom_obra_grande')).toBe('Regla propia: obra grande');
    expect(reasonLabel('availability:incompleto')).toBe(
      'Consultó disponibilidad o stock (sin todos los datos)',
    );
    expect(reasonLabel('asks_human:idioma')).toBe('Pidió hablar con una persona (otro idioma)');
    expect(reasonLabel('algo_nuevo')).toBe('algo_nuevo');
  });
});

describe('OUTCOME_LABELS', () => {
  it('cada resultado de cierre tiene su nombre', () => {
    expect(Object.keys(OUTCOME_LABELS).sort()).toEqual([
      'auto_inactive',
      'no_response',
      'not_a_lead',
      'not_sold',
      'other',
      'sold',
    ]);
    expect(OUTCOME_LABELS.sold).toBe('Venta');
  });
});
