import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Disc,
  FileBarChart2,
  History,
  LayoutGrid,
  LogOut,
  Monitor,
  PackageCheck,
  Settings,
  Smartphone,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useViewMode, ViewModePreference } from '../contexts/ViewModeContext';

interface LayoutProps {
  children: React.ReactNode;
}

interface NavItem {
  title: string;
  shortTitle: string;
  icon: React.ComponentType<{ className?: string }>;
  path: string;
  show: boolean;
  primaryMobile?: boolean;
}

export default function AppLayout({ children }: LayoutProps) {
  const { profile, isAdmin, signOutUser, storeName } = useAuth();
  const {
    preference,
    setPreference,
    isMobileMode,
    isForcedMobileOnDesktop,
    toggleMobileMode,
  } = useViewMode();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMoreSheetOpen, setIsMoreSheetOpen] = useState(false);

  const navItems: NavItem[] = [
    { title: 'المركبات والمقطورات', shortTitle: 'المركبات', icon: Truck, path: '/', show: true, primaryMobile: true },
    { title: 'قائمة السائقين', shortTitle: 'السائقون', icon: User, path: '/drivers', show: true },
    { title: 'سجل الصيانة', shortTitle: 'الصيانة', icon: History, path: '/logs', show: true, primaryMobile: true },
    { title: 'المخزن', shortTitle: 'المخزن', icon: Disc, path: '/inventory', show: true, primaryMobile: true },
    { title: 'سجل الاستلام', shortTitle: 'الاستلام', icon: PackageCheck, path: '/receiving', show: true, primaryMobile: true },
    { title: 'سجل الإتلاف', shortTitle: 'الإتلاف', icon: Trash2, path: '/scrap', show: true },
    { title: 'التقارير والملخصات', shortTitle: 'التقارير', icon: FileBarChart2, path: '/reports', show: true },
    { title: 'الموظفين', shortTitle: 'الموظفون', icon: User, path: '/users', show: isAdmin },
    { title: 'سجل نشاطي', shortTitle: 'نشاطي', icon: History, path: '/my-activity', show: true },
    { title: 'الإعدادات', shortTitle: 'الإعدادات', icon: Settings, path: '/settings', show: true },
  ];

  const visibleNavItems = navItems.filter((item) => item.show);
  const primaryMobileTabs = [
    visibleNavItems.find((i) => i.path === '/'),
    visibleNavItems.find((i) => i.path === '/inventory'),
    visibleNavItems.find((i) => i.path === '/receiving'),
    visibleNavItems.find((i) => i.path === '/logs'),
  ].filter(Boolean) as NavItem[];

  const secondaryMobileItems = visibleNavItems.filter(
    (item) => !primaryMobileTabs.some((tab) => tab.path === item.path)
  );

  // Close mobile drawer when route changes
  useEffect(() => {
    setIsMoreSheetOpen(false);
  }, [location.pathname]);

  const isRouteActive = (path: string) => {
    if (path === '/') {
      return location.pathname === '/' || location.pathname.startsWith('/vehicle/');
    }
    if (path === '/inventory') {
      return location.pathname === '/inventory' || location.pathname.startsWith('/tire/');
    }
    return location.pathname === path;
  };

  const isSecondaryRouteActive = secondaryMobileItems.some((item) => isRouteActive(item.path));

  const isDetailSubPage =
    location.pathname.startsWith('/vehicle/') || location.pathname.startsWith('/tire/');

  const getMobileHeaderTitle = () => {
    if (location.pathname.startsWith('/vehicle/')) return 'تفاصيل المركبة';
    if (location.pathname.startsWith('/tire/')) return 'سجل الإطار';
    const current = visibleNavItems.find((item) => item.path === location.pathname);
    return current?.title || storeName || 'ورشة العجلات';
  };

  const roleLabel =
    profile?.role === 'admin'
      ? 'مسؤول'
      : profile?.role === 'tech'
      ? 'فني'
      : 'مسؤول صيانة';

  const handleSignOut = async () => {
    setIsMoreSheetOpen(false);
    await signOutUser();
  };

  const modeOptions: { value: ViewModePreference; label: string }[] = [
    { value: 'auto', label: 'تلقائي' },
    { value: 'mobile', label: 'الهاتف' },
    { value: 'desktop', label: 'الحاسوب' },
  ];

  if (isMobileMode) {
    return (
      <div
        className={`min-h-screen print:bg-white print:block ${
          isForcedMobileOnDesktop ? 'bg-slate-200/80' : 'bg-slate-50'
        }`}
        dir="rtl"
      >
        <div
          className={`min-h-screen flex flex-col bg-slate-50 relative print:max-w-none print:shadow-none print:border-0 ${
            isForcedMobileOnDesktop
              ? 'w-full max-w-[440px] mx-auto shadow-2xl border-x border-slate-200/90'
              : 'w-full'
          }`}
        >
          {/* Compact Mobile Top App Bar (48px) */}
          <header className="sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 flex items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-2 min-w-0">
              {isDetailSubPage ? (
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 active:scale-95 transition-all shrink-0"
                  aria-label="رجوع"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              ) : (
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
              )}
              <span className="text-sm font-bold text-slate-900 truncate">
                {getMobileHeaderTitle()}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleMobileMode}
              className="min-h-[40px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95 transition-all"
              title="التبديل إلى وضع الحاسوب"
            >
              <Monitor className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>وضع الحاسوب</span>
            </button>
          </header>

          {/* Scrollable Main Content */}
          <main className="mobile-shell-content flex-1 px-3.5 pt-4 pb-20 print:p-0">
            <div className="w-full mx-auto print:max-w-none">{children}</div>
            <footer className="mt-8 pt-4 pb-2 border-t border-slate-200/70 text-center text-[11px] font-medium text-slate-400 print:hidden">
              <span>جميع الحقوق محفوظة ل </span>
              <span dir="ltr" className="inline-block font-semibold text-slate-500">
                IMAD STORE LTD © 2026
              </span>
            </footer>
          </main>

          {/* Fixed Bottom Thumb Navigation Bar (56px + safe area) */}
          <nav
            aria-label="التنقل السفلي"
            className={`fixed bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-[env(safe-area-inset-bottom)] print:hidden ${
              isForcedMobileOnDesktop
                ? 'left-1/2 -translate-x-1/2 w-full max-w-[440px] border-x border-slate-200/90'
                : 'inset-x-0'
            }`}
          >
            <div className="grid grid-cols-5 h-14 items-center">
              {primaryMobileTabs.map((item) => {
                const active = isRouteActive(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
                      active ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 w-7 h-0.5 rounded-full bg-indigo-600"
                      />
                    )}
                    <item.icon className="w-5 h-5 shrink-0" />
                    <span className="text-[10px] font-bold leading-none whitespace-nowrap">
                      {item.shortTitle}
                    </span>
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={() => setIsMoreSheetOpen((prev) => !prev)}
                className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95 ${
                  isMoreSheetOpen || isSecondaryRouteActive
                    ? 'text-indigo-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                aria-expanded={isMoreSheetOpen}
                aria-label="المزيد من الأقسام"
              >
                {(isMoreSheetOpen || isSecondaryRouteActive) && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 w-7 h-0.5 rounded-full bg-indigo-600"
                  />
                )}
                <LayoutGrid className="w-5 h-5 shrink-0" />
                <span className="text-[10px] font-bold leading-none whitespace-nowrap">
                  المزيد
                </span>
              </button>
            </div>
          </nav>

          {/* Mobile "More" Bottom Sheet */}
          <AnimatePresence>
            {isMoreSheetOpen && (
              <div className="fixed inset-0 z-50 flex items-end justify-center print:hidden">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setIsMoreSheetOpen(false)}
                  className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
                />
                <motion.div
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className={`relative w-full bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 max-h-[82vh] flex flex-col pb-[env(safe-area-inset-bottom)] ${
                    isForcedMobileOnDesktop ? 'max-w-[440px]' : ''
                  }`}
                  dir="rtl"
                >
                  <div className="pt-2.5 pb-1">
                    <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
                  </div>

                  {/* Sheet Header / User Identity */}
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center shrink-0">
                        {profile?.name?.charAt(0) || 'م'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {profile?.name || storeName || 'ورشة العجلات'}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {storeName ? `${storeName} · ${roleLabel}` : roleLabel}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsMoreSheetOpen(false)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors shrink-0"
                      aria-label="إغلاق القائمة"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Sheet Scrollable Content */}
                  <div className="p-4 space-y-4 overflow-y-auto">
                    <div className="grid grid-cols-2 gap-2.5">
                      {secondaryMobileItems.map((item) => {
                        const active = isRouteActive(item.path);
                        return (
                          <Link
                            key={item.path}
                            to={item.path}
                            onClick={() => setIsMoreSheetOpen(false)}
                            className={`min-h-[52px] px-3.5 py-3 rounded-2xl border flex items-center gap-2.5 transition-all active:scale-[0.98] ${
                              active
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                : 'bg-slate-50/70 border-slate-200/80 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <item.icon className="w-4 h-4 shrink-0" />
                            <span className="text-xs font-bold truncate">{item.title}</span>
                          </Link>
                        );
                      })}
                    </div>

                    {/* Quick View Mode Segmented Switch */}
                    <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                          <span>وضع العرض</span>
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {preference === 'auto'
                            ? 'تلقائي حسب الشاشة'
                            : preference === 'mobile'
                            ? 'وضع الهاتف مفعل'
                            : 'وضع الحاسوب'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
                        {modeOptions.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPreference(opt.value)}
                            className={`min-h-[38px] rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                              preference === opt.value
                                ? 'bg-white text-indigo-700 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-2xl bg-red-50 hover:bg-red-100 text-red-600 font-bold text-sm transition-colors active:scale-[0.98]"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>تسجيل الخروج</span>
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-row-reverse print:bg-white print:block" dir="rtl">
      {/* Desktop Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: isSidebarOpen ? 260 : 80 }}
        className="bg-white border-l border-slate-200 h-screen sticky top-0 flex flex-col z-20 print:hidden shrink-0"
      >
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          {isSidebarOpen && (
            <span className="font-bold text-slate-800 text-lg whitespace-nowrap overflow-hidden truncate">
              {storeName || 'ورشة العجلات'}
            </span>
          )}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
            title={isSidebarOpen ? 'طي القائمة الجانبية' : 'توسيع القائمة الجانبية'}
          >
            <Truck className="w-5 h-5 text-indigo-600" />
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`relative flex items-center p-3 rounded-xl transition-all duration-200 group ${
                location.pathname === item.path
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <item.icon className={`w-5 h-5 shrink-0 ${isSidebarOpen ? 'ml-3' : 'mx-auto'}`} />
              {isSidebarOpen && <span className="font-medium whitespace-nowrap">{item.title}</span>}
              {!isSidebarOpen && (
                <div className="absolute left-full mr-2 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity font-sans whitespace-nowrap z-30">
                  {item.title}
                </div>
              )}
            </Link>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-2.5">
          {isSidebarOpen && profile && (
            <div className="flex items-center px-2 pb-1">
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold ml-3 shrink-0">
                {profile.name.charAt(0)}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-semibold text-slate-900 truncate">{profile.name}</p>
                <p className="text-xs text-slate-500 truncate">{roleLabel}</p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={toggleMobileMode}
            className="relative w-full flex items-center p-3 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100/80 rounded-xl transition-colors group"
            title="التبديل إلى وضع الهاتف"
          >
            <Smartphone className={`w-5 h-5 shrink-0 ${isSidebarOpen ? 'ml-3' : 'mx-auto'}`} />
            {isSidebarOpen && <span className="font-semibold text-sm whitespace-nowrap">وضع الهاتف</span>}
            {!isSidebarOpen && (
              <div className="absolute left-full mr-2 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity font-sans whitespace-nowrap z-30">
                وضع الهاتف
              </div>
            )}
          </button>

          <button
            onClick={handleSignOut}
            className="relative w-full flex items-center p-3 text-red-600 hover:bg-red-50 rounded-xl transition-colors group"
          >
            <LogOut className={`w-5 h-5 shrink-0 ${isSidebarOpen ? 'ml-3' : 'mx-auto'}`} />
            {isSidebarOpen && <span className="font-medium whitespace-nowrap">تسجيل الخروج</span>}
            {!isSidebarOpen && (
              <div className="absolute left-full mr-2 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity font-sans whitespace-nowrap z-30">
                تسجيل الخروج
              </div>
            )}
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-h-screen overflow-y-auto print:min-h-0 print:overflow-visible">
        <main className="flex-1 p-8 print:p-0">
          <div className="max-w-6xl mx-auto print:max-w-none">
            {children}
          </div>
        </main>
        <footer className="mt-auto py-4 px-8 border-t border-slate-200/70 text-center text-xs font-medium text-slate-400 print:hidden">
          <span>جميع الحقوق محفوظة ل </span>
          <span dir="ltr" className="inline-block font-semibold text-slate-500">
            IMAD STORE LTD © 2026
          </span>
        </footer>
      </div>
    </div>
  );
}
