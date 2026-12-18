'use client';

import { Bell, FilePlus2, FileText, Home, LifeBuoy, Menu, Scale, Zap } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/features/auth';
import {
  getAccessibleModules,
  getLandingRoute,
  hasPermission,
  hasSystemModule,
} from '@/lib/auth/permissions';
import { lo } from '@/lib/i18n/lo';
import { cn } from '@/lib/utils/cn';
import type { ModuleKey } from '@/types/domain';

interface MobileNavbarProps {
  moduleKey?: ModuleKey | null;
  unreadCount?: number;
  menuOpen: boolean;
  onMenuClick: () => void;
}

export function MobileNavbar({
  moduleKey,
  unreadCount = 0,
  menuOpen,
  onMenuClick,
}: MobileNavbarProps) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);

  const accessibleModules = user ? getAccessibleModules(user) : [];
  const resolvedModule: ModuleKey | null = moduleKey ?? accessibleModules[0] ?? null;
  const canCreate =
    user && resolvedModule ? hasPermission(user, resolvedModule, 'create') : false;

  const homeHref = user ? getLandingRoute(user) : '/';
  const isHomeActive = pathname === homeHref;

  // Primary module navigation target (only from user's permitted modules)
  const moduleHref =
    resolvedModule === 'gc' ? '/contracts' : resolvedModule === 'legal' ? '/legal' : '/ppa';
  const moduleLabel =
    resolvedModule === 'gc' ? 'GC' : resolvedModule === 'legal' ? 'Legal' : 'PPA';
  const ModuleIcon =
    resolvedModule === 'gc' ? FileText : resolvedModule === 'legal' ? Scale : Zap;
  const isModuleActive = Boolean(
    resolvedModule &&
      (pathname === moduleHref || pathname.startsWith(`${moduleHref}/`)),
  );

  // Create or module list action
  const createHref =
    resolvedModule === 'gc'
      ? '/contracts/new'
      : resolvedModule === 'legal'
        ? '/legal/new'
        : '/ppa/new';

  const legalListHref =
    user && !hasSystemModule(user, 'legal-documents') && hasSystemModule(user, 'legal-cases')
      ? '/legal/cases'
      : '/legal/regulations';

  const contractsHref =
    resolvedModule === 'gc'
      ? '/contracts/list'
      : resolvedModule === 'legal'
        ? legalListHref
        : '/ppa/contracts';

  const isNotificationsActive = pathname.startsWith('/notifications');
  const isSupportActive = pathname.startsWith('/support');
  const isContractsActive = Boolean(
    resolvedModule && (pathname === contractsHref || pathname.startsWith(`${contractsHref}/`)),
  );
  const isCreateActive = Boolean(resolvedModule && pathname === createHref);

  return (
    <nav
      aria-label={lo.nav.mainMenu}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-white/92 px-2 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] shadow-[0_-8px_25px_rgba(0,0,0,0.08)] backdrop-blur-2xl transition-all duration-200 md:hidden dark:border-white/10 dark:bg-[#071329]/95 dark:shadow-[0_-8px_25px_rgba(0,0,0,0.4)] print:hidden"
    >
      <div className="mx-auto flex max-w-md items-center justify-around gap-1">
        {/* 1. Home */}
        <Link
          href={homeHref}
          aria-current={isHomeActive ? 'page' : undefined}
          className={cn(
            'group relative flex min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
            isHomeActive
              ? 'font-semibold text-primary dark:text-[#5cc8ff]'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <div
            className={cn(
              'flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
              isHomeActive && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
            )}
          >
            <Home className="size-5" aria-hidden="true" />
          </div>
          <span className="text-[10px] leading-none tracking-tight">{lo.common.home}</span>
          {isHomeActive ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
            />
          ) : null}
        </Link>

        {/* 2. Primary Accessible Module (hidden if user has no module access) */}
        {resolvedModule ? (
          <Link
            href={moduleHref}
            aria-current={isModuleActive && !isCreateActive ? 'page' : undefined}
            className={cn(
              'group relative flex min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
              isModuleActive && !isCreateActive
                ? 'font-semibold text-primary dark:text-[#5cc8ff]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <div
              className={cn(
                'flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
                isModuleActive && !isCreateActive && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
              )}
            >
              <ModuleIcon className="size-5" aria-hidden="true" />
            </div>
            <span className="text-[10px] leading-none tracking-tight">{moduleLabel}</span>
            {isModuleActive && !isCreateActive ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
              />
            ) : null}
          </Link>
        ) : null}

        {/* 3. Center Action: Quick Create (+) or Permitted List or Support */}
        {resolvedModule && canCreate ? (
          <Link
            href={createHref}
            aria-label={resolvedModule === 'legal' ? lo.nav.createLegal : lo.nav.create}
            aria-current={isCreateActive ? 'page' : undefined}
            className="group relative -mt-3 flex min-w-14 flex-1 flex-col items-center justify-center text-center"
          >
            <div
              className={cn(
                'flex size-11 items-center justify-center rounded-full bg-[image:var(--primary-gradient)] text-white shadow-lg shadow-blue-600/30 ring-4 ring-background transition-transform duration-150 group-active:scale-90',
                isCreateActive && 'ring-primary dark:ring-[#d4b37a]',
              )}
            >
              <FilePlus2 className="size-5" aria-hidden="true" />
            </div>
            <span
              className={cn(
                'mt-1 text-[10px] leading-none tracking-tight',
                isCreateActive
                  ? 'font-semibold text-primary dark:text-[#5cc8ff]'
                  : 'text-muted-foreground',
              )}
            >
              {resolvedModule === 'legal' ? lo.nav.createLegal : lo.nav.create}
            </span>
          </Link>
        ) : resolvedModule ? (
          <Link
            href={contractsHref}
            aria-current={isContractsActive ? 'page' : undefined}
            className={cn(
              'group relative flex min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
              isContractsActive
                ? 'font-semibold text-primary dark:text-[#5cc8ff]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <div
              className={cn(
                'flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
                isContractsActive && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
              )}
            >
              <FileText className="size-5" aria-hidden="true" />
            </div>
            <span className="text-[10px] leading-none tracking-tight">
              {resolvedModule === 'legal'
                ? legalListHref === '/legal/cases'
                  ? lo.nav.cases
                  : lo.nav.regulations
                : lo.nav.contracts}
            </span>
            {isContractsActive ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
              />
            ) : null}
          </Link>
        ) : (
          <Link
            href="/support"
            aria-current={isSupportActive ? 'page' : undefined}
            className={cn(
              'group relative flex min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
              isSupportActive
                ? 'font-semibold text-primary dark:text-[#5cc8ff]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <div
              className={cn(
                'flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
                isSupportActive && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
              )}
            >
              <LifeBuoy className="size-5" aria-hidden="true" />
            </div>
            <span className="text-[10px] leading-none tracking-tight">{lo.nav.support}</span>
            {isSupportActive ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
              />
            ) : null}
          </Link>
        )}

        {/* 4. Notifications with badge */}
        <Link
          href="/notifications"
          aria-current={isNotificationsActive ? 'page' : undefined}
          className={cn(
            'group relative flex min-w-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
            isNotificationsActive
              ? 'font-semibold text-primary dark:text-[#5cc8ff]'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <div
            className={cn(
              'relative flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
              isNotificationsActive && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
            )}
          >
            <Bell className="size-5" aria-hidden="true" />
            {unreadCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 py-0.5 text-[9px] leading-none font-bold text-white ring-2 ring-background tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </div>
          <span className="text-[10px] leading-none tracking-tight">{lo.nav.notifications}</span>
          {isNotificationsActive ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
            />
          ) : null}
        </Link>

        {/* 5. Menu Drawer Trigger */}
        <button
          type="button"
          aria-label={lo.nav.mainMenu}
          aria-expanded={menuOpen}
          onClick={onMenuClick}
          className={cn(
            'group relative flex min-w-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-1 text-center transition-all duration-150',
            menuOpen
              ? 'font-semibold text-primary dark:text-[#5cc8ff]'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <div
            className={cn(
              'flex size-8 items-center justify-center rounded-lg transition-transform duration-150 group-active:scale-90',
              menuOpen && 'bg-primary/10 dark:bg-[#5cc8ff]/15',
            )}
          >
            <Menu className="size-5" aria-hidden="true" />
          </div>
          <span className="text-[10px] leading-none tracking-tight">{lo.nav.mainMenu}</span>
          {menuOpen ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 size-1 rounded-full bg-primary dark:bg-[#5cc8ff]"
            />
          ) : null}
        </button>
      </div>
    </nav>
  );
}
