
import Link from 'next/link';
import { Zap, GraduationCap } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface TaskCardProps {
  id: string;
  title: string;
  mentorName: string;
  status: 'pending' | 'completed' | string;
  score?: number;
}

export function StudentTaskCard({
  id,
  title,
  mentorName,
  status,
  score
}: TaskCardProps) {
  const isCompleted = status === 'completed';
  const taskHref = `/mentoria/tasks?taskId=${encodeURIComponent(id)}&tab=${isCompleted ? 'history' : 'pending'}`;

  return (
    <Card className="bg-card overflow-hidden group hover:border-foreground/20">
      <div className="p-4 md:p-5 flex flex-col lg:flex-row justify-between items-center gap-4 md:gap-6">
        <div className="flex items-center gap-4 flex-1 min-w-0 w-full lg:w-auto">
          <div className={cn(
            "w-10 h-10 md:w-11 md:h-11 rounded-sm flex items-center justify-center text-white shrink-0", 
            isCompleted ? "bg-success" : "bg-accent"
          )}>
            <Zap className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-base md:text-lg text-foreground line-clamp-1 group-hover:text-primary transition-colors duration-150">
              {title}
            </h3>
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <GraduationCap className="h-3.5 w-3.5 shrink-0" /> Mentor: {mentorName}
            </p>
          </div>
        </div>
        
        <div className="flex items-center justify-between lg:justify-end gap-4 md:gap-6 shrink-0 w-full lg:w-auto border-t lg:border-t-0 border-border pt-4 lg:pt-0">
          <div className="flex items-center gap-6">
            <div className="text-center">
              <Badge className={cn(
                "px-2.5 py-0.5 rounded-full text-[11px] font-semibold border-transparent", 
                isCompleted ? "bg-success text-white" : "bg-warn text-white"
              )}>
                {isCompleted ? 'Finalizado' : 'Pendiente'}
              </Badge>
              <p className="text-[11px] font-medium text-muted-foreground mt-1">Estado</p>
            </div>
            
            {isCompleted && score !== undefined && (
              <div className="text-center">
                <p className="text-lg md:text-xl font-bold text-success leading-none tabular-nums">
                  {score}%
                </p>
                <p className="text-[11px] font-medium text-muted-foreground mt-1">Nota IA</p>
              </div>
            )}
          </div>
          
          <Link href={taskHref} className="flex-1 sm:flex-none">
            <Button 
              variant={isCompleted ? "outline" : "default"} 
              className="w-full sm:w-auto font-semibold h-10 px-5"
            >
              {isCompleted ? 'Ver Feedback' : 'Responder'}
            </Button>
          </Link>
        </div>
      </div>
    </Card>
  );
}
