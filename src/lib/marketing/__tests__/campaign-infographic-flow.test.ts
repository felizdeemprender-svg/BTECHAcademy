import { describe, expect, it } from 'vitest';

import {
  getCampaignProductionMarker,
  getCampaignSocialSlotKey,
  isCampaignInfographicPiece,
  resolveCampaignPieceFormat,
  resolveCampaignSocialProductionModes,
} from '../campaign-piece-format';

describe('flujo cross de infografías de campaña', () => {
  it('mantiene la asignación del cronograma en la pieza y activa el clasificador del worker', () => {
    const timeline = [
      {
        channels: ['Social'],
        socialSchedule: {
          youtube: [{ format: 'reel' }],
          instagram: [{ format: 'reel' }, { format: 'story' }],
        },
      },
      {
        channels: ['Email'],
        socialSchedule: { tiktok: [{ format: 'reel' }] },
      },
      {
        channels: ['Social'],
        socialSchedule: { tiktok: [{ format: 'reel' }] },
      },
    ];

    const timelineModes = resolveCampaignSocialProductionModes(timeline, 'auto');
    const campaignPieces = [
      ['0:youtube:0', 'youtube'],
      ['0:instagram:0', 'instagram'],
      ['0:instagram:1', 'instagram'],
      ['2:tiktok:0', 'tiktok'],
    ].map(([slotKey, platform]) => {
      const marker = getCampaignProductionMarker(timelineModes[slotKey] || 'video');
      return {
        platform,
        ...marker,
        production_notes: { video_engine: marker.videoEngine },
      };
    });

    expect(timelineModes[getCampaignSocialSlotKey(0, 'instagram', 0)]).toBe('video');
    expect(timelineModes[getCampaignSocialSlotKey(0, 'instagram', 1)]).toBe('video');
    expect(timelineModes[getCampaignSocialSlotKey(2, 'tiktok', 0)]).toBe('infographic');
    expect(campaignPieces.map(isCampaignInfographicPiece)).toEqual([false, false, false, true]);
  });

  it('preserva en el worker las infografías marcadas explícitamente en el cronograma', () => {
    const timeline = [{
      channels: ['Social'],
      socialSchedule: {
        instagram: [
          { format: 'reel', productionMode: 'infographic' },
          { format: 'story', productionMode: 'infographic' },
        ],
      },
    }];

    const timelineModes = resolveCampaignSocialProductionModes(timeline, 'auto');
    const generatedPieces = [0, 1].map((postIndex) => {
      const mode = timelineModes[getCampaignSocialSlotKey(0, 'instagram', postIndex)];
      const marker = getCampaignProductionMarker(mode);
      return { ...marker, production_notes: { video_engine: marker.videoEngine } };
    });

    expect(generatedPieces.every(isCampaignInfographicPiece)).toBe(true);
  });

  it('distribuye las infografías automáticas entre reels y stories y conserva sus formatos al producir', () => {
    const timeline = Array.from({ length: 3 }, () => ({
      channels: ['Social'],
      socialSchedule: {
        instagram: [
          { format: 'reel' },
          { format: 'story' },
          { format: 'story' },
        ],
      },
    }));

    const modes = resolveCampaignSocialProductionModes(timeline, 'auto');
    const infographicFormats = timeline.flatMap((event, eventIndex) =>
      event.socialSchedule.instagram.flatMap((post, postIndex) => {
        const mode = modes[getCampaignSocialSlotKey(eventIndex, 'instagram', postIndex)];
        return mode === 'infographic'
          ? [resolveCampaignPieceFormat(post.format, true)]
          : [];
      }),
    );

    expect(infographicFormats).toHaveLength(4);
    expect(infographicFormats).toContain('reel');
    expect(infographicFormats).toContain('story');
  });
});
