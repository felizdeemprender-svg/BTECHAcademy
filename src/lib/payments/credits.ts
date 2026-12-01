import { adminDb } from '@/firebase/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { isCompanyTutorProfile } from '@/domain/company';

export interface CostBreakdown {
  providerCost: number;
  billedCost: number;
}

export interface ResolvedBillingAccount {
  billingUid: string | null;
  billingUserData: Record<string, any> | undefined;
  isCorporateTutor: boolean;
  companyId: string | null;
}

/**
 * Resuelve la cuenta canónica de facturación de créditos IA para un UID dado.
 *
 * Regla de aislamiento estricto:
 * - Si el usuario es un tutor dependiente de empresa (`isCompanyTutorProfile`),
 *   usa EXCLUSIVAMENTE los créditos de la empresa titular (`companies/{companyId}.ownerId`).
 *   Nunca consulta ni mezcla créditos individuales del tutor.
 * - Si el usuario es particular, titular de empresa o admin, usa su propia cuenta.
 */
export async function resolveCreditsBillingAccount(uid: string): Promise<ResolvedBillingAccount> {
  const userSnap = await adminDb.collection('users').doc(uid).get();
  const userData = userSnap.data();

  if (!isCompanyTutorProfile(userData)) {
    return {
      billingUid: uid,
      billingUserData: userData,
      isCorporateTutor: false,
      companyId: userData?.companyId || null,
    };
  }

  const companyId: string | null = userData?.companyId || null;
  if (!companyId) {
    return {
      billingUid: null,
      billingUserData: undefined,
      isCorporateTutor: true,
      companyId: null,
    };
  }

  const companySnap = await adminDb.collection('companies').doc(companyId).get();
  const companyData = companySnap.data();
  const ownerId: string | null = companyData?.ownerId || (companyId !== uid ? companyId : null);

  if (!ownerId) {
    return {
      billingUid: null,
      billingUserData: undefined,
      isCorporateTutor: true,
      companyId,
    };
  }

  const ownerSnap = await adminDb.collection('users').doc(ownerId).get();
  return {
    billingUid: ownerId,
    billingUserData: ownerSnap.data(),
    isCorporateTutor: true,
    companyId,
  };
}

/**
 * Calcula el costo en créditos de una operación.
 */
export async function calculateGeminiCost(tokens: number): Promise<CostBreakdown> {
  const pricingSnap = await adminDb.collection('config').doc('ai_pricing').get();
  const pricing = pricingSnap.data() || {};
  
  const baseCost = pricing.geminiPricePerMillionTokens || 0.3;
  const markup = pricing.geminiMarkupPercentage || 30;

  const rawProviderCost = (tokens / 1000000) * baseCost;
  const pricePerMillion = baseCost * (1 + markup / 100);
  const rawBilledCost = (tokens / 1000000) * pricePerMillion;
  
  return {
    providerCost: Number(rawProviderCost.toFixed(5)),
    billedCost: Number(rawBilledCost.toFixed(5))
  };
}

/**
 * Calcula el costo en créditos de un Embedding.
 */
export async function calculateEmbeddingCost(tokens: number): Promise<CostBreakdown> {
  const pricingSnap = await adminDb.collection('config').doc('ai_pricing').get();
  const pricing = pricingSnap.data() || {};
  
  // Precio base específico para embeddings de Google (por millón de tokens)
  const baseCost = pricing.embeddingPricePerMillionTokens || 0.02; // Google's embedding model is typically much cheaper (e.g. 0.02)
  const markup = pricing.embeddingMarkupPercentage || 30;

  const rawProviderCost = (tokens / 1000000) * baseCost;
  const pricePerMillion = baseCost * (1 + markup / 100);
  const rawBilledCost = (tokens / 1000000) * pricePerMillion;
  
  return {
    providerCost: Number(rawProviderCost.toFixed(5)),
    billedCost: Number(rawBilledCost.toFixed(5))
  };
}

/**
 * Calcula el costo de un renderizado de video por minuto.
 */
export async function calculateVideoCost(durationSeconds: number, engine: 'ffmpeg' | 'omni' = 'ffmpeg'): Promise<CostBreakdown> {
  const pricingSnap = await adminDb.collection('config').doc('ai_pricing').get();
  const pricing = pricingSnap.data() || {};
  
  const minutes = durationSeconds / 60;
  
  // Costo base FFmpeg (Ensamble / Render Clásico)
  const ffmpegBasePrice = pricing.videoPricePerMinute || 0.60;
  const ffmpegMarkup = 1 + (pricing.videoMarkupPercentage || 50) / 100;
  const ffmpegProviderCost = minutes * ffmpegBasePrice;
  const ffmpegBilledCost = minutes * ffmpegBasePrice * ffmpegMarkup;
  
  if (engine === 'omni') {
    // Costo de la generación de Inteligencia Artificial (Omni/Vertex)
    const omniBasePrice = pricing.omniPricePerMinute || 1.00; // default 1 USD/min
    const omniMarkup = 1 + (pricing.omniMarkupPercentage || 10) / 100;
    
    const omniProviderCost = minutes * omniBasePrice;
    const omniBilledCost = minutes * omniBasePrice * omniMarkup;
    
    // Total = IA + Ensamble
    const totalProviderCost = omniProviderCost + ffmpegProviderCost;
    const totalBilledCost = omniBilledCost + ffmpegBilledCost;
    return {
      providerCost: Number(totalProviderCost.toFixed(4)),
      billedCost: Number(totalBilledCost.toFixed(4))
    };
  }
  
  return {
    providerCost: Number(ffmpegProviderCost.toFixed(4)),
    billedCost: Number(ffmpegBilledCost.toFixed(4))
  };
}

/**
 * Calcula el costo de TTS por caracteres.
 */
export async function calculateTTSCost(characters: number, voiceId: string = 'mateo', provider: string = 'edge-tts'): Promise<CostBreakdown> {
  const pricingSnap = await adminDb.collection('config').doc('ai_pricing').get();
  const pricing = pricingSnap.data() || {};
  
  // Voces de Edge TTS (Microsoft Edge Neural: protocolo libre de API, con tarifa proporcional de infraestructura/cómputo)
  const isEdgeTts = provider === 'edge-tts' || 
    voiceId.includes('Neural') || 
    voiceId.includes('-') || 
    ['mateo', 'elena', 'carlos', 'tomas', 'diego', 'dalia', 'sofia', 'jorge', 'alvaro', 'elvira', 'ximena', 'paloma', 'alonso', 'gonzalo', 'salome'].includes(voiceId.toLowerCase());

  if (isEdgeTts) {
    // Proporcional de cómputo, servidor y ancho de banda (análogo a FFmpeg)
    const edgeBasePrice = pricing.edgeTtsPricePerMillionChars ?? 2.00; // $2.00 USD base por millón de caracteres
    const edgeMarkup = 1 + (pricing.edgeTtsMarkupPercentage ?? 50) / 100; // 50% de markup
    const rawProviderCost = (characters / 1000000) * edgeBasePrice;
    const rawBilledCost = rawProviderCost * edgeMarkup;

    return {
      providerCost: Number(rawProviderCost.toFixed(5)),
      billedCost: Number(rawBilledCost.toFixed(5))
    };
  }

  // Voces pagas externas (Google Cloud / ElevenLabs de pago)
  const baseCost = pricing.ttsPricePerMillionChars || 15;
  const markup = pricing.ttsMarkupPercentage || 40;

  const rawProviderCost = (characters / 1000000) * baseCost;
  const pricePerMillion = baseCost * (1 + markup / 100);
  const rawBilledCost = (characters / 1000000) * pricePerMillion;
  
  return {
    providerCost: Number(rawProviderCost.toFixed(5)),
    billedCost: Number(rawBilledCost.toFixed(5))
  };
}

/**
 * Calcula el costo de generación de imágenes (SDXL).
 */
export async function calculateImageCost(count: number = 1): Promise<CostBreakdown> {
  const pricingSnap = await adminDb.collection('config').doc('ai_pricing').get();
  const pricing = pricingSnap.data() || {};
  
  const baseCost = pricing.imagePricePerHundred || 3;
  const markup = pricing.imageMarkupPercentage || 50;

  const rawProviderCost = (count / 100) * baseCost;
  const pricePer100 = baseCost * (1 + markup / 100);
  const rawBilledCost = (count / 100) * pricePer100;
  
  return {
    providerCost: Number(rawProviderCost.toFixed(4)),
    billedCost: Number(rawBilledCost.toFixed(4))
  };
}

/**
 * Deduce créditos y registra la auditoría según el ROL.
 */
export async function deductCredits(
  uid: string, 
  amountOrBreakdown: number | CostBreakdown, 
  action: string, 
  contextRole: string = 'mentor',
  ownerUid?: string
) {
  try {
    const batch = adminDb.batch();
    const rawTargetUid = ownerUid || uid;
    const actorUid = uid || rawTargetUid;

    const resolved = rawTargetUid
      ? await resolveCreditsBillingAccount(rawTargetUid)
      : { billingUid: null, billingUserData: undefined, isCorporateTutor: false, companyId: null };

    const targetUid = resolved.billingUid || rawTargetUid;
    const isStudentDelegated = contextRole === 'alumno' && !!ownerUid;
    const isReferential = (!!ownerUid && ownerUid !== actorUid) || (resolved.isCorporateTutor && targetUid !== actorUid);

    // Resolve billed cost vs provider cost
    const amount = typeof amountOrBreakdown === 'number' ? amountOrBreakdown : amountOrBreakdown.billedCost;
    const providerCost = typeof amountOrBreakdown === 'number' ? 0 : amountOrBreakdown.providerCost;
    const profit = amount - providerCost;

    // 1. Auditoría Global (Auto-borrado en 90 días via TTL)
    const auditRef = adminDb.collection('ai_audit_logs').doc();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (90 * 24 * 60 * 60 * 1000)); // +90 días

    batch.set(auditRef, {
      actorUid: actorUid,
      targetUid: targetUid,
      role: contextRole,
      action: action,
      amount: amount,
      providerCost: providerCost,
      profit: profit,
      isReferential: isReferential,
      isCorporateBilling: resolved.isCorporateTutor,
      ...(resolved.companyId ? { companyId: resolved.companyId } : {}),
      timestamp: FieldValue.serverTimestamp(),
      expiresAt: expiresAt // Google borrará esto gratis en 90 días
    });

    // 2. Registro en el historial del usuario (Visible para ellos, auto-borrado en 90 días)
    const transactionsRef = adminDb.collection('users').doc(actorUid).collection('ai_transactions');
    batch.set(transactionsRef.doc(), {
      amount,
      action,
      role: contextRole,
      isReferential,
      isCorporateBilling: resolved.isCorporateTutor,
      billedToUid: targetUid,
      ...(resolved.companyId ? { companyId: resolved.companyId } : {}),
      timestamp: FieldValue.serverTimestamp(),
      expiresAt: expiresAt
    });

    // 2.5 Registro de consumo diario permanente (Para gráficas históricas sin TTL)
    const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
    const dailyRef = adminDb.collection('users').doc(targetUid).collection('ai_usage_daily').doc(dateStr);
    
    let category = 'text';
    const actionLower = action.toLowerCase();
    
    if (isStudentDelegated || (isReferential && !resolved.isCorporateTutor)) {
      category = 'alumnos';
    } else {
      if (actionLower.includes('image')) category = 'image';
      else if (actionLower.includes('video')) category = 'video';
      else if (actionLower.includes('audio') || actionLower.includes('tts') || actionLower.includes('voice')) category = 'audio';
    }

    batch.set(dailyRef, {
      timestamp: FieldValue.serverTimestamp(),
      date: dateStr,
      total: FieldValue.increment(amount),
      [category]: FieldValue.increment(amount)
    }, { merge: true });

    // 3. Cobro real
    if (contextRole === 'admin' && !ownerUid) {
      // Los administradores no pagan por su propio consumo personal
      console.log(`>>> [BILLING] Consumo de Admin (Gratis): ${action}`);
    } else if (resolved.billingUid) {
      const targetRef = adminDb.collection('users').doc(resolved.billingUid);
      const userData = resolved.billingUserData;
      
      const subQuotas = userData?.subscription?.aiQuotas;
      const subAvailable = subQuotas ? (subQuotas.totalCredits || 0) - (subQuotas.usedCredits || 0) : 0;

      if (subAvailable >= amount) {
        // Prioridad 1: Suscripción
        batch.update(targetRef, {
          'subscription.aiQuotas.usedCredits': FieldValue.increment(amount),
          'credits.lastUsed': FieldValue.serverTimestamp()
        });
      } else if (subAvailable > 0) {
        // Prioridad 1.5: Agotar Suscripción y descontar el resto del Saldo Extra
        const remainder = amount - subAvailable;
        batch.update(targetRef, {
          'subscription.aiQuotas.usedCredits': FieldValue.increment(subAvailable),
          'credits.balance': FieldValue.increment(-remainder),
          'credits.lastUsed': FieldValue.serverTimestamp()
        });
      } else {
        // Prioridad 2: Saldo Extra
        batch.update(targetRef, {
          'credits.balance': FieldValue.increment(-amount),
          'credits.lastUsed': FieldValue.serverTimestamp()
        });
      }

      if (isReferential) {
        // Trackear cuánto le ha costado a la cuenta titular vía alumnos o tutores corporativos
        batch.update(targetRef, {
          'credits.referentialUsage': FieldValue.increment(amount)
        });
      }
    }

    await batch.commit();
    return true;
  } catch (error) {
    console.error('[Billing] Error:', error);
    return false;
  }
}

/**
 * Verifica si un usuario (o la empresa titular si es tutor corporativo) tiene saldo suficiente.
 */
export async function checkSufficientCredits(
  uid: string,
  requiredAmount: number,
  contextRole: string = 'mentor'
): Promise<{ ok: boolean; balance: number; billingUid?: string | null; isCorporateTutor?: boolean }> {
  try {
    const resolved = await resolveCreditsBillingAccount(uid);

    if (!resolved.billingUid) {
      console.log(`>>> [DEBUG BILLING] Tutor corporativo ${uid} sin empresa titular válida (companyId=${resolved.companyId}). Saldo: 0`);
      return {
        ok: false,
        balance: 0,
        billingUid: null,
        isCorporateTutor: resolved.isCorporateTutor,
      };
    }

    const userData = resolved.billingUserData;
    
    // 1. Saldo de Suscripción (aiQuotas)
    const subQuotas = userData?.subscription?.aiQuotas;
    const subBalance = subQuotas ? (subQuotas.totalCredits || 0) - (subQuotas.usedCredits || 0) : 0;

    // 2. Saldo de Recargas (Pay-As-You-Go)
    const extraBalance = userData?.credits?.balance || 0;

    const totalBalance = Number((subBalance + extraBalance).toFixed(4));

    console.log(`>>> [DEBUG BILLING] Verificando Saldo para UID: ${uid}${resolved.isCorporateTutor ? ` -> Empresa Owner: ${resolved.billingUid}` : ''}`);
    console.log(`>>> [DEBUG BILLING] Saldo Sub: ${subBalance} | Saldo Extra: ${extraBalance}`);
    console.log(`>>> [DEBUG BILLING] Total Disponible: ${totalBalance}`);

    return {
      ok: totalBalance >= requiredAmount,
      balance: totalBalance,
      billingUid: resolved.billingUid,
      isCorporateTutor: resolved.isCorporateTutor,
    };
  } catch (error: any) {
    console.error('[Billing] Error al verificar saldo:', error);
    
    // Bypass for local development without service account
    if (process.env.NODE_ENV === 'development' && error?.message?.includes('credentials')) {
      console.warn('[Billing] Bypassing credit check for local development');
      return { ok: true, balance: 9999 };
    }
    
    // In production, fallback to allowing if we get a permission/credential error from server-side missing ADC, 
    // but usually we want to fail secure. For this case we'll allow it locally unconditionally to fix the dev error.
    if (process.env.NODE_ENV === 'development') {
       return { ok: true, balance: 9999 };
    }

    return { ok: false, balance: 0 };
  }
}
