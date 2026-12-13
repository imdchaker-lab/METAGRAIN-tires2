import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Settings as SettingsIcon, User, Lock, Save, AlertCircle, CheckCircle2, Smartphone, Monitor, MonitorSmartphone } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useViewMode, ViewModePreference } from '../contexts/ViewModeContext';
import { db } from '../lib/dbClient';
import BackupRestoreSection from '../components/BackupRestoreSection';

export default function Settings() {
  const { profile, user, isAdmin, refreshProfile } = useAuth();
  const { preference, setPreference, isMobileMode } = useViewMode();
  const [name, setName] = useState(profile?.name || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (profile?.name) {
      setName(profile.name);
    }
  }, [profile?.name]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;

    setIsLoading(true);
    setMessage(null);

    try {
      const { error: profileError } = await db
        .from('profiles')
        .update({ name })
        .eq('uid', user.id);

      if (profileError) throw profileError;

      const { error: authError } = await db.auth.updateUser({
        data: { name }
      });

      if (authError) throw authError;

      await refreshProfile();
      setMessage({ type: 'success', text: 'تم تحديث الاسم بنجاح' });
    } catch (error: any) {
      console.error('Error updating profile:', error);
      setMessage({ type: 'error', text: error.message || 'فشل تحديث البيانات' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'كلمات المرور غير متطابقة' });
      return;
    }

    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'يجب أن تكون كلمة المرور 6 أحرف على الأقل' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    try {
      const { error } = await db.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      setMessage({ type: 'success', text: 'تم تحديث كلمة المرور بنجاح' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      console.error('Error updating password:', error);
      setMessage({ type: 'error', text: error.message || 'فشل تحديث كلمة المرور' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600">
          <SettingsIcon className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">الإعدادات</h1>
          <p className="text-slate-500">
            {isAdmin
              ? 'إدارة معلوماتك الشخصية وكلمة المرور والنسخ الاحتياطي للنظام'
              : 'إدارة معلوماتك الشخصية وكلمة المرور'}
          </p>
        </div>
      </div>

      {message && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-4 rounded-2xl flex items-center gap-3 ${
            message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
          <span className="font-medium">{message.text}</span>
        </motion.div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100"
        >
          <div className="flex items-center gap-3 mb-6">
            <User className="w-5 h-5 text-indigo-500" />
            <h2 className="text-lg font-bold text-slate-800">المعلومات الشخصية</h2>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">الاسم بالكامل</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                placeholder="أدخل اسمك"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">البريد الإلكتروني</label>
              <input
                type="email"
                value={user?.email || ''}
                className="w-full px-4 py-3 bg-slate-100 border border-slate-200 rounded-xl text-slate-500 cursor-not-allowed outline-none"
                disabled
              />
              <p className="mt-1 text-[10px] text-slate-400">لا يمكن تغيير البريد الإلكتروني حالياً</p>
            </div>

            <button
              type="submit"
              disabled={isLoading || name === profile?.name}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2"
            >
              <Save className="w-5 h-5" />
              <span>حفظ التغييرات</span>
            </button>
          </form>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100"
        >
          <div className="flex items-center gap-3 mb-6">
            <Lock className="w-5 h-5 text-indigo-500" />
            <h2 className="text-lg font-bold text-slate-800">تغيير كلمة المرور</h2>
          </div>

          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">كلمة المرور الجديدة</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                placeholder="••••••••"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">تأكيد كلمة المرور الجديدة</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !newPassword}
              className="w-full bg-slate-800 hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-slate-800/20 flex items-center justify-center gap-2"
            >
              <Lock className="w-5 h-5" />
              <span>تحديث كلمة المرور</span>
            </button>
          </form>
        </motion.div>
      </div>

      {/* Display Mode (Mobile / Desktop) Settings Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-6 md:p-8 rounded-[2.5rem] shadow-sm border border-slate-100"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">وضع العرض (الهاتف / الحاسوب)</h2>
              <p className="text-xs text-slate-500">
                اختر تخطيط الواجهة المناسب لجهازك، ويُحفظ هذا الخيار تلقائياً على هذا الجهاز
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            الوضع النشط حالياً: <strong className="text-indigo-700">{isMobileMode ? 'وضع الهاتف' : 'وضع الحاسوب'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                value: 'auto' as ViewModePreference,
                title: 'تلقائي حسب الشاشة',
                desc: 'يُفعّل وضع الهاتف تلقائياً على الشاشات الصغيرة ووضع الحاسوب على الشاشات الكبيرة',
                icon: MonitorSmartphone,
              },
              {
                value: 'mobile' as ViewModePreference,
                title: 'وضع الهاتف',
                desc: 'واجهة لمسية مدمجة مع شريط تنقل سفلي وقائمة سريعة مناسبة للاستخدام بيد واحدة',
                icon: Smartphone,
              },
              {
                value: 'desktop' as ViewModePreference,
                title: 'وضع الحاسوب',
                desc: 'عرض كامل مع القائمة الجانبية الثابتة والجداول الموسّعة',
                icon: Monitor,
              },
            ] as const
          ).map((option) => {
            const selected = preference === option.value;
            const Icon = option.icon;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPreference(option.value)}
                className={`text-right p-4 rounded-2xl border-2 transition-all min-h-[44px] flex flex-col gap-2 ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50/70 text-slate-900 shadow-sm'
                    : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm flex items-center gap-2">
                    <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-indigo-600' : 'text-slate-500'}`} />
                    <span>{option.title}</span>
                  </span>
                  {selected && (
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">{option.desc}</p>
              </button>
            );
          })}
        </div>
      </motion.div>

      {isAdmin && <BackupRestoreSection />}
    </div>
  );
}
