/**
 * F1.3 (TDD rojo) — Handlers de automations (one-off administrativo,
 * documentado): delegan a `@/lib/automations/*` con las mismas respuestas.
 * - rules: GET lista / POST crea (inyecta tutorId) / DELETE exige id.
 * - whatsapp: GET estado / POST connect|disconnect|test_message.
 * - cron: ejecuta reglas de inactividad y loguea (lógica simulada legacy).
 * Todo con dependencias inyectables para no tocar Firestore ni Evolution.
 */
import { describe, expect, it } from 'vitest';

import type { AutomationLog, AutomationRule } from '@/lib/automations/rules-schema';
import {
  handleCreateAutomationRule,
  handleDeleteAutomationRule,
  handleListAutomationLogs,
  handleListAutomationRules,
  handleRunAutomationsCron,
  handleGetWhatsAppStatus,
  handleToggleAutomationRule,
  handleWhatsAppAction,
} from '../automation-handlers';

function rule(overrides: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: 'rule-1',
    name: 'Inactivos',
    scope: 'global',
    trigger: { type: 'inactivity', config: { days: 15 } },
    channels: { whatsapp: true, email: false },
    actions: [{ id: 'a1', type: 'dynamic_message', config: {} }],
    isActive: true,
    tutorId: 'ary-test',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('automation rules handlers', () => {
  it('GET lista reglas del tutor', async () => {
    const res = await handleListAutomationRules('ary-test', {
      listRules: async (tutorId: string) => (tutorId === 'ary-test' ? [rule()] : []),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: [rule()] });
  });

  it('GET propaga 500 con success:false', async () => {
    const res = await handleListAutomationRules('ary-test', {
      listRules: async () => {
        throw new Error('db caída');
      },
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'db caída' });
  });

  it('POST inyecta tutorId y responde id', async () => {
    let saved: AutomationRule | undefined;
    const res = await handleCreateAutomationRule('ary-test', { name: 'R' }, {
      saveRule: async (r: AutomationRule) => {
        saved = r as AutomationRule;
        return 'new-id';
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { id: 'new-id' } });
    expect(saved?.tutorId).toBe('ary-test');
  });

  it('DELETE sin id → 400', async () => {
    const res = await handleDeleteAutomationRule('ary-test', null, {});
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, error: 'Falta el ID de la regla' });
  });

  it('DELETE responde success', async () => {
    const res = await handleDeleteAutomationRule('ary-test', 'rule-1', {
      removeRule: async () => true,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
  });

  it('PATCH pausa/activa regla y valida parámetros', async () => {
    const bad = await handleToggleAutomationRule('tutor-1', { id: 'rule-1' }, {});
    expect(bad.status).toBe(400);

    let toggled: { id: string; tutorId: string; isActive: boolean } | undefined;
    const okRes = await handleToggleAutomationRule(
      'tutor-1',
      { id: 'rule-1', isActive: false },
      {
        toggleRule: async (id, tutorId, isActive) => {
          toggled = { id, tutorId, isActive };
          return true;
        },
      },
    );
    expect(okRes.status).toBe(200);
    expect(toggled).toEqual({ id: 'rule-1', tutorId: 'tutor-1', isActive: false });
  });

  it('GET logs lista ejecuciones reales del tutor', async () => {
    const sampleLog: AutomationLog = {
      id: 'log-1',
      ruleId: 'rule-1',
      tutorId: 'tutor-1',
      studentId: 'st-1',
      studentName: 'Lucía',
      actionType: 'fixed_template',
      channel: 'email',
      status: 'success',
      summary: 'Correo encolado para Lucía',
      timestamp: 1000,
    };
    const res = await handleListAutomationLogs('tutor-1', 50, {
      listLogs: async () => [sampleLog],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: [sampleLog] });
  });
});

describe('whatsapp handlers', () => {
  it('GET responde estado', async () => {
    const res = await handleGetWhatsAppStatus('ary-test', {
      getStatus: async (tutorId: string) => ({ instanceName: `tutor-${tutorId}`, status: 'close' as const }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { instanceName: 'tutor-ary-test', status: 'close' },
    });
  });

  it('POST connect/disconnect/test_message', async () => {
    const connected = await handleWhatsAppAction('ary-test', { action: 'connect' }, {
      connect: async () => ({ instanceName: 'tutor-ary-test', status: 'connecting' as const }),
    });
    expect(connected.status).toBe(200);

    const bye = await handleWhatsAppAction('ary-test', { action: 'disconnect' }, {
      disconnect: async () => true,
    });
    expect(await bye.json()).toEqual({ success: true });

    const test = await handleWhatsAppAction('ary-test', { action: 'test_message', phone: '5491100000000' }, {
      send: async () => true,
    });
    expect(await test.json()).toEqual({ success: true });
  });

  it('POST test_message sin phone → 400', async () => {
    const res = await handleWhatsAppAction('ary-test', { action: 'test_message' }, {});
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, error: 'Número no provisto' });
  });

  it('POST acción inválida → 400', async () => {
    const res = await handleWhatsAppAction('ary-test', { action: 'otra' }, {});
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, error: 'Acción no válida' });
  });
});

describe('handleRunAutomationsCron', () => {
  const sampleCandidate = {
    student: {
      id: 'st-1',
      name: 'Juan Pérez',
      email: 'juan@test.com',
      phone: '5491100000000',
    },
    eventKey: 'inactivity:2026-12-02',
    variables: { Dias_Inactivo: 15 },
  };

  it('dispara mensaje de inactividad real desde candidatos y loguea success', async () => {
    const sent: { tutorId: string; phone: string; message: string }[] = [];
    const logs: AutomationLog[] = [];
    const res = await handleRunAutomationsCron({
      listActive: async () => [rule()],
      findTimeRuleCandidates: async () => [sampleCandidate],
      hasDedupeKey: async () => false,
      generateDynamicMessage: async () => 'Hola Juan, hace 15 días que no ingresás.',
      send: async (tutorId: string, phone: string, message: string) => {
        sent.push({ tutorId, phone, message });
        return true;
      },
      saveLog: async (log: AutomationLog) => {
        logs.push(log);
        return 'log-1';
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; message: string };
    expect(body.success).toBe(true);
    expect(body.message).toContain('Reglas procesadas: 1');
    expect(body.message).toContain('Acciones disparadas: 1');
    expect(sent.length).toBe(1);
    expect(logs[0]?.status).toBe('success');
  });

  it('fallo de envío WhatsApp se loguea como failed', async () => {
    const logs: AutomationLog[] = [];
    const res = await handleRunAutomationsCron({
      listActive: async () => [rule()],
      findTimeRuleCandidates: async () => [sampleCandidate],
      hasDedupeKey: async () => false,
      generateDynamicMessage: async () => 'Hola Juan!',
      send: async () => false,
      saveLog: async (log: AutomationLog) => {
        logs.push(log);
        return 'log-1';
      },
    });
    expect(res.status).toBe(200);
    expect(logs[0]?.status).toBe('failed');
  });

  it('saldo insuficiente en dynamic_message registra failed sin enviar mensaje', async () => {
    const sent: string[] = [];
    const logs: AutomationLog[] = [];
    const res = await handleRunAutomationsCron({
      listActive: async () => [rule()],
      findTimeRuleCandidates: async () => [sampleCandidate],
      hasDedupeKey: async () => false,
      generateDynamicMessage: async () => {
        throw new Error('SALDO_INSUFICIENTE: sin créditos IA');
      },
      send: async (_t, _p, msg) => {
        sent.push(msg);
        return true;
      },
      saveLog: async (log) => {
        logs.push(log);
        return 'log-fail';
      },
    });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(logs[0]?.status).toBe('failed');
    expect(logs[0]?.error).toContain('SALDO_INSUFICIENTE');
  });

  it('error crítico → 500 success:false', async () => {
    const res = await handleRunAutomationsCron({
      listActive: async () => {
        throw new Error('boom');
      },
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'boom' });
  });
});

