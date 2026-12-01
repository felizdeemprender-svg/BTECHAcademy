
import Link from 'next/link';
import { UserCircle, Target, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface FollowUpCardProps {
  id: string;
  title: string;
  goal: string;
  consumedSessions: number;
  totalSessions: number;
  status: 'active' | string;
}

export function StudentFollowUpCard({
  id,
  title,
  goal,
  consumedSessions,
  totalSessions,
  status
}: FollowUpCardProps) {
  const isActive = status === 'active';

  return (
    <Card className="bg-card overflow-hidden group hover:border-foreground/20">
      <div className="p-4 md:p-5 flex flex-col lg:flex-row justify-between items-center gap-4 md:gap-6">
        <div className="flex items-center gap-4 flex-1 min-w-0 w-full lg:w-auto">
          <div className="w-10 h-10 md:w-11 md:h-11 rounded-sm bg-primary/10 text-primary flex items-center justify-center font-semibold border border-primary/15 shrink-0">
            <UserCircle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-base md:text-lg text-foreground line-clamp-1 group-hover:text-primary transition-colors duration-150">
              {title}
            </h3>
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <Target className="h-3.5 w-3.5 shrink-0" /> Objetivo: {goal}
            </p>
          </div>
        </div>
        
        <div className="flex items-center justify-between lg:justify-end gap-4 md:gap-6 shrink-0 w-full lg:w-auto border-t lg:border-t-0 border-border pt-4 lg:pt-0">
          <div className="flex items-center gap-6">
            <div className="text-center">
              <p className="text-lg md:text-xl font-bold text-foreground leading-none tabular-nums">
                {consumedSessions} / {totalSessions}
              </p>
              <p className="text-[11px] font-medium text-muted-foreground mt-1">Sesiones</p>
            </div>
            
            <div className="text-center">
              <Badge className={cn(
                "px-2.5 py-0.5 rounded-full text-[11px] font-semibold border-transparent", 
                isActive ? "bg-success text-white" : "bg-danger text-white"
              )}>
                {isActive ? 'En Curso' : 'Pausado'}
              </Badge>
              <p className="text-[11px] font-medium text-muted-foreground mt-1">Estado</p>
            </div>
          </div>
          
          <Link href={`/mentoria/seguimientos/${id}`}>
            <Button 
              variant="outline" 
              size="icon" 
              className="h-10 w-10 text-foreground"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </Link>
        </div>
      </div>
    </Card>
  );
}
