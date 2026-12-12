import React from 'react';
import { motion } from 'motion/react';
import { Truck, Disc, User, History, LogOut, Settings, Trash2, FileBarChart2, PackageCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

interface LayoutProps {
  children: React.ReactNode;
}

export default function AppLayout({ children }: LayoutProps) {
  const { profile, isAdmin, signOutUser, storeName } = useAuth();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const navItems = [
    { title: 'المركبات والمقطورات', icon: Truck, path: '/', show: true },
    { title: 'قائمة السائقين', icon: User, path: '/drivers', show: true },
    { title: 'سجل الصيانة', icon: History, path: '/logs', show: true },
    { title: 'المخزن', icon: Disc, path: '/inventory', show: true },
    { title: 'سجل الاستلام', icon: PackageCheck, path: '/receiving', show: true },
    { title: 'سجل الإتلاف', icon: Trash2, path: '/scrap', show: true },
    { title: 'التقارير والملخصات', icon: FileBarChart2, path: '/reports', show: true },
    { title: 'الموظفين', icon: User, path: '/users', show: isAdmin },
    { title: 'سجل نشاطي', icon: History, path: '/my-activity', show: true },
    { title: 'الإعدادات', icon: Settings, path: '/settings', show: true },
  ];

  const handleSignOut = async () => {
    await signOutUser();
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-row-reverse print:bg-white print:block" dir="rtl">
      {/* Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: isSidebarOpen ? 260 : 80 }}
        className="bg-white border-l border-slate-200 h-screen sticky top-0 flex flex-col z-20 print:hidden"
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
          >
            <Truck className="w-5 h-5 text-indigo-600" />
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-1">
          {navItems.filter(item => item.show).map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`flex items-center p-3 rounded-xl transition-all duration-200 group ${
                location.pathname === item.path 
                  ? 'bg-indigo-50 text-indigo-700' 
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <item.icon className={`w-5 h-5 ${isSidebarOpen ? 'ml-3' : 'mx-auto'}`} />
              {isSidebarOpen && <span className="font-medium">{item.title}</span>}
              {!isSidebarOpen && (
                <div className="absolute left-full mr-2 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity font-sans">
                  {item.title}
                </div>
              )}
            </Link>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-4">
          {isSidebarOpen && profile && (
            <div className="flex items-center px-2">
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold ml-3">
                {profile.name.charAt(0)}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-semibold text-slate-900 truncate">{profile.name}</p>
                <p className="text-xs text-slate-500 truncate">{profile.role === 'admin' ? 'مسؤول' : profile.role === 'tech' ? 'فني' : 'مسؤول صيانة'}</p>
              </div>
            </div>
          )}
          <button
            onClick={handleSignOut}
            className="w-full flex items-center p-3 text-red-600 hover:bg-red-50 rounded-xl transition-colors group"
          >
            <LogOut className={`w-5 h-5 ${isSidebarOpen ? 'ml-3' : 'mx-auto'}`} />
            {isSidebarOpen && <span className="font-medium">تسجيل الخروج</span>}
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
