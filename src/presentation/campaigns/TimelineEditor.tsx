/**
 * Presentación — Editor de timeline de campaña (única fuente).
 * Reemplazo futuro de la lógica triplicada en marketing/page.tsx,
 * marketing/build/page.tsx y execution/page.tsx. Controlado:
 * no lee ni escribe datos, solo emite `onChange`.
 */
'use client';

import type { ReactNode } from 'react';
import { Plus, Trash2, Smartphone, Clapperboard, Images, Clock, FileVideo, Sparkles } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { Channel, TimelineEvent } from '@/domain/marketing';
import {
  getCampaignSocialSlotKey,
  resolveCampaignSocialAssetType,
  resolveCampaignSocialProductionModes,
  supportsCampaignInfographic,
} from '@/lib/marketing/campaign-piece-format';

import {
  addEvent,
  removeEventAt,
  toggleEventChannel,
  updateEventAt,
  updateSocialPost,
} from './timeline-helpers';

const DEFAULT_CHANNELS: readonly Channel[] = ['Email', 'Social'];
const DEFAULT_VARIANT_LABELS: readonly [string, string, string] = [
  'Var 1 (Mínima)',
  'Var 2 (Equilibrada)',
  'Var 3 (Detallada)',
];

export interface TimelineEditorProps {
  readonly events: TimelineEvent[];
  readonly onChange: (events: TimelineEvent[]) => void;
  readonly channels?: readonly Channel[];
  readonly variantLabels?: readonly [string, string, string];
  readonly allowAdd?: boolean;
  readonly allowDelete?: boolean;
  /** Solo lectura: muestra valores como texto (visor del plan activo). */
  readonly readOnly?: boolean;
  /** Contenido extra bajo cada hito (ej. programación social del evento). */
  readonly renderEventExtra?: (event: TimelineEvent, index: number) => ReactNode;
  /** Muestra y permite alternar Video ADN vs Infografía Animada por cada pieza del cronograma. */
  readonly showProductionMode?: boolean;
  readonly defaultInfographicsMode?: 'off' | 'auto' | 'priority';
  readonly infographicReelScenes?: number;
}

function supportsInfographicSlot(platform: string, format?: string): boolean {
  return supportsCampaignInfographic(resolveCampaignSocialAssetType(platform, format));
}

export function TimelineEditor({
  events,
  onChange,
  channels = DEFAULT_CHANNELS,
  variantLabels = DEFAULT_VARIANT_LABELS,
  allowAdd = true,
  allowDelete = true,
  readOnly = false,
  renderEventExtra,
  showProductionMode = false,
  defaultInfographicsMode = 'off',
  infographicReelScenes = 3,
}: TimelineEditorProps) {
  const productionModesBySlot = resolveCampaignSocialProductionModes(events, defaultInfographicsMode);
  let totalVideos = 0;
  let totalInfographics = 0;
  const slotMetaMap = new Map<string, { mode: 'video' | 'infographic'; canInfographic: boolean }>();

  events.forEach((ev, evIdx) => {
    if (!ev.channels.includes('Social') || !ev.socialSchedule) return;
    Object.entries(ev.socialSchedule).forEach(([platform, posts]) => {
      const postArr = Array.isArray(posts) ? posts : [posts];
      postArr.forEach((post, postIdx) => {
        const canInfographic = supportsInfographicSlot(platform, post?.format);
        const mode =
          productionModesBySlot[getCampaignSocialSlotKey(evIdx, platform, postIdx)] || 'video';
        slotMetaMap.set(`${evIdx}:${platform}:${postIdx}`, { mode, canInfographic });
        if (mode === 'infographic') totalInfographics++;
        else totalVideos++;
      });
    });
  });

  const applyBulkProductionMode = (preset: 'video' | 'auto' | 'infographic') => {
    const automaticModes = preset === 'auto'
      ? resolveCampaignSocialProductionModes(
          events.map((event) => ({
            ...event,
            socialSchedule: event.socialSchedule
              ? Object.fromEntries(
                  Object.entries(event.socialSchedule).map(([platform, schedule]) => {
                    const posts = Array.isArray(schedule) ? schedule : [schedule];
                    return [
                      platform,
                      posts.map((post) => ({ ...post, productionMode: undefined })),
                    ];
                  }),
                )
              : undefined,
          })),
          'auto',
        )
      : {};
    const nextEvents = events.map((ev, eventIndex) => {
      if (!ev.channels.includes('Social') || !ev.socialSchedule) return ev;
      const nextSchedule: Record<string, any> = {};
      Object.entries(ev.socialSchedule).forEach(([platform, posts]) => {
        const postArr = Array.isArray(posts) ? posts : [posts];
        nextSchedule[platform] = postArr.map((post, postIndex) => {
          const canInfo = supportsInfographicSlot(platform, post?.format);
          const nextMode: 'video' | 'infographic' =
            preset === 'infographic'
              ? (canInfo ? 'infographic' : 'video')
              : preset === 'auto'
                ? (automaticModes[getCampaignSocialSlotKey(eventIndex, platform, postIndex)] || 'video')
                : 'video';
          return { ...post, productionMode: nextMode };
        });
      });
      return { ...ev, socialSchedule: nextSchedule };
    });
    onChange(nextEvents);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3 px-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
            {readOnly ? 'Línea de Tiempo' : 'Línea de Tiempo Editable'}
          </h4>
          {showProductionMode && (totalVideos + totalInfographics > 0) && (
            <div className="flex items-center gap-1.5">
              <Badge variant="outline" className="text-[10px] font-bold bg-card">
                {totalVideos} {totalVideos === 1 ? 'Video ADN' : 'Videos ADN'}
              </Badge>
              <Badge variant="outline" className="text-[10px] font-bold bg-primary/10 text-primary border-primary/25">
                {totalInfographics} {totalInfographics === 1 ? 'Infografía' : 'Infografías'}
              </Badge>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && showProductionMode && (totalVideos + totalInfographics > 0) && (
            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => applyBulkProductionMode('video')}
                className="px-2 py-1 rounded text-[10px] font-bold text-muted-foreground hover:bg-card hover:text-foreground transition-colors"
              >
                Todo Video
              </button>
              <button
                type="button"
                onClick={() => applyBulkProductionMode('auto')}
                className="px-2 py-1 rounded text-[10px] font-bold text-muted-foreground hover:bg-card hover:text-foreground transition-colors"
              >
                Mezcla 50/50
              </button>
              <button
                type="button"
                onClick={() => applyBulkProductionMode('infographic')}
                className="px-2 py-1 rounded text-[10px] font-bold text-primary hover:bg-card transition-colors"
              >
                Prioridad Infografías
              </button>
            </div>
          )}
          {!readOnly && allowAdd && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onChange(addEvent(events))}
              className="rounded-xl font-bold gap-2 h-9"
            >
              <Plus className="h-4 w-4" /> Añadir Hito
            </Button>
          )}
        </div>
      </div>

      <div className="relative space-y-8 before:absolute before:inset-0 before:ml-5 before:h-full before:w-0.5 before:-translate-x-1/2 before:bg-border">
        {events.map((event, i) => (
          <div key={`${event.day}-${i}`} className="relative flex gap-4 items-stretch">
            <div className="w-12 flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shadow-lg z-10',
                  readOnly ? 'bg-primary text-white' : 'bg-accent text-white',
                )}
              >
                {readOnly ? (
                  event.day
                ) : (
                  <input
                    type="number"
                    aria-label={`Día del hito ${i + 1}`}
                    value={event.day}
                    onChange={(e) =>
                      onChange(updateEventAt(events, i, 'day', parseInt(e.target.value, 10)))
                    }
                    className="w-full text-center bg-transparent border-none outline-none text-white"
                  />
                )}
              </div>
              <div className="flex-1 w-0.5 bg-border" />
            </div>

            <Card className="flex-1 p-6 rounded-lg border-2 border-muted shadow-sm bg-white relative overflow-hidden">
              {!readOnly && allowDelete && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Eliminar hito ${i + 1}`}
                  onClick={() => onChange(removeEventAt(events, i))}
                  className="absolute top-4 right-4 h-8 w-8 text-danger hover:bg-danger/10 rounded-full"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}

              <div className="grid md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="bg-primary/5 text-primary border-none text-[8px] font-black uppercase"
                    >
                      {readOnly ? event.phase : 'Fase'}
                    </Badge>
                    {!readOnly && (
                      <input
                        aria-label={`Fase del hito ${i + 1}`}
                        value={event.phase}
                        onChange={(e) => onChange(updateEventAt(events, i, 'phase', e.target.value))}
                        className="text-[10px] font-bold text-muted-foreground border-none bg-transparent outline-none w-full"
                      />
                    )}
                  </div>
                  {readOnly ? (
                    <p className="font-bold text-foreground">{event.action}</p>
                  ) : (
                    <Textarea
                      aria-label={`Acción del hito ${i + 1}`}
                      value={event.action}
                      onChange={(e) => onChange(updateEventAt(events, i, 'action', e.target.value))}
                      className="font-bold text-foreground border-none bg-muted rounded-xl p-3 min-h-[60px]"
                    />
                  )}
                  {renderEventExtra?.(event, i)}
                </div>

                <div className="space-y-4 flex flex-col justify-end">
                  <div className="space-y-1">
                    <p className="text-[8px] font-black uppercase text-muted-foreground ml-1">
                      Variante
                    </p>
                    {readOnly ? (
                      <Badge className="bg-foreground text-white border-none h-5 px-2 text-[8px] font-bold">
                        Variante {event.variantIndex + 1}
                      </Badge>
                    ) : (
                      <Select
                        value={String(event.variantIndex)}
                        onValueChange={(v) =>
                          onChange(updateEventAt(events, i, 'variantIndex', parseInt(v, 10)))
                        }
                      >
                        <SelectTrigger className="h-8 rounded-lg bg-success/10 border-none font-bold text-[10px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {variantLabels.map((label, v) => (
                            <SelectItem key={v} value={String(v)} className="font-bold">
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {channels
                      .filter((ch) => !readOnly || event.channels.includes(ch))
                      .map((ch) =>
                        readOnly ? (
                          <div
                            key={ch}
                            className="flex items-center gap-1 text-[9px] font-bold text-muted-foreground uppercase"
                          >
                            {ch}
                          </div>
                        ) : (
                          <Badge
                            key={ch}
                            variant={event.channels.includes(ch) ? 'default' : 'outline'}
                            className="cursor-pointer text-[8px] uppercase font-black px-2.5 py-1 rounded-lg"
                            onClick={() => onChange(toggleEventChannel(events, i, ch))}
                          >
                            {ch}
                          </Badge>
                        ),
                      )}
                  </div>
                </div>
              </div>
              
              {/* ITINERARIO SOCIAL */}
              {event.channels.includes('Social') && event.socialSchedule && Object.keys(event.socialSchedule).length > 0 && (
                <div className="mt-6 pt-6 border-t border-border">
                  <div className="flex items-center justify-between mb-4">
                    <h5 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Itinerario Social</h5>
                  </div>
                  <div className="space-y-3">
                    {Object.entries(event.socialSchedule).map(([platform, posts]) => {
                      const postArray = Array.isArray(posts) ? posts : [posts];
                      return postArray.map((post, postIndex) => {
                        const slotMeta = slotMetaMap.get(`${i}:${platform}:${postIndex}`);
                        const effectiveMode = slotMeta?.mode || 'video';
                        const canInfographic = slotMeta?.canInfographic ?? supportsInfographicSlot(platform, post.format);
                        const isStory = (post.format || '').toLowerCase() === 'story';
                        const sceneTag = isStory ? '1 esc.' : `${infographicReelScenes} esc.`;

                        return (
                        <div key={`${platform}-${postIndex}`} className="flex flex-wrap items-center gap-3 bg-muted/30 p-3 rounded-xl border border-border/50">
                           <div className={cn('flex-1 grid gap-3 items-center', showProductionMode ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2 md:grid-cols-3')}>
                              {/* Hora */}
                              <div className="flex items-center gap-2">
                                <Clock className="h-3.5 w-3.5 text-muted-foreground"/>
                                {readOnly ? (
                                  <span className="text-xs font-bold">{post.time}</span>
                                ) : (
                                  <input type="time" value={post.time} onChange={(e) => onChange(updateSocialPost(events, i, platform, postIndex, { time: e.target.value }))} className="bg-transparent border-none text-xs font-bold outline-none w-20"/>
                                )}
                              </div>
                              
                              {/* Plataforma y Formato */}
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary" className="text-[9px] uppercase font-black bg-primary/10 text-primary border-none">{platform}</Badge>
                                {readOnly ? (
                                   <span className="text-xs font-semibold capitalize flex items-center gap-1">
                                     {post.format === 'story' ? <Smartphone className="h-3 w-3"/> : post.format === 'carousel' ? <Images className="h-3 w-3"/> : <Clapperboard className="h-3 w-3"/>}
                                     {post.format}
                                   </span>
                                ) : (
                                   <Select
                                     value={post.format}
                                     onValueChange={(v) =>
                                       onChange(
                                         updateSocialPost(events, i, platform, postIndex, {
                                           format: v,
                                           ...(v === 'carousel' ? { productionMode: 'video' } : {}),
                                         }),
                                       )
                                     }
                                   >
                                     <SelectTrigger className="h-7 text-xs border-none bg-transparent shadow-none px-0 gap-1 min-w-[80px]">
                                       <SelectValue />
                                     </SelectTrigger>
                                     <SelectContent>
                                       <SelectItem value="reel"><div className="flex items-center gap-2"><Clapperboard className="h-3 w-3"/> Reel</div></SelectItem>
                                       <SelectItem value="story"><div className="flex items-center gap-2"><Smartphone className="h-3 w-3"/> Story</div></SelectItem>
                                       <SelectItem value="carousel"><div className="flex items-center gap-2"><Images className="h-3 w-3"/> Carousel</div></SelectItem>
                                     </SelectContent>
                                   </Select>
                                )}
                              </div>

                              {/* Video Assigned */}
                              <div className="flex items-center gap-2">
                                <FileVideo className="h-3.5 w-3.5 text-muted-foreground shrink-0"/>
                                {readOnly ? (
                                   <span className="text-xs text-muted-foreground font-medium truncate">{post.videoName}</span>
                                ) : (
                                   <input value={post.videoName} onChange={(e) => onChange(updateSocialPost(events, i, platform, postIndex, { videoName: e.target.value }))} className="bg-transparent border-none text-xs font-medium outline-none w-full placeholder:text-muted-foreground" placeholder="Variante..."/>
                                )}
                              </div>

                              {/* Tipo de Producción: Video ADN vs Infografía Animada */}
                              {showProductionMode && (
                                <div className="flex items-center justify-end gap-1.5">
                                  {readOnly || !canInfographic ? (
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'text-[10px] font-bold',
                                        effectiveMode === 'infographic'
                                          ? 'bg-primary/10 text-primary border-primary/25'
                                          : 'bg-card text-muted-foreground border-border',
                                      )}
                                    >
                                      {effectiveMode === 'infographic' ? `Infografía · ${sceneTag}` : 'Video ADN'}
                                    </Badge>
                                  ) : (
                                    <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onChange(
                                            updateSocialPost(events, i, platform, postIndex, {
                                              productionMode: 'video',
                                            }),
                                          )
                                        }
                                        className={cn(
                                          'px-2 py-1 rounded-md text-[10px] font-bold transition-colors',
                                          effectiveMode === 'video'
                                            ? 'bg-foreground text-white'
                                            : 'text-muted-foreground hover:text-foreground',
                                        )}
                                      >
                                        Video
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onChange(
                                            updateSocialPost(events, i, platform, postIndex, {
                                              productionMode: 'infographic',
                                            }),
                                          )
                                        }
                                        className={cn(
                                          'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold transition-colors',
                                          effectiveMode === 'infographic'
                                            ? 'bg-primary text-white'
                                            : 'text-muted-foreground hover:text-foreground',
                                        )}
                                      >
                                        <Sparkles className="h-2.5 w-2.5" />
                                        Infografía
                                        {effectiveMode === 'infographic' && (
                                          <span className="opacity-85 text-[9px] tabular-nums">({sceneTag})</span>
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                           </div>
                        </div>
                        );
                      });
                    })}
                  </div>
                </div>
              )}
            </Card>
          </div>
        ))}
      </div>

      {events.length === 0 && (
        <p className={cn('text-sm text-muted-foreground italic px-2')}>
          Sin hitos. Añade el primero para empezar el cronograma.
        </p>
      )}
    </div>
  );
}
