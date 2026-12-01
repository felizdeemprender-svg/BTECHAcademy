import { getRootDomain } from '@/lib/utils';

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

  if (!host) return `/tutor/${clean}`;

  const isFirebaseDefault =
    host.includes('.hosted.app') ||
    host.includes('.web.app') ||
    host.includes('.firebaseapp.com') ||
    host.includes('.run.app');

  if (isFirebaseDefault) return `/tutor/${clean}`;

  const protocol =
    runtimeProtocol !== undefined
      ? runtimeProtocol
      : typeof window !== 'undefined'
        ? window.location.protocol
        : 'https:';

  const rootDomain = getRootDomain(host);
  return `${protocol}//${clean}.${rootDomain}/`;
}
