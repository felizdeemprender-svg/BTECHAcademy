
import Image from 'next/image';
import Link from 'next/link';
import { ShieldCheck, CheckCircle2, PlayCircle, Clock, AlertCircle, ShieldAlert } from 'lucide-react';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface CourseCardProps {
  variant: 'list' | 'grid';
  courseId: string;
  title: string;
  thumbnail?: string;
  status: string;
  progressPercent: number;
  completedModulesCount: number;
  totalModules: number;
  duration?: string;
  isApproved?: boolean;
}

export function StudentCourseCard({
  variant,
  courseId,
  title,
  thumbnail,
  status,
  progressPercent,
  completedModulesCount,
  totalModules,
  duration,
  isApproved = true
}: CourseCardProps) {
  const isFinished = progressPercent >= 100;
  const isActive = status === 'active' && isApproved;
  const defaultImage = 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=800&auto=format&fit=crop';

  if (variant === 'list') {
    return (
      <Card className="bg-card overflow-hidden group hover:border-foreground/20">
        <div className="p-4 md:p-5 flex flex-col lg:flex-row justify-between items-center gap-4 md:gap-6">
          <div className="flex items-center gap-4 flex-1 min-w-0 w-full lg:w-auto">
            <div className="w-12 h-12 md:w-14 md:h-14 relative rounded-sm overflow-hidden shrink-0 ring-1 ring-inset ring-black/[0.08] bg-muted">
              <Image 
                src={thumbnail || defaultImage} 
                alt={title} 
                fill 
                className="object-cover" 
                unoptimized 
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-base md:text-lg text-foreground line-clamp-1 group-hover:text-primary transition-colors duration-150">
                {title}
              </h3>
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className={cn("h-3.5 w-3.5 shrink-0", isFinished ? "text-success" : "text-accent")} /> 
                {isFinished ? 'Programa Completado' : `Acceso: ${status === 'active' ? 'Autorizado' : 'Pendiente'}`}
              </p>
            </div>
          </div>
          
          <div className="flex flex-col sm:flex-row items-center gap-4 md:gap-6 shrink-0 w-full lg:w-auto">
            <div className="w-full sm:w-48 space-y-1.5">
              <div className="flex justify-between items-center text-xs font-medium text-muted-foreground tabular-nums">
                <span>Progreso</span>
                <span className="font-semibold text-foreground">{completedModulesCount} / {totalModules} módulos</span>
              </div>
              <Progress value={progressPercent} className="h-1.5 bg-secondary" />
            </div>
            
            <Link href={`/courses/${courseId}`} className="w-full sm:w-auto">
              <Button className={cn(
                "w-full sm:w-auto font-semibold h-10 px-5 gap-2", 
                isFinished ? "bg-success hover:bg-success/90 text-white" : "bg-primary"
              )}>
                {isFinished ? <CheckCircle2 className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
                {isFinished ? 'Ver Finalizado' : 'Continuar'}
              </Button>
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="group overflow-hidden flex flex-col bg-card hover:border-foreground/20">
      <div className="relative aspect-video overflow-hidden bg-muted">
        <Image 
          src={thumbnail || defaultImage} 
          alt={title} 
          fill 
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
          unoptimized
        />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/[0.08]" />
        <div className="absolute top-3 left-3">
          <Badge className={cn(
            "font-semibold border-transparent",
            isActive ? "bg-success text-white" : "bg-orange-500 text-white"
          )}>
            {isActive ? <CheckCircle2 className="h-3 w-3 mr-1" /> : isApproved ? <AlertCircle className="h-3 w-3 mr-1" /> : <ShieldAlert className="h-3 w-3 mr-1" />}
            {isActive ? 'Acceso Activo' : !isApproved ? 'En Auditoría' : 'Acceso Suspendido'}
          </Badge>
        </div>
      </div>
      
      <CardContent className="p-5 flex-1 space-y-4">
        <div className="flex justify-between items-center text-xs font-medium text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {duration || '0'}h estimadas</span>
          <span>{isActive ? 'En curso' : 'Restringido'}</span>
        </div>
        
        <h3 className="text-lg font-headline font-semibold text-foreground leading-snug line-clamp-2 min-h-[3.25rem]">
          {title}
        </h3>

        <div className="space-y-1.5 pt-1">
          <div className="flex justify-between items-end">
            <span className="text-xs font-medium text-muted-foreground">Tu progreso</span>
            <span className="text-xs font-semibold text-foreground tabular-nums">{progressPercent}%</span>
          </div>
          <Progress value={progressPercent} className="h-1.5 bg-secondary" />
        </div>
      </CardContent>

      <CardFooter className="p-5 pt-0">
        {isActive ? (
          <Link href={`/courses/${courseId}`} className="w-full">
            <Button className="w-full h-10 font-semibold bg-primary flex items-center justify-center gap-2 hover:bg-primary/90">
              <PlayCircle className="h-4 w-4" /> Continuar Aprendiendo
            </Button>
          </Link>
        ) : (
          <Button disabled className="w-full h-10 font-semibold bg-muted text-muted-foreground">
            {!isApproved ? 'Pendiente de Autorización' : 'Acceso No Disponible'}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
