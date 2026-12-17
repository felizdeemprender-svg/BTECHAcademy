'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  IMAGE_VISUAL_STYLE_META,
  resolveImageVisualStyle,
  type ImageVisualStyle,
} from '@/domain/images/image-style';

interface ImageStyleSelectorProps {
  value: ImageVisualStyle;
  onValueChange: (value: ImageVisualStyle) => void;
  className?: string;
}

export function ImageStyleSelector({
  value,
  onValueChange,
  className,
}: ImageStyleSelectorProps) {
  return (
    <Select value={value} onValueChange={(next) => onValueChange(resolveImageVisualStyle(next))}>
      <SelectTrigger className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.entries(IMAGE_VISUAL_STYLE_META) as [ImageVisualStyle, { label: string }][]).map(
          ([key, meta]) => (
            <SelectItem key={key} value={key}>
              {meta.label}
            </SelectItem>
          ),
        )}
      </SelectContent>
    </Select>
  );
}
