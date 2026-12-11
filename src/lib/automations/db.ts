import { adminDb } from '@/firebase/admin';
import type { AutomationRule, AutomationLog, TriggerType } from './rules-schema';

const COLLECTION_NAME = 'automations_rules';
const LOGS_COLLECTION = 'automations_logs';

/**
 * Guarda una nueva regla de automatización o actualiza una existente
 */
export async function saveAutomationRule(rule: AutomationRule): Promise<string> {
  const isNew = !rule.id;
  const docRef = isNew
    ? adminDb.collection(COLLECTION_NAME).doc()
    : adminDb.collection(COLLECTION_NAME).doc(rule.id as string);

  const now = Date.now();
  const ruleData: AutomationRule = {
    ...rule,
    id: docRef.id,
    updatedAt: now,
    createdAt: isNew ? now : (rule.createdAt || now),
  };

  await docRef.set(ruleData, { merge: true });
  return docRef.id;
}

/**
 * Obtiene las reglas de un tutor específico
 */
export async function getRulesByTutor(tutorId: string): Promise<AutomationRule[]> {
  const snapshot = await adminDb
    .collection(COLLECTION_NAME)
    .where('tutorId', '==', tutorId)
    .get();

  if (snapshot.empty) return [];
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as AutomationRule) }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/**
 * Obtiene todas las reglas activas (usado por el Cron Engine)
 */
export async function getActiveRules(): Promise<AutomationRule[]> {
  const snapshot = await adminDb
    .collection(COLLECTION_NAME)
    .where('isActive', '==', true)
    .get();

  if (snapshot.empty) return [];
  return snapshot.docs.map((doc) => ({ id: doc.id, ...(doc.data() as AutomationRule) }));
}

/**
 * Obtiene las reglas activas de un tutor para un trigger específico
 */
export async function getActiveRulesByTutorAndTrigger(
  tutorId: string,
  triggerType: TriggerType,
): Promise<AutomationRule[]> {
  const snapshot = await adminDb
    .collection(COLLECTION_NAME)
    .where('tutorId', '==', tutorId)
    .where('isActive', '==', true)
    .get();

  if (snapshot.empty) return [];
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as AutomationRule) }))
    .filter((r) => r.trigger?.type === triggerType);
}

/**
 * Activa o pausa una regla verificando pertenencia al tutor
 */
export async function toggleRuleStatus(
  ruleId: string,
  tutorId: string,
  isActive: boolean,
): Promise<boolean> {
  const docRef = adminDb.collection(COLLECTION_NAME).doc(ruleId);
  const doc = await docRef.get();

  if (!doc.exists) return false;
  if (doc.data()?.tutorId !== tutorId) {
    throw new Error('No tienes permisos para modificar esta regla');
  }

  await docRef.update({ isActive, updatedAt: Date.now() });
  return true;
}

/**
 * Elimina una regla por ID verificando pertenencia al tutor
 */
export async function deleteRule(ruleId: string, tutorId: string): Promise<boolean> {
  const docRef = adminDb.collection(COLLECTION_NAME).doc(ruleId);
  const doc = await docRef.get();

  if (!doc.exists) return false;

  if (doc.data()?.tutorId !== tutorId) {
    throw new Error('No tienes permisos para eliminar esta regla');
  }

  await docRef.delete();
  return true;
}

/**
 * Guarda un log de ejecución de una automatización
 */
export async function saveAutomationLog(log: AutomationLog): Promise<string> {
  const docRef = adminDb.collection(LOGS_COLLECTION).doc();
  const logData: AutomationLog = {
    ...log,
    id: docRef.id,
    timestamp: log.timestamp || Date.now(),
  };
  await docRef.set(logData);
  return docRef.id;
}

/**
 * Verifica si ya existe una ejecución exitosa con el mismo dedupeKey (idempotencia)
 */
export async function hasAutomationLogWithDedupeKey(dedupeKey: string): Promise<boolean> {
  if (!dedupeKey) return false;
  const snapshot = await adminDb
    .collection(LOGS_COLLECTION)
    .where('dedupeKey', '==', dedupeKey)
    .limit(5)
    .get();

  if (snapshot.empty) return false;
  return snapshot.docs.some((d) => d.data()?.status === 'success');
}

/**
 * Lista los logs recientes de automatizaciones de un tutor
 */
export async function getLogsByTutor(tutorId: string, limitCount = 100): Promise<AutomationLog[]> {
  const snapshot = await adminDb
    .collection(LOGS_COLLECTION)
    .where('tutorId', '==', tutorId)
    .get();

  if (snapshot.empty) return [];
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as AutomationLog) }))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, limitCount);
}
