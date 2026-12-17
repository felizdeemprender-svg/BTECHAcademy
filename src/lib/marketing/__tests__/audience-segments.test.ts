import { describe, expect, it } from 'vitest';

import {
  composeTargetAudience,
  toggleAudienceSegment,
  type AudienceSegment,
} from '../audience-segments';

const segments: AudienceSegment[] = [
  { id: 'technical', label: 'Hard Skills / Técnico', desc: 'Interés por implementar herramientas.' },
  { id: 'wellbeing', label: 'Área Salud / Bienestar', desc: 'Profesionales del bienestar.' },
];

describe('audience segment selection', () => {
  it('permite seleccionar varios perfiles y quitar uno sin perder los demás', () => {
    const selected = toggleAudienceSegment(
      toggleAudienceSegment([], 'technical'),
      'wellbeing',
    );

    expect(selected).toEqual(['technical', 'wellbeing']);
    expect(toggleAudienceSegment(selected, 'technical')).toEqual(['wellbeing']);
  });

  it('combina la descripción libre con todos los perfiles elegidos', () => {
    expect(composeTargetAudience('Interesados en el curso.', segments, ['technical', 'wellbeing'])).toBe(
      'Interesados en el curso.\n\nPerfiles de público seleccionados:\n' +
        'Hard Skills / Técnico: Interés por implementar herramientas.\n' +
        'Área Salud / Bienestar: Profesionales del bienestar.',
    );
  });

  it('conserva el público libre cuando no hay perfiles seleccionados', () => {
    expect(composeTargetAudience('  Audiencia libre  ', segments, [])).toBe('Audiencia libre');
  });
});
