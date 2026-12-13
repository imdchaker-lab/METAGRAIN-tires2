import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/dbClient';
import { Driver, Vehicle } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  Search,
  User,
  Truck,
  Phone,
  CreditCard,
  FileText,
  Calendar,
  UserPlus,
  X,
  ShieldAlert,
  Trash2,
  ExternalLink,
  Pencil,
  Check,
  Link2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { getVehicleTypeMeta } from '../constants/vehicleLayouts';

export default function Drivers() {
  const { isAdmin: isSystemAdmin, isMaintenanceManager, isTech, user, profile } = useAuth();
  const navigate = useNavigate();
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<Driver | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form state (no email or password — drivers do not have login accounts)
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newLicenseNumber, setNewLicenseNumber] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formVehicleIds, setFormVehicleIds] = useState<string[]>([]);
  const [formVehicleSearch, setFormVehicleSearch] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Dedicated multi-vehicle assignment modal state
  const [assigningDriver, setAssigningDriver] = useState<Driver | null>(null);
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
  const [vehicleSearchQuery, setVehicleSearchQuery] = useState('');
  const [isSavingAssignments, setIsSavingAssignments] = useState(false);
  const [assignError, setAssignError] = useState('');

  const canAddDriver = isSystemAdmin || isMaintenanceManager || isTech;
  const canEditDriver = isSystemAdmin;
  const canAssignVehicles = isSystemAdmin || isMaintenanceManager || isTech;
  const canDeleteDriver = isSystemAdmin || isMaintenanceManager;

  const fetchDrivers = async () => {
    const [{ data: driversData, error: driversError }, { data: vehiclesData }] = await Promise.all([
      db.from('drivers').select('*').order('created_at', { ascending: false }),
      db.from('vehicles').select('*'),
    ]);

    if (driversError) {
      console.error('Error fetching drivers:', driversError);
    } else if (driversData) {
      setDrivers(
        driversData.map((d: any) => ({
          ...d,
          licenseNumber: d.licenseNumber ?? d.license_number ?? null,
          createdAt: d.createdAt ?? d.created_at,
        })) as Driver[]
      );
    }

    if (vehiclesData) {
      setVehicles(
        vehiclesData.map((v: any) => ({
          ...v,
          plateNumber: v.plateNumber ?? v.plate_number,
          layoutType: v.layoutType ?? v.layout_type,
          driverId: v.driverId ?? v.driver_id,
          createdAt: v.createdAt ?? v.created_at,
        })) as Vehicle[]
      );
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchDrivers();

    return db.subscribe(['drivers', 'vehicles'], fetchDrivers);
  }, []);

  const driversById = drivers.reduce<Record<string, Driver>>((acc, d) => {
    acc[d.id] = d;
    return acc;
  }, {});

  const filteredDrivers = drivers.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const assignedPlates = vehicles
      .filter((v) => v.driverId === d.id)
      .map((v) => v.plateNumber?.toLowerCase() || '');
    return (
      d.name?.toLowerCase().includes(q) ||
      d.phone?.toLowerCase().includes(q) ||
      d.licenseNumber?.toLowerCase().includes(q) ||
      d.notes?.toLowerCase().includes(q) ||
      assignedPlates.some((plate) => plate.includes(q))
    );
  });

  const openAddDriverModal = () => {
    setEditingDriver(null);
    setNewName('');
    setNewPhone('');
    setNewLicenseNumber('');
    setNewNotes('');
    setFormVehicleIds([]);
    setFormVehicleSearch('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const openEditDriverModal = (driver: Driver) => {
    if (!canEditDriver) return;
    setEditingDriver(driver);
    setNewName(driver.name || '');
    setNewPhone(driver.phone || '');
    setNewLicenseNumber(driver.licenseNumber || '');
    setNewNotes(driver.notes || '');
    setFormVehicleIds(vehicles.filter((v) => v.driverId === driver.id).map((v) => v.id));
    setFormVehicleSearch('');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const closeDriverModal = () => {
    if (isSubmitting) return;
    setIsAddModalOpen(false);
    setEditingDriver(null);
    setFormVehicleIds([]);
    setFormVehicleSearch('');
    setFormError('');
  };

  const openAssignVehiclesModal = (driver: Driver) => {
    if (!canAssignVehicles) return;
    setAssigningDriver(driver);
    setSelectedVehicleIds(vehicles.filter((v) => v.driverId === driver.id).map((v) => v.id));
    setVehicleSearchQuery('');
    setAssignError('');
  };

  const closeAssignVehiclesModal = () => {
    if (isSavingAssignments) return;
    setAssigningDriver(null);
    setSelectedVehicleIds([]);
    setVehicleSearchQuery('');
    setAssignError('');
  };

  const toggleVehicleSelection = (vehicleId: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) =>
      prev.includes(vehicleId) ? prev.filter((id) => id !== vehicleId) : [...prev, vehicleId]
    );
  };

  const syncDriverVehicleAssignments = async (
    driverId: string,
    driverName: string,
    targetVehicleIds: string[],
    logChanges: boolean
  ) => {
    const currentlyAssignedIds = vehicles
      .filter((v) => v.driverId === driverId)
      .map((v) => v.id);

    const targetSet = new Set(targetVehicleIds);
    const currentSet = new Set(currentlyAssignedIds);

    const toAssign = targetVehicleIds.filter((vid) => !currentSet.has(vid));
    const toUnassign = currentlyAssignedIds.filter((vid) => !targetSet.has(vid));

    for (const vid of toAssign) {
      const { error } = await db
        .from('vehicles')
        .update({ driverId })
        .eq('id', vid);
      if (error) throw error;
    }

    for (const vid of toUnassign) {
      const { error } = await db
        .from('vehicles')
        .update({ driverId: null })
        .eq('id', vid);
      if (error) throw error;
    }

    if (logChanges && user && (toAssign.length > 0 || toUnassign.length > 0)) {
      const assignedPlates = vehicles
        .filter((v) => targetSet.has(v.id))
        .map((v) => v.plateNumber);

      await db.from('logs').insert([
        {
          positionIndex: 0,
          tireSerialNumber: 'N/A',
          action: 'update',
          techId: user.id,
          techName: profile?.name || user.email?.split('@')[0] || 'مدير',
          driverId,
          driverName,
          timestamp: new Date().toISOString(),
          notes:
            assignedPlates.length > 0
              ? `تحديث المركبات المعينة للسائق ${driverName} (${assignedPlates.length}): ${assignedPlates.join('، ')}`
              : `إلغاء تعيين جميع المركبات عن السائق ${driverName}`,
        },
      ]);
    }
  };

  const handleSaveVehicleAssignments = async () => {
    if (!assigningDriver || !canAssignVehicles || isSavingAssignments) return;
    setIsSavingAssignments(true);
    setAssignError('');
    try {
      await syncDriverVehicleAssignments(
        assigningDriver.id,
        assigningDriver.name,
        selectedVehicleIds,
        true
      );
      await fetchDrivers();
      setAssigningDriver(null);
      setSelectedVehicleIds([]);
      setVehicleSearchQuery('');
    } catch (error: any) {
      console.error('Error updating driver vehicles:', error);
      setAssignError(error.message || 'حدث خطأ أثناء تحديث تعيين المركبات');
    } finally {
      setIsSavingAssignments(false);
    }
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (editingDriver ? !canEditDriver : !canAddDriver) return;

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('يرجى إدخال اسم السائق');
      return;
    }

    const normalizeText = (v?: string | null) =>
      String(v ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
    const normalizePhone = (v?: string | null) =>
      String(v ?? '')
        .replace(/[\s\-().+]/g, '')
        .trim();

    const otherDrivers = editingDriver
      ? drivers.filter((d) => d.id !== editingDriver.id)
      : drivers;

    const targetNameKey = normalizeText(trimmedName);
    if (otherDrivers.some((d) => normalizeText(d.name) === targetNameKey)) {
      setFormError(
        editingDriver
          ? 'يوجد سائق آخر مسجل مسبقاً بنفس الاسم'
          : 'يوجد سائق مسجل مسبقاً بنفس الاسم'
      );
      return;
    }

    const trimmedLicense = newLicenseNumber.trim();
    if (trimmedLicense) {
      const targetLicenseKey = normalizeText(trimmedLicense);
      if (otherDrivers.some((d) => normalizeText(d.licenseNumber) === targetLicenseKey)) {
        setFormError(
          editingDriver
            ? 'يوجد سائق آخر مسجل مسبقاً بنفس رقم الرخصة'
            : 'يوجد سائق مسجل مسبقاً بنفس رقم الرخصة'
        );
        return;
      }
    }

    const trimmedPhone = newPhone.trim();
    if (trimmedPhone) {
      const targetPhoneKey = normalizePhone(trimmedPhone);
      if (targetPhoneKey && otherDrivers.some((d) => normalizePhone(d.phone) === targetPhoneKey)) {
        setFormError(
          editingDriver
            ? 'يوجد سائق آخر مسجل مسبقاً بنفس رقم الهاتف'
            : 'يوجد سائق مسجل مسبقاً بنفس رقم الهاتف'
        );
        return;
      }
    }

    setIsSubmitting(true);
    setFormError('');

    try {
      if (editingDriver) {
        const { error: updateError } = await db
          .from('drivers')
          .update({
            name: trimmedName,
            phone: newPhone.trim() || null,
            licenseNumber: newLicenseNumber.trim() || null,
            notes: newNotes.trim() || null,
          })
          .eq('id', editingDriver.id);

        if (updateError) throw updateError;

        await syncDriverVehicleAssignments(editingDriver.id, trimmedName, formVehicleIds, false);

        if (user) {
          const assignedPlates = vehicles
            .filter((v) => formVehicleIds.includes(v.id))
            .map((v) => v.plateNumber);
          const logEntry: any = {
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'update',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            driverId: editingDriver.id,
            driverName: trimmedName,
            timestamp: new Date().toISOString(),
            notes:
              editingDriver.name !== trimmedName
                ? `تعديل بيانات السائق: ${editingDriver.name} ← ${trimmedName}`
                : assignedPlates.length > 0
                ? `تعديل بيانات السائق: ${trimmedName} (المركبات: ${assignedPlates.join('، ')})`
                : `تعديل بيانات السائق: ${trimmedName}`,
          };

          const { error: logError } = await db.from('logs').insert([logEntry]);
          if (logError) console.error('Error logging driver update:', logError);
        }
      } else {
        const { data: insertedDrivers, error: insertError } = await db
          .from('drivers')
          .insert([
            {
              name: trimmedName,
              phone: newPhone.trim() || null,
              licenseNumber: newLicenseNumber.trim() || null,
              notes: newNotes.trim() || null,
              created_at: new Date().toISOString(),
            },
          ])
          .select();

        if (insertError) throw insertError;
        if (!insertedDrivers || insertedDrivers.length === 0) {
          throw new Error('فشل حفظ بيانات السائق');
        }

        const createdDriverId = insertedDrivers[0].id;
        if (formVehicleIds.length > 0) {
          await syncDriverVehicleAssignments(createdDriverId, trimmedName, formVehicleIds, false);
        }

        if (user) {
          const assignedPlates = vehicles
            .filter((v) => formVehicleIds.includes(v.id))
            .map((v) => v.plateNumber);
          const logEntry: any = {
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'add',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            driverId: createdDriverId,
            driverName: trimmedName,
            timestamp: new Date().toISOString(),
            notes:
              assignedPlates.length > 0
                ? `إضافة سائق جديد: ${trimmedName} وتعيينه على: ${assignedPlates.join('، ')}`
                : `إضافة سائق جديد: ${trimmedName}`,
          };

          const { error: logError } = await db.from('logs').insert([logEntry]);
          if (logError) console.error('Error logging driver add:', logError);
        }
      }

      await fetchDrivers();
      setEditingDriver(null);
      setNewName('');
      setNewPhone('');
      setNewLicenseNumber('');
      setNewNotes('');
      setFormVehicleIds([]);
      setFormVehicleSearch('');
      setIsAddModalOpen(false);
    } catch (error: any) {
      console.error('Error saving driver:', error);
      setFormError(
        error.message ||
          (editingDriver ? 'حدث خطأ أثناء تعديل بيانات السائق' : 'حدث خطأ أثناء إضافة السائق')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDeleteDriver = async () => {
    if (!deleteConfirmation || !canDeleteDriver || isDeleting) return;
    setIsDeleting(true);
    try {
      // Clear driver assignment from any vehicles assigned to this driver
      await db
        .from('vehicles')
        .update({ driverId: null })
        .eq('driverId', deleteConfirmation.id);

      const { error } = await db
        .from('drivers')
        .delete()
        .eq('id', deleteConfirmation.id);

      if (error) throw error;

      if (user) {
        await db.from('logs').insert([
          {
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'delete',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            driverId: deleteConfirmation.id,
            driverName: deleteConfirmation.name,
            timestamp: new Date().toISOString(),
            notes: `حذف سائق: ${deleteConfirmation.name}`,
          },
        ]);
      }

      setDeleteConfirmation(null);
      await fetchDrivers();
    } catch (error) {
      console.error('Error deleting driver:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-8 font-sans" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">قائمة السائقين</h1>
        </div>
        {canAddDriver && (
          <button
            onClick={openAddDriverModal}
            className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-2xl font-bold transition-all shadow-lg shadow-indigo-600/20"
          >
            <UserPlus className="w-5 h-5" />
            <span>إضافة سائق</span>
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
        <input
          type="text"
          placeholder="البحث باسم السائق أو رقم الهاتف أو رقم الرخصة أو لوحة المركبة..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pr-12 pl-4 py-4 bg-white border border-slate-200 rounded-[1.5rem] focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm"
        />
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-500">جاري تحميل قائمة السائقين...</div>
      ) : filteredDrivers.length === 0 ? (
        <div className="bg-white rounded-[2rem] p-20 border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400">
          <Truck className="w-16 h-16 mb-4 opacity-20" />
          <p className="font-bold">لا يوجد سائقين مسجلين حالياً</p>
          {canAddDriver && (
            <p className="text-sm mt-2">يمكنك إضافة سائق جديد بالضغط على زر "إضافة سائق" بالأعلى</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredDrivers.map((driver) => {
            const assignedVehicles = vehicles.filter((v) => v.driverId === driver.id);
            const joinedDate = driver.createdAt || driver.created_at;

            return (
              <motion.div
                layout
                key={driver.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white border border-slate-200 rounded-[2rem] overflow-hidden shadow-sm hover:shadow-md transition-all group flex flex-col"
              >
                <div className="p-6 flex-1">
                  <div className="flex items-center gap-4 mb-6">
                    <div className="w-16 h-16 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors duration-300">
                      <User className="w-8 h-8" />
                    </div>
                    <div className="overflow-hidden flex-1">
                      <h3 className="font-bold text-slate-900 truncate text-lg">{driver.name}</h3>
                      <div className="flex items-center gap-1 text-slate-400 text-xs mt-0.5">
                        <Truck className="w-3 h-3" />
                        <span>سائق</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canEditDriver && (
                        <button
                          type="button"
                          onClick={() => openEditDriverModal(driver)}
                          title="تعديل معلومات السائق"
                          className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDeleteDriver && (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmation(driver)}
                          title="حذف السائق"
                          className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl group-hover:bg-indigo-50/50 transition-colors">
                      <Phone className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 shrink-0" />
                      <span className="text-sm text-slate-600 truncate" dir="ltr">
                        {driver.phone || 'بدون رقم هاتف'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 border border-slate-100 rounded-xl flex flex-col gap-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">رقم الرخصة</span>
                        <div className="flex items-center gap-1 text-xs text-slate-700 font-bold overflow-hidden">
                          <CreditCard className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{driver.licenseNumber || 'غير مسجلة'}</span>
                        </div>
                      </div>
                      <div className="p-3 border border-slate-100 rounded-xl flex flex-col gap-1">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">تاريخ التسجيل</span>
                        <div className="flex items-center gap-1 text-xs text-slate-700 font-bold overflow-hidden">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {joinedDate ? format(new Date(joinedDate), 'yyyy/MM/dd') : 'غير متوفر'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {driver.notes && (
                      <div className="flex items-start gap-2.5 p-3 bg-slate-50/70 rounded-xl border border-slate-100">
                        <FileText className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                        <p className="text-xs text-slate-600 line-clamp-2">{driver.notes}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {assignedVehicles.length > 0
                        ? `المركبات المعينة (${assignedVehicles.length})`
                        : 'المركبات المعينة'}
                    </span>
                    {canAssignVehicles && (
                      <button
                        type="button"
                        onClick={() => openAssignVehiclesModal(driver)}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{assignedVehicles.length > 0 ? 'إدارة المركبات' : 'تعيين مركبات'}</span>
                      </button>
                    )}
                  </div>

                  {assignedVehicles.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {assignedVehicles.map((vehicle) => {
                        const typeMeta = getVehicleTypeMeta(vehicle.type);
                        return (
                          <button
                            key={vehicle.id}
                            type="button"
                            onClick={() => navigate(`/vehicle/${vehicle.id}`)}
                            className="text-xs font-bold text-indigo-700 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors"
                          >
                            <Truck className="w-3.5 h-3.5 shrink-0" />
                            <span>{vehicle.plateNumber}</span>
                            <span className="text-[10px] font-medium text-slate-400">· {typeMeta.shortLabel}</span>
                            <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="block text-xs text-slate-400 font-medium">غير معين على أي مركبة حالياً</span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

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
                <h2 className="text-xl font-bold text-slate-800">تأكيد حذف السائق</h2>
                <p className="text-slate-500 text-sm">
                  هل أنت متأكد من رغبتك في حذف السائق <span className="font-bold text-slate-800">{deleteConfirmation.name}</span>؟ سيتم إلغاء تعيينه من أي مركبة مرتبطة به.
                </p>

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
                    onClick={confirmDeleteDriver}
                    disabled={isDeleting}
                    className="flex-1 px-6 py-3 rounded-xl font-bold bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white transition-all shadow-lg shadow-red-500/20"
                  >
                    {isDeleting ? 'جاري الحذف...' : 'تأكيد الحذف'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Edit Driver Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeDriverModal}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl relative z-10 overflow-hidden max-h-[90vh] flex flex-col"
              dir="rtl"
            >
              <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                    {editingDriver ? <Pencil className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">
                      {editingDriver ? 'تعديل معلومات السائق' : 'إضافة سائق جديد'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {editingDriver
                        ? 'تحديث بيانات السائق والمركبات المعينة له'
                        : 'يُضاف السائق للسجل التشغيلي مع إمكانية تعيينه على أكثر من مركبة'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDriverModal}
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <form onSubmit={handleSaveDriver} className="p-8 space-y-5 overflow-y-auto">
                {formError && (
                  <div className="p-4 bg-red-50 text-red-600 rounded-2xl text-sm flex items-center gap-2 border border-red-100">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">اسم السائق</label>
                    <div className="relative">
                      <User className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        required
                        placeholder="الاسم الكامل للسائق"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">رقم الهاتف (اختياري)</label>
                    <div className="relative">
                      <Phone className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="tel"
                        placeholder="05xxxxxxxx"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-sans"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">رقم رخصة القيادة (اختياري)</label>
                    <div className="relative">
                      <CreditCard className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder="رقم الرخصة"
                        value={newLicenseNumber}
                        onChange={(e) => setNewLicenseNumber(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 mr-2">ملاحظات (اختياري)</label>
                    <div className="relative">
                      <FileText className="absolute right-4 top-4 w-4 h-4 text-slate-400" />
                      <textarea
                        rows={2}
                        placeholder="أي ملاحظات إضافية..."
                        value={newNotes}
                        onChange={(e) => setNewNotes(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl pr-11 pl-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm resize-none"
                      />
                    </div>
                  </div>

                  {vehicles.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2 mr-2">
                        <label className="text-xs font-bold text-slate-500">
                          المركبات المعينة (يمكن اختيار أكثر من مركبة)
                        </label>
                        {formVehicleIds.length > 0 && (
                          <span className="text-[11px] font-bold text-indigo-600 tabular-nums">
                            محدد: {formVehicleIds.length}
                          </span>
                        )}
                      </div>
                      {vehicles.length > 5 && (
                        <div className="relative">
                          <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          <input
                            type="text"
                            placeholder="بحث برقم اللوحة أو الماركة..."
                            value={formVehicleSearch}
                            onChange={(e) => setFormVehicleSearch(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}
                      <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 bg-slate-50 border border-slate-200/80 rounded-2xl">
                        {vehicles
                          .filter((v) => {
                            const q = formVehicleSearch.trim().toLowerCase();
                            if (!q) return true;
                            const typeMeta = getVehicleTypeMeta(v.type);
                            return (
                              v.plateNumber?.toLowerCase().includes(q) ||
                              v.brand?.toLowerCase().includes(q) ||
                              typeMeta.label.toLowerCase().includes(q)
                            );
                          })
                          .map((v) => {
                            const checked = formVehicleIds.includes(v.id);
                            const typeMeta = getVehicleTypeMeta(v.type);
                            const otherDriver =
                              v.driverId && v.driverId !== editingDriver?.id
                                ? driversById[v.driverId]
                                : null;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => toggleVehicleSelection(v.id, setFormVehicleIds)}
                                className={`w-full px-3 py-2.5 rounded-xl border text-right flex items-center gap-2.5 transition-all ${
                                  checked
                                    ? 'bg-indigo-50 border-indigo-300 text-slate-900'
                                    : 'bg-white border-slate-200/80 text-slate-700 hover:border-indigo-200'
                                }`}
                              >
                                <span
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-indigo-600 border-indigo-600 text-white'
                                      : 'bg-white border-slate-300'
                                  }`}
                                >
                                  {checked && <Check className="w-3.5 h-3.5" />}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-xs text-slate-900 truncate">
                                      {v.plateNumber}
                                    </span>
                                    <span className="text-[10px] text-slate-500 truncate">
                                      · {typeMeta.shortLabel}
                                      {v.brand ? ` (${v.brand})` : ''}
                                    </span>
                                  </div>
                                  {otherDriver && (
                                    <p className="text-[10px] text-amber-600 font-medium truncate mt-0.5">
                                      معيّنة حالياً للسائق: {otherDriver.name}
                                    </p>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-4 rounded-2xl transition-all shadow-xl shadow-indigo-600/20 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <span>{editingDriver ? 'حفظ التعديلات' : 'حفظ بيانات السائق'}</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Multi-Vehicle Assignment Modal */}
      <AnimatePresence>
        {assigningDriver && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeAssignVehiclesModal}
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl relative z-10 overflow-hidden max-h-[88vh] flex flex-col"
              dir="rtl"
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/60 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-slate-900 truncate">
                      تعيين المركبات للسائق
                    </h2>
                    <p className="text-xs text-slate-500 truncate">
                      {assigningDriver.name} · يمكنك اختيار أكثر من مركبة أو مقطورة
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeAssignVehiclesModal}
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {assignError && (
                  <div className="p-3.5 bg-red-50 text-red-600 rounded-2xl text-xs font-semibold flex items-center gap-2 border border-red-100">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{assignError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="ابحث برقم اللوحة أو الماركة أو النوع..."
                      value={vehicleSearchQuery}
                      onChange={(e) => setVehicleSearchQuery(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-10 pl-3 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                  {selectedVehicleIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedVehicleIds([])}
                      className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-3 py-2 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      إلغاء الكل
                    </button>
                  )}
                </div>

                {vehicles.length === 0 ? (
                  <div className="py-10 text-center text-slate-400 text-sm font-medium">
                    لا توجد مركبات مسجلة حالياً
                  </div>
                ) : (
                  <div className="space-y-2">
                    {vehicles
                      .filter((v) => {
                        const q = vehicleSearchQuery.trim().toLowerCase();
                        if (!q) return true;
                        const typeMeta = getVehicleTypeMeta(v.type);
                        return (
                          v.plateNumber?.toLowerCase().includes(q) ||
                          v.brand?.toLowerCase().includes(q) ||
                          typeMeta.label.toLowerCase().includes(q) ||
                          typeMeta.shortLabel.toLowerCase().includes(q)
                        );
                      })
                      .map((v) => {
                        const checked = selectedVehicleIds.includes(v.id);
                        const typeMeta = getVehicleTypeMeta(v.type);
                        const otherDriver =
                          v.driverId && v.driverId !== assigningDriver.id
                            ? driversById[v.driverId]
                            : null;

                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => toggleVehicleSelection(v.id, setSelectedVehicleIds)}
                            className={`w-full p-3.5 rounded-2xl border text-right flex items-center gap-3 transition-all ${
                              checked
                                ? 'bg-indigo-50 border-indigo-300 ring-2 ring-indigo-500/10'
                                : 'bg-white border-slate-200 hover:border-indigo-200 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-sm text-slate-900 truncate">
                                  {v.plateNumber}
                                </span>
                                <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                                  {typeMeta.shortLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                {v.brand && <span className="font-medium text-slate-600">{v.brand}</span>}
                                {v.brand && <span aria-hidden="true">·</span>}
                                {otherDriver ? (
                                  <span className="text-amber-600 font-semibold truncate">
                                    معيّنة حالياً للسائق: {otherDriver.name}
                                  </span>
                                ) : v.driverId === assigningDriver.id ? (
                                  <span className="text-indigo-600 font-semibold">معيّنة لهذا السائق</span>
                                ) : (
                                  <span className="text-slate-400">بدون سائق</span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="p-5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
                <span className="text-xs font-bold text-slate-600 tabular-nums">
                  المحدد: {selectedVehicleIds.length} مركبة
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeAssignVehiclesModal}
                    disabled={isSavingAssignments}
                    className="px-4 py-2.5 rounded-xl font-bold text-sm border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveVehicleAssignments}
                    disabled={isSavingAssignments}
                    className="px-5 py-2.5 rounded-xl font-bold text-sm bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white shadow-lg shadow-indigo-600/20 transition-all"
                  >
                    {isSavingAssignments ? 'جاري الحفظ...' : 'حفظ التعيين'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
