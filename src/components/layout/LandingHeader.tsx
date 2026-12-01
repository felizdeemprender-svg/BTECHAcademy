'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Menu, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePathname } from 'next/navigation';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from '@/components/ui/sheet';

const NAV_LINKS = [
  { href: '/', label: 'Inicio' },
  { href: '/courses', label: 'Catálogo' },
  { href: '/planes', label: 'Planes' },
  { href: '/about', label: 'Institución' },
  { href: '/services', label: 'Servicios' },
];

export function LandingHeader() {
  const pathname = usePathname();

  return (
    <header className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between border-b border-border bg-card/85 backdrop-blur-md sticky top-0 z-50">
      <Link href="/" className="flex items-center gap-3 group cursor-pointer">
        <div className="w-10 h-10 rounded-sm bg-primary flex items-center justify-center transition-transform duration-150 ease-out group-active:scale-95">
          <Sparkles className="text-primary-foreground h-5 w-5" />
        </div>
        <div className="flex flex-col">
          <span className="font-headline font-bold text-lg text-primary tracking-tight leading-none">FastoriaAcademy</span>
          <span className="text-[11px] font-semibold text-accent mt-0.5">Potenciado por IA</span>
        </div>
      </Link>

      <nav className="hidden md:flex items-center gap-7">
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "text-sm font-semibold transition-colors duration-150",
              pathname === link.href ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="flex gap-2 sm:gap-3 items-center">
        <Link href="/auth">
          <Button variant="ghost" className="font-semibold text-sm">Entrar</Button>
        </Link>
        <Link href="/auth" className="hidden md:inline-flex">
          <Button className="bg-primary hover:bg-primary/90 text-white font-semibold px-5 h-10">
            Acceso Institucional
          </Button>
        </Link>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden h-10 w-10" aria-label="Abrir menú">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-6 flex flex-col">
            <SheetHeader className="text-left">
              <SheetTitle className="text-primary font-bold text-xl">Menú</SheetTitle>
            </SheetHeader>
            <nav className="flex flex-col gap-1 mt-4 flex-1">
              {NAV_LINKS.map((link) => (
                <SheetClose asChild key={link.href}>
                  <Link
                    href={link.href}
                    className={cn(
                      "px-3.5 py-2.5 rounded-sm text-sm font-semibold transition-colors duration-150",
                      pathname === link.href
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    {link.label}
                  </Link>
                </SheetClose>
              ))}
            </nav>
            <SheetClose asChild>
              <Link href="/auth">
                <Button className="w-full bg-primary hover:bg-primary/90 text-white font-semibold h-11">
                  Acceso Institucional
                </Button>
              </Link>
            </SheetClose>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
