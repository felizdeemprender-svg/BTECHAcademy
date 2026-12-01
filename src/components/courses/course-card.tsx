
'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { 
  Clock, 
  Star, 
  Users, 
  UserPlus, 
  Loader2, 
  PlayCircle 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';

interface CourseCardProps {
  course: {
    id: string;
    slug: string;
    title: string;
    description: string;
    price: number;
    duration: number;
    rating: number;
    students: number;
    thumbnail: string;
    tags: string[];
    salesPageId?: string | null;
    tutor?: {
      id: string;
      username: string;
      displayName: string;
      photo: string;
      subscription?: {
        status: string;
      };
    };
  };
  showTutor?: boolean;
  onAction?: (courseId: string) => Promise<void>;
}

export function CourseCard({ course, showTutor = true, onAction }: CourseCardProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);

  const handleAction = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!onAction) return;

    setLoading(true);
    try {
      await onAction(course.id);
    } catch (error) {
      console.error('Action error:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="group overflow-hidden flex flex-col bg-card hover:border-foreground/20">
      <div className="relative aspect-video overflow-hidden bg-muted/50">
        <Image 
          src={course.thumbnail || '/assets/presets/01-academy-auth.png'} 
          alt={course.title} 
          fill 
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out" 
          unoptimized 
        />
        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/[0.06]" />
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1 min-w-0">
            {course.tags?.slice(0, 2).map((tag, idx) => (
              <Badge key={idx} className="bg-card/95 text-foreground hover:bg-card backdrop-blur-sm border-border/80 font-medium text-[11px] py-0.5 max-w-[140px] truncate">
                {tag}
              </Badge>
            ))}
          </div>
          <Badge className={
            course.price == null ? "bg-muted-foreground text-white border-transparent shrink-0" :
            Number(course.price) === 0 ? "bg-success text-white border-transparent shrink-0" : 
            "bg-primary text-primary-foreground border-transparent shrink-0"
          }>
            {course.price == null ? 'A consultar' : Number(course.price) === 0 ? 'Gratis' : `$${Number(course.price).toLocaleString('es-AR')}`}
          </Badge>
        </div>
      </div>
      
      <CardContent className="p-5 flex-1 space-y-3.5">
        <div className="flex justify-between items-center text-xs font-medium text-muted-foreground tabular-nums">
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> 
            {course.duration ? `${course.duration}h` : 'A tu ritmo'}
          </span>
          <span className="flex items-center gap-1">
            <Star className="h-3.5 w-3.5 text-warn fill-warn" /> 
            {course.rating || 'Nuevo'}
          </span>
          <span className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> 
            {course.students || 0}
          </span>
        </div>
        
        <h3 className="text-lg font-headline font-semibold text-foreground group-hover:text-primary transition-colors duration-150 leading-snug line-clamp-2">
          {course.title}
        </h3>
        
        <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
          {course.description}
        </p>
        
        {showTutor && course.tutor && (
          <div className="flex items-center gap-3 pt-1">
            <div className="relative w-9 h-9 rounded-full overflow-hidden bg-muted ring-1 ring-inset ring-black/[0.08] shrink-0">
              <Image 
                src={course.tutor.photo || `https://api.dicebear.com/7.x/adventurer/svg?seed=${course.tutor.displayName || 'tutor'}`} 
                alt={course.tutor.displayName}
                fill
                sizes="36px"
                className="object-cover"
                unoptimized
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {course.tutor.displayName}
              </p>
              {course.tutor.username ? (
                <Link 
                  href={`/tutor/${course.tutor.username}`}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Ver perfil
                </Link>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">
                  Tutor verificado
                </span>
              )}
            </div>
            {course.tutor.subscription?.status === 'active' && (
              <Badge variant="outline" className="text-[11px] bg-success/10 text-success border-success/20 font-semibold shrink-0">
                Verificado
              </Badge>
            )}
          </div>
        )}
      </CardContent>
      
      <CardFooter className="p-5 pt-0">
        <Link href={course.salesPageId ? `/v/${course.salesPageId}?v=2` : `/courses/${course.id}`} className="w-full">
          <Button className="w-full h-10 font-semibold bg-primary hover:bg-primary/90">
            {course.salesPageId ? 'Ver Landing y Matricularse' : 'Ver Detalles'}
          </Button>
        </Link>
      </CardFooter>
    </Card>
  );
}
