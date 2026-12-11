import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import {
  handleCreateAutomationRule,
  handleDeleteAutomationRule,
  handleListAutomationRules,
  handleToggleAutomationRule,
} from '@/lib/api/automation-handlers';

function resolveTargetTutorId(caller: { uid: string; isAdmin: boolean }, req: NextRequest): string {
  const queryTutorId = req.nextUrl.searchParams.get('tutorId')?.trim();
  if (caller.isAdmin && queryTutorId) return queryTutorId;
  return caller.uid;
}

// GET: Listar reglas del tutor autenticado
export async function GET(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  return handleListAutomationRules(resolveTargetTutorId(caller, request));
}

// POST: Crear o actualizar regla
export async function POST(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  return handleCreateAutomationRule(resolveTargetTutorId(caller, request), body);
}

// PATCH: Pausar/activar regla del tutor autenticado
export async function PATCH(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { id?: string; isActive?: boolean };
  return handleToggleAutomationRule(resolveTargetTutorId(caller, request), body);
}

// DELETE: Eliminar regla del tutor autenticado
export async function DELETE(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  const ruleId = request.nextUrl.searchParams.get('id');
  return handleDeleteAutomationRule(resolveTargetTutorId(caller, request), ruleId);
}
