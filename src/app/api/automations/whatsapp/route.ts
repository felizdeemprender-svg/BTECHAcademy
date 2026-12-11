import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import { handleGetWhatsAppStatus, handleWhatsAppAction } from '@/lib/api/automation-handlers';

function resolveTargetTutorId(caller: { uid: string; isAdmin: boolean }, req: NextRequest): string {
  const queryTutorId = req.nextUrl.searchParams.get('tutorId')?.trim();
  if (caller.isAdmin && queryTutorId) return queryTutorId;
  return caller.uid;
}

export async function GET(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  return handleGetWhatsAppStatus(resolveTargetTutorId(caller, request));
}

export async function POST(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; phone?: unknown };
  return handleWhatsAppAction(resolveTargetTutorId(caller, request), body);
}
