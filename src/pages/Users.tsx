import { useEffect, useState } from 'react';
import React from 'react';
import { Navigate } from 'react-router-dom';
import { supabase, supabaseAdmin } from '../lib/supabase';
import { UserProfile } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Search, User, Shield, Wrench, ShieldAlert, Plus, X, Mail, Lock, UserPlus, Trash2, Briefcase } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

export default function Users() {
  const { isAdmin: isSystemAdmin, user, profile } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<string | null>(null);
  
  // Form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserProfile['role']>('tech');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchUsers = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error('Error fetching users:', error);
    } else if (data) {
      setUsers(data.map((p: any) => ({
        ...p,
        createdAt: p.created_at
      })) as UserProfile[]);
    }
  };

  useEffect(() => {
    if (!isSystemAdmin) return;
    fetchUsers();

    const channel = supabase
      .channel('profile_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, fetchUsers)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isSystemAdmin]);

  const handleUpdateRole = async (uid: string, role: UserProfile['role']) => {
    if (!isSystemAdmin) return;
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role })
        .eq('uid', uid);
      
      if (error) throw error;
    } catch (error) {
      console.error('Error updating role:', error);
    }
  };

  const handleDeleteUser = (uid: string) => {
    if (!isSystemAdmin) return;
    setDeleteConfirmation(uid);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmation || !isSystemAdmin) return;
    try {
      // In Supabase, deleting from profiles (the table) is one thing,
      // but deleting the actual Auth user requires admin privileges/service role.
      // For now, we just remove the profile.
      const { error } = await supabase
        .from('profiles')
        .delete()
        .eq('uid', deleteConfirmation);
      
      if (error) throw error;
      setDeleteConfirmation(null);
    } catch (error) {
      console.error('Error deleting user profile:', error);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSystemAdmin || isSubmitting) return;
    
    setIsSubmitting(true);
    setFormError('');
    
    try {
      const { data, error: signUpError } = await supabaseAdmin.auth.signUp({
        email: newEmail.trim().toLowerCase(),
        password: newPassword,
        options: {
          data: {
            name: newName,
            role: newRole
          }
        }
      });

      if (signUpError) throw signUpError;
      if (!data.user) throw new Error('فشل إنشاء حساب المستخدم');
      
      // Log the activity
      if (user) {
        const logEntry: any = {
          positionIndex: 0,
          tireSerialNumber: 'N/A',
          action: 'add',
          techId: user.id,
          techName: profile?.name || user.email?.split('@')[0] || 'مدير',
          timestamp: new Date().toISOString(),
          notes: `إضافة مستخدم جديد: ${newName} (${newRole})`
        };
        
        const { error: logError } = await supabase.from('logs').insert([logEntry]);
        if (logError) console.error('Error logging user add:', logError);
      }

      // Reset form and close modal
      await fetchUsers();
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('tech');
      setIsAddModalOpen(false);
    } catch (error: any) {
      console.error('Error adding user:', error);
      setFormError(error.message || 'حدث خطأ أثناء إضافة المستخدم');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredUsers = users.filter(u => 
    u.name?.toLowerCase().includes(search.toLowerCase()) || 
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  const getRoleIcon = (role: string) => {
    switch(role) {
      case 'admin': return Shield;
      case 'tech': return Wrench;
      case 'maintenance_manager': return Briefcase;
      default: return User;
    }
  };

  if (!isSystemAdmin) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="space-y-8 font-sans" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">إدارة المستخدمين</h1>
          <p className="text-slate-500 text-sm">التحكم في صلاحيات الموظفين وإضافة حسابات جديدة</p>
        </div>
        <button 
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-2xl font-bold transition-all shadow-lg shadow-indigo-600/20"
        >
          <UserPlus className="w-5 h-5" />
          <span>إضافة مستخدم</span>
        </button>
      </div>

      <div className="relative">
        <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
        <input 
          type="text" 
          placeholder="البحث بالاسم أو البريد الإلكتروني..." 
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pr-12 pl-4 py-4 bg-white border border-slate-200 rounded-[1.5rem] focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredUsers.map((u) => {
          const Icon = getRoleIcon(u.role);
          return (
            <motion.div 
              layout
              key={u.uid} 
              className="bg-white border border-slate-200 rounded-[2rem] p-6 shadow-sm hover:shadow-md transition-all group overflow-hidden relative"
            >
              <div className="flex items-center gap-4 mb-6 relative z-10">
                <div className="w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors duration-300">
                  <Icon className="w-8 h-8" />
                </div>
                <div className="overflow-hidden flex-1">
                  <h3 className="font-bold text-slate-900 truncate">{u.name}</h3>
                  <p className="text-xs text-slate-500 truncate">{u.email}</p>
                </div>
                <button 
                  onClick={() => handleDeleteUser(u.uid)}
                  className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4 relative z-10">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-2">تغيير الصلاحية</label>
                  <div className="grid grid-cols-3 gap-2">
                    <RoleButton 
                      active={u.role === 'admin'} 
                      onClick={() => handleUpdateRole(u.uid, 'admin')}
                      icon={Shield}
                      label="مسؤول"
                      color="indigo"
                    />
                    <RoleButton 
                      active={u.role === 'tech'} 
                      onClick={() => handleUpdateRole(u.uid, 'tech')}
                      icon={Wrench}
                      label="فني"
                      color="amber"
                    />
                    <RoleButton 
                      active={u.role === 'maintenance_manager'} 
                      onClick={() => handleUpdateRole(u.uid, 'maintenance_manager')}
                      icon={Briefcase}
                      label="مسؤول صيانة"
                      color="blue"
                    />
                  </div>
                </div>
              </div>
              
              {/* Subtle background role hint */}
              <div className="absolute -bottom-4 -left-4 text-slate-50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none transform -rotate-12">
                <Icon className="w-32 h-32" />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmation && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteConfirmation(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-[2rem] w-full max-w-md shadow-2xl relative z-10 overflow-hidden p-8"
              dir="rtl"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 mb-2">
                  <Trash2 className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold text-slate-800">تأكيد الحذف</h2>
                <p className="text-slate-500">هل أنت متأكد من رغبتك في حذف هذا المستخدم؟</p>
                
                <div className="flex gap-3 w-full pt-4">
                  <button 
                    type="button"
                    onClick={() => setDeleteConfirmation(null)}
                    className="flex-1 px-6 py-3 rounded-xl font-bold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                  >
                    إلغاء
                  </button>
                  <button 
                    type="button"
                    onClick={confirmDelete}
                    className="flex-1 px-6 py-3 rounded-xl font-bold bg-red-500 hover:bg-red-600 text-white transition-all shadow-lg shadow-red-500/20"
                  >
                    تأكيد الحذف
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add User Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl relative z-10 overflow-hidden"
              dir="rtl"
            >
              <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold text-slate-800">إضافة مستخدم جديد</h2>
                </div>
                <button 
                  onClick={() => setIsAddModalOpen(false)}
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleAddUser} className="p-8 space-y-6">
                {formError && (
                  <div className="p-4 bg-red-50 text-red-600 rounded-2xl text-sm flex items-center gap-2 border border-red-100">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">اسم الموظف</label>
                    <div className="relative">
                      <User className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="text"
                        required
                        placeholder="الاسم الكامل"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">البريد الإلكتروني</label>
                    <div className="relative">
                      <Mail className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="email"
                        required
                        placeholder="email@example.com"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-sans"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">كلمة المرور المؤقتة</label>
                    <div className="relative">
                      <Lock className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="password"
                        required
                        minLength={6}
                        placeholder="••••••••"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">الدور / الصلاحية</label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewRole('admin')}
                        className={cn(
                          "py-3 px-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1.5",
                          newRole === 'admin' ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-100" : "bg-white border-slate-100 text-slate-600 hover:border-indigo-200"
                        )}
                      >
                        <Shield className="w-4 h-4" />
                        <span>مسؤول</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRole('maintenance_manager')}
                        className={cn(
                          "py-3 px-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1.5",
                          newRole === 'maintenance_manager' ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-100" : "bg-white border-slate-100 text-slate-600 hover:border-blue-200"
                        )}
                      >
                        <Briefcase className="w-4 h-4" />
                        <span>مسؤول صيانة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRole('tech')}
                        className={cn(
                          "py-3 px-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1.5",
                          newRole === 'tech' ? "bg-amber-600 border-amber-600 text-white shadow-md shadow-amber-100" : "bg-white border-slate-100 text-slate-600 hover:border-amber-200"
                        )}
                      >
                        <Wrench className="w-4 h-4" />
                        <span>فني</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-4 rounded-2xl transition-all shadow-xl shadow-indigo-600/20 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <span>إضافة الموظف للنظام</span>}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function RoleButton({ active, onClick, icon: Icon, label, color }: { active: boolean, onClick: () => void, icon: any, label: string, color: string }) {
  const colorClasses = {
    indigo: active ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-100' : 'bg-indigo-50/50 text-indigo-600 border-indigo-100 hover:bg-indigo-100 hover:border-indigo-200',
    amber: active ? 'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-100' : 'bg-amber-50/50 text-amber-600 border-amber-100 hover:bg-amber-100 hover:border-amber-200',
    blue: active ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-100' : 'bg-blue-50/50 text-blue-600 border-blue-100 hover:bg-blue-100 hover:border-blue-200',
    slate: active ? 'bg-slate-800 text-white border-slate-800 shadow-md shadow-slate-100' : 'bg-slate-50/50 text-slate-600 border-slate-100 hover:bg-slate-100 hover:border-slate-200'
  };

  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col items-center justify-center py-2.5 rounded-2xl transition-all gap-1 border-2",
        colorClasses[color as keyof typeof colorClasses]
      )}
    >
      <Icon className="w-3.5 h-3.5" />
      <span className="text-[10px] font-bold">{label}</span>
    </button>
  );
}
