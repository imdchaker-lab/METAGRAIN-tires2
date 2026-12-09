import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { TireLog } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Clock, Disc, User, Search, Filter, History, Calendar, Layout, PlusCircle, Trash2, Truck } from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { motion } from 'motion/react';

export default function UserLog() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<TireLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');

  const fetchUserLogs = async () => {
    if (!user) return;
    
    setLoading(true);
    const { data, error } = await supabase
      .from('logs')
      .select('*')
      .eq('techId', user.id)
      .order('timestamp', { ascending: false });
    
    if (error) {
      console.error('Error fetching user logs:', error);
    } else if (data) {
      setLogs(data.map((l: any) => ({
        ...l,
        vehicleId: l.vehicleId || l.vehicle_id,
        positionIndex: l.positionIndex ?? l.position_index ?? 0,
        tireId: l.tireId || l.tire_id,
        tireSerialNumber: l.tireSerialNumber || l.tire_serial_number,
        techId: l.techId || l.tech_id,
        techName: l.techName || l.tech_name,
        driverId: l.driverId || l.driver_id,
        driverName: l.driverName || l.driver_name
      })) as TireLog[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchUserLogs();

    const channel = supabase
      .channel('user_log_changes')
      .on('postgres_changes', { 
        event: '*', 
        schema: 'public', 
        table: 'logs'
      }, fetchUserLogs)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const filteredLogs = logs.filter(log => {
    const matchesSearch = 
      log.tireSerialNumber?.toLowerCase().includes(search.toLowerCase()) ||
      log.notes?.toLowerCase().includes(search.toLowerCase()) ||
      log.driverName?.toLowerCase().includes(search.toLowerCase());
    
    const matchesAction = actionFilter === 'all' || log.action === actionFilter;
    
    return matchesSearch && matchesAction;
  });

  return (
    <div className="space-y-8" dir="rtl">
      <div>
        <div className="flex items-center gap-4 mb-2">
          <div className="w-12 h-12 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600">
            <History className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-slate-900">سجل نشاطي</h1>
            <p className="text-slate-500">مراجعة كافة العمليات التي قمت بتنفيذها على النظام</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="البحث في العمليات..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all shadow-sm text-sm"
          />
        </div>

        <div className="relative min-w-[160px]">
          <Filter className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl appearance-none focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-sm text-sm font-bold text-slate-600"
          >
            <option value="all">كل العمليات</option>
            <option value="install">تركيب</option>
            <option value="remove">فك</option>
            <option value="rotate">تدوير</option>
            <option value="scrap">إتلاف</option>
            <option value="add">إضافة</option>
            <option value="delete">حذف</option>
            <option value="update">تحديث</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <div className="py-20 text-center text-slate-500 bg-white rounded-3xl border border-slate-100 shadow-sm">
            جاري تحميل سجل النشاط...
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-20 text-center text-slate-500 bg-white rounded-3xl border border-slate-100 shadow-sm">
            {search || actionFilter !== 'all' ? 'لم يتم العثور على نتائج تطابق بحثك' : 'لا يوجد نشاط مسجل لك بعد'}
          </div>
        ) : (
          filteredLogs.map((log, index) => (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              key={log.id}
              className="group bg-white border border-slate-200 rounded-[2rem] p-6 hover:shadow-lg hover:shadow-indigo-500/5 hover:border-indigo-200 transition-all"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className={cn(
                    "w-14 h-14 rounded-2xl flex items-center justify-center shrink-0",
                    log.action === 'install' || log.action === 'add' ? "bg-emerald-50 text-emerald-600" :
                    log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"
                  )}>
                    {log.action === 'install' || log.action === 'add' ? <PlusCircle className="w-7 h-7" /> : 
                     log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? <Trash2 className="w-7 h-7" /> : <History className="w-7 h-7" />}
                  </div>
                  
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                       <span className={cn(
                        "px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                        log.action === 'install' || log.action === 'add' ? "bg-emerald-100 text-emerald-700" :
                        log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"
                      )}>
                        {log.action === 'install' ? 'تركيب' : 
                         log.action === 'remove' ? 'فك' : 
                         log.action === 'scrap' ? 'إتلاف' :
                         log.action === 'rotate' ? 'تدوير' :
                         log.action === 'add' ? 'إضافة' :
                         log.action === 'delete' ? 'حذف' : 'تحديث'}
                      </span>
                      <span className="text-slate-400 text-xs flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {log.timestamp ? format(new Date(log.timestamp), 'PPpp', { locale: ar }) : '-'}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-800">
                      {log.notes || 'عملية غير مسماة'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                      {log.tireSerialNumber && log.tireSerialNumber !== 'N/A' && (
                        <div className="flex items-center gap-1">
                          <Disc className="w-4 h-4 text-slate-400" />
                          <span className="font-mono font-bold text-indigo-600 uppercase">{log.tireSerialNumber}</span>
                        </div>
                      )}
                      {log.vehicleId && log.vehicleId !== '00000000-0000-0000-0000-000000000000' && (
                        <div className="flex items-center gap-1">
                          <Truck className="w-4 h-4 text-slate-400" />
                          <span>مركبة مرتبطة</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(' ');
}
