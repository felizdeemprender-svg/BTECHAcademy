/**
 * API — Handlers testeables de tutores (F1.3).
 * Rutas PÚBLICAS por contrato legacy: SIN `authenticateCaller`
 * (`tutors/*` nunca exigió token). Firma `(gateway, ...args)` como el
 * resto de handlers. Status y bodies legacy exactos (sin envelope
 * `{ data }`). `buildTutorResponse` se mueve TAL CUAL desde el route
 * (usa `getLandingStyle`/`resolveStyleBrand` locales; el style remoto
 * se lee por `TutorRepository`, solo cuando el registro local falla,
 * igual que antes).
 */
import { NextResponse } from 'next/server';

import { FirestoreCourseRepository } from '@/data/firestore/course-repo';
import { FirestorePaymentMethodRepository } from '@/data/firestore/payment-method-repo';
import { FirestoreTutorRepository } from '@/data/firestore/tutor-repo';
import type { FirestoreGateway } from '@/data/firestore/gateway';
import { getTutorStatus } from '@/domain/identity/use-cases/get-tutor-status';
import { listFeaturedTutors } from '@/domain/identity/use-cases/list-featured';
import { getTutorById } from '@/domain/identity/use-cases/get-tutor-by-id';
import { listPaymentOptions } from '@/domain/commerce/use-cases/list-payment-options';
import type { DomainError } from '@/domain/shared/errors';
import { getLandingStyle, resolveStyleBrand } from '@/lib/landing-styles';

function legacyDetails(error: DomainError): { status: number; body: Record<string, unknown> } | null {
  const details = error.details as { status?: unknown; body?: unknown } | undefined;
  if (details && typeof details.status === 'number' && typeof details.body === 'object' && details.body !== null) {
    return { status: details.status, body: details.body as Record<string, unknown> };
  }
  return null;
}

/** GET /api/tutors/[username]/status. `adminPath` replica `hasAdminCredentials()`. */
export async function handleGetTutorStatus(
  gateway: FirestoreGateway,
  username: string,
  adminPath = true,
): Promise<NextResponse> {
  try {
    const tutors = new FirestoreTutorRepository(gateway);
    const courses = new FirestoreCourseRepository(gateway);
    const result = await getTutorStatus(tutors, courses, { username, adminPath });
    if (!result.ok) {
      const { code } = result.error;
      const reason = (result.error.details as { reason?: string } | undefined)?.reason;
      if (code === 'NOT_FOUND' || code === 'VALIDATION') {
        return NextResponse.json({ error: 'Tutor not found', available: false, reason: 'not_found' }, { status: 404 });
      }
      if (code === 'FORBIDDEN' && reason === 'subscription_inactive') {
        return NextResponse.json(
          { error: 'Tutor subscription is not active', available: false, reason: 'subscription_inactive' },
          { status: 403 },
        );
      }
      if (code === 'FORBIDDEN' && reason === 'profile_private') {
        return NextResponse.json(
          { error: 'Tutor profile is not public', available: false, reason: 'profile_private' },
          { status: 403 },
        );
      }
      return NextResponse.json(
        { error: 'Failed to check tutor status', details: result.error.message, available: false, reason: 'server_error' },
        { status: 500 },
      );
    }

    const { tutorId, tutor, coursesCount } = result.value;
    return NextResponse.json(
      {
        available: true,
        tutor: await buildTutorResponse(
          tutorId,
          tutor.data,
          coursesCount,
          async (styleId) => {
            const style = await tutors.findLandingStyleById(styleId);
            return style ? style.data : null;
          },
          gateway,
        ),
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      },
    );
  } catch (error: unknown) {
    if (!adminPath) {
      return NextResponse.json(
        {
          error: 'No se puede consultar el perfil del tutor localmente sin service-account.json',
          available: false,
          reason: 'server_error',
        },
        { status: 412 },
      );
    }
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: 'Failed to check tutor status', details: message, available: false, reason: 'server_error' },
      { status: 500 },
    );
  }
}

/** GET /api/tutors/[username]/payment-options (`username` = mentorId/UID). */
export async function handleGetPaymentOptions(
  gateway: FirestoreGateway,
  mentorId: string,
  options?: { buyerCountry?: string; tutorCountry?: string },
): Promise<NextResponse> {
  if (!mentorId) {
    return NextResponse.json({ error: 'mentorId requerido' }, { status: 400 });
  }
  try {
    const payments = new FirestorePaymentMethodRepository(gateway);
    const result = await listPaymentOptions(payments, {
      mentorId,
      buyerCountry: options?.buyerCountry,
      tutorCountry: options?.tutorCountry,
    });
    if (!result.ok) {
      const details = legacyDetails(result.error);
      if (details) return NextResponse.json(details.body, { status: details.status });
      return NextResponse.json({ error: 'Error interno', methods: [] }, { status: 500 });
    }
    return NextResponse.json(
      { methods: result.value.methods },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      },
    );
  } catch (error: unknown) {
    console.error('[PaymentOptions] Error:', error);
    return NextResponse.json({ error: 'Error interno', methods: [] }, { status: 500 });
  }
}

/** GET /api/tutors/featured. */
export async function handleListFeaturedTutors(gateway: FirestoreGateway): Promise<NextResponse> {
  try {
    const tutors = new FirestoreTutorRepository(gateway);
    const result = await listFeaturedTutors(tutors, {});
    if (!result.ok) {
      return NextResponse.json({ error: 'Failed to fetch featured subscriptions' }, { status: 500 });
    }
    return NextResponse.json(
      {
        subscriptions: result.value.subscriptions.map((s) => ({
          id: s.id,
          tutorName: s.tutorName,
          ...s.subscription,
        })),
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      },
    );
  } catch (error: unknown) {
    console.error('Error fetching featured tutors:', error);
    return NextResponse.json({ error: 'Failed to fetch featured subscriptions' }, { status: 500 });
  }
}

/** GET /api/tutors/by-id/[id]. Solo info pública de branding. */
export async function handleGetTutorById(gateway: FirestoreGateway, id: string): Promise<NextResponse> {
  try {
    const tutors = new FirestoreTutorRepository(gateway);
    const result = await getTutorById(tutors, { id });
    if (!result.ok) {
      return NextResponse.json({ error: 'Tutor not found' }, { status: 404 });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tutor: any = result.value.tutor.data;
    return NextResponse.json(
      {
        displayName: tutor.displayName || tutor.email?.split('@')[0] || 'Mentor',
        photoURL: tutor.photoURL || '',
        username: tutor.username || '',
        profile: {
          bio: tutor.profile?.bio || '',
          socials: tutor.profile?.socials || {},
        },
        branding: tutor.profile?.branding || {},
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      },
    );
  } catch (error: unknown) {
    console.error('[API Tutor By ID] Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function buildTutorResponse(
  tutorId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tutor: any,
  coursesCount: number,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fetchStyle: (styleId: string) => Promise<any | null>,
  gateway?: FirestoreGateway,
) {
  const websiteConfig = tutor.profile?.websiteConfig || null;
  const styleId = websiteConfig?.styleId || 'classic';
  const brandName = websiteConfig?.brandName || null;

  // Brands propios del tutor (privados, solo para su web personal)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ownBrands: any[] = Array.isArray(tutor.profile?.brands) ? tutor.profile.brands : [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeOwnBrand = ownBrands.find((b: any) => b?.name === tutor.profile?.activeBrandName) || ownBrands[0] || null;

  // Resolver style + brand desde el sistema landingStyles (DTCG)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let style: any = getLandingStyle(styleId) || null;
  if (!style) {
    try {
      style = await fetchStyle(styleId);
    } catch { /* no-critical */ }
  }
  const systemBrand = resolveStyleBrand(style as never, brandName);

  const brand = activeOwnBrand || systemBrand;

  const layoutMode = brand?.tokens?.themeMode === 'dark' || brand?.tokens?.themeMode === 'glass'
    ? 'dark'
    : (tutor.profile?.branding?.layoutMode || 'light');

  // Multi-Tenant / Empresa Detection
  const isEnterprise = Boolean(
    (tutor.isEnterprise === true ||
      (Array.isArray(tutor.roles) && tutor.roles.includes('empresa')) ||
      tutor.companyRole === 'owner' ||
      tutor.subscription?.isEnterprise === true ||
      tutor.subscription?.planName === 'Empresas' ||
      tutor.subscription?.name === 'Empresas') &&
    tutor.companyRole !== 'tutor'
  );

  const isCompanyTutor = Boolean(
    !isEnterprise &&
    (tutor.companyRole === 'tutor' || (Boolean(tutor.companyId) && !tutor.roles?.includes('empresa')))
  );

  let companyData: {
    id: string;
    name: string;
    slug: string;
    slogan?: string;
    logoUrl?: string;
    website?: string;
    primaryColor?: string;
  } | null = null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const companyTutors: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let companyDoc: any = null;

  if ((isEnterprise || isCompanyTutor) && gateway) {
    try {
      // 1. Resolver documento de empresa
      companyDoc = tutor.companyId ? await gateway.getDoc('companies', tutor.companyId) : null;
      if (!companyDoc && isEnterprise) {
        const snap = await gateway.queryByField('companies', 'ownerId', tutorId, 1);
        companyDoc = snap.docs[0] || null;
      }

      if (companyDoc) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const cData = (companyDoc.data() || {}) as Record<string, any>;
        companyData = {
          id: companyDoc.id,
          name: cData.name || (isEnterprise ? tutor.displayName : 'Academia Institucional') || 'Academia Institucional',
          slug: cData.slug || (isEnterprise ? tutor.username : companyDoc.id) || companyDoc.id,
          slogan: cData.branding?.slogan || 'Organización Educativa Multi-Tenant & Centro de Formación Especializada',
          logoUrl: cData.branding?.logoUrl || (isEnterprise ? tutor.photoURL : '') || '',
          website: cData.branding?.website || '',
          primaryColor: activeOwnBrand?.palette?.primary
            || (cData.branding?.primaryColor && cData.branding.primaryColor !== '#00FF00' ? cData.branding.primaryColor : null)
            || brand?.palette?.primary 
            || '#1E40AF',
        };

        // 2. Si es Enterprise, leer tutores vinculados en /companies/{companyId}/tutors
        if (isEnterprise) {
          const tutorsSnap = await gateway.listSubDocs('companies', companyDoc.id, 'tutors');
          if (tutorsSnap && tutorsSnap.docs.length > 0) {
            for (const tDoc of tutorsSnap.docs) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const binding = (tDoc.data() || {}) as Record<string, any>;
              if (binding.status && binding.status !== 'active') continue;
              const bindingTutorId = (binding.tutorId as string) || tDoc.id;

              let tutorUserDoc = null;
              try {
                tutorUserDoc = await gateway.getDoc('users', bindingTutorId);
              } catch { /* non-critical */ }

              // Si el binding se creó por invitación/email (docId != Firebase Auth UID), resolver el perfil real por email o username
              if (!tutorUserDoc && typeof binding.email === 'string' && binding.email.trim()) {
                try {
                  const rawEmail = binding.email.trim();
                  const byEmail = await gateway.queryByField('users', 'email', rawEmail, 1);
                  tutorUserDoc = byEmail.docs[0] || null;
                  if (!tutorUserDoc && rawEmail.toLowerCase() !== rawEmail) {
                    const byLower = await gateway.queryByField('users', 'email', rawEmail.toLowerCase(), 1);
                    tutorUserDoc = byLower.docs[0] || null;
                  }
                } catch { /* non-critical */ }
              }
              if (!tutorUserDoc && typeof binding.username === 'string' && binding.username.trim()) {
                try {
                  const byUsername = await gateway.queryByField('users', 'username', binding.username.trim(), 1);
                  tutorUserDoc = byUsername.docs[0] || null;
                } catch { /* non-critical */ }
              }

              const resolvedUid = tutorUserDoc?.id || bindingTutorId;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const userData = (tutorUserDoc?.data() || {}) as Record<string, any>;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const wc = (userData.profile?.websiteConfig || {}) as Record<string, any>;

              const rawPilares = Array.isArray(wc.pilares)
                ? wc.pilares
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .filter((p: any) => typeof p?.titulo === 'string' && p.titulo.trim())
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .map((p: any) => ({
                      titulo: String(p.titulo).trim(),
                      descripcion: typeof p.descripcion === 'string' ? p.descripcion.trim() : '',
                      imageUrl: typeof p.imageUrl === 'string' ? p.imageUrl : undefined,
                    }))
                : [];

              const rawBadges = Array.isArray(wc.badges)
                ? wc.badges
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .filter((b: any) => typeof b?.label === 'string' && b.label.trim())
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .map((b: any) => ({
                      label: String(b.label).trim(),
                      description: typeof b.description === 'string' ? b.description.trim() : '',
                    }))
                : [];

              const explicitExpertise: string[] =
                Array.isArray(userData.expertise) && userData.expertise.length > 0
                  ? userData.expertise
                  : (Array.isArray(userData.profile?.expertise) && userData.profile.expertise.length > 0
                      ? userData.profile.expertise
                      : []);

              const derivedExpertise: string[] =
                explicitExpertise.length > 0
                  ? explicitExpertise
                  : rawPilares.length > 0
                    ? rawPilares.map((p: { titulo: string }) => p.titulo).slice(0, 3)
                    : rawBadges.length > 0
                      ? rawBadges.map((b: { label: string }) => b.label).slice(0, 3)
                      : ['Educación', 'Mentoría'];

              const resolvedBio =
                (typeof wc.aboutUs === 'string' && wc.aboutUs.trim()) ||
                (typeof wc.subheadline === 'string' && wc.subheadline.trim()) ||
                (typeof userData.profile?.bio === 'string' && userData.profile.bio.trim()) ||
                (typeof userData.bio === 'string' && userData.bio.trim()) ||
                (typeof binding.bio === 'string' && binding.bio.trim()) ||
                'Docente especializado y miembro del equipo académico.';

              const resolvedUsername =
                (typeof userData.username === 'string' && userData.username.trim()) ||
                (typeof binding.username === 'string' && binding.username.trim()) ||
                resolvedUid;

              companyTutors.push({
                id: resolvedUid,
                username: resolvedUsername,
                displayName: userData.displayName || binding.displayName || userData.email?.split('@')[0] || 'Tutor Docente',
                email: userData.email || binding.email || '',
                photo: userData.photoURL || binding.photo || '',
                headline: typeof wc.headline === 'string' ? wc.headline.trim() : '',
                subheadline: typeof wc.subheadline === 'string' ? wc.subheadline.trim() : '',
                mission: typeof wc.mission === 'string' ? wc.mission.trim() : '',
                bio: resolvedBio,
                pilares: rawPilares,
                badges: rawBadges,
                expertise: derivedExpertise,
                assignedStudentsCount: binding.assignedStudentsCount || 0,
                status: binding.status || 'active',
                permissions: binding.permissions || {},
                hasPublicPage: Boolean(
                  typeof userData.username === 'string' &&
                  userData.username.trim() &&
                  userData.profile?.publicProfile?.enabled !== false
                ),
              });
            }
          }
        }
    }
  } catch (err) {
    console.warn('[buildTutorResponse] Error resolviendo info de empresa:', err);
  }
}

  return {
    id: tutorId,
    username: tutor.username,
    displayName: tutor.displayName || tutor.email?.split('@')[0],
    photo: tutor.photoURL || `https://loremflickr.com/200/200/person,professional?lock=${tutorId}`,
    bio: tutor.profile?.bio || tutor.bio || '',
    expertise: tutor.expertise || tutor.profile?.expertise || [],
    location: tutor.location || tutor.profile?.location || '',
    email: tutor.email || '',
    isEnterprise,
    isCompanyTutor,
    company: companyData,
    companyTutors,
    socialLinks: {
      website: tutor.profile?.socials?.website || '',
      linkedin: tutor.profile?.socials?.linkedin || '',
      twitter: tutor.profile?.socials?.twitter || '',
      instagram: tutor.profile?.socials?.instagram || '',
      youtube: tutor.profile?.socials?.youtube || '',
      tiktok: tutor.profile?.socials?.tiktok || '',
      whatsapp: tutor.profile?.socials?.whatsapp || '',
      phone: tutor.profile?.socials?.phone || '',
      calendly: tutor.profile?.socials?.calendly || '',
    },
    stats: {
      totalStudents: tutor.stats?.totalStudents || 0,
      totalCourses: coursesCount,
      avgRating: tutor.stats?.avgRating || 4.5,
      totalHours: tutor.stats?.totalHours || 0
    },
    subscription: tutor.subscription || { status: 'active', plan: 'free' },
    publicProfile: (tutor.profile as any)?.publicProfile || {
      enabled: true,
      showStats: true,
      showContact: true,
      allowPublicCourses: true
    },
    branding: {
      primaryColor: activeOwnBrand?.palette?.primary 
        || (companyData?.primaryColor && companyData.primaryColor !== '#00FF00' ? companyData.primaryColor : null)
        || brand?.palette?.primary 
        || tutor.profile?.branding?.primaryColor 
        || '#1E40AF',
      logoUrl: (isEnterprise ? companyData?.logoUrl : tutor.profile?.branding?.logoUrl) || companyData?.logoUrl || '',
      layoutMode
    },
    brand: brand || null,
    ownBrands,
    activeBrandName: tutor.profile?.activeBrandName || (ownBrands[0]?.name || ''),
    styleId,
    websiteConfig: (websiteConfig && websiteConfig.headline ? websiteConfig : null)
      || (isEnterprise && companyDoc ? (companyDoc.data() as any)?.websiteConfig : null)
      || websiteConfig
  };
}
