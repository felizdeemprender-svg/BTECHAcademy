
'use client';

import React from 'react';
import { Search, BarChart3, LucideIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface SmartFilterBarProps {
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  icon?: LucideIcon;
  rightLabel?: string;
  className?: string;
}

export function SmartFilterBar({
  placeholder = "Buscar...",
  value,
  onChange,
  icon: Icon = Search,
  rightLabel = "Filtros Inteligentes Activos",
  className
}: SmartFilterBarProps) {
  return (
    <div className={cn(
      "flex flex-col md:flex-row gap-3 justify-between items-center bg-card p-3 rounded-xl border border-border",
      className
    )}>
      <div className="relative flex-1 w-full">
        <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input 
          placeholder={placeholder} 
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pl-10 bg-background/60 font-medium"
          size="default"
        />
      </div>
      <div className="flex items-center gap-2 px-3 shrink-0">
         <BarChart3 className="h-4 w-4 text-muted-foreground shrink-0" />
         <span className="text-xs font-medium text-muted-foreground">{rightLabel}</span>
      </div>
    </div>
  );
}
