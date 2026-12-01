'use client';

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { 
  Search, 
  Filter,
  DollarSign,
  BookOpen,
  Award
} from 'lucide-react';
import { CourseCard } from '@/components/courses/course-card';
import { LandingHeader } from '@/components/layout/LandingHeader';
import { LandingFooter } from '@/components/layout/LandingFooter';
import { useToast } from '@/hooks/use-toast';
import { SmartFilterBar } from '@/components/ui/smart-filter-bar';

export default function CoursesPage() {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [selectedLevel, setSelectedLevel] = useState('Todos');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [sortBy, setSortBy] = useState('newest');
  const [requestingId, setRequestingId] = useState<string | null>(null);

  // API Data State
  const [marketplaceData, setMarketplaceData] = useState<any[]>([]);
  const [categoriesData, setCategoriesData] = useState<any[]>([]);
  const [levelsData, setLevelsData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMarketplace = async () => {
      try {
        const response = await fetch('/api/marketplace');
        const data = await response.json();
        if (data.marketplace) {
          setMarketplaceData(data.marketplace);
          setCategoriesData(data.categories || []);
          setLevelsData(data.levels || []);
        }
      } catch (error) {
        console.error("[Marketplace] Error:", error);
        toast({
          variant: 'destructive',
          title: 'Error de conexión',
          description: 'No pudimos cargar el catálogo de cursos.'
        });
      } finally {
        setLoading(false);
      }
    };
    fetchMarketplace();
  }, [toast]);

  const categories = useMemo(() => ['Todos', ...Array.from(new Set((categoriesData || []).map(c => c.name)))], [categoriesData]);
  const levels = useMemo(() => ['Todos', ...Array.from(new Set((levelsData || []).map(l => l.name)))], [levelsData]);

  // Filtering Logic
  const filteredCourses = useMemo(() => {
    if (loading) return [];

    return marketplaceData.filter(course => {
      // 1. Category Filter
      if (selectedCategory !== 'Todos') {
        const categoryMatch = course.category === selectedCategory || 
                             (categoriesData.find(c => c.id === course.categoryId)?.name === selectedCategory);
        if (!categoryMatch) return false;
      }

      // 2. Level Filter
      if (selectedLevel !== 'Todos') {
        const level = (course.level || '').toLowerCase();
        const target = selectedLevel.toLowerCase();
        const isMatch = level === target || 
          (target === 'principiante' && level === 'beginner') ||
          (target === 'intermedio' && level === 'intermediate') ||
          (target === 'avanzado' && level === 'advanced');
        if (!isMatch) return false;
      }

      // 3. Price Filter
      const price = course.pricing?.amount || 0;
      if (priceFilter === 'free' && price > 0) return false;
      if (priceFilter === 'paid' && price === 0) return false;

      // 4. Search Term
      if (searchTerm) {
        const search = searchTerm.toLowerCase();
        const matchesTitle = (course.title || '').toLowerCase().includes(search);
        const matchesMentor = (course.tutor?.displayName || '').toLowerCase().includes(search);
        const matchesTags = (course.tags || []).some((tag: string) => tag.toLowerCase().includes(search));
        if (!matchesTitle && !matchesMentor && !matchesTags) return false;
      }

      return true;
    });
  }, [marketplaceData, loading, selectedCategory, selectedLevel, priceFilter, searchTerm, categoriesData]);

  // Sorting
  const sortedCourses = useMemo(() => {
    const list = [...filteredCourses];
    switch (sortBy) {
      case 'newest':
        list.sort((a, b) => b.id > a.id ? 1 : -1);
        break;
      case 'rating':
        list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        break;
      case 'students':
        list.sort((a, b) => (b.studentsCount || 0) - (a.studentsCount || 0));
        break;
      case 'price_low':
        list.sort((a, b) => (a.pricing?.amount || 0) - (b.pricing?.amount || 0));
        break;
      case 'price_high':
        list.sort((a, b) => (b.pricing?.amount || 0) - (a.pricing?.amount || 0));
        break;
    }
    return list;
  }, [filteredCourses, sortBy]);

  const handleRequestInvitation = async (courseId: string) => {
    setRequestingId(courseId);
    try {
      // Simulación - En el futuro esto podría ir a una API de inscripciones
      await new Promise(resolve => setTimeout(resolve, 1500));
      toast({
        title: 'Solicitud Enviada',
        description: 'El tutor ha sido notificado.',
      });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo enviar la solicitud.' });
    } finally {
      setRequestingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <LandingHeader />
      
      {/* Search & Filter Bar */}
      <div className="bg-card/90 backdrop-blur-md border-b border-border sticky top-[76px] z-40 py-3.5">
        <div className="container mx-auto px-6">
          <div className="flex flex-col lg:flex-row gap-4 items-center">
            <div className="flex-1 w-full">
              <SmartFilterBar 
                placeholder="Buscar cursos, tutores, especialidades..."
                value={searchTerm}
                onChange={setSearchTerm}
                className="bg-card"
              />
            </div>
            
            <div className="flex items-center gap-3 bg-card px-4 h-[66px] rounded-xl border border-border shrink-0 w-full lg:w-auto justify-between lg:justify-start">
              <label htmlFor="course-sort" className="text-xs font-semibold text-muted-foreground">Ordenar:</label>
              <select 
                id="course-sort"
                value={sortBy} 
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent font-semibold text-sm focus:outline-none text-foreground cursor-pointer"
              >
                <option value="newest">Más nuevos</option>
                <option value="rating">Mejor calificados</option>
                <option value="students">Más populares</option>
                <option value="price_low">Precio: Menor a mayor</option>
                <option value="price_high">Precio: Mayor a menor</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <main className="flex-1 container mx-auto px-6 py-8">
        <div className="flex flex-col lg:flex-row gap-8">
          <aside className="lg:w-64 shrink-0 space-y-6">
            <Card className="overflow-hidden bg-card">
              <CardContent className="p-5 space-y-5">
                <div className="flex items-center gap-2 text-foreground font-headline font-semibold text-base">
                  <Filter className="h-4 w-4 text-primary" />
                  <h3>Filtros Avanzados</h3>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Categoría</h4>
                  {loading ? (
                    <div className="flex flex-wrap gap-2">
                      {[72, 96, 84, 110, 88].map((w, idx) => (
                        <div key={idx} className="h-7 rounded-full bg-muted/70" style={{ width: `${w}px` }} />
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map(cat => (
                        <Badge 
                          key={cat} 
                          onClick={() => setSelectedCategory(cat)}
                          variant={selectedCategory === cat ? 'default' : 'outline'}
                          className="cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95"
                        >
                          {cat}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-4 border-t border-border">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Nivel Académico</h4>
                  {loading ? (
                    <div className="flex flex-wrap gap-2">
                      {[64, 86, 78].map((w, idx) => (
                        <div key={idx} className="h-7 rounded-full bg-muted/70" style={{ width: `${w}px` }} />
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {levels.map(lvl => (
                        <Badge 
                          key={lvl} 
                          onClick={() => setSelectedLevel(lvl)}
                          variant={selectedLevel === lvl ? 'default' : 'outline'}
                          className="cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95"
                        >
                          {lvl}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-4 border-t border-border">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Presupuesto</h4>
                  <div className="space-y-2.5">
                    {['all', 'free', 'paid'].map((val) => (
                      <label key={val} className="flex items-center gap-2.5 cursor-pointer group">
                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors duration-150 ${priceFilter === val ? 'border-primary bg-primary' : 'border-input bg-card group-hover:border-primary/60'}`}>
                          {priceFilter === val && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                        <input type="radio" className="hidden" checked={priceFilter === val} onChange={() => setPriceFilter(val as any)} />
                        <span className={`text-sm font-medium transition-colors duration-150 ${priceFilter === val ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'}`}>
                          {val === 'all' ? 'Todos' : val === 'free' ? 'Gratuitos' : 'Inversión'}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </aside>

          <div className="flex-1">
            {loading ? (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true" aria-label="Cargando catálogo de cursos">
                {Array(6).fill(0).map((_, i) => (
                  <Card key={i} className="overflow-hidden flex flex-col bg-card">
                    <div className="aspect-video bg-muted/60" />
                    <div className="p-5 flex-1 space-y-3.5">
                      <div className="flex justify-between">
                        <div className="h-3.5 w-12 rounded-sm bg-muted/70" />
                        <div className="h-3.5 w-10 rounded-sm bg-muted/70" />
                        <div className="h-3.5 w-10 rounded-sm bg-muted/70" />
                      </div>
                      <div className="h-5 w-4/5 rounded-sm bg-muted/80" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-full rounded-sm bg-muted/60" />
                        <div className="h-3.5 w-2/3 rounded-sm bg-muted/60" />
                      </div>
                      <div className="flex items-center gap-3 pt-2">
                        <div className="h-9 w-9 rounded-full bg-muted/70 shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-3.5 w-28 rounded-sm bg-muted/70" />
                          <div className="h-3 w-16 rounded-sm bg-muted/50" />
                        </div>
                      </div>
                    </div>
                    <div className="p-5 pt-0">
                      <div className="h-10 w-full rounded-sm bg-muted/70" />
                    </div>
                  </Card>
                ))}
              </div>
            ) : sortedCourses.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 bg-card rounded-xl border border-dashed border-border">
                <BookOpen className="h-14 w-14 text-muted-foreground/40 mb-4" />
                <h3 className="text-lg font-headline font-semibold text-foreground mb-1.5">No encontramos coincidencias</h3>
                <p className="text-sm text-muted-foreground max-w-xs text-center">Intenta ajustar los filtros o los términos de tu búsqueda.</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in duration-200">
                {sortedCourses.map((course) => (
                  <CourseCard 
                    key={course.salesPageId} 
                    course={course} 
                    onAction={handleRequestInvitation}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
      
      <LandingFooter />
    </div>
  );
}
