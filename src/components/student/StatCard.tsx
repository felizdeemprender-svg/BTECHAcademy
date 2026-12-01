
import { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  color?: 'accent' | 'emerald' | 'slate' | 'blue' | 'amber' | 'purple';
}

export function StudentStatCard({ 
  icon: Icon, 
  label, 
  value, 
  color = 'slate' 
}: StatCardProps) {
  const colors = {
    accent: "bg-accent/10 text-accent",
    emerald: "bg-success/15 text-success",
    slate: "bg-muted text-foreground",
    blue: "bg-blue-100 text-blue-700",
    amber: "bg-warn/15 text-warn",
    purple: "bg-primary/15 text-primary"
  };

  return (
    <Card className="bg-card overflow-hidden group transition-[border-color,background-color] duration-150 ease-out hover:border-foreground/20">
      <CardContent className="p-4 md:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className={cn(
            "p-2.5 rounded-sm transition-colors duration-150",
            colors[color]
          )}>
            <Icon className="h-5 w-5" />
          </div>
          <span className="text-2xl md:text-3xl font-headline font-bold text-foreground tracking-tight tabular-nums">
            {value}
          </span>
        </div>
        <p className="text-xs font-medium text-muted-foreground leading-snug">
          {label}
        </p>
      </CardContent>
    </Card>
  );
}
