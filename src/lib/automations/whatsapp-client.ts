/**
 * Evolution API / Baileys Client
 * Gestiona la conexión y envío de mensajes vía WhatsApp estrictamente desde
 * la instancia propia de cada tutor (`tutor-{tutorId}`) hacia sus alumnos.
 */

const EVOLUTION_API_URL = (
  process.env.EVOLUTION_API_URL || 'https://bilon.pagarqr.ar/fastoria-evolution'
).replace(/\/$/, '');
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';
const EVOLUTION_PROXY_TOKEN = process.env.EVOLUTION_PROXY_TOKEN || '';

function buildEvolutionHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (EVOLUTION_API_KEY) headers['apikey'] = EVOLUTION_API_KEY;
  if (EVOLUTION_PROXY_TOKEN) headers['x-internal-proxy-token'] = EVOLUTION_PROXY_TOKEN;
  return headers;
}

export interface WhatsAppInstance {
  instanceName: string; // Estrictamente tutor-{tutorId}
  status: 'open' | 'connecting' | 'close';
  qrcode?: string;
  phone?: string;
  profilePicUrl?: string;
}

/**
 * Obtiene el estado de la conexión de un tutor
 */
export async function getWhatsAppStatus(tutorId: string): Promise<WhatsAppInstance> {
  const instanceName = `tutor-${tutorId}`;

  try {
    const response = await fetch(
      `${EVOLUTION_API_URL}/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
      {
        headers: buildEvolutionHeaders(),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!response.ok) {
      return { instanceName, status: 'close' };
    }

    const data = await response.json();
    if (!data || !Array.isArray(data) || data.length === 0) {
      return { instanceName, status: 'close' };
    }

    const instanceData = data[0];
    const status = (instanceData.connectionStatus || 'close') as WhatsAppInstance['status'];

    let phone: string | undefined;
    if (instanceData.ownerJid) {
      phone = String(instanceData.ownerJid).split('@')[0];
    }

    return {
      instanceName,
      status,
      phone,
      profilePicUrl: instanceData.profilePicUrl || undefined,
    };
  } catch (error) {
    console.error(`[WhatsApp] Error verificando estado para ${instanceName}:`, error);
    return { instanceName, status: 'close' };
  }
}

/**
 * Crea una nueva instancia para el tutor y retorna el código QR
 */
export async function connectWhatsApp(tutorId: string): Promise<WhatsAppInstance> {
  const instanceName = `tutor-${tutorId}`;

  try {
    await fetch(`${EVOLUTION_API_URL}/instance/create`, {
      method: 'POST',
      headers: buildEvolutionHeaders(true),
      body: JSON.stringify({
        instanceName,
        token: instanceName,
        qrcode: true,
        integration: 'WHATSAPP-BAILEYS',
      }),
      signal: AbortSignal.timeout(10000),
    });

    const connectResponse = await fetch(
      `${EVOLUTION_API_URL}/instance/connect/${encodeURIComponent(instanceName)}`,
      {
        headers: buildEvolutionHeaders(),
        signal: AbortSignal.timeout(10000),
      },
    );

    const data = await connectResponse.json();

    return {
      instanceName,
      status: 'connecting',
      qrcode: data?.base64,
    };
  } catch (error) {
    console.error(`[WhatsApp] Error conectando ${instanceName}:`, error);
    throw new Error('Fallo al conectar con Evolution API');
  }
}

/**
 * Envía un mensaje de texto desde la instancia propia del tutor (`tutor-{tutorId}`)
 */
export async function sendWhatsAppMessage(
  tutorId: string,
  phone: string,
  message: string,
): Promise<boolean> {
  const instanceName = `tutor-${tutorId}`;
  const formattedPhone = phone.replace(/[^0-9]/g, '');
  if (!formattedPhone) {
    return false;
  }

  try {
    const response = await fetch(
      `${EVOLUTION_API_URL}/message/sendText/${encodeURIComponent(instanceName)}`,
      {
        method: 'POST',
        headers: buildEvolutionHeaders(true),
        body: JSON.stringify({
          number: formattedPhone,
          options: {
            delay: 1000,
            presence: 'composing',
          },
          textMessage: {
            text: message,
          },
          text: message,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!response.ok) {
      const errData = await response.text();
      console.error(`[WhatsApp] Fallo al enviar desde ${instanceName} a ${formattedPhone}:`, errData);
      return false;
    }

    return true;
  } catch (error) {
    console.error(`[WhatsApp] Excepción de red enviando desde ${instanceName}:`, error);
    return false;
  }
}

/**
 * Desconecta y elimina la instancia del tutor
 */
export async function disconnectWhatsApp(tutorId: string): Promise<boolean> {
  const instanceName = `tutor-${tutorId}`;

  try {
    const response = await fetch(
      `${EVOLUTION_API_URL}/instance/logout/${encodeURIComponent(instanceName)}`,
      {
        method: 'DELETE',
        headers: buildEvolutionHeaders(),
        signal: AbortSignal.timeout(10000),
      },
    );
    return response.ok;
  } catch (error) {
    console.error(`[WhatsApp] Error desconectando ${instanceName}:`, error);
    return false;
  }
}
