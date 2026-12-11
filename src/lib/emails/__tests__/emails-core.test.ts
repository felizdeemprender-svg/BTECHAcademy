import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockAdd = vi.fn();

vi.mock('@/firebase/admin', () => ({
  getAdminFirestore: () => ({
    collection: (name: string) => {
      if (name !== 'mail') throw new Error(`Unexpected collection: ${name}`);
      return { add: mockAdd };
    },
  }),
}));

import { enqueueEmail, NOREPLY_EMAIL } from '../core';
import { sendWelcomeEmailServer } from '../welcome';

describe('Sistema de Correos Transaccionales (Firebase Trigger Email -> colección mail)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAdd.mockResolvedValue({ id: 'mail-doc-1' });
  });

  it('enqueueEmail escribe documento compatible con Firebase Trigger Email (to, from, replyTo, message)', async () => {
    await enqueueEmail({
      to: 'alumno@example.com',
      subject: 'Prueba de entrega',
      html: '<p>Hola mundo</p>',
      fromName: 'Tutor Demo',
      replyTo: 'tutor@example.com',
    });

    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledWith({
      to: 'alumno@example.com',
      from: `Tutor Demo <${NOREPLY_EMAIL}>`,
      replyTo: 'tutor@example.com',
      message: {
        subject: 'Prueba de entrega',
        html: '<p>Hola mundo</p>',
      },
    });
  });

  it('sendWelcomeEmailServer encola correo de bienvenida para curso con email normalizado', async () => {
    await sendWelcomeEmailServer({
      studentName: 'Lucía',
      studentEmail: '  LUCIA@Example.COM ',
      courseTitle: 'Liderazgo Estratégico',
      mentorName: 'Carlos Mentor',
    });

    expect(mockAdd).toHaveBeenCalledTimes(1);
    const payload = mockAdd.mock.calls[0][0];
    expect(payload.to).toBe('lucia@example.com');
    expect(payload.message.subject).toContain('Liderazgo Estratégico');
    expect(payload.message.html).toContain('Lucía');
    expect(payload.message.html).toContain('Acceder a mis cursos');
  });

  it('sendWelcomeEmailServer adapta el copy cuando el producto es mentoria_individual', async () => {
    await sendWelcomeEmailServer({
      studentName: 'Diego',
      studentEmail: 'diego@example.com',
      courseTitle: 'Mentoría 1 a 1',
      productType: 'mentoria_individual',
    });

    expect(mockAdd).toHaveBeenCalledTimes(1);
    const payload = mockAdd.mock.calls[0][0];
    expect(payload.message.html).toContain('mentoría 1-a-1');
    expect(payload.message.html).toContain('Acceder a mi panel');
  });

  it('sendWelcomeEmailServer ignora silenciosamente si el email está vacío', async () => {
    await sendWelcomeEmailServer({
      studentName: 'Sin Correo',
      studentEmail: '   ',
      courseTitle: 'Curso X',
    });
    expect(mockAdd).not.toHaveBeenCalled();
  });
});
