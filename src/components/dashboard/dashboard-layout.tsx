'use client';

import { SidebarNav } from '@/components/layout/sidebar-nav';
import { useAuth } from '@/components/auth-context';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { 
  SidebarProvider, 
  Sidebar, 
  SidebarContent, 
  SidebarTrigger,
  SidebarInset,
  SidebarHeader,
  SidebarFooter
} from '@/components/ui/sidebar';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import Link from 'next/link';
import { SubscriptionAlert } from '@/components/dashboard/subscription-alert';
import { Logo } from '@/components/logo';
import { EvoChatWidget } from "@/components/evo/evo-chat-widget";
import { isCompanyTutorProfile } from '@/domain/company';

interface DashboardLayoutProps {
  children: React.ReactNode;
  defaultSidebarOpen?: boolean;
  fullWidth?: boolean;
  noPadding?: boolean;
}

export function DashboardLayout({ 
  children,
  defaultSidebarOpen = true,
  fullWidth = false,
  noPadding = false,
}: DashboardLayoutProps) {
  const { user, profile, logout, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/auth');
    }
  }, [user, isLoading, router]);

  const handleLogout = async () => {
    try {
      await logout();
      router.replace('/auth');
    } catch (error) {
      console.error("Error during manual logout:", error);
    }
  };

  if (isLoading || !user) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="space-y-4 w-64">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-8 w-1/2" />
        </div>
      </div>
    );
  }

  const isCorporateTutor = isCompanyTutorProfile(profile);

  return (
    <SidebarProvider defaultOpen={defaultSidebarOpen}>
      <div className="flex h-dvh bg-background overflow-hidden font-body w-full">
        <Sidebar collapsible="offcanvas" className="border-r border-[hsl(var(--sidebar-border))]">
          <SidebarHeader className="p-5">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-9 h-9 rounded-sm bg-accent text-accent-foreground flex items-center justify-center transition-transform duration-150 ease-out group-active:scale-95">
                <Logo size={22} />
              </div>
              <span className="font-headline font-bold text-lg text-[hsl(var(--sidebar-foreground))] tracking-tight">FastoriaAcademy</span>
            </Link>
          </SidebarHeader>
          
          <SidebarContent className="px-2">
            <SidebarNav />
          </SidebarContent>

          <SidebarFooter className="p-4">
            <div className="p-3.5 rounded-lg bg-white/[0.04] border border-white/10 space-y-3">
              <div className="flex items-center gap-3">
                <Avatar className="h-9 w-9 ring-1 ring-white/15">
                  <AvatarImage src={profile?.photoURL || undefined} />
                  <AvatarFallback className="bg-white/10 text-xs font-semibold text-white uppercase">{profile?.displayName?.[0]}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{profile?.displayName}</p>
                  <p className="text-[11px] font-medium text-white/70 capitalize mt-0.5 line-clamp-1">
                    {profile?.roles?.filter((r: string) => r !== 'alumno' || profile.roles.length === 1).join(', ') || 'alumno'}
                  </p>
                </div>
              </div>
              <Button 
                variant="ghost" 
                size="sm"
                className="w-full justify-start text-white/75 hover:text-red-300 hover:bg-red-500/15 h-9 rounded-sm font-medium text-xs px-2.5"
                onClick={handleLogout}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar sesión
              </Button>
            </div>
          </SidebarFooter>
        </Sidebar>

        <SidebarInset className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-background">
          <header className="flex h-14 shrink-0 items-center gap-2 px-4 border-b border-border bg-card/85 backdrop-blur-md sticky top-0 z-10">
            <SidebarTrigger className="-ml-1 h-10 w-10 rounded-sm hover:bg-muted text-foreground" />
            <div className="h-4 w-px bg-border mx-1.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium tracking-wide text-muted-foreground truncate">
                Panel Institucional · FastoriaAcademy
              </p>
            </div>
          </header>
          <main className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
            {profile?.subscription?.status && profile.subscription.status !== 'active' && profile.subscription.status !== 'trialing' && (
              <SubscriptionAlert
                status={profile.subscription.status}
                gracePeriodEndsAt={profile.subscription.gracePeriodEndsAt}
                trialEndsAt={profile.subscription.trialEndsAt}
              />
            )}
            <div className={`flex-1 ${noPadding ? 'p-2 sm:p-4' : 'p-4 lg:p-8'}`}>
              <div className={`${fullWidth ? 'w-full' : 'max-w-7xl mx-auto'} pb-6`}>
                {children}
              </div>
            </div>
          </main>
        </SidebarInset>
        {!isCorporateTutor && <EvoChatWidget />}
      </div>
    </SidebarProvider>
  );
}