import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import {cn} from '@/lib/utils';

const textareaVariants = cva(
  'flex w-full rounded-sm border border-input bg-card px-3.5 py-2.5 text-base ring-offset-background transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-foreground/25 placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:border-ring/60 focus-visible:ring-2 focus-visible:ring-ring/25 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
  {
    variants: {
      size: {
        default: 'min-h-[80px]',
        lg: 'min-h-[120px]',
        xl: 'min-h-[160px]',
        '2xl': 'min-h-[200px]',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    VariantProps<typeof textareaVariants> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({className, size, ...props}, ref) => {
    return (
      <textarea
        className={cn(textareaVariants({size}), className)}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = 'Textarea';

export {Textarea, textareaVariants};
