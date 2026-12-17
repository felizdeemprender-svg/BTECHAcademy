export type CampaignProductionMode = 'video' | 'infographic';
export type CampaignInfographicsMode = 'off' | 'auto' | 'priority';

export interface CampaignScheduleEvent {
  channels?: readonly string[];
  socialSchedule?: Record<string, unknown>;
}

export function getCampaignSocialSlotKey(eventIndex: number, platform: string, postIndex: number): string {
  return `${eventIndex}:${platform}:${postIndex}`;
}

export function getCampaignProductionMarker(mode: CampaignProductionMode): {
  productionMode: CampaignProductionMode;
  videoEngine: 'ffmpeg' | 'infographic';
} {
  return {
    productionMode: mode,
    videoEngine: mode === 'infographic' ? 'infographic' : 'ffmpeg',
  };
}

export function resolveCampaignSocialProductionModes(
  events: readonly CampaignScheduleEvent[],
  infographicsMode: CampaignInfographicsMode,
): Record<string, CampaignProductionMode> {
  const slots = events.flatMap((event, eventIndex) => {
    if (!event.channels?.includes('Social') || !event.socialSchedule) return [];
    return Object.entries(event.socialSchedule).flatMap(([platform, schedule]) => {
      const posts = Array.isArray(schedule) ? schedule : [schedule];
      return posts.map((post, postIndex) => ({
        key: getCampaignSocialSlotKey(eventIndex, platform, postIndex),
        platform,
        post: post as { format?: string; productionMode?: string } | null,
      }));
    });
  });
  const automaticSlots = slots.filter(({ platform, post }) => {
    const hasExplicitMode = post?.productionMode === 'video' || post?.productionMode === 'infographic';
    return !hasExplicitMode && supportsCampaignInfographic(
      resolveCampaignSocialAssetType(platform, post?.format),
    );
  });
  const automaticInfographicKeys = resolveAutoInfographicSlotKeys(automaticSlots);

  const modes: Record<string, CampaignProductionMode> = {};
  for (const { key, platform, post } of slots) {
    const canInfographic = supportsCampaignInfographic(
      resolveCampaignSocialAssetType(platform, post?.format),
    );
    const explicitMode =
      post?.productionMode === 'video' || post?.productionMode === 'infographic'
        ? post.productionMode
        : undefined;
    if (explicitMode) {
      modes[key] = explicitMode === 'infographic' && !canInfographic ? 'video' : explicitMode;
    } else if (infographicsMode === 'priority' && canInfographic) {
      modes[key] = 'infographic';
    } else if (infographicsMode === 'auto' && automaticInfographicKeys.has(key)) {
      modes[key] = 'infographic';
    } else {
      modes[key] = 'video';
    }
  }
  return modes;
}

function resolveAutoInfographicSlotKeys(
  slots: readonly {
    key: string;
    platform: string;
    post: { format?: string } | null;
  }[],
): Set<string> {
  if (slots.length === 0) return new Set();
  const targetCount = slots.length === 1 ? 1 : Math.floor(slots.length / 2);
  const groups = new Map<string, typeof slots[number][]>();

  for (const slot of slots) {
    const assetType = resolveCampaignSocialAssetType(slot.platform, slot.post?.format);
    const group = groups.get(assetType) || [];
    group.push(slot);
    groups.set(assetType, group);
  }

  const allocations = new Map([...groups.keys()].map((key) => [key, 0]));
  for (let assigned = 0; assigned < targetCount; assigned++) {
    const nextGroup = [...groups.entries()]
      .filter(([key, group]) => (allocations.get(key) || 0) < group.length)
      .sort(([keyA, groupA], [keyB, groupB]) => {
        const ratioA = (allocations.get(keyA) || 0) / groupA.length;
        const ratioB = (allocations.get(keyB) || 0) / groupB.length;
        return ratioA - ratioB;
      })[0];
    if (!nextGroup) break;
    const [key] = nextGroup;
    allocations.set(key, (allocations.get(key) || 0) + 1);
  }

  const selectedKeys = new Set<string>();
  for (const [key, group] of groups) {
    const count = allocations.get(key) || 0;
    for (let index = 0; index < count; index++) {
      const spreadIndex = Math.floor(((index + 0.5) * group.length) / count);
      selectedKeys.add(group[spreadIndex].key);
    }
  }
  return selectedKeys;
}

export function isCampaignInfographicPiece(piece: {
  productionMode?: string;
  production_notes?: { video_engine?: string } | null;
}): boolean {
  return piece.productionMode === 'infographic' || piece.production_notes?.video_engine === 'infographic';
}

export function resolveCampaignSocialAssetType(platform: string, scheduledFormat?: string): string {
  const normalizedPlatform = platform.toLowerCase();
  const format = (scheduledFormat || '').trim().toLowerCase();

  if (normalizedPlatform === 'youtube') return 'landscape';
  if (normalizedPlatform === 'linkedin') {
    return format === 'document' || format === 'carousel' ? 'carousel' : 'square';
  }
  if (format === 'carousel') return 'carousel';
  if (format === 'feed' || format === 'post') return 'portrait_post';
  if (format === 'reel' || format === 'reels' || format === 'short_video') return 'short_video';
  if (format === 'story' || format === 'historias') return 'story';
  return 'story';
}

export function supportsCampaignInfographic(assetType: string): boolean {
  return assetType === 'story' || assetType === 'short_video' || assetType === 'portrait_post';
}

export function shouldUseCampaignInfographic(options: {
  supportsInfographic: boolean;
  explicitMode?: CampaignProductionMode;
  infographicsMode: CampaignInfographicsMode;
  eligiblePieceIndex: number;
  eligiblePieceCount: number;
}): boolean {
  const { supportsInfographic, explicitMode, infographicsMode, eligiblePieceIndex, eligiblePieceCount } = options;
  if (!supportsInfographic) return false;
  if (explicitMode) return explicitMode === 'infographic';
  if (infographicsMode === 'priority') return true;
  if (infographicsMode !== 'auto') return false;

  return eligiblePieceCount === 1 || eligiblePieceIndex % 2 === 1;
}

export function resolveCampaignPieceFormat(
  scheduledFormat: string | undefined,
  isInfographic: boolean,
): string {
  const normalizedFormat = scheduledFormat?.trim().toLowerCase();
  if (!isInfographic) return normalizedFormat || 'feed';
  if (normalizedFormat === 'story') return 'story';
  return 'reel';
}
