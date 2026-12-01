/**
 * Capa de datos — Repositorio de órdenes de transferencia (F0.2).
 * Misma colección y campos que el route legacy
 * (`transferOrders` doc(orderId); `FieldValue.serverTimestamp()`
 * vía `gateway.serverTimestamp()`).
 */
import type {
  TransferOrderCreateInput,
  TransferOrderRepository,
  TransferOrderSnapshot,
} from '@/domain/commerce/transfer-order-repository';

import type { FirestoreGateway } from './gateway';

const COLLECTION = 'transferOrders';

function toSnapshot(id: string, raw: Record<string, unknown>): TransferOrderSnapshot {
  return {
    id,
    pageId: raw.pageId,
    pageTitle: raw.pageTitle,
    studentEmail: raw.studentEmail,
    studentName: raw.studentName,
    mentorId: raw.mentorId,
    mentorEmail: raw.mentorEmail,
    amount: raw.amount,
    currency: raw.currency,
    paymentMethod: raw.paymentMethod,
    paymentUrl: raw.paymentUrl,
    providerLabel: raw.providerLabel,
    transactionNumber: raw.transactionNumber,
    normalizedOperationNumber: raw.normalizedOperationNumber,
    referenceCode: raw.referenceCode,
    referidoId: raw.referidoId,
    status: raw.status,
    enrollmentId: raw.enrollmentId,
  };
}

export class FirestoreTransferOrderRepository implements TransferOrderRepository {
  constructor(private readonly gateway: FirestoreGateway) {}

  async findById(orderId: string): Promise<TransferOrderSnapshot | null> {
    const snap = await this.gateway.getDoc(COLLECTION, orderId);
    if (!snap) return null;
    const raw = snap.data() ?? {};
    return toSnapshot(snap.id, raw);
  }

  async create(input: TransferOrderCreateInput): Promise<void> {
    const now = this.gateway.serverTimestamp();
    await this.gateway.createDoc(COLLECTION, input.id, {
      ...input,
      createdAt: now,
      updatedAt: now,
      ...(input.status === 'approved' ? { approvedAt: now } : {}),
    });
  }

  async markRejected(orderId: string): Promise<void> {
    await this.gateway.updateDoc(COLLECTION, orderId, {
      status: 'rejected',
      updatedAt: this.gateway.serverTimestamp(),
      rejectedAt: this.gateway.serverTimestamp(),
    });
  }

  async markApproved(orderId: string, enrollmentId: string | null): Promise<void> {
    await this.gateway.updateDoc(COLLECTION, orderId, {
      status: 'approved',
      updatedAt: this.gateway.serverTimestamp(),
      approvedAt: this.gateway.serverTimestamp(),
      enrollmentId,
    });
  }

  async findByMentorOperationNumber(
    mentorId: string,
    normalizedOperationNumber: string,
  ): Promise<TransferOrderSnapshot[]> {
    if (!normalizedOperationNumber) return [];
    const snap = this.gateway.queryByTwoFields
      ? await this.gateway.queryByTwoFields(
          COLLECTION,
          'mentorId',
          mentorId,
          'normalizedOperationNumber',
          normalizedOperationNumber,
          20,
        )
      : await this.gateway.queryByField(COLLECTION, 'mentorId', mentorId, 200);

    return snap.docs
      .map((d) => ({ id: d.id, raw: d.data() ?? {} }))
      .filter((entry) => entry.raw.normalizedOperationNumber === normalizedOperationNumber)
      .map((entry) => toSnapshot(entry.id, entry.raw));
  }
}
