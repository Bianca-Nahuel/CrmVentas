import { describe, expect, it } from 'vitest';
import {
  barWidth,
  creditsLabel,
  monthLabel,
  percentLabel,
  resetLabel,
  statusMessage,
  usageLevel,
} from './usage-format';

describe('creditsLabel', () => {
  it('miles sin decimales, poco con un decimal, negativos con signo', () => {
    expect(creditsLabel('50000.0000')).toBe('50.000');
    expect(creditsLabel('41.2286')).toBe('41,2');
    expect(creditsLabel('0')).toBe('0');
    expect(creditsLabel('-10.0000')).toBe('−10');
    expect(creditsLabel('-1500.5')).toBe('−1.501');
    expect(creditsLabel(null)).toBe('—');
    expect(creditsLabel('x')).toBe('—');
  });
});

describe('percentLabel', () => {
  it('con un decimal como mucho', () => {
    expect(percentLabel(30)).toBe('30 %');
    expect(percentLabel(81.25)).toBe('81,3 %');
    expect(percentLabel(null)).toBe('—');
  });
});

describe('meses', () => {
  it('nombre del mes y día de renovación', () => {
    expect(monthLabel('2026-12')).toBe('diciembre de 2026');
    expect(resetLabel('2026-12')).toBe('1 de enero');
    expect(resetLabel('2026-02')).toBe('1 de marzo');
  });
});

describe('usageLevel', () => {
  it('según el porcentaje, el umbral de la empresa y el saldo', () => {
    expect(usageLevel(30, 80, '700')).toBe('ok');
    expect(usageLevel(80, 80, '200')).toBe('warning');
    expect(usageLevel(70, 60, '300')).toBe('warning');
    expect(usageLevel(100, 80, '0')).toBe('exhausted');
    expect(usageLevel(99, 80, '-1')).toBe('exhausted');
    // 99,96 % llega redondeado a 100, pero quedan créditos: no está agotado.
    expect(usageLevel(100, 80, '0.4')).toBe('warning');
  });

  it('sin nada asignado: none (o exhausted si igual se gastó)', () => {
    expect(usageLevel(null, 80, '0')).toBe('none');
    expect(usageLevel(null, 80, '-3')).toBe('exhausted');
    expect(usageLevel(null, null, '10')).toBe('ok');
  });
});

describe('barWidth', () => {
  it('entre 0 y 100 aunque se pase', () => {
    expect(barWidth(null)).toBe(0);
    expect(barWidth(42.5)).toBe(42.5);
    expect(barWidth(130)).toBe(100);
  });
});

describe('statusMessage', () => {
  const now = { current: true, hardLimit: true, alertThresholdPct: 80 };
  it('mes en curso: con límite duro avisa que deja de responder; con blando, que sigue', () => {
    expect(statusMessage('ok', now)).toBeNull();
    expect(statusMessage('warning', now)?.text).toMatch(/deja de responder/);
    expect(statusMessage('warning', { ...now, hardLimit: false })?.text).toMatch(/siga respondiendo/);
    expect(statusMessage('exhausted', now)).toMatchObject({
      tone: 'error',
      text: expect.stringMatching(/no responde/),
    });
    expect(statusMessage('exhausted', { ...now, hardLimit: false })?.text).toMatch(/siga respondiendo/);
    expect(statusMessage('none', now)?.text).toMatch(/no tiene créditos este mes/);
  });

  it('mes anterior: en pasado, y sin aviso si no tenía créditos asignados', () => {
    const past = { ...now, current: false };
    expect(statusMessage('exhausted', past)?.text).toMatch(/^Ese mes/);
    expect(statusMessage('warning', { ...past, alertThresholdPct: 70 })?.text).toBe(
      'Ese mes se usó más del 70 % de los créditos.',
    );
    expect(statusMessage('none', past)).toBeNull();
  });
});
