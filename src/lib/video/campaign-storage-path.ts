export interface CampaignStorageFolderNames {
  site: string;
  campaigns: string;
  campaign: string;
  platform: string;
  day: string;
  scene: string;
}

const PLATFORM_FOLDER_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  twitter: 'X',
  x: 'X',
  facebook: 'Facebook',
};

export function sanitizeCampaignFolderName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const sanitized = value.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 60);
  return sanitized || fallback;
}

export function resolveCampaignPlatformFolderName(
  platform: unknown,
  marketingName?: string,
): string {
  let raw = typeof platform === 'string' ? platform.trim() : '';

  if (!raw && typeof marketingName === 'string') {
    const match = marketingName.match(/\(([^-()]+)\s*-/);
    if (match?.[1]) {
      raw = match[1].trim();
    }
  }

  if (!raw) return 'General';

  const normalized = raw.toLowerCase();
  if (PLATFORM_FOLDER_LABELS[normalized]) {
    return PLATFORM_FOLDER_LABELS[normalized];
  }

  return sanitizeCampaignFolderName(raw, 'General');
}

export function resolveCampaignDayFolderName(
  funnelDay: number | string | undefined,
  marketingName: string | undefined,
  now: Date = new Date(),
): string {
  if (typeof funnelDay === 'number' && Number.isInteger(funnelDay) && funnelDay > 0) {
    return `Día ${funnelDay}`;
  }

  if (typeof funnelDay === 'string') {
    const explicitDay = funnelDay.trim().match(/^(?:día|day)\s*(\d+)$/i);
    if (explicitDay) return `Día ${Number(explicitDay[1])}`;

    if (/^\d{4}-\d{2}-\d{2}$/.test(funnelDay.trim())) {
      return `Día ${funnelDay.trim()}`;
    }
  }

  const nameDay = marketingName?.match(/(?:^|\b)d[ií]a\s+(\d+)\b/i);
  if (nameDay) return `Día ${Number(nameDay[1])}`;

  return `Día ${now.toISOString().slice(0, 10)}`;
}

function matchEnvironmentFolderFromText(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;

  if (
    normalized.includes('localhost') ||
    normalized.includes('127.0.0.1') ||
    normalized === 'dev' ||
    normalized === 'development' ||
    normalized === 'local'
  ) {
    return 'fastoria dev';
  }

  if (
    normalized.includes('btechacademy-test') ||
    normalized.includes('feliz-de-emprender') ||
    normalized === 'test' ||
    normalized === 'testing'
  ) {
    return 'fastoria_test';
  }

  if (
    normalized.includes('fastoria.com.ar') ||
    normalized.includes('btechacademy-pro') ||
    normalized.includes('btechacademy-8b329') ||
    normalized === 'prod' ||
    normalized === 'production'
  ) {
    return 'fastoria';
  }

  return null;
}

export function resolveCampaignSiteFolderName(environmentOrOrigin?: unknown): string {
  if (typeof environmentOrOrigin === 'string') {
    const explicitMatch = matchEnvironmentFolderFromText(environmentOrOrigin);
    if (explicitMatch) return explicitMatch;
  }

  const urlCandidates = [
    process.env.FASTORIA_APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
  ];
  for (const candidate of urlCandidates) {
    if (typeof candidate === 'string') {
      const match = matchEnvironmentFolderFromText(candidate);
      if (match) return match;
    }
  }

  if (process.env.NODE_ENV === 'development') {
    return 'fastoria dev';
  }

  const projectId = (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    ''
  ).trim();
  const projectMatch = matchEnvironmentFolderFromText(projectId);
  if (projectMatch) return projectMatch;

  return 'fastoria';
}

export function resolveCampaignStorageFolderNames(
  campaignTitle: unknown,
  funnelDay: number | string | undefined,
  marketingName: string | undefined,
  platformOrNow: unknown = undefined,
  nowOrEnv: Date | unknown = new Date(),
  environmentOrOrigin?: unknown,
): CampaignStorageFolderNames {
  const effectiveNow =
    platformOrNow instanceof Date
      ? platformOrNow
      : nowOrEnv instanceof Date
        ? nowOrEnv
        : new Date();
  const explicitPlatform = platformOrNow instanceof Date ? undefined : platformOrNow;
  const explicitEnv =
    nowOrEnv instanceof Date ? environmentOrOrigin : (nowOrEnv ?? environmentOrOrigin);
  const sceneName = sanitizeCampaignFolderName(marketingName, 'Video');
  return {
    site: resolveCampaignSiteFolderName(explicitEnv),
    campaigns: 'Campañas',
    campaign: sanitizeCampaignFolderName(campaignTitle, 'Campaña'),
    platform: resolveCampaignPlatformFolderName(explicitPlatform, marketingName),
    day: resolveCampaignDayFolderName(funnelDay, marketingName, effectiveNow),
    scene: `Escena - ${sceneName}`,
  };
}

export function resolveCampaignDriveFolderChain(
  folders: CampaignStorageFolderNames,
): string[] {
  return [
    folders.site,
    folders.campaigns,
    folders.campaign,
    folders.platform,
    folders.day,
    folders.scene,
  ];
}

export function buildCampaignStorageObjectPath(
  folders: CampaignStorageFolderNames,
  fileName: string,
): string {
  return [
    ...resolveCampaignDriveFolderChain(folders),
    sanitizeCampaignFolderName(fileName, 'video.mp4'),
  ].join('/');
}
