import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  Warehouse,
  User,
  Lock,
  Mail,
  MapPin,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';

function sanitizeDbPreview(value: string) {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'tire_workshop';
}

export default function SetupWizard() {
  const navigate = useNavigate();
  const { needsSetup, user, loading, completeSetup } = useAuth();

  const [step, setStep] = useState<1 | 2>(1);
  const [storeName, setStoreName] = useState('المخزن الرئيسي');
  const [storeLocation, setStoreLocation] = useState('');
  const [dbName, setDbName] = useState('tire_workshop');

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin');
  const [fullName, setFullName] = useState('مدير النظام');
  const [email, setEmail] = useState('admin@workshop.local');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !needsSetup) {
      navigate(user ? '/' : '/login', { replace: true });
    }
  }, [loading, needsSetup, user, navigate]);

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!storeName.trim()) {
      setError('يرجى إدخال اسم المخزن الجديد');
      return;
    }
    if (!dbName.trim()) {
      setError('يرجى تحديد اسم قاعدة البيانات الجديدة');
      return;
    }
    setStep(2);
  };

  const handleInitialize = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password.trim()) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/setup/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: storeName.trim(),
          storeLocation: storeLocation.trim(),
          dbName: sanitizeDbPreview(dbName),
          username: username.trim(),
          password,
          fullName: fullName.trim() || 'مدير النظام',
          email: email.trim() || `${username.trim()}@workshop.local`,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'فشل تهيئة النظام وقاعدة البيانات');
      }

      completeSetup({
        session: body.session,
        profile: body.profile,
        storeName: body.store?.name || storeName.trim(),
        dbName: body.dbName,
      });

      navigate('/', { replace: true });
    } catch (err: any) {
      console.error('Setup initialization failed:', err);
      setError(err?.message || 'حدث خطأ أثناء إنشاء قاعدة البيانات');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 relative overflow-hidden font-sans"
      dir="rtl"
    >
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-2xl bg-slate-900/70 backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-8 md:p-10 shadow-2xl relative z-10"
      >
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/10">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-600/25 shrink-0">
              <Database className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white leading-tight">
                معالج التثبيت الأولي للنظام
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                إنشاء قاعدة بيانات PostgreSQL جديدة وتجهيز المخزن وحساب المدير
              </p>
            </div>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-2 gap-3 my-6">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`flex items-center gap-3 p-3.5 rounded-2xl border text-right transition-colors whitespace-nowrap ${
              step === 1
                ? 'bg-indigo-600/20 border-indigo-500/60 text-white'
                : 'bg-slate-800/40 border-white/5 text-slate-400 hover:text-slate-200'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                step === 1 ? 'bg-indigo-600 text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              {step > 1 ? <Check className="w-4 h-4" /> : '1'}
            </span>
            <span className="text-sm font-bold truncate">بيانات المخزن وقاعدة البيانات</span>
          </button>

          <button
            type="button"
            onClick={() => storeName.trim() && setStep(2)}
            className={`flex items-center gap-3 p-3.5 rounded-2xl border text-right transition-colors whitespace-nowrap ${
              step === 2
                ? 'bg-indigo-600/20 border-indigo-500/60 text-white'
                : 'bg-slate-800/40 border-white/5 text-slate-400'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                step === 2 ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300'
              }`}
            >
              2
            </span>
            <span className="text-sm font-bold truncate">حساب المدير الافتراضي</span>
          </button>
        </div>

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

        {step === 1 ? (
          <form onSubmit={handleNextStep} className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300 block">
                اسم المخزن الجديد
              </label>
              <div className="relative">
                <Warehouse className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="مثال: المخزن الرئيسي لإطارات الأسطول"
                  className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-4 py-3.5 text-white placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  اسم قاعدة البيانات الجديدة (PostgreSQL)
                </label>
                <div className="relative">
                  <Database className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={dbName}
                    onChange={(e) => setDbName(e.target.value)}
                    placeholder="tire_workshop"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-4 py-3.5 text-white font-mono text-sm placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                </div>
                <p className="text-xs text-slate-400">
                  المعرف الفعلي: <span className="font-mono text-indigo-300">{sanitizeDbPreview(dbName)}</span>
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  موقع المخزن / الفرع (اختياري)
                </label>
                <div className="relative">
                  <MapPin className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type="text"
                    value={storeLocation}
                    onChange={(e) => setStoreLocation(e.target.value)}
                    placeholder="مثال: المنطقة الصناعية"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-4 py-3.5 text-white placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-4 px-6 rounded-2xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>التالي: إعداد حساب المدير</span>
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleInitialize} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  اسم المستخدم الافتراضي
                </label>
                <div className="relative">
                  <User className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-4 py-3.5 text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  كلمة المرور الافتراضية
                </label>
                <div className="relative">
                  <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="admin"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-12 py-3.5 text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  اسم المسؤول الكامل
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مدير النظام"
                  className="w-full bg-slate-800/60 border border-white/10 rounded-2xl px-4 py-3.5 text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">
                  البريد الإلكتروني للمسؤول
                </label>
                <div className="relative">
                  <Mail className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@workshop.local"
                    className="w-full bg-slate-800/60 border border-white/10 rounded-2xl pr-12 pl-4 py-3.5 text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Clean Typographic Summary */}
            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>المخزن: <strong className="text-white">{storeName}</strong></span>
              <span aria-hidden="true">·</span>
              <span>قاعدة البيانات: <strong className="font-mono text-indigo-300">{sanitizeDbPreview(dbName)}</strong></span>
              <span aria-hidden="true">·</span>
              <span>المستخدم الافتراضي: <strong className="font-mono text-emerald-300">{username}</strong></span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={isSubmitting}
                className="sm:w-1/3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold py-4 px-6 rounded-2xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4" />
                <span>السابق</span>
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="sm:w-2/3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold py-4 px-6 rounded-2xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>جاري إنشاء قاعدة البيانات...</span>
                  </>
                ) : (
                  <>
                    <Database className="w-5 h-5" />
                    <span>إنشاء قاعدة البيانات والمخزن</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </motion.div>

      <footer className="mt-6 text-center text-xs text-slate-500 relative z-10 w-full">
        <span>جميع الحقوق محفوظة ل </span>
        <span dir="ltr" className="inline-block font-semibold text-slate-400">
          IMAD STORE LTD © 2026
        </span>
      </footer>
    </div>
  );
}
