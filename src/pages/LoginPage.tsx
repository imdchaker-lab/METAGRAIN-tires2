import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, ShieldCheck, User, Lock, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../lib/dbClient';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPage() {
  const navigate = useNavigate();
  const { user, needsSetup, loading, storeName } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!loading && needsSetup) {
      navigate('/setup', { replace: true });
    } else if (user) {
      navigate('/', { replace: true });
    }
  }, [user, needsSetup, loading, navigate]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier || !password) return;

    setIsLoading(true);
    setError('');
    try {
      const { error: authError } = await db.auth.signInWithPassword({
        identifier,
        email: identifier,
        password,
      });
      if (authError) {
        throw new Error(authError.message || 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }
      navigate('/');
    } catch (err: any) {
      console.error('Auth error:', err);
      setError(err?.message || 'خطأ في المصادقة');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 relative overflow-hidden font-sans" dir="rtl">
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl animate-pulse" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl animate-pulse delay-1000" />

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-md w-full bg-slate-900/50 backdrop-blur-2xl border border-white/10 p-8 rounded-[2.5rem] shadow-2xl relative z-10"
      >
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-gradient-to-tr from-indigo-600 to-blue-500 rounded-2xl flex items-center justify-center shadow-lg transform rotate-6 border border-white/20">
            <Truck className="w-8 h-8 text-white" />
          </div>
        </div>

        <h1 className="text-3xl font-bold text-white text-center mb-1">
          تسجيل الدخول
        </h1>
        <p className="text-slate-400 text-center mb-8 text-sm">
          {storeName ? `${storeName} · نظام إدارة ورشة الإطارات` : 'نظام إدارة ورشة إطارات الشاحنات والأسطول'}
        </p>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-6 p-4 rounded-2xl flex items-center gap-3 text-sm bg-red-500/10 border border-red-500/20 text-red-400"
            >
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleAuth} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 mr-1">اسم المستخدم أو البريد الإلكتروني</label>
            <div className="relative">
              <User className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="text"
                required
                placeholder="admin"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-slate-800/50 border border-white/5 rounded-2xl pr-12 pl-4 py-4 text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 mr-1">كلمة المرور</label>
            <div className="relative">
              <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-800/50 border border-white/5 rounded-2xl pr-12 pl-4 py-4 text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2"
          >
            {isLoading ? <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <span>دخول النظام</span>}
          </button>
        </form>

        <div className="mt-8 flex items-center justify-center gap-2 text-slate-500 text-[10px] text-center border-t border-white/5 pt-6 uppercase tracking-widest">
          <ShieldCheck className="w-3 h-3" />
          <span>نظام مشفر وفق معايير الأمان العالمية</span>
        </div>
      </motion.div>

      <footer className="mt-6 text-center text-xs text-slate-500 relative z-10">
        <span>جميع الحقوق محفوظة ل </span>
        <span dir="ltr" className="inline-block font-semibold text-slate-400">
          IMAD STORE LTD © 2026
        </span>
      </footer>
    </div>
  );
}
