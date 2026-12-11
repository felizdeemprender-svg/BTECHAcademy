import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import { handleListAutomationLogs } from '@/lib/api/automation-handlers';

export async function GET(request: NextRequest) {
  const caller = await authenticateCaller(request);
  if (!caller) {
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
  }
  const queryTutorId = request.nextUrl.searchParams.get('tutorId')?.trim();
  const tutorId = caller.isAdmin && queryTutorId ? queryTutorId : caller.uid;
  const limitParam = Number(request.nextUrl.searchParams.get('limit') || '100');
  const limitCount = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 100;

  return handleListAutomationLogs(tutorId, limitCount);
}
