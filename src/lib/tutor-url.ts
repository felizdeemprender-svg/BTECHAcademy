import { getRootDomain } from '@/lib/utils';

const IPV4_HOST_RE = /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?$/;

export function isSubdomainUnsupportedHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (!normalized) return true;
  if (IPV4_HOST_RE.test(normalized)) return true;
  return (
    normalized.includes('.hosted.app') ||
    normalized.includes('.web.app') ||
    normalized.includes('.firebaseapp.com') ||
    normalized.includes('.run.app') ||
    normalized.includes('.vercel.app') ||
    normalized.includes('.netlify.app')
  );
}

export function buildTutorPublicHref(
  targetUsername?: string,
  runtimeHost?: string,
  runtimeProtocol?: string,
): string {
  const clean = targetUsername?.trim().toLowerCase();
  if (!clean) return '/';

  const host =
    runtimeHost !== undefined
      ? runtimeHost
      : typeof window !== 'undefined'
        ? window.location.host
        : '';

  if (!host || isSubdomainUnsupportedHost(host)) {
    return `/tutor/${clean}`;
  }

  const protocol =
    runtimeProtocol !== undefined
      ? runtimeProtocol
      : typeof window !== 'undefined'
        ? window.location.protocol
        : 'https:';

  const rootDomain = getRootDomain(host);
  return `${protocol}//${clean}.${rootDomain}/`;
}

export function buildTutorPublicUrl(
  targetUsername?: string,
  runtimeOrigin?: string,
): string | null {
  const clean = targetUsername?.trim().toLowerCase();
  if (!clean) return null;

  const origin =
    runtimeOrigin !== undefined
      ? runtimeOrigin.trim()
      : typeof window !== 'undefined'
        ? window.location.origin
        : '';

  if (!origin) return `/tutor/${clean}`;

  try {
    const parsed = new URL(origin);
    if (isSubdomainUnsupportedHost(parsed.host)) {
      return `${parsed.origin}/tutor/${clean}`;
    }
    const rootDomain = getRootDomain(parsed.host);
    return `${parsed.protocol}//${clean}.${rootDomain}/`;
  } catch {
    return `/tutor/${clean}`;
  }
}
