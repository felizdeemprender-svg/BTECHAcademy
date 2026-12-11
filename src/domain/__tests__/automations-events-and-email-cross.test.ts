/**
 * Cross-test end-to-end del Motor de Automatizaciones (/automations/builder -> hooks reales -> canales -> monitor):
 * Valida la integración completa entre tareas, cursos/quizzes, sesiones de mentoría,
 * despacho de Email real, WhatsApp de instancia propia del tutor, Tags, idempotencia y fallo por SALDO_INSUFICIENTE.
 */
import { describe, expect, it } from 'vitest';
import type { FirestoreGateway, QuerySnapshotLike } from '@/data/firestore/gateway';
import type { RawDoc } from '@/data/firestore/mappers';
import type { AutomationLog, AutomationRule } from '@/lib/automations/rules-schema';
import {
  dispatchAutomationEvent,
  type AutomationDispatchDeps,
  type AutomationEmailPayload,
  type AutomationEventInput,
} from '@/domain/automations/dispatch-event';
import {
  handleAssignTask,
  handleSaveSession,
  handleSubmitTask,
} from '@/lib/api/program-detail-handlers';
import { handleSubmitCourseQuiz } from '@/lib/api/course-quiz-submit';

class InMemoryGateway implements FirestoreGateway {
  constructor(readonly store: Record<string, Record<string, RawDoc>>) {}

  private col(path: string): Record<string, RawDoc> {
    if (!this.store[path]) this.store[path] = {};
    return this.store[path];
  }

  async getDoc(collectionPath: string, id: string) {
    const raw = this.col(collectionPath)[id];
    if (!raw) return null;
    return { exists: true as const, id, data: () => ({ ...raw }) };
  }

  async queryByField(collectionPath: string, field: string, value: unknown) {
    const docs = Object.entries(this.col(collectionPath))
      .filter(([, raw]) => raw[field] === value)
      .map(([id, raw]) => ({ exists: true as const, id, data: () => ({ ...raw }) }));
    return { docs };
  }

  async listDocs(collectionPath: string): Promise<QuerySnapshotLike> {
    const docs = Object.entries(this.col(collectionPath)).map(([id, raw]) => ({
      exists: true as const,
      id,
      data: () => ({ ...raw }),
    }));
    return { docs };
  }

  async listSubDocs(parentCollection: string, parentId: string, subCollection: string): Promise<QuerySnapshotLike> {
    return this.listDocs(`${parentCollection}/${parentId}/${subCollection}`);
  }

  async createDoc(collectionPath: string, id: string, data: Record<string, unknown>) {
    this.col(collectionPath)[id] = { ...(data as RawDoc) };
  }

  async updateDoc(collectionPath: string, id: string, data: Record<string, unknown>) {
    this.col(collectionPath)[id] = { ...(this.col(collectionPath)[id] || {}), ...(data as RawDoc) };
  }

  async deleteDoc(collectionPath: string, id: string) {
    delete this.col(collectionPath)[id];
  }

  async createSubDoc(parentCollection: string, parentId: string, subCollection: string, id: string, data: Record<string, unknown>) {
    await this.createDoc(`${parentCollection}/${parentId}/${subCollection}`, id, data);
  }

  async updateSubDoc(parentCollection: string, parentId: string, subCollection: string, id: string, data: Record<string, unknown>) {
    await this.updateDoc(`${parentCollection}/${parentId}/${subCollection}`, id, data);
  }

  async deleteSubDoc(parentCollection: string, parentId: string, subCollection: string, id: string) {
    await this.deleteDoc(`${parentCollection}/${parentId}/${subCollection}`, id);
  }

  async countSubDocs(parentCollection: string, parentId: string, subCollection: string): Promise<number> {
    return Object.keys(this.col(`${parentCollection}/${parentId}/${subCollection}`)).length;
  }

  serverTimestamp(): unknown {
    return new Date().toISOString();
  }

  arrayUnion(...elements: unknown[]): unknown {
    return elements;
  }
}

function createHarness(rules: AutomationRule[], overrides: Partial<AutomationDispatchDeps> = {}) {
  const emailsSent: AutomationEmailPayload[] = [];
  const whatsappSent: Array<{ tutorId: string; phone: string; message: string }> = [];
  const tagsApplied: Array<{ studentId: string; tag: string }> = [];
  const logs: AutomationLog[] = [];

  const deps: AutomationDispatchDeps = {
    listActiveRules: async (tutorId, triggerType) =>
      rules.filter((r) => r.tutorId === tutorId && r.isActive && r.trigger.type === triggerType),
    hasDedupeKey: async (key) => logs.some((l) => l.dedupeKey === key && l.status === 'success'),
    saveLog: async (log) => {
      const id = `log_${logs.length + 1}`;
      logs.push({ ...log, id });
      return id;
    },
    sendEmail: async (payload) => {
      emailsSent.push(payload);
    },
    sendWhatsApp: async (tutorId, phone, message) => {
      whatsappSent.push({ tutorId, phone, message });
      return true;
    },
    addTag: async (student, tag) => {
      tagsApplied.push({ studentId: student.id, tag });
    },
    generateDynamicMessage: async ({ prompt }) => `IA: ${prompt}`,
    now: () => 1764700000000,
    ...overrides,
  };

  const dispatch = (event: AutomationEventInput) => dispatchAutomationEvent(event, deps);

  return { emailsSent, whatsappSent, tagsApplied, logs, deps, dispatch };
}

describe('Cross-test: Motor de Automatizaciones (Tareas, Cursos, Mentorías y Canales)', () => {
  it('1. Al completar una tarea (handleSubmitTask) dispara Email, WhatsApp propio del tutor y Tag + idempotencia', async () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule-task-done',
        name: 'Felicitación por tarea',
        scope: 'tasks',
        targetId: 'prog-1',
        trigger: { type: 'task_completed', config: { targetId: 'prog-1' } },
        channels: { email: true, whatsapp: true },
        actions: [
          {
            id: 'a1',
            type: 'fixed_template',
            config: 'Excelente [Nombre_Alumno], completaste "[Nombre_Tarea]" con nota [Nota_Promedio]!',
          },
          { id: 'a2', type: 'tag', config: 'tarea-entregada' },
        ],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const harness = createHarness(rules);
    const gateway = new InMemoryGateway({
      users: {
        'student-1': {
          displayName: 'Sofía Martínez',
          email: 'sofia@example.com',
          phone: '5491155551111',
        },
      },
      followups: {
        'prog-1': {
          title: 'Mentoría Escala',
          mentorId: 'tutor-1',
          studentId: 'student-1',
          studentName: 'Sofía Martínez',
          studentEmail: 'sofia@example.com',
          status: 'active',
        },
      },
      'followups/prog-1/tasks': {
        'task-1': {
          title: 'Plan Financiero Q1',
          status: 'pending',
          progress: 0,
        },
      },
      enrollments: {},
    });

    const res1 = await handleSubmitTask(
      gateway,
      { uid: 'student-1', isAdmin: false },
      'prog-1',
      'task-1',
      { score: 95, feedback: 'Muy claro' },
      harness.dispatch,
    );
    expect(res1.status).toBe(200);

    expect(harness.emailsSent).toHaveLength(1);
    expect(harness.emailsSent[0].to).toBe('sofia@example.com');
    expect(harness.emailsSent[0].bodyText).toBe('Excelente Sofía, completaste "Plan Financiero Q1" con nota 95!');

    expect(harness.whatsappSent).toHaveLength(1);
    expect(harness.whatsappSent[0]).toEqual({
      tutorId: 'tutor-1',
      phone: '5491155551111',
      message: 'Excelente Sofía, completaste "Plan Financiero Q1" con nota 95!',
    });

    expect(harness.tagsApplied).toEqual([{ studentId: 'student-1', tag: 'tarea-entregada' }]);
    expect(harness.logs).toHaveLength(3);
    expect(harness.logs.every((l) => l.status === 'success')).toBe(true);

    // Re-ejecutar la misma entrega NO debe duplicar envíos ni tags
    const res2 = await handleSubmitTask(
      gateway,
      { uid: 'student-1', isAdmin: false },
      'prog-1',
      'task-1',
      { score: 95, feedback: 'Muy claro' },
      harness.dispatch,
    );
    expect(res2.status).toBe(200);
    expect(harness.emailsSent).toHaveLength(1);
    expect(harness.whatsappSent).toHaveLength(1);
    expect(harness.tagsApplied).toHaveLength(1);
  });

  it('2. Regla dynamic_message sin créditos IA falla explícitamente (SALDO_INSUFICIENTE) sin enviar texto fallback', async () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule-ai',
        name: 'Saludo IA',
        scope: 'tasks',
        trigger: { type: 'task_assigned', config: { targetId: 'all' } },
        channels: { email: true, whatsapp: true },
        actions: [{ id: 'a1', type: 'dynamic_message', config: 'Avisa a [Nombre_Alumno] sobre [Nombre_Tarea]' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const harness = createHarness(rules, {
      generateDynamicMessage: async () => {
        throw new Error('SALDO_INSUFICIENTE: Tu cuenta se ha quedado sin créditos de IA (Saldo actual: 0).');
      },
    });

    const gateway = new InMemoryGateway({
      followups: {
        'prog-1': {
          title: 'Mentoría',
          mentorId: 'tutor-1',
          studentId: 'student-1',
          studentName: 'Lucas',
          studentEmail: 'lucas@example.com',
          status: 'active',
        },
      },
      'followups/prog-1/tasks': {},
    });

    const res = await handleAssignTask(
      gateway,
      { uid: 'tutor-1', isAdmin: false },
      'prog-1',
      { title: 'Entrevista de validación', description: 'Hacer 5 entrevistas' },
      harness.dispatch,
    );

    // La asignación de tarea al alumno NO se bloquea, pero los envíos quedan en failed por saldo insuficiente
    expect(res.status).toBe(200);
    expect(harness.emailsSent).toHaveLength(0);
    expect(harness.whatsappSent).toHaveLength(0);
    expect(harness.logs).toHaveLength(2);
    expect(harness.logs.every((l) => l.status === 'failed')).toBe(true);
    expect(harness.logs[0].error).toContain('SALDO_INSUFICIENTE');
  });

  it('3. Si WhatsApp del tutor está desconectado, Email igual se entrega y WhatsApp queda failed sin romper el flujo', async () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule-session-closed',
        name: 'Cierre de sesión',
        scope: 'followups',
        trigger: { type: 'session_closed', config: { targetId: 'all' } },
        channels: { email: true, whatsapp: true },
        actions: [{ id: 'a1', type: 'fixed_template', config: 'Hola [Nombre_Alumno], cerramos la sesión del [Fecha].' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const harness = createHarness(rules, {
      sendWhatsApp: async () => false,
    });

    const result = await harness.dispatch({
      tutorId: 'tutor-1',
      triggerType: 'session_closed',
      targetId: 'prog-1',
      eventKey: 'session_closed:sess-1',
      student: {
        id: 'student-1',
        name: 'Camila',
        email: 'camila@example.com',
        phone: '5491199998888',
      },
      variables: { Fecha: '2026-12-02' },
    });

    expect(result.actionsSucceeded).toBe(1);
    expect(result.actionsFailed).toBe(1);
    expect(harness.emailsSent).toHaveLength(1);
    expect(harness.logs.find((l) => l.channel === 'email')?.status).toBe('success');
    const waLog = harness.logs.find((l) => l.channel === 'whatsapp');
    expect(waLog?.status).toBe('failed');
    expect(waLog?.error).toContain('tutor-tutor-1');
  });

  it('4. Al aprobar el último módulo en handleSubmitCourseQuiz dispara module_completion y course_completion respetando targetId/moduleId', async () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule-mod-2',
        name: 'Módulo 2 aprobado',
        scope: 'courses',
        trigger: { type: 'module_completion', config: { targetId: 'course-1', moduleId: 'mod-2' } },
        channels: { email: true, whatsapp: false },
        actions: [{ id: 'a1', type: 'fixed_template', config: 'Aprobaste [Nombre_Modulo] de [Nombre_Curso] ([Nota_Promedio])' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'rule-course-done',
        name: 'Curso completado',
        scope: 'courses',
        trigger: { type: 'course_completion', config: { targetId: 'course-1' } },
        channels: { email: true, whatsapp: false },
        actions: [{ id: 'a1', type: 'fixed_template', config: 'Felicitaciones [Nombre_Alumno], terminaste [Nombre_Curso]!' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'rule-other-course',
        name: 'Otro curso (no debe disparar)',
        scope: 'courses',
        trigger: { type: 'course_completion', config: { targetId: 'course-999' } },
        channels: { email: true, whatsapp: false },
        actions: [{ id: 'a1', type: 'fixed_template', config: 'No debería enviarse' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const harness = createHarness(rules);
    const gateway = new InMemoryGateway({
      users: {
        'student-1': { displayName: 'Martín Ruiz', email: 'martin@example.com' },
      },
      courses: {
        'course-1': { title: 'Liderazgo Ágil', mentorId: 'tutor-1' },
      },
      'courses/course-1/modules': {
        'mod-1': { title: 'Fundamentos', order: 1, questions: [{ text: 'Q1', type: 'open' }] },
        'mod-2': { title: 'Cierre y Escala', order: 2, questions: [{ text: 'Q2', type: 'open' }] },
      },
      enrollments: {
        'enroll-1': {
          studentId: 'student-1',
          courseId: 'course-1',
          status: 'active',
          progress: { completedModules: ['mod-1'], evaluations: {} },
          progressPercent: 50,
        },
      },
      quiz_attempts: {},
      student_achievements: {},
      followups: {},
    });

    const res = await handleSubmitCourseQuiz(
      gateway,
      { uid: 'student-1', isAdmin: false },
      'course-1',
      { moduleId: 'mod-2', answers: { '0': 'Mi respuesta completa' } },
      async () => ({ score: 92, feedback: 'Excelente', strengths: ['Claridad'], areasToImprove: [] }),
      harness.dispatch,
    );

    expect(res.status).toBe(200);
    expect(harness.emailsSent).toHaveLength(2);
    expect(harness.emailsSent[0].bodyText).toBe('Aprobaste Cierre y Escala de Liderazgo Ágil (92)');
    expect(harness.emailsSent[1].bodyText).toBe('Felicitaciones Martín, terminaste Liderazgo Ágil!');
  });

  it('5. handleSaveSession dispara session_scheduled al agendar fecha en mentoría', async () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule-sched',
        name: 'Recordatorio sesión',
        scope: 'followups',
        trigger: { type: 'session_scheduled', config: { targetId: 'prog-1' } },
        channels: { email: true, whatsapp: false },
        actions: [{ id: 'a1', type: 'fixed_template', config: 'Tu sesión es el [Fecha] a las [Hora].' }],
        isActive: true,
        tutorId: 'tutor-1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const harness = createHarness(rules);
    const gateway = new InMemoryGateway({
      followups: {
        'prog-1': {
          title: 'Mentoría 1 a 1',
          mentorId: 'tutor-1',
          studentId: 'student-1',
          studentName: 'Elena',
          studentEmail: 'elena@example.com',
          status: 'active',
        },
      },
      'followups/prog-1/sessions': {},
    });

    const res = await handleSaveSession(
      gateway,
      { uid: 'tutor-1', isAdmin: false },
      'prog-1',
      {
        sessionId: 'sess-1',
        date: '2026-12-10',
        time: '15:00',
        duration: 60,
        topics: ['Kickoff'],
        minutes: '',
        isCompleted: false,
        files: [],
      },
      harness.dispatch,
    );

    expect(res.status).toBe(200);
    expect(harness.emailsSent).toHaveLength(1);
    expect(harness.emailsSent[0].bodyText).toBe('Tu sesión es el 2026-12-10 a las 15:00.');
  });
});
