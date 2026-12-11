/**
 * API — Handlers testeables del detalle del programa (sesiones/tareas).
 * Authz: el programa debe pertenecer al llamante o ser admin.
 */
import { NextResponse } from 'next/server';

import {
  addAdditionalSession,
  assignTask,
  listProgramSessions,
  removeTask,
  saveSession,
  submitTask,
  updateTaskProgress,
} from '@/domain/mentoring/use-cases/program-detail';
import { FirestoreMentoringProgramRepository } from '@/data/firestore/program-repo';
import { FirestoreSessionRepository } from '@/data/firestore/session-repo';
import { FirestoreTaskRepository } from '@/data/firestore/task-repo';
import type { FirestoreGateway } from '@/data/firestore/gateway';

import { canAccessMentorData, type Caller } from './mentor-auth';
import { forbidden, toApiResponse, unauthorized } from './results';
import type { AutomationEventInput } from '@/domain/automations/dispatch-event';
import { dispatchAutomationEventSafe } from '@/lib/automations/dispatch-server';

export type AutomationDispatcher = (event: AutomationEventInput) => Promise<unknown>;

export type AccessLevel = 'manage' | 'submit';

function notFoundResponse(programId: string): NextResponse {
  return NextResponse.json({ error: `Mentoría ${programId} no encontrada` }, { status: 404 });
}

/**
 * Alumno inscripto (grupales): enrollment con courseId/productId == programa
 * y studentId o inviteEmail coincidentes.
 */
async function isEnrolledStudent(
  gateway: FirestoreGateway,
  callerUid: string,
  programId: string,
): Promise<boolean> {
  const userSnap = await gateway.getDoc('users', callerUid);
  const email = (userSnap?.data()?.email as string | undefined)?.toLowerCase().trim() ?? '';
  for (const field of ['courseId', 'productId']) {
    const snap = await gateway.queryByField('enrollments', field, programId);
    for (const d of snap.docs) {
      const raw = d.data();
      if (!raw) continue;
      if (raw.studentId === callerUid) return true;
      const invite = typeof raw.inviteEmail === 'string' ? raw.inviteEmail.toLowerCase().trim() : '';
      if (email && invite && invite === email) return true;
    }
  }
  return false;
}

async function requireProgramAccess(
  gateway: FirestoreGateway,
  caller: Caller,
  programId: string,
  level: AccessLevel,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const programs = new FirestoreMentoringProgramRepository(gateway);
  const existing = await programs.findById(programId);
  if (!existing) {
    return { ok: false, response: notFoundResponse(programId) };
  }
  if (caller.isAdmin || existing.mentorId === caller.uid) return { ok: true };
  if (level === 'manage') return { ok: false, response: forbidden() };
  if (existing.studentId && existing.studentId === caller.uid) return { ok: true };
  if (await isEnrolledStudent(gateway, caller.uid, programId)) return { ok: true };
  return { ok: false, response: forbidden() };
}

async function requireOwnership(
  gateway: FirestoreGateway,
  caller: Caller,
  programId: string,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  return requireProgramAccess(gateway, caller, programId, 'manage');
}

async function requireReadOrSubmit(
  gateway: FirestoreGateway,
  caller: Caller,
  programId: string,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  return requireProgramAccess(gateway, caller, programId, 'submit');
}

function repos(gateway: FirestoreGateway) {
  return {
    programs: new FirestoreMentoringProgramRepository(gateway),
    sessions: new FirestoreSessionRepository(gateway),
    tasks: new FirestoreTaskRepository(gateway),
  };
}

export async function handleGetProgram(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const access = await requireReadOrSubmit(gateway, caller, programId);
  if (!access.ok) return access.response;
  const { programs } = repos(gateway);
  return NextResponse.json({ data: await programs.findById(programId) });
}

export async function handleListSessions(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireReadOrSubmit(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, sessions } = repos(gateway);
  return toApiResponse(await listProgramSessions(programs, sessions, programId));
}

export async function handleSaveSession(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
  body: unknown,
  dispatchEvent: AutomationDispatcher = dispatchAutomationEventSafe,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireOwnership(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, sessions } = repos(gateway);
  const result = await saveSession(programs, sessions, { ...(body as object), programId });
  if (result.ok) {
    try {
      const program = await programs.findById(programId);
      const raw = (body ?? {}) as Record<string, any>;
      if (program?.mentorId && program.studentId) {
        const isClosed = Boolean(raw.isCompleted) || raw.status === 'completed' || raw.status === 'closed';
        const hasSchedule = Boolean(raw.date || raw.scheduledAt);
        if (isClosed || hasSchedule) {
          const sessionId = String(raw.sessionId || (result.value as any)?.id || raw.id || 'session');
          await dispatchEvent({
            tutorId: program.mentorId,
            triggerType: isClosed ? 'session_closed' : 'session_scheduled',
            targetId: programId,
            eventKey: `${isClosed ? 'session_closed' : 'session_scheduled'}:${sessionId}`,
            student: {
              id: program.studentId,
              name: (program as any).studentName || 'Alumno',
              email: (program as any).studentEmail,
            },
            variables: {
              Fecha: raw.date || '',
              Hora: raw.time || '',
              Link_Calendar: raw.calendarEventLink || raw.meetingLink || raw.calendarLink || '',
            },
          });
        }
      }
    } catch {
      // non-blocking
    }
  }
  return toApiResponse(result);
}

export async function handleAddSession(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireOwnership(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, sessions } = repos(gateway);
  return toApiResponse(await addAdditionalSession(programs, sessions, programId));
}

export async function handleListTasks(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireReadOrSubmit(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { tasks } = repos(gateway);
  return NextResponse.json({ data: await tasks.listByProgram(programId) });
}

export async function handleListProgramEnrollments(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const access = await requireReadOrSubmit(gateway, caller, programId);
  if (!access.ok) return access.response;
  const [snap1, snap2] = await Promise.all([
    gateway.queryByField('enrollments', 'productId', programId),
    gateway.queryByField('enrollments', 'courseId', programId),
  ]);
  const map = new Map<string, Record<string, unknown>>();
  for (const d of [...snap1.docs, ...snap2.docs]) {
    const raw = d.data();
    if (raw) map.set(d.id, { id: d.id, ...raw });
  }
  return NextResponse.json({ data: Array.from(map.values()) });
}

export async function handleAssignTask(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
  body: unknown,
  dispatchEvent: AutomationDispatcher = dispatchAutomationEventSafe,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireOwnership(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, tasks } = repos(gateway);
  const result = await assignTask(programs, tasks, programId, body);
  if (result.ok) {
    try {
      const program = await programs.findById(programId);
      const raw = (body ?? {}) as Record<string, any>;
      const taskId = String((result.value as any)?.id || 'task');
      const studentId = raw.studentId || program?.studentId;
      if (program?.mentorId && studentId) {
        await dispatchEvent({
          tutorId: program.mentorId,
          triggerType: 'task_assigned',
          targetId: programId,
          eventKey: `task_assigned:${taskId}`,
          student: {
            id: studentId,
            name: raw.studentName || (program as any).studentName || 'Alumno',
            email: raw.studentEmail || (program as any).studentEmail,
          },
          variables: {
            Nombre_Tarea: raw.title || (result.value as any)?.title || 'Nueva tarea',
          },
        });
      }
    } catch {
      // non-blocking
    }
  }
  return toApiResponse(result);
}

export async function handleSubmitTask(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
  taskId: string,
  body: unknown,
  dispatchEvent: AutomationDispatcher = dispatchAutomationEventSafe,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireReadOrSubmit(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, tasks } = repos(gateway);
  const result = await submitTask(programs, tasks, programId, taskId, body);
  if (result.ok) {
    try {
      const program = await programs.findById(programId);
      const taskList = await tasks.listByProgram(programId);
      const task = taskList.find((t) => t.id === taskId);
      const raw = (body ?? {}) as Record<string, any>;
      const studentId = program?.studentId || caller.uid;
      if (program?.mentorId && studentId) {
        const userSnap = await gateway.getDoc('users', studentId).catch(() => null);
        const u = userSnap?.data() || {};
        await dispatchEvent({
          tutorId: program.mentorId,
          triggerType: 'task_completed',
          targetId: programId,
          eventKey: `task_completed:${taskId}`,
          student: {
            id: studentId,
            name: (u.displayName as string) || (program as any).studentName || 'Alumno',
            email: (u.email as string) || (program as any).studentEmail,
            phone: (u.phone as string) || (u.whatsapp as string),
          },
          variables: {
            Nombre_Tarea: (task as any)?.title || raw.title || 'Tarea completada',
            Nota_Promedio: typeof raw.score === 'number' ? raw.score : (task as any)?.score,
          },
        });
      }
    } catch {
      // non-blocking
    }
  }
  return toApiResponse(result);
}

export async function handleDeleteTask(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
  taskId: string,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireOwnership(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const { programs, tasks } = repos(gateway);
  return toApiResponse(await removeTask(programs, tasks, programId, taskId));
}

export async function handleTaskProgress(
  gateway: FirestoreGateway,
  caller: Caller | null,
  programId: string,
  taskId: string,
  body: unknown,
  dispatchEvent: AutomationDispatcher = dispatchAutomationEventSafe,
): Promise<NextResponse> {
  if (!caller) return unauthorized();
  const owned = await requireOwnership(gateway, caller, programId);
  if (!owned.ok) return owned.response;
  const patch = (body ?? {}) as { progress?: number; status?: 'pending' | 'completed' };
  const progressValue = typeof patch.progress === 'number' ? patch.progress : 0;
  const statusValue = patch.status === 'completed' ? 'completed' : 'pending';
  const { programs, tasks } = repos(gateway);
  const result = await updateTaskProgress(
    programs,
    tasks,
    programId,
    taskId,
    progressValue,
    statusValue,
  );
  if (result.ok && (statusValue === 'completed' || progressValue >= 100)) {
    try {
      const program = await programs.findById(programId);
      const taskList = await tasks.listByProgram(programId);
      const task = taskList.find((t) => t.id === taskId);
      const studentId = program?.studentId;
      if (program?.mentorId && studentId) {
        const userSnap = await gateway.getDoc('users', studentId).catch(() => null);
        const u = userSnap?.data() || {};
        await dispatchEvent({
          tutorId: program.mentorId,
          triggerType: 'task_completed',
          targetId: programId,
          eventKey: `task_completed:${taskId}`,
          student: {
            id: studentId,
            name: (u.displayName as string) || (program as any).studentName || 'Alumno',
            email: (u.email as string) || (program as any).studentEmail,
            phone: (u.phone as string) || (u.whatsapp as string),
          },
          variables: {
            Nombre_Tarea: (task as any)?.title || 'Tarea completada',
          },
        });
      }
    } catch {
      // non-blocking
    }
  }
  return toApiResponse(result);
}
