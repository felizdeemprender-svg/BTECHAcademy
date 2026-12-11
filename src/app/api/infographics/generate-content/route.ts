import { NextRequest, NextResponse } from 'next/server';
import { authenticateCaller } from '@/lib/api/mentor-auth';
import {
  generateInfographicContent,
  GenerateInfographicContentInputSchema,
} from '@/ai/flows/generate-infographic-content';

export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateCaller(req);
    if (!caller) {
      return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = GenerateInfographicContentInputSchema.safeParse({
      ...body,
      tutorId: caller.uid,
      tutorRole: caller.isAdmin ? 'admin' : 'mentor',
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Datos inválidos para generar infografía', issues: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const output = await generateInfographicContent(parsed.data);
    return NextResponse.json({ success: true, data: output });
  } catch (err: any) {
    const msg = err?.message || 'Error generando contenido de infografía';
    const status = msg.includes('SALDO_INSUFICIENTE') ? 402 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
