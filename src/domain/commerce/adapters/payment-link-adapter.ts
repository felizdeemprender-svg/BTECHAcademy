import type { IPaymentGatewayAdapter, GatewayScope } from '../gateway-adapter';

export interface PaymentLinkValidationResult {
  readonly valid: boolean;
  readonly normalizedUrl?: string;
  readonly providerLabel?: string;
  readonly error?: string;
}

const KNOWN_LINK_PROVIDERS: ReadonlyArray<{ match: RegExp; label: string }> = [
  { match: /globalgetnet\.com|getnet\./i, label: 'Getnet Link & Pay' },
  { match: /mpago\.la|mercadopago\./i, label: 'Link de Mercado Pago' },
  { match: /nave\.com\.ar|bancogalicia\./i, label: 'Nave (Galicia)' },
  { match: /ualabis\.|uala\./i, label: 'Ualá Bis' },
  { match: /payway\.|decidir\.|prisma/i, label: 'Payway' },
  { match: /buy\.stripe\.com|stripe\.com/i, label: 'Stripe Payment Link' },
  { match: /paypal\.me|paypal\.com/i, label: 'PayPal' },
  { match: /modo\.com\.ar/i, label: 'MODO' },
];

/**
 * Detecta el proveedor a partir del dominio de una URL de link de pago.
 */
export function detectPaymentLinkProvider(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    for (const entry of KNOWN_LINK_PROVIDERS) {
      if (entry.match.test(host)) {
        return entry.label;
      }
    }
  } catch {
    // fallback silencioso
  }
  return 'Link de Pago';
}

/**
 * Valida estrictamente que la URL del link de pago sea HTTPS segura
 * (bloquea http://, javascript:, data:, URLs vacías o malformadas).
 */
export function validatePaymentLinkUrl(rawUrl: unknown): PaymentLinkValidationResult {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'La URL del link de pago es obligatoria.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'La URL del link de pago es obligatoria.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'La URL del link de pago no tiene un formato válido.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'El link de pago debe utilizar protocolo seguro https://.' };
  }
  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return { valid: false, error: 'El dominio del link de pago no es válido.' };
  }
  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    providerLabel: detectPaymentLinkProvider(parsed.toString()),
  };
}

/**
 * Normaliza un número de transacción / operación para prevenir duplicados.
 */
export function normalizeTransactionNumber(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/**
 * Extrae únicamente los dígitos de un número o URL de WhatsApp (ej: "+54 9 11 1234-5678" o "https://wa.me/5491112345678").
 */
export function extractTutorWhatsappDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Si viene como URL (wa.me/54911... o api.whatsapp.com/send?phone=54911...), aislar el teléfono antes de query extra
  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const phoneParam = parsed.searchParams.get('phone');
      if (phoneParam) {
        candidate = phoneParam;
      } else {
        candidate = parsed.pathname.replace(/^\/+/, '');
      }
    } catch {
      candidate = trimmed;
    }
  }
  return candidate.replace(/\D/g, '');
}

/**
 * Extrae el valor crudo de WhatsApp desde distintas formas del perfil del tutor.
 */
export function extractWhatsappFromProfile(profile: unknown): string {
  if (!profile || typeof profile !== 'object') return '';
  const p = profile as Record<string, unknown>;
  const nestedProfile = p.profile && typeof p.profile === 'object' ? (p.profile as Record<string, unknown>) : null;
  const nestedSocials =
    nestedProfile?.socials && typeof nestedProfile.socials === 'object'
      ? (nestedProfile.socials as Record<string, unknown>)
      : null;
  const directSocials =
    p.socials && typeof p.socials === 'object' ? (p.socials as Record<string, unknown>) : null;

  const raw =
    (typeof nestedSocials?.whatsapp === 'string' && nestedSocials.whatsapp) ||
    (typeof directSocials?.whatsapp === 'string' && directSocials.whatsapp) ||
    (typeof p.whatsapp === 'string' && p.whatsapp) ||
    '';
  return extractTutorWhatsappDigits(raw);
}

/**
 * Determina si el tutor tiene un número de WhatsApp válido (mínimo 8 dígitos).
 */
export function hasValidTutorWhatsapp(profileOrRaw: unknown): boolean {
  const digits =
    typeof profileOrRaw === 'string'
      ? extractTutorWhatsappDigits(profileOrRaw)
      : extractWhatsappFromProfile(profileOrRaw);
  return digits.length >= 8;
}

/**
 * Construye el enlace wa.me prearmado para que el alumno envíe su comprobante
 * con su Nombre y Apellido y Correo Electrónico al WhatsApp del tutor.
 */
export function buildTutorWhatsappReceiptUrl(
  whatsappRaw: unknown,
  params: {
    readonly studentName: string;
    readonly studentEmail: string;
    readonly pageTitle: string;
    readonly amount?: number;
    readonly currency?: string;
  },
): string | null {
  const digits =
    typeof whatsappRaw === 'string'
      ? extractTutorWhatsappDigits(whatsappRaw)
      : extractWhatsappFromProfile(whatsappRaw);
  if (digits.length < 8) return null;

  const amountPart =
    typeof params.amount === 'number' && params.amount > 0
      ? ` (${params.currency || 'ARS'} $${params.amount.toLocaleString('es-AR')})`
      : '';
  const text = [
    `Hola! Realicé el pago para "${params.pageTitle}"${amountPart}.`,
    `Nombre y Apellido: ${params.studentName}`,
    `Correo electrónico: ${params.studentEmail}`,
    `Adjunto mi comprobante de pago para activar el acceso.`,
  ].join('\n');

  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Adaptador para Links de Pago Externos configurados por Landing
 * (ej. Getnet Link & Pay, Nave, Ualá Bis, Payway, Stripe Payment Links, PayPal.me).
 */
export class PaymentLinkAdapter implements IPaymentGatewayAdapter {
  readonly id = 'payment_link';
  readonly name = 'Link de Pago';
  readonly defaultCurrency = 'ARS';
  readonly scope: GatewayScope = 'GLOBAL';
  readonly supportedCountries = 'GLOBAL' as const;
  readonly isManual = true;

  isEligible(_tutorCountry: string, _buyerCountry: string): boolean {
    return true;
  }

  calculateFee(amount: number): number {
    // Comisión referencial de links con tarjeta (~4.5%), redondeada a 2 decimales
    return Math.round(amount * 0.045 * 100) / 100;
  }
}
