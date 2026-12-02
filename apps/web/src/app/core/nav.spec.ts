import { can, homePathFor, navFor } from './nav';

const paths = (role: Parameters<typeof navFor>[0]) => navFor(role).map((item) => item.path);

describe('navegación por rol (permisos de libs/shared)', () => {
  it('owner ve todo, incluido Consumo', () => {
    expect(paths('owner')).toEqual([
      'conversaciones',
      'leads',
      'numeros',
      'rendimiento',
      'catalogo',
      'agente',
      'equipo',
      'consumo',
      'metricas',
    ]);
  });

  it('admin ve todo menos Consumo (Equipo sí)', () => {
    expect(paths('admin')).toEqual([
      'conversaciones',
      'leads',
      'numeros',
      'rendimiento',
      'catalogo',
      'agente',
      'equipo',
      'metricas',
    ]);
  });

  it('seller ve Conversaciones y Leads, sin Números, Catálogo, Agente, Equipo ni Consumo', () => {
    expect(paths('seller')).toEqual(['conversaciones', 'leads']);
  });

  it('viewer ve Rendimiento (solo totales) y Métricas', () => {
    expect(paths('viewer')).toEqual(['rendimiento', 'metricas']);
  });

  it('sin rol no ve nada', () => {
    expect(paths(null)).toEqual([]);
    expect(can(undefined, { metrics: ['read'] })).toBe(false);
  });

  it('la ruta de inicio es la primera sección permitida', () => {
    expect(homePathFor('owner')).toBe('/conversaciones');
    expect(homePathFor('viewer')).toBe('/rendimiento');
    expect(homePathFor(null)).toBe('/sin-acceso');
  });
});
