import { NextRequest, NextResponse } from 'next/server';
import { CreateLeadUseCase } from '@/domain/leads/use-cases/create-lead-use-case';
import { GetLeadsUseCase } from '@/domain/leads/use-cases/get-leads-use-case';
import { AdminLeadRepository } from '@/data/firestore/admin-lead-repo';
import { adminDb } from '@/firebase/admin';
import { dispatchAutomationEventSafe } from '@/lib/automations/dispatch-server';

const repo = new AdminLeadRepository();
const createLeadUseCase = new CreateLeadUseCase(repo);
const getLeadsUseCase = new GetLeadsUseCase(repo);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, name, mentorId, courseId, landingId } = body;

    // Validación básica de anti-colisión, similar a lo que hacía createOrFindLead
    if (!email || !courseId) {
      return NextResponse.json({ error: 'Missing email or courseId' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 1. Verificar si ya existe para evitar duplicados (por landingId si viene, o por courseId)
    const existingSnap = landingId
      ? await adminDb.collection('leads')
          .where('studentEmail', '==', normalizedEmail)
          .where('landingId', '==', landingId)
          .limit(1)
          .get()
      : await adminDb.collection('leads')
          .where('studentEmail', '==', normalizedEmail)
          .where('courseId', '==', courseId)
          .limit(1)
          .get();

    if (!existingSnap.empty) {
      // Ya existe para esta landing, devolver el existente (actualizando nombre si faltaba)
      const existingDoc = existingSnap.docs[0];
      const existingData = existingDoc.data();
      if (name?.trim() && !existingData.studentName) {
        await existingDoc.ref.update({ studentName: name.trim(), name: name.trim() });
      }
      return NextResponse.json({ 
        lead: { id: existingDoc.id, ...existingData },
        wasExisting: true 
      });
    }

    // Preservar atribución anti-colisión de referido si ya existía lead en el mismo courseId
    let resolvedReferidoId = mentorId || null;
    if (landingId && courseId) {
      const sameCourseSnap = await adminDb.collection('leads')
        .where('studentEmail', '==', normalizedEmail)
        .where('courseId', '==', courseId)
        .limit(1)
        .get();
      if (!sameCourseSnap.empty) {
        const firstLead = sameCourseSnap.docs[0].data();
        if (firstLead?.referidoId || firstLead?.mentorId) {
          resolvedReferidoId = firstLead.referidoId || firstLead.mentorId;
        }
      }
    }

    // 2. Crear si no existe
    const data = {
      email: normalizedEmail,
      studentEmail: normalizedEmail, // Retrocompatibilidad
      studentName: name?.trim(),
      mentorId: resolvedReferidoId,
      referidoId: resolvedReferidoId, // Retrocompatibilidad
      courseId,
      landingId,
      status: 'pending'
    };

    const newId = await createLeadUseCase.execute({
      email: normalizedEmail,
      name,
      mentorId
    });

    // Actualizamos el documento con los campos extra
    await adminDb.collection('leads').doc(newId).update(data);

    // Disparar automatización landing_registration (no bloqueante)
    const effectiveMentorId = resolvedReferidoId || mentorId;
    if (effectiveMentorId) {
      let landingTitle = 'Nuestra Landing';
      if (landingId) {
        try {
          const spDoc = await adminDb.collection('salesPages').doc(landingId).get();
          if (spDoc.exists) landingTitle = (spDoc.data()?.title as string) || landingTitle;
        } catch {
          // non-critical
        }
      }
      await dispatchAutomationEventSafe({
        tutorId: effectiveMentorId,
        triggerType: 'landing_registration',
        targetId: landingId || courseId,
        eventKey: `landing_registration:${newId}`,
        student: {
          id: `lead_${newId}`,
          leadId: newId,
          name: name?.trim() || normalizedEmail.split('@')[0],
          email: normalizedEmail,
        },
        variables: {
          Nombre_Landing: landingTitle,
        },
      });
    }

    return NextResponse.json({
      lead: { id: newId, ...data },
      wasExisting: false
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    // Auth check here (simplified for this migration)
    const uid = req.headers.get('x-user-id') || '';
    const role = req.headers.get('x-user-role') || '';
    
    if (!uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const leads = await getLeadsUseCase.execute({
      uid,
      isAdmin: role === 'admin',
      isMentor: role === 'mentor' || role === 'tutor'
    });

    return NextResponse.json({ leads });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: error.message.includes('Unauthorized') ? 403 : 500 });
  }
}
