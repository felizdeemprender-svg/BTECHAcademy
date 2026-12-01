
import { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  icon: LucideIcon;
  category: string;
  title: string;
  description?: string;
  version?: string;
  badges?: Array<{
    icon: LucideIcon;
    label: string;
    variant?: 'default' | 'outline' | 'secondary' | 'destructive';
    className?: string;
    iconClassName?: string;
  }>;
}

export function StudentPageHeader({
  icon: Icon,
  category,
  title,
  description,
  version,
  badges = []
}: PageHeaderProps) {
  return (
    <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-5 border-b border-border pb-6 mb-8">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-accent">
          <Icon className="h-4 w-4 shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-[0.14em]">
            {category}
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-headline font-bold text-foreground tracking-tight [text-wrap:balance]">
          {title}
        </h1>
        {description && (
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed [text-wrap:pretty] mt-1 flex flex-wrap items-center gap-2">
            {description}
            {version && (
              <span className="text-[11px] bg-muted text-muted-foreground border border-border/70 px-2 py-0.5 rounded-sm font-code tabular-nums">
                {version}
              </span>
            )}
          </p>
        )}
      </div>
      
      {badges.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {badges.map((badge, idx) => (
            <Badge 
              key={idx}
              variant={badge.variant || 'default'}
              className={cn(
                "px-3 py-1 rounded-full font-semibold text-xs tracking-normal",
                badge.variant === 'default' && !badge.className && "bg-foreground text-white border-transparent",
                badge.className
              )}
            >
              <badge.icon className={cn("h-3.5 w-3.5 mr-1.5", badge.iconClassName)} />
              {badge.label}
            </Badge>
          ))}
        </div>
      )}
    </header>
  );
}
