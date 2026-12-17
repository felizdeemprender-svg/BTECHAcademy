export interface AudienceSegment {
  id: string;
  label: string;
  desc: string;
}

export function toggleAudienceSegment(
  selectedIds: readonly string[],
  segmentId: string,
): string[] {
  return selectedIds.includes(segmentId)
    ? selectedIds.filter((id) => id !== segmentId)
    : [...selectedIds, segmentId];
}

export function composeTargetAudience(
  baseAudience: string,
  segments: readonly AudienceSegment[],
  selectedIds: readonly string[],
): string {
  const selectedProfiles = segments
    .filter((segment) => selectedIds.includes(segment.id))
    .map((segment) => `${segment.label}: ${segment.desc}`);

  return [
    baseAudience.trim(),
    selectedProfiles.length > 0
      ? `Perfiles de público seleccionados:\n${selectedProfiles.join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
