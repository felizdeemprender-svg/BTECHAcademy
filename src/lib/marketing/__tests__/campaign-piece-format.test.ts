import { describe, expect, it } from 'vitest';

import {
  isCampaignInfographicPiece,
  resolveCampaignPieceFormat,
  resolveCampaignSocialAssetType,
  shouldUseCampaignInfographic,
  supportsCampaignInfographic,
} from '../campaign-piece-format';

describe('resolveCampaignPieceFormat', () => {
  it('reconoce infografías por el modo explícito o por la configuración de producción', () => {
    expect(isCampaignInfographicPiece({ productionMode: 'infographic' })).toBe(true);
    expect(isCampaignInfographicPiece({ production_notes: { video_engine: 'infographic' } })).toBe(true);
    expect(isCampaignInfographicPiece({ productionMode: 'video', production_notes: { video_engine: 'ffmpeg' } })).toBe(false);
  });

  it('mantiene stories de una escena y reels narrativos al producir infografías', () => {
    expect(resolveCampaignPieceFormat('story', true)).toBe('story');
    expect(resolveCampaignPieceFormat('reel', true)).toBe('reel');
    expect(resolveCampaignPieceFormat('carousel', true)).toBe('reel');
  });

  it('conserva el formato de cronograma para piezas de video normales', () => {
    expect(resolveCampaignPieceFormat('story', false)).toBe('story');
    expect(resolveCampaignPieceFormat('carousel', false)).toBe('carousel');
    expect(resolveCampaignPieceFormat(undefined, false)).toBe('feed');
  });

  it('resuelve correctamente qué formatos del cronograma admiten infografías', () => {
    expect(resolveCampaignSocialAssetType('instagram', 'reels')).toBe('short_video');
    expect(resolveCampaignSocialAssetType('instagram', 'feed')).toBe('portrait_post');
    expect(resolveCampaignSocialAssetType('youtube', 'reels')).toBe('landscape');
    expect(supportsCampaignInfographic(resolveCampaignSocialAssetType('youtube', 'reels'))).toBe(false);
  });

  it('garantiza una infografía en modo automático si hay una sola pieza compatible', () => {
    expect(shouldUseCampaignInfographic({
      supportsInfographic: true,
      infographicsMode: 'auto',
      eligiblePieceIndex: 0,
      eligiblePieceCount: 1,
    })).toBe(true);
  });

  it('alterna solo entre piezas compatibles y respeta el modo explícito de cada pieza', () => {
    expect(shouldUseCampaignInfographic({
      supportsInfographic: true,
      infographicsMode: 'auto',
      eligiblePieceIndex: 0,
      eligiblePieceCount: 3,
    })).toBe(false);
    expect(shouldUseCampaignInfographic({
      supportsInfographic: true,
      infographicsMode: 'auto',
      eligiblePieceIndex: 1,
      eligiblePieceCount: 3,
    })).toBe(true);
    expect(shouldUseCampaignInfographic({
      supportsInfographic: true,
      explicitMode: 'video',
      infographicsMode: 'priority',
      eligiblePieceIndex: 0,
      eligiblePieceCount: 1,
    })).toBe(false);
  });
});
