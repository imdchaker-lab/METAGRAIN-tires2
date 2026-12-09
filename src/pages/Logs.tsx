import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { TireLog } from '../types';
import { History, User, Clock, Disc, Truck, ExternalLink, Search } from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';

export default function Logs() {
  const [logs, setLogs] = useState<TireLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchLogs = async () => {
    const { data, error } = await supabase
      .from('logs')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(100);
    
    if (error) {
      console.error('Error fetching logs:', error);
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
    fetchLogs();

    const channel = supabase
      .channel('log_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logs' }, fetchLogs)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const filteredLogs = logs.filter(log => 
    log.tireSerialNumber?.toLowerCase().includes(search.toLowerCase()) ||
    log.notes?.toLowerCase().includes(search.toLowerCase()) ||
    log.techName?.toLowerCase().includes(search.toLowerCase()) ||
    log.driverName?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">سجل التغييرات</h1>
          <p className="text-slate-500">متابعة كافة العمليات التي تمت على عجلات الأسطول</p>
        </div>

        <div className="relative w-full md:w-80" dir="rtl">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="البحث عن إطار، فني أو ملاحظات..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all shadow-sm text-sm"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right" dir="rtl">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">التاريخ</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الإجراء</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الفني</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">السائق</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">رقم العجلة</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الملاحظات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">جاري تحميل السجلات...</td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    {search ? 'لم يتم العثور على نتائج تطابق بحثك' : 'لا توجد سجلات حالياً'}
                  </td>
                </tr>
              ) : filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <Clock className="w-4 h-4 text-slate-400" />
                      {log.timestamp ? format(new Date(log.timestamp), 'PPP p', { locale: ar }) : '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={cn(
                      "px-3 py-1 rounded-full text-xs font-bold",
                      log.action === 'install' ? "bg-emerald-100 text-emerald-700" :
                      log.action === 'remove' ? "bg-red-100 text-red-700" :
                      log.action === 'scrap' ? "bg-rose-100 text-rose-800" :
                      log.action === 'rotate' ? "bg-amber-100 text-amber-700" :
                      log.action === 'add' ? "bg-indigo-100 text-indigo-700" :
                      log.action === 'delete' ? "bg-rose-100 text-rose-700" :
                      "bg-blue-100 text-blue-700"
                    )}>
                      {log.action === 'install' ? 'تركيب' :
                       log.action === 'remove' ? 'فك' :
                       log.action === 'scrap' ? 'إتلاف' :
                       log.action === 'rotate' ? 'تدوير' :
                       log.action === 'add' ? 'إضافة' :
                       log.action === 'delete' ? 'حذف' : 'تحديث'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                       <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">
                        <User className="w-4 h-4" />
                       </div>
                       <span className="text-sm font-semibold text-slate-900">{log.techName}</span>
                    </div>
                  </td>
                   <td className="px-6 py-4">
                    <span className="text-sm text-slate-600">{log.driverName || 'غير محدد'}</span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <Disc className="w-4 h-4 text-slate-400" />
                      <span className="text-sm font-mono text-indigo-600 font-bold">{log.tireSerialNumber || String(log.tireId).substring(0, 8)}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <p className="text-sm text-slate-500 max-w-xs truncate">{log.notes || '-'}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(' ');
}
