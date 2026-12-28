import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../lib/dbClient';
import { Vehicle, Tire, TireCondition, TireLog, UserProfile, Driver } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { ChevronRight, ArrowLeft, Disc, History, User, Save, X, PlusCircle, FileText, ClipboardList, Calendar, MapPin, Trash2, AlertTriangle, RefreshCw, ScanBarcode, Pencil, Package, ShieldCheck, ArrowLeftRight, Truck, Search, Undo2, Printer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import TruckVisual from '../components/TruckVisual';
import BarcodeScannerModal from '../components/BarcodeScannerModal';
import ImageUploadField from '../components/ImageUploadField';
import VehicleFormModal, { VehicleFormValues } from '../components/VehicleFormModal';
import StockTirePickerModal from '../components/StockTirePickerModal';
import EditInstallDateModal, { EditInstallDateTarget } from '../components/EditInstallDateModal';
import RevertActionModal, { RevertLogTarget } from '../components/RevertActionModal';
import {
  DEFAULT_SPARE_COUNT,
  MAX_SPARE_COUNT,
  SPARE_POSITION_BASE,
  VEHICLE_LAYOUTS,
  formatTirePosition,
  getSpareSlotNumber,
  getVehicleTypeMeta,
  isSparePosition,
} from '../constants/vehicleLayouts';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';
import { toDateTimeLocalValue, updateTireInstallDate } from '../lib/tireInstallDate';
import { rotateTirePosition } from '../lib/tireRotation';
import { scrapMountedTire } from '../lib/tireScrap';
import { getLatestRevertibleLogIds } from '../lib/revertLogAction';
import { cn } from '../lib/utils';

export default function VehicleDetail() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const installTireId = searchParams.get('installTireId');
  
  const { user, profile, isTech, isAdmin, isMaintenanceManager, storeName } = useAuth();
  const navigate = useNavigate();
  
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [tires, setTires] = useState<Record<number, Tire>>({});
  const [stockTires, setStockTires] = useState<Tire[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [techs, setTechs] = useState<UserProfile[]>([]);
  const [selectedPos, setSelectedPos] = useState<number | null>(null);
  const [activeTire, setActiveTire] = useState<Tire | null>(null);
  const [preselectedTire, setPreselectedTire] = useState<Tire | null>(null);
  const [replacementTireId, setReplacementTireId] = useState('');
  const [tireModalMode, setTireModalMode] = useState<'edit' | 'replace' | 'scrap'>('edit');
  const [replaceSubMode, setReplaceSubMode] = useState<'from_stock' | 'same_vehicle' | 'other_vehicle'>('from_stock');
  const [targetSameVehiclePos, setTargetSameVehiclePos] = useState<number | null>(null);
  const [otherVehicles, setOtherVehicles] = useState<Vehicle[]>([]);
  const [otherVehicleTires, setOtherVehicleTires] = useState<Tire[]>([]);
  const [loadingOtherVehicles, setLoadingOtherVehicles] = useState(false);
  const [otherVehicleSearch, setOtherVehicleSearch] = useState('');
  const [selectedOtherVehicleId, setSelectedOtherVehicleId] = useState('');
  const [selectedOtherTireId, setSelectedOtherTireId] = useState('');
  const [rotationNotes, setRotationNotes] = useState('');
  const [oldTireDisposition, setOldTireDisposition] = useState<'stock' | 'scrap'>('stock');
  const [scrapReason, setScrapReason] = useState('');
  const [scrapImageUrl, setScrapImageUrl] = useState<string | null>(null);
  const [isTireModalOpen, setIsTireModalOpen] = useState(false);
  const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isEditVehicleModalOpen, setIsEditVehicleModalOpen] = useState(false);
  const [isEditingVehicle, setIsEditingVehicle] = useState(false);
  const [editVehicleError, setEditVehicleError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isUpdatingDriver, setIsUpdatingDriver] = useState(false);
  const [driverSearch, setDriverSearch] = useState('');
  const [driverAssignError, setDriverAssignError] = useState('');
  const [fleetVehiclesForDrivers, setFleetVehiclesForDrivers] = useState<Pick<Vehicle, 'id' | 'plateNumber' | 'driverId'>[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);
  const [isStockPickerOpen, setIsStockPickerOpen] = useState(false);

  // Tire Form
  const [serialNumber, setSerialNumber] = useState('');
  const [brand, setBrand] = useState('');
  const [size, setSize] = useState('');
  const [tireCondition, setTireCondition] = useState<TireCondition>('new');
  const [installDate, setInstallDate] = useState<string>(() => toDateTimeLocalValue(new Date()));
  const [initialEditInstallDate, setInitialEditInstallDate] = useState<string>('');
  const [activeInstallLogId, setActiveInstallLogId] = useState<string | null>(null);
  const [installDateReason, setInstallDateReason] = useState('');
  const [editInstallDateTarget, setEditInstallDateTarget] = useState<EditInstallDateTarget | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedTechId, setSelectedTechId] = useState('');

  const [logs, setLogs] = useState<TireLog[]>([]);
  const [revertTarget, setRevertTarget] = useState<RevertLogTarget | null>(null);
  const latestVehicleRevertibleIds = useMemo(() => getLatestRevertibleLogIds(logs), [logs]);
  const [activeTab, setActiveTab] = useState<'layout' | 'history' | 'tires'>('layout');

  const fetchData = async () => {
    if (!id) return;
    
    try {
      // Fetch maintenance logs
      const { data: logData } = await db
        .from('logs')
        .select('*')
        .eq('vehicleId', id)
        .order('timestamp', { ascending: false });
      if (logData) setLogs(logData.map((l: any) => ({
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

      // Fetch vehicle
      const { data: vehicleData } = await db
        .from('vehicles')
        .select('*')
        .eq('id', id)
        .single();
      if (vehicleData) setVehicle({
        ...vehicleData,
        plateNumber: vehicleData.plateNumber || vehicleData.plate_number,
        brand: vehicleData.brand || null,
        layoutType: vehicleData.layoutType || vehicleData.layout_type,
        driverId: vehicleData.driverId || vehicleData.driver_id,
        createdAt: vehicleData.created_at
      } as Vehicle);

      // Fetch mounted tires
      const { data: tireData } = await db
        .from('tires')
        .select('*')
        .eq('currentVehicleId', id)
        .eq('status', 'mounted');
      if (tireData) {
        const tireMap: Record<number, Tire> = {};
        tireData.forEach((t: any) => {
          const pos = (t.currentPosition !== undefined && t.currentPosition !== null) ? t.currentPosition : t.current_position;
          if (pos !== null && pos !== undefined) {
            tireMap[pos] = {
              ...t,
              serialNumber: t.serialNumber || t.serial_number,
              condition: (t.condition || 'new') as TireCondition,
              currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
              currentPosition: t.currentPosition ?? t.current_position,
              mileageAtInstall: t.mileageAtInstall || t.mileage_at_install
            } as Tire;
          }
        });
        setTires(tireMap);
      }

      // Fetch drivers
      const { data: driverData } = await db
        .from('drivers')
        .select('*')
        .order('created_at', { ascending: false });
      if (driverData) setDrivers(driverData.map((d: any) => ({
        ...d,
        licenseNumber: d.licenseNumber ?? d.license_number ?? null,
        createdAt: d.createdAt ?? d.created_at,
      })) as Driver[]);

      // Fetch tech/staff
      const { data: techData } = await db
        .from('profiles')
        .select('*')
        .in('role', ['admin', 'tech', 'maintenance_manager']);
      if (techData) setTechs(techData as UserProfile[]);

      // Fetch tires in stock for replacement / rotation
      const { data: stockData } = await db
        .from('tires')
        .select('*')
        .eq('status', 'stock')
        .order('created_at', { ascending: false });
      if (stockData) {
        setStockTires(stockData.map((t: any) => ({
          ...t,
          serialNumber: t.serialNumber || t.serial_number,
          condition: (t.condition || 'new') as TireCondition,
          currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
          currentPosition: t.currentPosition ?? t.current_position,
          mileageAtInstall: t.mileageAtInstall || t.mileage_at_install
        })) as Tire[]);
      }

      // Fetch preselected tire
      if (installTireId) {
        const { data: preTire } = await db
          .from('tires')
          .select('*')
          .eq('id', installTireId)
          .single();
        if (preTire) setPreselectedTire({
          ...preTire,
          serialNumber: preTire.serialNumber || preTire.serial_number,
          condition: (preTire.condition || 'new') as TireCondition,
          currentVehicleId: preTire.currentVehicleId || preTire.current_vehicle_id,
          currentPosition: preTire.currentPosition ?? preTire.current_position,
          mileageAtInstall: preTire.mileageAtInstall || preTire.mileage_at_install
        } as Tire);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    }
  };

  useEffect(() => {
    fetchData();

    return db.subscribe(['vehicles', 'tires', 'logs', 'drivers'], fetchData);
  }, [id, installTireId]);

  // Handle tech default once profile and list are loaded
  useEffect(() => {
    if (user && isTech && !selectedTechId) {
      setSelectedTechId(user.id);
    }
  }, [user, isTech, selectedTechId]);

  // Load fleet vehicle assignments whenever the driver modal opens so multi-vehicle drivers are visible
  useEffect(() => {
    if (!isDriverModalOpen) return;
    setDriverSearch('');
    setDriverAssignError('');
    let cancelled = false;
    db.from('vehicles')
      .select('id, plateNumber, driverId')
      .then(({ data }) => {
        if (cancelled || !data) return;
        setFleetVehiclesForDrivers(
          data.map((v: any) => ({
            id: v.id,
            plateNumber: v.plateNumber || v.plate_number,
            driverId: v.driverId || v.driver_id || undefined,
          }))
        );
      })
      .catch((err) => {
        console.error('Error loading fleet vehicles for driver picker:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isDriverModalOpen]);

  // Load other vehicles & their mounted tires when switching to cross-vehicle swap
  useEffect(() => {
    if (!isTireModalOpen || tireModalMode !== 'replace' || replaceSubMode !== 'other_vehicle' || !id) {
      return;
    }
    let cancelled = false;
    const loadOtherFleet = async () => {
      setLoadingOtherVehicles(true);
      try {
        const [{ data: allVehiclesData }, { data: allMountedData }] = await Promise.all([
          db.from('vehicles').select('*').order('created_at', { ascending: false }),
          db.from('tires').select('*').eq('status', 'mounted'),
        ]);
        if (cancelled) return;

        if (allVehiclesData) {
          const normalizedVehicles = allVehiclesData
            .filter((v: any) => v.id !== id)
            .map((v: any) => ({
              ...v,
              plateNumber: v.plateNumber || v.plate_number,
              brand: v.brand || null,
              layoutType: v.layoutType || v.layout_type,
              driverId: v.driverId || v.driver_id,
              createdAt: v.created_at,
            })) as Vehicle[];
          setOtherVehicles(normalizedVehicles);
        }

        if (allMountedData) {
          const normalizedTires = allMountedData
            .filter((t: any) => (t.currentVehicleId || t.current_vehicle_id) !== id)
            .map((t: any) => ({
              ...t,
              serialNumber: t.serialNumber || t.serial_number,
              condition: (t.condition || 'new') as TireCondition,
              currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
              currentPosition: t.currentPosition ?? t.current_position,
              mileageAtInstall: t.mileageAtInstall || t.mileage_at_install,
            })) as Tire[];
          setOtherVehicleTires(normalizedTires);
        }
      } catch (err) {
        console.error('Error loading other vehicles for swap:', err);
      } finally {
        if (!cancelled) setLoadingOtherVehicles(false);
      }
    };

    loadOtherFleet();
    return () => {
      cancelled = true;
    };
  }, [isTireModalOpen, tireModalMode, replaceSubMode, id]);

  const findCurrentInstallLog = (tire: Tire): TireLog | null => {
    const candidates = logs.filter(
      (l) =>
        (l.action === 'install' || l.action === 'rotate') &&
        (l.tireId === tire.id || (!l.tireId && l.tireSerialNumber === tire.serialNumber))
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort((a, b) => {
      const aCreated = new Date((a as any).createdAt || (a as any).created_at || a.timestamp || 0).getTime();
      const bCreated = new Date((b as any).createdAt || (b as any).created_at || b.timestamp || 0).getTime();
      if (bCreated !== aCreated) return bCreated - aCreated;
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    })[0];
  };

  const handleSelectTire = (pos: number, tire?: Tire) => {
    console.log('Selecting tire position:', pos, tire);
    setSelectedPos(pos);
    setActiveTire(tire || null);
    
    if (preselectedTire) {
      // Installing a stock tire (onto an empty position OR replacing an existing mounted tire)
      setSerialNumber(preselectedTire.serialNumber);
      setBrand(preselectedTire.brand);
      setSize(preselectedTire.size);
      setTireCondition((preselectedTire.condition || 'new') as TireCondition);
      setReplacementTireId(preselectedTire.id);
      setTireModalMode(tire ? 'replace' : 'edit');
      setInstallDate(toDateTimeLocalValue(new Date()));
      setInitialEditInstallDate('');
      setActiveInstallLogId(null);
    } else if (tire) {
      setSerialNumber(tire.serialNumber || '');
      setBrand(tire.brand || '');
      setSize(tire.size || '');
      setTireCondition((tire.condition || 'new') as TireCondition);
      setReplacementTireId('');
      setTireModalMode('edit');
      const currentInstallLog = findCurrentInstallLog(tire);
      const rawInstallTs = currentInstallLog?.timestamp || tire.createdAt || tire.created_at;
      const formattedInstall = rawInstallTs
        ? toDateTimeLocalValue(new Date(rawInstallTs))
        : toDateTimeLocalValue(new Date());
      setInstallDate(formattedInstall);
      setInitialEditInstallDate(formattedInstall);
      setActiveInstallLogId(currentInstallLog?.id || null);
    } else {
      setSerialNumber('');
      setBrand('');
      setSize('');
      setTireCondition('new');
      setReplacementTireId('');
      setTireModalMode('edit');
      setInstallDate(toDateTimeLocalValue(new Date()));
      setInitialEditInstallDate('');
      setActiveInstallLogId(null);
    }

    setFormError('');
    setReplaceSubMode('from_stock');
    setTargetSameVehiclePos(null);
    setOtherVehicleSearch('');
    setSelectedOtherVehicleId('');
    setSelectedOtherTireId('');
    setRotationNotes('');
    setInstallDateReason('');
    setOldTireDisposition('stock');
    setScrapReason('');
    setScrapImageUrl(null);
    // Reset selected driver to vehicle's driver if available
    setSelectedDriverId(vehicle?.driverId || '');
    // Ensure selectedTechId is set if it was somehow cleared
    if (user && isTech && !selectedTechId) {
      setSelectedTechId(user.id);
    }
    setIsTireModalOpen(true);
  };

  const handleSelectStockTire = (stockId: string) => {
    setReplacementTireId(stockId);
    const chosen = stockTires.find(t => t.id === stockId);
    if (chosen) {
      setSerialNumber(chosen.serialNumber);
      setBrand(chosen.brand);
      setSize(chosen.size);
      setTireCondition((chosen.condition || 'new') as TireCondition);
    } else if (activeTire && tireModalMode === 'edit') {
      setSerialNumber(activeTire.serialNumber);
      setBrand(activeTire.brand);
      setSize(activeTire.size);
      setTireCondition((activeTire.condition || 'new') as TireCondition);
    } else {
      setSerialNumber('');
      setBrand('');
      setSize('');
      setTireCondition('new');
    }
  };

  const handleUpdateTire = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log('handleUpdateTire triggered', { 
      vehicle: !!vehicle, 
      selectedPos, 
      user: !!user,
      profile: !!profile, 
      selectedTechId, 
      isSubmitting 
    });

    if (!vehicle || selectedPos === null || !user || !selectedTechId || isSubmitting) {
      console.warn('Validation failed:', { vehicle: !!vehicle, selectedPos, user: !!user, selectedTechId, isSubmitting });
      if (!selectedTechId) setFormError('يرجى اختيار الموظف القائم بالعمل');
      if (!user) setFormError('يجب تسجيل الدخول أولاً');
      return;
    }

    const isDirectScrap = Boolean(isAdmin && activeTire && !preselectedTire && tireModalMode === 'scrap');
    const isRotation = Boolean(activeTire && (preselectedTire || tireModalMode === 'replace'));
    const isPositionMove = Boolean(isRotation && !preselectedTire && replaceSubMode === 'same_vehicle');
    const isCrossVehicleSwap = Boolean(isRotation && !preselectedTire && replaceSubMode === 'other_vehicle');

    if (isDirectScrap) {
      if (!activeTire) return;
    } else if (isPositionMove) {
      if (targetSameVehiclePos === null) {
        setFormError('يرجى اختيار الموضع الجديد للعجلة');
        return;
      }
    } else if (isCrossVehicleSwap) {
      if (!selectedOtherVehicleId || !selectedOtherTireId) {
        setFormError('يرجى اختيار المركبة الأخرى والعجلة المراد التبادل معها');
        return;
      }
    } else if (isRotation && serialNumber.trim() === activeTire?.serialNumber) {
      setFormError('يرجى اختيار عجلة أخرى من المخزن لاستبدال العجلة الحالية');
      return;
    }

    setIsSubmitting(true);
    setFormError('');

    // Fallback if tech not in list (for hardcoded admins/new users)
    const currentTech = techs.find(t => t.uid === selectedTechId) || {
      uid: user.id,
      name: profile?.name || user.email?.split('@')[0] || 'Unknown User',
      email: user.email || '',
      role: profile?.role || 'admin'
    };

    try {
      let tireId = activeTire?.id;
      let logAction: 'install' | 'rotate' | 'update' = 'install';
      let logNotes = 'تركيب جديد';
      const parsedInstallDate = installDate ? new Date(installDate) : new Date();
      const chosenInstallIso = !Number.isNaN(parsedInstallDate.getTime())
        ? parsedInstallDate.toISOString()
        : new Date().toISOString();

      if (isDirectScrap && activeTire) {
        const { error: scrapErr } = await scrapMountedTire({
          tireId: activeTire.id,
          scrapReason: scrapReason.trim() || undefined,
          scrapImageUrl: scrapImageUrl || null,
          techId: currentTech.uid,
          timestampIso: chosenInstallIso,
        });
        if (scrapErr) throw new Error(scrapErr.message);

        setIsTireModalOpen(false);
        fetchData();
        return;
      }

      if (isPositionMove && activeTire && targetSameVehiclePos !== null) {
        const { error: rotateErr } = await rotateTirePosition({
          mode: 'same_vehicle',
          sourceTireId: activeTire.id,
          targetPosition: targetSameVehiclePos,
          techId: currentTech.uid,
          timestampIso: chosenInstallIso,
          notes: rotationNotes.trim() || undefined,
        });
        if (rotateErr) throw new Error(rotateErr.message);

        setIsTireModalOpen(false);
        fetchData();
        return;
      }

      if (isCrossVehicleSwap && activeTire) {
        const { error: swapErr } = await rotateTirePosition({
          mode: 'other_vehicle',
          sourceTireId: activeTire.id,
          targetVehicleId: selectedOtherVehicleId,
          targetTireId: selectedOtherTireId,
          techId: currentTech.uid,
          timestampIso: chosenInstallIso,
          notes: rotationNotes.trim() || undefined,
        });
        if (swapErr) throw new Error(swapErr.message);

        setIsTireModalOpen(false);
        fetchData();
        return;
      }

      const trimmedSerial = serialNumber.trim();
      const trimmedBrand = brand.trim();
      const trimmedSize = size.trim();

      const assertSerialNumberUniqueGlobally = async (serialToCheck: string, excludeTireId?: string) => {
        const normalizedKey = serialToCheck.trim().toLowerCase();
        if (!normalizedKey) {
          throw new Error('يرجى إدخال الرقم التسلسلي للإطار');
        }
        const { data: allTiresData, error: checkErr } = await db
          .from('tires')
          .select('id, serialNumber, status');
        if (checkErr) throw checkErr;

        const duplicate = (allTiresData || []).find((t: any) => {
          if (excludeTireId && t.id === excludeTireId) return false;
          const existingSerial = String(t.serialNumber ?? t.serial_number ?? '').trim().toLowerCase();
          return existingSerial === normalizedKey;
        });

        if (duplicate) {
          if (duplicate.status === 'scrap') {
            throw new Error(
              `الرقم التسلسلي "${serialToCheck}" مسجل مسبقاً في سجل الإتلاف ولا يمكن إضافته مرة ثانية`
            );
          }
          if (duplicate.status === 'mounted') {
            throw new Error(
              `الرقم التسلسلي "${serialToCheck}" مركب حالياً على مركبة في قاعدة البيانات ولا يمكن إضافته مرة ثانية`
            );
          }
          throw new Error(
            `الرقم التسلسلي "${serialToCheck}" مسجل مسبقاً في المخزن ولا يمكن إضافته مرة ثانية. لتركيبه يرجى اختياره مباشرة من قائمة المخزن.`
          );
        }
      };

      if (isRotation && activeTire) {
        const nowIso = chosenInstallIso;
        const scrapNote = scrapReason.trim() || 'إتلاف عند التدوير والاستبدال';

        // Determine replacement tire BEFORE modifying or unmounting the currently mounted tire
        const targetStockTire =
          (preselectedTire && trimmedSerial === (preselectedTire.serialNumber || '').trim() ? preselectedTire : null) ||
          stockTires.find(t => t.id === replacementTireId);

        if (!targetStockTire) {
          await assertSerialNumberUniqueGlobally(trimmedSerial);
        }

        // 1. Either return the currently mounted tire to stock OR mark it as scrap (damaged)
        const oldTireUpdatePayload =
          oldTireDisposition === 'scrap'
            ? {
                status: 'scrap',
                condition: 'damaged',
                currentVehicleId: null,
                currentPosition: null,
                scrapReason: scrapNote,
                scrappedAt: nowIso,
                scrapImageUrl: scrapImageUrl || null
              }
            : {
                status: 'stock',
                currentVehicleId: null,
                currentPosition: null
              };

        const { error: unmountError } = await db
          .from('tires')
          .update(oldTireUpdatePayload)
          .eq('id', activeTire.id);

        if (unmountError) throw unmountError;

        // 2. Mount the replacement tire (selected from stock OR newly created with unique serial)
        if (targetStockTire) {
          const { error: mountError } = await db
            .from('tires')
            .update({
              status: 'mounted',
              condition: tireCondition,
              currentVehicleId: vehicle.id,
              currentPosition: selectedPos
            })
            .eq('id', targetStockTire.id);

          if (mountError) throw mountError;
          tireId = targetStockTire.id;
        } else {
          const { data: newTireData, error } = await db
            .from('tires')
            .insert([{
              serialNumber: trimmedSerial,
              brand: trimmedBrand,
              size: trimmedSize,
              status: 'mounted',
              condition: tireCondition,
              currentVehicleId: vehicle.id,
              currentPosition: selectedPos,
              created_at: new Date().toISOString()
            }])
            .select();

          if (error) throw error;
          if (!newTireData || newTireData.length === 0) throw new Error('فشل في إنشاء سجل الإطار البديل');
          tireId = newTireData[0].id;
        }

        logAction = 'rotate';
        logNotes =
          oldTireDisposition === 'scrap'
            ? `تدوير واستبدال الإطار #${activeTire.serialNumber} بالإطار #${trimmedSerial} (إتلاف العجلة القديمة)`
            : `تدوير واستبدال الإطار #${activeTire.serialNumber} بالإطار #${trimmedSerial} (إعادة للمخزن)`;
      } else if (!activeTire) {
        const selectedStockTire =
          (preselectedTire && trimmedSerial === (preselectedTire.serialNumber || '').trim() ? preselectedTire : null) ||
          stockTires.find(t => t.id === replacementTireId);

        if (selectedStockTire) {
          console.log('Mounting selected stock tire...');
          const { error } = await db
            .from('tires')
            .update({
              status: 'mounted',
              condition: tireCondition,
              currentVehicleId: vehicle.id,
              currentPosition: selectedPos
            })
            .eq('id', selectedStockTire.id);
          
          if (error) throw error;
          tireId = selectedStockTire.id;
        } else {
          console.log('Creating new tire record...');
          await assertSerialNumberUniqueGlobally(trimmedSerial);

          const { data: newTireData, error } = await db
            .from('tires')
            .insert([{
              serialNumber: trimmedSerial,
              brand: trimmedBrand,
              size: trimmedSize,
              status: 'mounted',
              condition: tireCondition,
              currentVehicleId: vehicle.id,
              currentPosition: selectedPos,
              created_at: new Date().toISOString()
            }])
            .select();
          
          if (error) throw error;
          if (!newTireData || newTireData.length === 0) throw new Error('فشل في إنشاء سجل الإطار الجديد');
          tireId = newTireData[0].id;
        }

        logAction = 'install';
        logNotes = 'تركيب جديد';
      } else {
        console.log('Updating existing tire record:', activeTire.id);
        const metadataChanged =
          trimmedSerial !== (activeTire.serialNumber || '').trim() ||
          trimmedBrand !== (activeTire.brand || '').trim() ||
          trimmedSize !== (activeTire.size || '').trim() ||
          tireCondition !== (activeTire.condition || 'new');
        const installDateChanged =
          isAdmin && Boolean(installDate) && installDate !== initialEditInstallDate;

        if (metadataChanged) {
          if (trimmedSerial.toLowerCase() !== (activeTire.serialNumber || '').trim().toLowerCase()) {
            await assertSerialNumberUniqueGlobally(trimmedSerial, activeTire.id);
          }
          const { error } = await db
            .from('tires')
            .update({
              serialNumber: trimmedSerial,
              brand: trimmedBrand,
              size: trimmedSize,
              condition: tireCondition
            })
            .eq('id', activeTire.id);
          
          if (error) throw error;
        }

        if (installDateChanged) {
          const { error: dateError } = await updateTireInstallDate({
            tireId: activeTire.id,
            installDateIso: chosenInstallIso,
            logId: activeInstallLogId,
            reason: installDateReason.trim() || undefined,
          });
          if (dateError) throw new Error(dateError.message);
        }

        if (!metadataChanged) {
          setIsTireModalOpen(false);
          setInstallDateReason('');
          fetchData();
          return;
        }

        logAction = 'update';
        const condLabel = getTireConditionMeta(tireCondition).label;
        logNotes = tireCondition !== (activeTire.condition || 'new')
          ? `تحديث بيانات العجلة (الحالة: ${condLabel})`
          : 'تحديث بيانات العجلة';
      }

      console.log('Adding log entry...');
      const eventTimestampIso =
        logAction === 'install' || logAction === 'rotate'
          ? chosenInstallIso
          : new Date().toISOString();
      const logEntry: any = {
        vehicleId: vehicle.id,
        positionIndex: selectedPos,
        tireId,
        tireSerialNumber: trimmedSerial,
        action: logAction,
        techId: currentTech.uid,
        techName: currentTech.name,
        timestamp: eventTimestampIso,
        notes: logNotes
      };
      
      const drId = selectedDriverId || vehicle.driverId;
      if (drId) {
        logEntry.driverId = drId;
        logEntry.driverName = drivers.find(d => d.id === drId)?.name || 'غير معروف';
      }

      const { error: logError } = await db.from('logs').insert([logEntry]);
      
      if (logError) throw logError;

      if (isRotation && activeTire && oldTireDisposition === 'scrap') {
        const scrapLogEntry: any = {
          vehicleId: vehicle.id,
          positionIndex: selectedPos,
          tireId: activeTire.id,
          tireSerialNumber: activeTire.serialNumber,
          action: 'scrap',
          techId: currentTech.uid,
          techName: currentTech.name,
          timestamp: chosenInstallIso,
          notes: scrapReason.trim() || `إتلاف عند الاستبدال بالإطار #${serialNumber}`
        };
        if (drId) {
          scrapLogEntry.driverId = drId;
          scrapLogEntry.driverName = drivers.find(d => d.id === drId)?.name || 'غير معروف';
        }
        const { error: scrapLogError } = await db.from('logs').insert([scrapLogEntry]);
        if (scrapLogError) console.error('Error logging tire scrap:', scrapLogError);
      }

      console.log('Success! Closing modal.');
      setIsTireModalOpen(false);
      if (preselectedTire) {
        setPreselectedTire(null);
        setSearchParams({}); // Clear query params
      }
      // Explicitly refresh data
      fetchData();
    } catch (error: any) {
      console.error('Error updating tire:', error);
      setFormError(error.message || 'حدث خطأ أثناء حفظ البيانات');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveTire = async () => {
    if (!activeTire || !vehicle || selectedPos === null || !user || !selectedTechId || isSubmitting) return;
    
    const currentTech = techs.find(t => t.uid === selectedTechId) || {
      uid: user.id,
      name: profile?.name || user.email?.split('@')[0] || 'Unknown User',
      email: user.email || '',
      role: profile?.role || 'admin'
    };

    setIsSubmitting(true);
    setFormError('');

    try {
      const { error } = await db
        .from('tires')
        .update({
          status: 'stock',
          currentVehicleId: null,
          currentPosition: null
        })
        .eq('id', activeTire.id);

      if (error) throw error;

      const logEntry: any = {
        vehicleId: vehicle.id,
        positionIndex: selectedPos,
        tireId: activeTire.id,
        tireSerialNumber: activeTire.serialNumber,
        action: 'remove',
        techId: currentTech.uid,
        techName: currentTech.name,
        timestamp: new Date().toISOString(),
        notes: 'فك العجلة'
      };

      if (vehicle.driverId) {
        logEntry.driverId = vehicle.driverId;
        logEntry.driverName = drivers.find(d => d.id === vehicle.driverId)?.name || 'غير معروف';
      }

      const { error: logError } = await db.from('logs').insert([logEntry]);

      if (logError) throw logError;

      setIsTireModalOpen(false);
      // Explicitly refresh data
      fetchData();
    } catch (error: any) {
      console.error('Error removing tire:', error);
      setFormError(error.message || 'حدث خطأ أثناء فك العجلة');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateVehicleDriver = async (drId: string) => {
    if (!vehicle || !id) return;
    setIsUpdatingDriver(true);
    setDriverAssignError('');
    try {
      const { error } = await db
        .from('vehicles')
        .update({ 
          driverId: drId === '' ? null : drId 
        })
        .eq('id', id);
      
      if (error) throw error;
      setIsDriverModalOpen(false);
      // Refresh data to show changes
      fetchData();
    } catch (error: any) {
      console.error('Error updating vehicle driver:', error);
      setDriverAssignError(error?.message || 'حدث خطأ أثناء تعيين السائق');
    } finally {
      setIsUpdatingDriver(false);
    }
  };

  const handleDeleteClick = () => {
    if (Object.keys(tires).length > 0) {
      setDeleteError('لا يمكن حذف المركبة المنتظمة حالياً. يرجى فك كافة الإطارات وإعادتها للمخزن أولاً.');
    } else {
      setDeleteError(null);
    }
    setIsDeleteModalOpen(true);
  };

  const confirmDeleteVehicle = async () => {
    if (!id || Object.keys(tires).length > 0) return;
    setIsSubmitting(true);
    try {
      // Log the activity BEFORE deletion if there are FK constraints
      await db.from('logs').insert([{
        vehicleId: id,
        positionIndex: 0,
        tireId: '00000000-0000-0000-0000-000000000000',
        tireSerialNumber: 'N/A',
        action: 'delete',
        techId: user.id,
        techName: profile?.name || 'Admin',
        timestamp: new Date().toISOString(),
        notes: `حذف مركبة: ${vehicle.plateNumber}`
      }]);

      const { error } = await db
        .from('vehicles')
        .delete()
        .eq('id', id);
      if (error) throw error;
      navigate('/vehicles');
    } catch (error: any) {
      console.error('Error deleting vehicle:', error);
      setDeleteError('حدث خطأ أثناء الحذف: ' + error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveVehicleDetails = async (values: VehicleFormValues) => {
    if (!isAdmin || !vehicle || !id || isEditingVehicle) return;
    setEditVehicleError(null);
    setIsEditingVehicle(true);

    try {
      const { error } = await db
        .from('vehicles')
        .update({
          plateNumber: values.plateNumber,
          brand: values.brand,
          type: values.type,
          layoutType: values.layoutType,
          driverId: values.driverId ?? null,
        })
        .eq('id', id);

      if (error) throw error;

      if (user) {
        const changes: string[] = [];
        if (vehicle.plateNumber !== values.plateNumber) {
          changes.push(`اللوحة: ${vehicle.plateNumber} ← ${values.plateNumber}`);
        }
        if ((vehicle.brand || '') !== (values.brand || '')) {
          changes.push(`الماركة: ${values.brand || 'بدون'}`);
        }
        if (vehicle.layoutType !== values.layoutType) {
          changes.push(
            `المخطط: ${VEHICLE_LAYOUTS[values.layoutType]?.name || values.layoutType}`
          );
        }

        const { error: logError } = await db.from('logs').insert([
          {
            vehicleId: id,
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'update',
            techId: profile?.uid || user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            timestamp: new Date().toISOString(),
            notes:
              changes.length > 0
                ? `تعديل تفاصيل المركبة ${values.plateNumber} (${changes.join(' · ')})`
                : `تعديل تفاصيل المركبة: ${values.plateNumber}`,
          },
        ]);
        if (logError) console.error('Error logging vehicle update:', logError);
      }

      setIsEditVehicleModalOpen(false);
      await fetchData();
    } catch (error: any) {
      console.error('Error updating vehicle details:', error);
      setEditVehicleError(error?.message || 'حدث خطأ أثناء حفظ تعديلات المركبة');
    } finally {
      setIsEditingVehicle(false);
    }
  };

  if (!vehicle) return <div className="p-8 text-center">جاري التحميل...</div>;

  const mountedTirePositions = Object.keys(tires)
    .map((k) => Number(k))
    .filter((n) => Number.isFinite(n) && n >= 0);
  const mountedAxlePositions = mountedTirePositions.filter((n) => !isSparePosition(n));
  const mountedSparePositions = mountedTirePositions.filter((n) => isSparePosition(n));
  const minRequiredSlots =
    mountedAxlePositions.length > 0 ? Math.max(...mountedAxlePositions) + 1 : 0;

  const layout = VEHICLE_LAYOUTS[vehicle.layoutType];

  return (
    <div className="space-y-8 pb-20 print:pb-0 print:space-y-0">
      <div className={cn('space-y-8', isReportModalOpen && 'print:hidden')}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
            <ArrowLeft className="rotate-180 w-6 h-6 text-slate-600" />
          </button>
          <div>
            <div className="flex items-center gap-2 text-slate-500 text-sm mb-1">
              <span>المركبات</span>
              <ChevronRight className="w-4 h-4 rotate-180" />
              <span>{vehicle.plateNumber}</span>
              {vehicle.brand && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-indigo-700">{vehicle.brand}</span>
                </>
              )}
            </div>
            <h1 className="text-3xl font-black text-slate-900 leading-none">
              توزيع العجلات: {vehicle.plateNumber}
              {vehicle.brand ? ` — ${vehicle.brand}` : ''}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {preselectedTire && (
            <div className="bg-indigo-600 text-white px-4 py-2 rounded-xl flex items-center gap-3 animate-pulse shadow-lg shadow-indigo-200">
              <Disc className="w-5 h-5" />
              <div className="text-right">
                <p className="text-[10px] font-bold opacity-80 leading-none">جاري تركيب إطار</p>
                <p className="text-xs font-black">#{preselectedTire.serialNumber}</p>
              </div>
              <button 
                onClick={() => {
                  setPreselectedTire(null);
                  setSearchParams({});
                }}
                className="p-1 hover:bg-white/20 rounded-lg transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          
          <button 
            onClick={() => setIsReportModalOpen(true)}
            className="flex items-center justify-center gap-2 bg-white border border-slate-200 text-slate-700 px-6 py-3 rounded-2xl font-bold hover:bg-slate-50 transition-all shadow-sm"
          >
            <FileText className="w-5 h-5 text-indigo-500" />
            <span>عرض التقرير الكامل</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditVehicleError(null);
                setIsEditVehicleModalOpen(true);
              }}
              className="flex items-center justify-center gap-2 bg-indigo-50 text-indigo-700 border border-indigo-200 px-4 py-3 rounded-2xl font-bold hover:bg-indigo-100 transition-all shadow-sm whitespace-nowrap"
              title="تعديل تفاصيل المركبة"
            >
              <Pencil className="w-4 h-4" />
              <span>تعديل التفاصيل</span>
            </button>
          )}

          {(isAdmin || isMaintenanceManager) && (
            <button 
              onClick={handleDeleteClick}
              className="p-3 bg-red-50 text-red-500 rounded-2xl hover:bg-red-100 transition-all shadow-sm border border-red-100"
              title="حذف المركبة"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start" dir="rtl">
        {/* Main Content Area */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tab Switcher */}
          <div className="flex p-1.5 bg-slate-100 rounded-2xl w-fit">
            <button
              onClick={() => setActiveTab('layout')}
              className={cn(
                "px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2",
                activeTab === 'layout' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
              )}
            >
              <Disc className="w-4 h-4" />
              <span>مخطط العجلات</span>
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={cn(
                "px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2",
                activeTab === 'history' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
              )}
            >
              <History className="w-4 h-4" />
              <span>سجل الصيانة</span>
            </button>
            <button
              onClick={() => setActiveTab('tires')}
              className={cn(
                "px-6 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2",
                activeTab === 'tires' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
              )}
            >
              <ClipboardList className="w-4 h-4" />
              <span>جرد الإطارات</span>
            </button>
          </div>

          <AnimatePresence mode="wait">
            {activeTab === 'layout' && (
              <motion.div
                key="layout"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm"
              >
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <Disc className="w-5 h-5 text-indigo-500" />
                    <span>توزيع العجلات الحالي</span>
                  </h2>
                  <span className="text-sm px-4 py-1 bg-slate-100 text-slate-600 rounded-full font-medium">
                    {layout?.name || vehicle.layoutType}
                  </span>
                </div>
                
                {layout && (
                  <TruckVisual 
                    layout={layout} 
                    tires={tires} 
                    onSelectTire={handleSelectTire} 
                  />
                )}
              </motion.div>
            )}

            {activeTab === 'history' && (
              <motion.div
                key="history"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <History className="w-5 h-5 text-amber-500" />
                    <span>تاريخ صيانة المركبة</span>
                  </h2>
                  <span className="text-xs font-bold text-slate-400">{logs.length} إجراء مسجل</span>
                </div>

                <div className="divide-y divide-slate-50">
                  {logs.length > 0 ? (
                    logs.map((log) => (
                      <div key={log.id} className="p-6 hover:bg-slate-50/50 transition-colors">
                        <div className="flex items-start justify-between gap-4 mb-3">
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "w-10 h-10 rounded-xl flex items-center justify-center",
                              log.action === 'install' || log.action === 'add' ? "bg-green-100 text-green-700" : 
                              log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? "bg-red-100 text-red-700" :
                              log.action === 'rotate' ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"
                            )}>
                              {log.action === 'install' || log.action === 'add' ? <PlusCircle className="w-5 h-5" /> : 
                               log.action === 'remove' || log.action === 'delete' ? <X className="w-5 h-5" /> :
                               log.action === 'scrap' ? <Trash2 className="w-5 h-5" /> :
                               log.action === 'rotate' ? <RefreshCw className="w-5 h-5" /> : <Save className="w-5 h-5" />}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900">
                                {log.action === 'install' ? 'تركيب إطار جديد' : 
                                 log.action === 'remove' ? 'فك إطار' :
                                 log.action === 'scrap' ? 'إتلاف إطار' :
                                 log.action === 'rotate' ? 'تدوير / استبدال إطار' :
                                 log.action === 'add' ? 'إضافة' :
                                 log.action === 'delete' ? 'حذف' : 'تحديث بيانات إطار'}
                                {log.tireSerialNumber && log.tireSerialNumber !== 'N/A' && (
                                  <span className="mr-2 text-indigo-600 font-mono text-sm px-2 py-0.5 bg-indigo-50 rounded-md">#{log.tireSerialNumber}</span>
                                )}
                              </p>
                              <p className="text-xs text-slate-500 flex items-center gap-2 mt-1 flex-wrap">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3 text-slate-400" />
                                  {log.timestamp ? format(new Date(log.timestamp), 'yyyy/MM/dd - HH:mm') : 'جاري التحميل...'}
                                </span>
                                {isAdmin && (log.action === 'install' || log.action === 'rotate') && log.tireId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditInstallDateTarget({
                                        tireId: log.tireId,
                                        tireSerialNumber: log.tireSerialNumber || '-',
                                        logId: log.id,
                                        currentTimestamp: log.timestamp,
                                        positionLabel: formatTirePosition(log.positionIndex, { short: true }),
                                        actionLabel: log.action === 'rotate' ? 'تدوير / استبدال' : 'تركيب',
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-colors"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>تعديل تاريخ التركيب</span>
                                  </button>
                                )}
                                {isAdmin && latestVehicleRevertibleIds.has(log.id) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevertTarget({
                                        logId: log.id,
                                        action: log.action,
                                        tireSerialNumber: log.tireSerialNumber,
                                        timestamp: log.timestamp,
                                        notes: log.notes,
                                        vehiclePlate: vehicle.plateNumber,
                                      })
                                    }
                                    title="إلغاء هذه العملية وإزالة أثرها من السجل كأنها لم تحدث"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors"
                                  >
                                    <Undo2 className="w-3 h-3" />
                                    <span>إلغاء العملية</span>
                                  </button>
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <span className={cn(
                              "px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap",
                              isSparePosition(log.positionIndex)
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                            )}>
                              {formatTirePosition(log.positionIndex)}
                            </span>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 mb-1">الفني القائم</p>
                            <p className="text-xs font-bold text-slate-700">{log.techName}</p>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 mb-1">السائق المسلم</p>
                            <p className="text-xs font-bold text-slate-700">{log.driverName || 'غير متوفر'}</p>
                          </div>
                          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                            <p className="text-[10px] font-bold text-slate-400 mb-1">ملاحظات</p>
                            <p className="text-xs font-bold text-slate-700 italic">{log.notes || 'لا يوجد'}</p>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-12 text-center text-slate-400">
                      <History className="mx-auto w-12 h-12 mb-4 opacity-20" />
                      <p className="font-bold">لا يوجد سجل صيانة لهذه المركبة بعد</p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {activeTab === 'tires' && (
              <motion.div
                key="tires"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <ClipboardList className="w-5 h-5 text-indigo-500" />
                    <span>جرد الإطارات المركبة</span>
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">الموضع</th>
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">الرقم التسلسلي</th>
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">العلامة التجارية</th>
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">المقاس</th>
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">تاريخ التركيب</th>
                        <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {Object.keys(tires).length > 0 ? (
                        (Object.entries(tires) as [string, Tire][]).sort(([a], [b]) => parseInt(a) - parseInt(b)).map(([pos, tire]) => {
                          const conditionMeta = getTireConditionMeta(tire.condition);
                          const currentInstallLog = findCurrentInstallLog(tire);
                          const installTs = currentInstallLog?.timestamp || tire.createdAt || tire.created_at;
                          return (
                          <tr key={tire.id} className="hover:bg-slate-50/50 transition-colors">
                            <td className="p-4">
                              <div className="flex items-center gap-2">
                                {isSparePosition(parseInt(pos)) ? (
                                  <span className="px-2.5 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs whitespace-nowrap">
                                    احتياطي {getSpareSlotNumber(parseInt(pos))}
                                  </span>
                                ) : (
                                  <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">
                                    {parseInt(pos) + 1}
                                  </span>
                                )}
                                <button 
                                  onClick={() => navigate(`/tire/${tire.id}`)}
                                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-indigo-600 transition-colors"
                                  title="عرض سجل الإطار"
                                >
                                  <History className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                            <td className="p-4 font-mono text-sm font-bold text-slate-800">{tire.serialNumber}</td>
                            <td className="p-4 text-sm text-slate-600 font-medium">{tire.brand}</td>
                            <td className="p-4 text-sm text-slate-600 font-medium">{tire.size}</td>
                            <td className="p-4">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-700 tabular-nums whitespace-nowrap">
                                  {installTs && !Number.isNaN(new Date(installTs).getTime())
                                    ? format(new Date(installTs), 'yyyy/MM/dd HH:mm')
                                    : '-'}
                                </span>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditInstallDateTarget({
                                        tireId: tire.id,
                                        tireSerialNumber: tire.serialNumber,
                                        logId: currentInstallLog?.id || null,
                                        currentTimestamp: installTs || null,
                                        positionLabel: formatTirePosition(parseInt(pos), { short: true }),
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600 transition-colors"
                                    title="تعديل تاريخ التركيب"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {isAdmin && currentInstallLog && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevertTarget({
                                        logId: currentInstallLog.id,
                                        action: currentInstallLog.action,
                                        tireSerialNumber: tire.serialNumber,
                                        timestamp: currentInstallLog.timestamp,
                                        notes: currentInstallLog.notes,
                                        vehiclePlate: vehicle.plateNumber,
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
                                    title="إلغاء التركيب وإزالة أثره من السجل كأنه لم يحدث"
                                  >
                                    <Undo2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="p-4">
                              <span className={cn("px-2.5 py-1 rounded-full text-xs font-bold border", conditionMeta.badgeClass)}>
                                {conditionMeta.label}
                              </span>
                            </td>
                          </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-12 text-center text-slate-400">
                            لا توجد إطارات مركبة حالياً
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sidebar Info */}
        <div className="space-y-6">
          {/* Driver Info Card */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
              <User className="w-5 h-5 text-indigo-500" />
              <span>بيانات السائق</span>
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">السائق الحالي</label>
                <div className="flex items-center p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 text-xs font-bold ml-3">
                    <User className="w-4 h-4" />
                  </div>
                  <span className="text-slate-700 font-semibold">{drivers.find(d => d.id === vehicle.driverId)?.name || 'غير محدد'}</span>
                </div>
              </div>
              {isTech && (
                <button 
                  onClick={() => setIsDriverModalOpen(true)}
                  className="w-full text-xs text-indigo-600 font-bold hover:underline py-2 flex items-center justify-center gap-1"
                >
                  <PlusCircle className="w-3 h-3" />
                  <span>تغيير السائق المعين</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Stats */}
          <div className="bg-indigo-600 p-6 rounded-3xl text-white shadow-xl shadow-indigo-100 relative overflow-hidden">
            <History className="absolute -bottom-4 -left-4 w-24 h-24 text-white/10" />
            <h2 className="text-lg font-bold mb-4">إحصائيات العجلات</h2>
            <div className="grid grid-cols-3 gap-3 relative z-10">
              <div className="bg-white/10 p-3 rounded-2xl backdrop-blur-sm">
                <p className="text-[11px] text-white/75">المحاور</p>
                <p className="text-2xl font-black tabular-nums">{layout?.axles.reduce((acc, a) => acc + a.tireCount, 0)}</p>
              </div>
              <div className="bg-white/10 p-3 rounded-2xl backdrop-blur-sm">
                <p className="text-[11px] text-white/75">المركبة</p>
                <p className="text-2xl font-black tabular-nums">{mountedAxlePositions.length}</p>
              </div>
              <div className="bg-amber-400/20 border border-amber-300/30 p-3 rounded-2xl backdrop-blur-sm">
                <p className="text-[11px] text-amber-100">احتياطية</p>
                <p className="text-2xl font-black tabular-nums text-amber-200">{mountedSparePositions.length}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Delete Vehicle Confirmation/Warning Modal */}
      <AnimatePresence>
        {isDeleteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDeleteModalOpen(false)}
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
                <div className={cn(
                  "w-16 h-16 rounded-2xl flex items-center justify-center mb-2",
                  deleteError ? "bg-amber-50 text-amber-500" : "bg-red-50 text-red-500"
                )}>
                  {deleteError ? <AlertTriangle className="w-8 h-8" /> : <Trash2 className="w-8 h-8" />}
                </div>
                
                <h2 className="text-xl font-bold text-slate-800">
                  {deleteError ? 'تنبيه: لا يمكن الحذف' : 'تأكيد حذف المركبة'}
                </h2>
                
                <p className="text-slate-500">
                  {deleteError || `هل أنت متأكد من رغبتك في حذف المركبة ${vehicle.plateNumber}؟ هذا الإجراء لا يمكن التراجع عنه.`}
                </p>
                
                <div className="flex gap-3 w-full pt-4">
                  {deleteError ? (
                    <button 
                      onClick={() => setIsDeleteModalOpen(false)}
                      className="w-full px-6 py-3 rounded-xl font-bold bg-slate-800 text-white hover:bg-slate-900 transition-all shadow-lg"
                    >
                      حسناً، فهمت
                    </button>
                  ) : (
                    <>
                      <button 
                        onClick={() => setIsDeleteModalOpen(false)}
                        className="flex-1 px-6 py-3 rounded-xl font-bold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                      >
                        إلغاء
                      </button>
                      <button 
                        onClick={confirmDeleteVehicle}
                        disabled={isSubmitting}
                        className="flex-1 px-6 py-3 rounded-xl font-bold bg-red-500 hover:bg-red-600 text-white transition-all shadow-lg shadow-red-500/20 flex items-center justify-center gap-2"
                      >
                        {isSubmitting ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'تأكيد الحذف'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Tire Record Modal */}
      <AnimatePresence>
        {isTireModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTireModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
              dir="rtl"
            >
              <div className="p-6 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    {activeTire && !preselectedTire && tireModalMode === 'scrap'
                      ? `إتلاف العجلة - ${formatTirePosition(selectedPos, { short: true })}`
                      : activeTire && (preselectedTire || tireModalMode === 'replace')
                      ? `تدوير واستبدال العجلة - ${formatTirePosition(selectedPos, { short: true })}`
                      : `إدارة العجلة - ${formatTirePosition(selectedPos, { short: true })}`}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {activeTire && !preselectedTire && tireModalMode === 'scrap'
                      ? `إتلاف العجلة المركبة وترك ${formatTirePosition(selectedPos)} فارغاً دون تركيب عجلة بديلة`
                      : activeTire && (preselectedTire || tireModalMode === 'replace')
                      ? replaceSubMode === 'same_vehicle'
                        ? 'تغيير موضع العجلة أو تبادلها مع موضع آخر في نفس المركبة'
                        : replaceSubMode === 'other_vehicle'
                        ? 'تبديل العجلة الحالية مع عجلة مركبة على مركبة أخرى'
                        : 'استبدال العجلة المركبة بعجلة من المخزن'
                      : 'تحديث بيانات العجلة أو تركيب عجلة جديدة'}
                  </p>
                </div>
                <button onClick={() => setIsTireModalOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form onSubmit={handleUpdateTire} className="p-8 space-y-6 overflow-y-auto">
                {formError && (
                  <div className="p-4 bg-red-50 text-red-600 rounded-2xl text-xs font-bold border border-red-100 mb-4">
                    {formError}
                  </div>
                )}

                {activeTire && !preselectedTire && (
                  <div className="flex p-1 bg-slate-100 rounded-2xl gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTireModalMode('edit');
                        setReplaceSubMode('from_stock');
                        setReplacementTireId('');
                        setSerialNumber(activeTire.serialNumber);
                        setBrand(activeTire.brand);
                        setSize(activeTire.size);
                        setTireCondition((activeTire.condition || 'new') as TireCondition);
                        if (initialEditInstallDate) {
                          setInstallDate(initialEditInstallDate);
                        }
                        setInstallDateReason('');
                        setFormError('');
                      }}
                      className={cn(
                        "flex-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all",
                        tireModalMode === 'edit' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      تعديل البيانات
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTireModalMode('replace');
                        setReplaceSubMode('from_stock');
                        setTargetSameVehiclePos(null);
                        setSelectedOtherVehicleId('');
                        setSelectedOtherTireId('');
                        setRotationNotes('');
                        setReplacementTireId('');
                        setSerialNumber('');
                        setBrand('');
                        setSize('');
                        setTireCondition('new');
                        setInstallDate(toDateTimeLocalValue(new Date()));
                        setInstallDateReason('');
                        setFormError('');
                      }}
                      className={cn(
                        "flex-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5",
                        tireModalMode === 'replace' ? "bg-amber-500 text-white shadow-sm" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>تدوير واستبدال</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setTireModalMode('scrap');
                          setScrapReason('');
                          setScrapImageUrl(null);
                          setInstallDate(toDateTimeLocalValue(new Date()));
                          setFormError('');
                        }}
                        className={cn(
                          "flex-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5",
                          tireModalMode === 'scrap' ? "bg-rose-600 text-white shadow-sm" : "text-rose-600 hover:bg-rose-50"
                        )}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>إتلاف العجلة</span>
                      </button>
                    )}
                  </div>
                )}

                {activeTire && !preselectedTire && tireModalMode === 'replace' && (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceSubMode('from_stock');
                        setFormError('');
                      }}
                      className={cn(
                        "py-2.5 px-2 rounded-xl text-xs font-bold border-2 transition-all flex flex-col items-center justify-center gap-1 text-center",
                        replaceSubMode === 'from_stock'
                          ? "bg-indigo-50 border-indigo-500 text-indigo-700 shadow-sm"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white"
                      )}
                    >
                      <Package className="w-4 h-4" />
                      <span>من المخزن</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceSubMode('same_vehicle');
                        setTargetSameVehiclePos(null);
                        setFormError('');
                      }}
                      className={cn(
                        "py-2.5 px-2 rounded-xl text-xs font-bold border-2 transition-all flex flex-col items-center justify-center gap-1 text-center",
                        replaceSubMode === 'same_vehicle'
                          ? "bg-amber-50 border-amber-500 text-amber-800 shadow-sm"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white"
                      )}
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>تغيير الموضع</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceSubMode('other_vehicle');
                        setSelectedOtherVehicleId('');
                        setSelectedOtherTireId('');
                        setOtherVehicleSearch('');
                        setFormError('');
                      }}
                      className={cn(
                        "py-2.5 px-2 rounded-xl text-xs font-bold border-2 transition-all flex flex-col items-center justify-center gap-1 text-center",
                        replaceSubMode === 'other_vehicle'
                          ? "bg-emerald-50 border-emerald-500 text-emerald-800 shadow-sm"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white"
                      )}
                    >
                      <Truck className="w-4 h-4" />
                      <span>مركبة أخرى</span>
                    </button>
                  </div>
                )}

                {activeTire && (preselectedTire || (tireModalMode === 'replace' && replaceSubMode === 'from_stock')) && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-3">
                    <div className="text-xs text-amber-900 font-medium leading-relaxed">
                      مصير العجلة المركبة حالياً (<span className="font-mono font-bold">#{activeTire.serialNumber}</span>) بعد فكها:
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setOldTireDisposition('stock')}
                        className={cn(
                          "py-2.5 px-3 rounded-xl text-xs font-bold border-2 transition-all flex items-center justify-center gap-1.5",
                          oldTireDisposition === 'stock'
                            ? "bg-emerald-600 border-emerald-600 text-white shadow-sm"
                            : "bg-white border-amber-200 text-slate-700 hover:border-emerald-300"
                        )}
                      >
                        <Disc className="w-4 h-4" />
                        <span>إعادتها إلى المخزن</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOldTireDisposition('scrap')}
                        className={cn(
                          "py-2.5 px-3 rounded-xl text-xs font-bold border-2 transition-all flex items-center justify-center gap-1.5",
                          oldTireDisposition === 'scrap'
                            ? "bg-rose-600 border-rose-600 text-white shadow-sm"
                            : "bg-white border-amber-200 text-slate-700 hover:border-rose-300"
                        )}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>إتلاف العجلة</span>
                      </button>
                    </div>
                    {oldTireDisposition === 'scrap' && (
                      <div className="space-y-3">
                        <input
                          type="text"
                          value={scrapReason}
                          onChange={(e) => setScrapReason(e.target.value)}
                          placeholder="سبب الإتلاف (اختياري، مثال: تآكل كامل / انفجار)"
                          className="w-full px-3 py-2.5 bg-white border border-rose-200 rounded-xl focus:ring-2 focus:ring-rose-500 focus:outline-none text-xs"
                        />
                        <ImageUploadField
                          category="scrap"
                          value={scrapImageUrl}
                          onChange={setScrapImageUrl}
                          label="صور العجلة التالفة (اختياري)"
                          emptyActionText="رفع أو التقاط صور للعجلة التالفة"
                          accent="rose"
                          compact
                          multiple
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-2">الموظف القائم بالعمل</label>
                    <select 
                      required
                      value={selectedTechId}
                      onChange={(e) => setSelectedTechId(e.target.value)}
                      className="w-full px-4 py-3 bg-indigo-50 border border-indigo-100 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-bold text-indigo-900"
                    >
                      <option value="">اختر الفني المباشر</option>
                      {techs.map(t => (
                        <option key={t.uid} value={t.uid}>{t.name} ({t.role === 'admin' ? 'مدير' : t.role === 'maintenance_manager' ? 'مسؤول' : 'فني'})</option>
                      ))}
                    </select>
                  </div>

                  {(!activeTire || preselectedTire || tireModalMode === 'replace' || tireModalMode === 'scrap') ? (
                    <div className="col-span-2">
                      <label className="block text-sm font-bold text-slate-700 mb-2">
                        {activeTire && !preselectedTire && tireModalMode === 'scrap'
                          ? 'تاريخ الإتلاف'
                          : activeTire && !preselectedTire && tireModalMode === 'replace' && replaceSubMode !== 'from_stock'
                          ? 'تاريخ التدوير / التبديل'
                          : 'تاريخ التركيب'}
                      </label>
                      <div className="relative">
                        <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        <input
                          type="datetime-local"
                          required
                          value={installDate}
                          onChange={(e) => setInstallDate(e.target.value)}
                          className="w-full pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium tabular-nums"
                        />
                      </div>
                    </div>
                  ) : isAdmin ? (
                    <div className="col-span-2 space-y-2.5 p-3.5 bg-indigo-50/50 border border-indigo-100 rounded-2xl">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-indigo-600" />
                          <span>تاريخ التركيب</span>
                        </label>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[11px] font-bold">
                          <ShieldCheck className="w-3 h-3" />
                          <span>صلاحية المسؤول</span>
                        </span>
                      </div>
                      <div className="relative">
                        <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        <input
                          type="datetime-local"
                          required
                          value={installDate}
                          onChange={(e) => setInstallDate(e.target.value)}
                          className="w-full pr-10 pl-4 py-2.5 bg-white border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium tabular-nums"
                        />
                      </div>
                      {installDate !== initialEditInstallDate ? (
                        <input
                          type="text"
                          maxLength={500}
                          value={installDateReason}
                          onChange={(e) => setInstallDateReason(e.target.value)}
                          placeholder="سبب تعديل تاريخ التركيب (اختياري — يُحفظ في السجل)"
                          className="w-full px-3.5 py-2.5 bg-white border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none text-xs"
                        />
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          أي تعديل في تاريخ التركيب يُسجّل تلقائياً في سجل الصيانة مع اسم المسؤول.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="col-span-2 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                        <div>
                          <p className="font-bold text-slate-700">تاريخ التركيب</p>
                          <p className="text-[11px] text-slate-400">التعديل متاح للمسؤول فقط</p>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                        {installDate && !Number.isNaN(new Date(installDate).getTime())
                          ? format(new Date(installDate), 'yyyy/MM/dd HH:mm')
                          : '-'}
                      </span>
                    </div>
                  )}

                  {activeTire && !preselectedTire && tireModalMode === 'scrap' ? (
                    <div className="col-span-2 space-y-4">
                      <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-black text-rose-800">
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>تأكيد إتلاف العجلة وترك الموضع فارغاً</span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[11px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>صلاحية المسؤول</span>
                          </span>
                        </div>
                        <div className="p-3 bg-white/90 border border-rose-100 rounded-xl flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono font-black text-sm text-slate-900 truncate">
                              #{activeTire.serialNumber}
                            </p>
                            <p className="text-xs text-slate-600 font-medium truncate">
                              {activeTire.brand} · {activeTire.size}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 text-xs font-bold shrink-0">
                            {formatTirePosition(selectedPos, { short: true })}
                          </span>
                        </div>
                        <p className="text-xs text-rose-800/90 leading-relaxed">
                          سيتم نقل هذا الإطار إلى <span className="font-bold">سجل الإتلاف</span> كإطار تالف، وسيبقى <span className="font-bold">{formatTirePosition(selectedPos)}</span> فارغاً في المركبة دون الحاجة لتركيب إطار بديل الآن.
                        </p>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">
                          سبب الإتلاف (اختياري)
                        </label>
                        <input
                          type="text"
                          maxLength={500}
                          value={scrapReason}
                          onChange={(e) => setScrapReason(e.target.value)}
                          placeholder="مثال: انفجار الإطار / تآكل كامل / تمزق جانبي"
                          className="w-full px-4 py-3 bg-slate-50 border border-rose-200 rounded-xl focus:ring-2 focus:ring-rose-500 focus:outline-none text-sm"
                        />
                      </div>

                      <ImageUploadField
                        category="scrap"
                        value={scrapImageUrl}
                        onChange={setScrapImageUrl}
                        label="صور العجلة التالفة (اختياري)"
                        emptyActionText="رفع أو التقاط صور للعجلة التالفة"
                        accent="rose"
                        compact
                        multiple
                      />
                    </div>
                  ) : activeTire && !preselectedTire && tireModalMode === 'replace' && replaceSubMode === 'same_vehicle' ? (() => {
                    const totalSlots = layout?.axles.reduce((acc, a) => acc + a.tireCount, 0) || 0;
                    const highestOccupiedSpare = mountedSparePositions.length > 0
                      ? Math.max(...mountedSparePositions.map((p) => getSpareSlotNumber(p)))
                      : 0;
                    const spareCount = Math.min(MAX_SPARE_COUNT, Math.max(DEFAULT_SPARE_COUNT, highestOccupiedSpare));
                    const sparePositions = Array.from({ length: spareCount }, (_, i) => SPARE_POSITION_BASE + i);
                    const availablePositions = [
                      ...Array.from({ length: totalSlots }, (_, idx) => idx),
                      ...sparePositions,
                    ].filter((pos) => pos !== selectedPos);
                    const occupantAtTarget =
                      targetSameVehiclePos !== null ? tires[targetSameVehiclePos] || null : null;

                    return (
                      <div className="col-span-2 space-y-4">
                        <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                          <p className="font-bold">
                            العجلة الحالية: <span className="font-mono">#{activeTire.serialNumber}</span> ({formatTirePosition(selectedPos, { short: true })})
                          </p>
                          <p className="text-amber-800/90">
                            اختر الموضع الجديد أدناه (بما في ذلك خانات العجلات الاحتياطية)؛ إذا كان به عجلة فسيتم تبادل الموضعين تلقائياً.
                          </p>
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">
                            اختر الموضع الجديد
                          </label>
                          <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1">
                            {availablePositions.map((pos) => {
                              const occupant = tires[pos];
                              const isSelected = targetSameVehiclePos === pos;
                              const isSpare = isSparePosition(pos);
                              return (
                                <button
                                  key={pos}
                                  type="button"
                                  onClick={() => {
                                    setTargetSameVehiclePos(pos);
                                    setFormError('');
                                  }}
                                  className={cn(
                                    "p-3 rounded-xl border-2 text-right transition-all space-y-1",
                                    isSelected
                                      ? "bg-amber-50 border-amber-500 ring-2 ring-amber-500/20 shadow-sm"
                                      : occupant
                                      ? "bg-white border-slate-200 hover:border-amber-300"
                                      : isSpare
                                      ? "bg-amber-50/30 border-dashed border-amber-300 hover:border-amber-500 hover:bg-amber-50"
                                      : "bg-slate-50 border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={cn("text-xs font-black", isSpare ? "text-amber-800" : "text-slate-900")}>
                                      {formatTirePosition(pos, { short: true })}
                                    </span>
                                    <span
                                      className={cn(
                                        "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                        occupant
                                          ? "bg-amber-100 text-amber-800"
                                          : "bg-emerald-100 text-emerald-700"
                                      )}
                                    >
                                      {occupant ? 'تبادل' : 'فارغ'}
                                    </span>
                                  </div>
                                  {occupant ? (
                                    <div className="text-[11px] text-slate-600 truncate">
                                      <span className="font-mono font-bold text-indigo-700">#{occupant.serialNumber}</span>
                                      <span className="mx-1 text-slate-300">·</span>
                                      <span>{occupant.brand}</span>
                                    </div>
                                  ) : (
                                    <p className="text-[11px] text-slate-400">
                                      {isSpare ? 'نقل كعجلة احتياطية' : 'نقل إلى موضع فارغ'}
                                    </p>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {targetSameVehiclePos !== null && (
                          <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs space-y-1.5">
                            <p className="font-bold text-indigo-900 flex items-center gap-1.5">
                              <ArrowLeftRight className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>{occupantAtTarget ? 'ملخص تبادل الموضعين:' : 'ملخص تغيير الموضع:'}</span>
                            </p>
                            <p className="text-slate-700">
                              • <span className="font-mono font-bold text-indigo-700">#{activeTire.serialNumber}</span>: {formatTirePosition(selectedPos, { short: true })} ← {formatTirePosition(targetSameVehiclePos, { short: true })}
                            </p>
                            {occupantAtTarget && (
                              <p className="text-slate-700">
                                • <span className="font-mono font-bold text-amber-700">#{occupantAtTarget.serialNumber}</span>: {formatTirePosition(targetSameVehiclePos, { short: true })} ← {formatTirePosition(selectedPos, { short: true })}
                              </p>
                            )}
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-slate-600 mb-1.5">
                            ملاحظات التدوير (اختياري)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={rotationNotes}
                            onChange={(e) => setRotationNotes(e.target.value)}
                            placeholder="مثال: تدوير دوري لموازنة التآكل"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none text-xs"
                          />
                        </div>
                      </div>
                    );
                  })() : activeTire && !preselectedTire && tireModalMode === 'replace' && replaceSubMode === 'other_vehicle' ? (() => {
                    const tiresByOtherVehicle = otherVehicleTires.reduce<Record<string, Tire[]>>((acc, t) => {
                      const vid = t.currentVehicleId;
                      if (!vid) return acc;
                      if (!acc[vid]) acc[vid] = [];
                      acc[vid].push(t);
                      return acc;
                    }, {});

                    const q = otherVehicleSearch.trim().toLowerCase();
                    const filteredVehicles = otherVehicles.filter((v) => {
                      if (!q) return true;
                      const mountedList = tiresByOtherVehicle[v.id] || [];
                      return (
                        (v.plateNumber || '').toLowerCase().includes(q) ||
                        (v.brand || '').toLowerCase().includes(q) ||
                        mountedList.some(
                          (t) =>
                            (t.serialNumber || '').toLowerCase().includes(q) ||
                            (t.brand || '').toLowerCase().includes(q)
                        )
                      );
                    });

                    const chosenOtherVehicle =
                      otherVehicles.find((v) => v.id === selectedOtherVehicleId) || null;
                    const chosenOtherVehicleTires = chosenOtherVehicle
                      ? [...(tiresByOtherVehicle[chosenOtherVehicle.id] || [])].sort(
                          (a, b) => (a.currentPosition ?? 0) - (b.currentPosition ?? 0)
                        )
                      : [];
                    const chosenOtherTire =
                      chosenOtherVehicleTires.find((t) => t.id === selectedOtherTireId) || null;

                    return (
                      <div className="col-span-2 space-y-4">
                        <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl text-xs text-emerald-900">
                          <p className="font-bold">
                            تبادل العجلة الحالية <span className="font-mono">#{activeTire.serialNumber}</span> ({vehicle.plateNumber} · {formatTirePosition(selectedPos, { short: true })}) مع عجلة مركبة على مركبة أخرى:
                          </p>
                        </div>

                        <div className="space-y-2">
                          <label className="block text-sm font-bold text-slate-700">
                            1. اختر المركبة الأخرى
                          </label>
                          <div className="relative">
                            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                            <input
                              type="text"
                              value={otherVehicleSearch}
                              onChange={(e) => setOtherVehicleSearch(e.target.value)}
                              placeholder="ابحث برقم اللوحة أو الماركة أو رقم العجلة..."
                              className="w-full pr-10 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xs"
                            />
                          </div>

                          {loadingOtherVehicles ? (
                            <div className="p-6 text-center text-xs text-slate-400">
                              جاري تحميل المركبات...
                            </div>
                          ) : filteredVehicles.length === 0 ? (
                            <div className="p-5 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                              لا توجد مركبات أخرى مطابقة للبحث
                            </div>
                          ) : (
                            <div className="max-h-40 overflow-y-auto space-y-1.5 p-1 border border-slate-200 rounded-2xl bg-slate-50/60">
                              {filteredVehicles.map((v) => {
                                const count = (tiresByOtherVehicle[v.id] || []).length;
                                const isSel = selectedOtherVehicleId === v.id;
                                const typeMeta = getVehicleTypeMeta(v.type);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedOtherVehicleId(v.id);
                                      setSelectedOtherTireId('');
                                      setFormError('');
                                    }}
                                    className={cn(
                                      "w-full p-2.5 rounded-xl border text-right flex items-center justify-between gap-2 transition-all",
                                      isSel
                                        ? "bg-emerald-50 border-emerald-500 shadow-sm"
                                        : "bg-white border-slate-200 hover:border-emerald-300"
                                    )}
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs font-black text-slate-900 truncate">
                                        {v.plateNumber}
                                        {v.brand ? ` — ${v.brand}` : ''}
                                      </p>
                                      <p className="text-[11px] text-slate-500">{typeMeta.shortLabel}</p>
                                    </div>
                                    <span
                                      className={cn(
                                        "px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                                        count > 0
                                          ? "bg-emerald-100 text-emerald-700"
                                          : "bg-slate-100 text-slate-400"
                                      )}
                                    >
                                      {count} عجلة مركبة
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {chosenOtherVehicle && (
                          <div className="space-y-2">
                            <label className="block text-sm font-bold text-slate-700">
                              2. اختر العجلة من المركبة {chosenOtherVehicle.plateNumber}
                            </label>
                            {chosenOtherVehicleTires.length === 0 ? (
                              <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                                لا توجد عجلات مركبة حالياً على هذه المركبة
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                                {chosenOtherVehicleTires.map((ot) => {
                                  const isSel = selectedOtherTireId === ot.id;
                                  const condMeta = getTireConditionMeta(ot.condition);
                                  return (
                                    <button
                                      key={ot.id}
                                      type="button"
                                      onClick={() => {
                                        setSelectedOtherTireId(ot.id);
                                        setFormError('');
                                      }}
                                      className={cn(
                                        "p-3 rounded-xl border-2 text-right transition-all space-y-1",
                                        isSel
                                          ? "bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm"
                                          : "bg-white border-slate-200 hover:border-emerald-300"
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className={cn(
                                          "text-[11px] font-black px-2 py-0.5 rounded-md",
                                          isSparePosition(ot.currentPosition)
                                            ? "text-amber-800 bg-amber-100"
                                            : "text-indigo-700 bg-indigo-50"
                                        )}>
                                          {formatTirePosition(ot.currentPosition, { short: true })}
                                        </span>
                                        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold border", condMeta.badgeClass)}>
                                          {condMeta.label}
                                        </span>
                                      </div>
                                      <p className="font-mono text-xs font-black text-slate-900 truncate">
                                        #{ot.serialNumber}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        {ot.brand} · {ot.size}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {chosenOtherVehicle && chosenOtherTire && (
                          <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs space-y-1.5">
                            <p className="font-bold text-indigo-900 flex items-center gap-1.5">
                              <ArrowLeftRight className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>ملخص التبادل بين المركبتين:</span>
                            </p>
                            <p className="text-slate-700">
                              • <span className="font-mono font-bold text-indigo-700">#{activeTire.serialNumber}</span>: تنتقل إلى <span className="font-bold">{chosenOtherVehicle.plateNumber}</span> ({formatTirePosition(chosenOtherTire.currentPosition, { short: true })})
                            </p>
                            <p className="text-slate-700">
                              • <span className="font-mono font-bold text-emerald-700">#{chosenOtherTire.serialNumber}</span>: تنتقل إلى <span className="font-bold">{vehicle.plateNumber}</span> ({formatTirePosition(selectedPos, { short: true })})
                            </p>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-bold text-slate-600 mb-1.5">
                            ملاحظات التبديل (اختياري)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={rotationNotes}
                            onChange={(e) => setRotationNotes(e.target.value)}
                            placeholder="مثال: تبديل طارئ بين شاحنتين"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xs"
                          />
                        </div>
                      </div>
                    );
                  })() : (
                    <>
                      {!preselectedTire && (!activeTire || tireModalMode === 'replace') && (() => {
                        const selectedStockTire = stockTires.find((st) => st.id === replacementTireId) || null;
                        const selectedConditionMeta = selectedStockTire
                          ? getTireConditionMeta(selectedStockTire.condition)
                          : null;

                        return (
                          <div className="col-span-2">
                            <label className="block text-sm font-bold text-slate-700 mb-2">
                              {activeTire ? 'الإطار البديل من المخزن' : 'اختيار إطار من المخزن (اختياري)'}
                            </label>

                            {selectedStockTire ? (
                              <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-2xl flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                                    <Disc className="w-5 h-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <p className="font-mono font-black text-sm text-slate-900 truncate">
                                        #{selectedStockTire.serialNumber}
                                      </p>
                                      {selectedConditionMeta && (
                                        <span
                                          className={cn(
                                            'px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0',
                                            selectedConditionMeta.badgeClass
                                          )}
                                        >
                                          {selectedConditionMeta.label}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-600 font-medium truncate">
                                      {selectedStockTire.brand} · {selectedStockTire.size}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setIsStockPickerOpen(true)}
                                    className="px-3 py-2 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors whitespace-nowrap"
                                  >
                                    تغيير
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectStockTire('')}
                                    className="p-2 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 rounded-xl transition-colors"
                                    title="إلغاء اختيار إطار المخزن"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setIsStockPickerOpen(true)}
                                className="w-full px-4 py-3.5 bg-slate-50 hover:bg-indigo-50/70 border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-2xl transition-all flex items-center justify-between gap-3 group"
                              >
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 group-hover:border-indigo-200 group-hover:text-indigo-600 text-slate-500 flex items-center justify-center transition-colors">
                                    <Package className="w-4 h-4" />
                                  </div>
                                  <div className="text-right">
                                    <p className="text-sm font-bold text-slate-800 group-hover:text-indigo-700 transition-colors">
                                      اختيار إطار من المخزن
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      افتح قائمة المخزن للبحث واختيار الإطار المناسب
                                    </p>
                                  </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold tabular-nums shrink-0">
                                  المتوفر: {stockTires.length}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })()}

                      <div className="col-span-2">
                        <label className="block text-sm font-bold text-slate-700 mb-2">رقم التسلسل (Serial Number)</label>
                        <div className="flex gap-2">
                          <input 
                            required
                            value={serialNumber}
                            onChange={(e) => setSerialNumber(e.target.value)}
                            className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all font-mono"
                            placeholder="مثال: DOT 12345678"
                          />
                          <button
                            type="button"
                            onClick={() => setIsBarcodeScannerOpen(true)}
                            className="px-3.5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                            title="مسح الرقم التسلسلي بالباركود"
                          >
                            <ScanBarcode className="w-4 h-4" />
                            <span>مسح</span>
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">الماركة (Brand)</label>
                        <input 
                          required
                          value={brand}
                          onChange={(e) => setBrand(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                          placeholder="Michelin, Bridgestone..."
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-slate-700 mb-2">المقاس (Size)</label>
                        <input 
                          required
                          value={size}
                          onChange={(e) => setSize(e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                          placeholder="315/80 R22.5"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-sm font-bold text-slate-700 mb-2">حالة العجلة</label>
                        <div className="grid grid-cols-4 gap-2">
                          {TIRE_CONDITION_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setTireCondition(opt.value)}
                              className={cn(
                                "py-2.5 px-2 rounded-xl text-xs font-bold border-2 transition-all",
                                tireCondition === opt.value
                                  ? `${opt.badgeClass} shadow-sm`
                                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="submit"
                    disabled={
                      !isTech ||
                      isSubmitting ||
                      (tireModalMode === 'scrap' && !isAdmin) ||
                      (Boolean(activeTire && !preselectedTire && tireModalMode === 'replace' && replaceSubMode === 'same_vehicle') &&
                        targetSameVehiclePos === null) ||
                      (Boolean(activeTire && !preselectedTire && tireModalMode === 'replace' && replaceSubMode === 'other_vehicle') &&
                        (!selectedOtherVehicleId || !selectedOtherTireId))
                    }
                    className={cn(
                      "flex-1 text-white font-bold py-4 rounded-2xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50",
                      activeTire && !preselectedTire && tireModalMode === 'scrap'
                        ? "bg-rose-600 hover:bg-rose-700 shadow-rose-100"
                        : activeTire && (preselectedTire || tireModalMode === 'replace')
                        ? replaceSubMode === 'other_vehicle' && !preselectedTire
                          ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-100"
                          : "bg-amber-600 hover:bg-amber-700 shadow-amber-100"
                        : "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100"
                    )}
                  >
                    {isSubmitting ? (
                      <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : activeTire && !preselectedTire && tireModalMode === 'scrap' ? (
                      <>
                        <Trash2 className="w-5 h-5" />
                        <span>تأكيد إتلاف العجلة وترك الموضع فارغاً</span>
                      </>
                    ) : activeTire && (preselectedTire || tireModalMode === 'replace') ? (
                      !preselectedTire && replaceSubMode === 'same_vehicle' ? (
                        <>
                          <ArrowLeftRight className="w-5 h-5" />
                          <span>
                            {targetSameVehiclePos !== null && tires[targetSameVehiclePos]
                              ? 'تبادل موضعي العجلتين'
                              : targetSameVehiclePos !== null
                              ? `نقل العجلة إلى ${formatTirePosition(targetSameVehiclePos, { short: true })}`
                              : 'تغيير موضع العجلة'}
                          </span>
                        </>
                      ) : !preselectedTire && replaceSubMode === 'other_vehicle' ? (
                        <>
                          <ArrowLeftRight className="w-5 h-5" />
                          <span>تبادل العجلتين بين المركبتين</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-5 h-5" />
                          <span>تدوير واستبدال العجلة</span>
                        </>
                      )
                    ) : (
                      <>
                        <Save className="w-5 h-5" />
                        <span>حفظ البيانات</span>
                      </>
                    )}
                  </button>
                  
                  {activeTire && tireModalMode !== 'scrap' && (
                    <button 
                      type="button"
                      onClick={handleRemoveTire}
                      disabled={isSubmitting}
                      className="flex-1 bg-red-50 text-red-600 font-bold py-4 rounded-2xl hover:bg-red-100 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <X className="w-5 h-5" />
                      <span>فك العجلة</span>
                    </button>
                  )}
                </div>

                {isAdmin && activeTire && activeInstallLogId && tireModalMode === 'edit' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      const matchedLog = logs.find((l) => l.id === activeInstallLogId);
                      setIsTireModalOpen(false);
                      setRevertTarget({
                        logId: activeInstallLogId,
                        action: matchedLog?.action || 'install',
                        tireSerialNumber: activeTire.serialNumber,
                        timestamp: matchedLog?.timestamp || activeTire.createdAt,
                        notes: matchedLog?.notes || null,
                        vehiclePlate: vehicle.plateNumber,
                      });
                    }}
                    className="w-full py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors flex items-center justify-center gap-2"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span>إلغاء التركيب وحذف أثره من السجل (كأنه لم يحدث)</span>
                  </button>
                )}
                
                {!isTech && (
                  <p className="text-center text-xs text-red-500 font-bold mt-4">عذراً، يجب أن تكون فنياً أو مسؤولاً لإجراء هذه التعديلات</p>
                )}
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Driver Assignment Modal */}
      <AnimatePresence>
        {isDriverModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDriverModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-8 overflow-hidden max-h-[88vh] flex flex-col"
              dir="rtl"
            >
              <div className="flex items-center justify-between mb-5 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-200 shrink-0">
                    <User className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">تعيين سائق</h2>
                    <p className="text-xs text-slate-500 font-medium">
                      المركبة {vehicle.plateNumber} · يمكن تعيين السائق على أكثر من مركبة
                    </p>
                  </div>
                </div>
                <button onClick={() => setIsDriverModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              {driverAssignError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold shrink-0">
                  {driverAssignError}
                </div>
              )}

              {drivers.length > 4 && (
                <div className="relative mb-3 shrink-0">
                  <input
                    type="text"
                    value={driverSearch}
                    onChange={(e) => setDriverSearch(e.target.value)}
                    placeholder="ابحث باسم السائق أو رقم الهاتف..."
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                {drivers
                  .filter((driver) => {
                    const q = driverSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      driver.name?.toLowerCase().includes(q) ||
                      driver.phone?.toLowerCase().includes(q) ||
                      driver.licenseNumber?.toLowerCase().includes(q)
                    );
                  })
                  .map((driver) => {
                    const otherAssignedPlates = fleetVehiclesForDrivers
                      .filter((fv) => fv.driverId === driver.id && fv.id !== vehicle.id)
                      .map((fv) => fv.plateNumber);

                    return (
                      <button
                        key={driver.id}
                        onClick={() => handleUpdateVehicleDriver(driver.id)}
                        disabled={isUpdatingDriver}
                        className={cn(
                          "w-full flex items-center gap-4 p-4 rounded-2xl border transition-all text-right group",
                          vehicle.driverId === driver.id 
                            ? "bg-indigo-50 border-indigo-200 ring-2 ring-indigo-500/10" 
                            : "bg-white border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/30"
                        )}
                      >
                        <div className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0",
                          vehicle.driverId === driver.id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-400 group-hover:bg-indigo-100 group-hover:text-indigo-600"
                        )}>
                          <User className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-900 truncate">{driver.name}</p>
                          <p className="text-xs text-slate-400 font-medium truncate">
                            {driver.phone || driver.licenseNumber || 'بدون رقم هاتف'}
                          </p>
                          {otherAssignedPlates.length > 0 && (
                            <p className="text-[11px] text-indigo-600 font-semibold truncate mt-0.5">
                              معيّن أيضاً على: {otherAssignedPlates.join('، ')}
                            </p>
                          )}
                        </div>
                        {vehicle.driverId === driver.id && (
                          <div className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}

                <button
                  onClick={() => handleUpdateVehicleDriver('')}
                  disabled={isUpdatingDriver}
                  className="w-full flex items-center gap-4 p-4 rounded-2xl border border-slate-100 bg-white hover:border-red-200 hover:bg-red-50/30 transition-all text-right text-red-600 font-bold text-sm"
                >
                  <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
                    <X className="w-5 h-5" />
                  </div>
                  إلغاء التعيين عن هذه المركبة فقط
                </button>
              </div>

              {isUpdatingDriver && (
                <div className="absolute inset-0 bg-white/60 backdrop-blur-[2px] flex items-center justify-center">
                  <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Vehicle Report Modal */}
      <AnimatePresence>
        {isReportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:static print:inset-auto print:p-0 print:block">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsReportModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm print:hidden"
            />
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 14 }}
              className="relative w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-2xl p-0 overflow-hidden max-h-[92vh] flex flex-col print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none print:overflow-visible"
              dir="rtl"
            >
              {/* Action Toolbar (Hidden in Print) */}
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <FileText className="w-4 h-4 text-[#9b1c1c]" />
                  <span>تقرير حالة المركبة</span>
                  <span aria-hidden="true" className="text-slate-400">
                    /
                  </span>
                  <span className="font-mono text-[#9b1c1c]">{vehicle.plateNumber}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة التقرير</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReportModalOpen(false)}
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Official Printable A4 Report Sheet */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-100/70 print:bg-white print:overflow-visible print:p-0">
                {(() => {
                  const totalCapacity = layout?.axles.reduce((acc, a) => acc + a.tireCount, 0) || 0;
                  const mountedEntries = (Object.entries(tires) as [string, Tire][]).sort(
                    ([a], [b]) => parseInt(a) - parseInt(b)
                  );
                  const mountedCount = mountedEntries.length;
                  const emptyAxleSlots = Math.max(0, totalCapacity - mountedAxlePositions.length);
                  const driverName = drivers.find((d) => d.id === vehicle.driverId)?.name || 'غير محدد';
                  const recentLogs = logs.slice(0, 5);
                  const lastLogDate =
                    logs.length > 0 && logs[0].timestamp
                      ? format(new Date(logs[0].timestamp), 'dd/MM/yyyy')
                      : 'لا يوجد سجل';
                  const getActionLabel = (action: TireLog['action']) => {
                    switch (action) {
                      case 'install':
                        return 'تركيب';
                      case 'remove':
                        return 'فك';
                      case 'scrap':
                        return 'إتلاف';
                      case 'rotate':
                        return 'تدوير';
                      case 'add':
                        return 'إضافة';
                      case 'delete':
                        return 'حذف';
                      default:
                        return 'تحديث';
                    }
                  };

                  return (
                    <article
                      dir="rtl"
                      lang="ar"
                      className="invoice-report-sheet bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none [print-color-adjust:exact] [-webkit-print-color-adjust:exact]"
                    >
                      {/* Top Peach Strip */}
                      <div className="bg-[#f7c593] px-5 py-2.5 flex items-center justify-between gap-4 border-b border-[#e5a86d]">
                        <span className="font-extrabold text-sm md:text-base tracking-wide text-[#8b1e1e]">
                          {storeName || 'ورشة إطارات الشاحنات'}
                        </span>
                        <span className="text-xs font-bold text-[#7c2d12] tabular-nums">
                          تاريخ الإصدار : {format(new Date(), 'dd/MM/yyyy')}
                        </span>
                      </div>

                      {/* Dark Maroon Title Banner */}
                      <div className="bg-[#9b1c1c] text-white px-5 py-3 text-center">
                        <h2 className="text-base md:text-lg font-extrabold tracking-tight">
                          تقرير حالة المركبة — {vehicle.plateNumber}
                        </h2>
                        <p className="text-[11px] text-[#fde8e8] mt-1">
                          {vehicle.brand ? `${vehicle.brand} · ` : ''}
                          {layout?.name || vehicle.layoutType}
                          {` · المركّبة: ${mountedCount} (المحاور: ${mountedAxlePositions.length}/${totalCapacity} · الاحتياطي: ${mountedSparePositions.length})`}
                        </p>
                      </div>

                      <div className="p-4 md:p-5 space-y-5 print:p-3">
                        {/* Warm Summary KPI Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-lg p-3.5">
                            <p className="text-[11px] font-bold text-[#7c2d12]">السائق المعين</p>
                            <p className="text-base font-extrabold text-slate-900 mt-1">{driverName}</p>
                          </div>
                          <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-lg p-3.5">
                            <p className="text-[11px] font-bold text-[#7c2d12]">حالة العجلات</p>
                            <p className="text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                              {mountedCount}{' '}
                              <span className="text-xs font-semibold text-slate-600">
                                / {totalCapacity} موضع أساسي
                                {mountedSparePositions.length > 0
                                  ? ` (+${mountedSparePositions.length} احتياطي)`
                                  : ''}
                              </span>
                            </p>
                          </div>
                          <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-lg p-3.5">
                            <p className="text-[11px] font-bold text-[#7c2d12]">آخر إجراء صيانة</p>
                            <p className="text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                              {lastLogDate}
                            </p>
                          </div>
                        </div>

                        {/* Section 1: Current Mounted Tires Inventory */}
                        <div>
                          <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] px-3.5 py-2 flex items-center justify-between gap-3 mb-2">
                            <h3 className="text-xs md:text-sm font-extrabold text-[#7f1d1d]">
                              جرد الإطارات الحالي
                            </h3>
                            <span className="text-[11px] font-bold text-[#7f1d1d] tabular-nums">
                              {mountedCount} عجلة
                            </span>
                          </div>
                          <div className="overflow-x-auto border border-[#e2e8f0]">
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-[#c85a11] text-white font-bold">
                                  <th className="py-2.5 px-3">الموضع</th>
                                  <th className="py-2.5 px-3">الرقم التسلسلي</th>
                                  <th className="py-2.5 px-3">الماركة</th>
                                  <th className="py-2.5 px-3">المقاس</th>
                                  <th className="py-2.5 px-3">الحالة الفنية</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {mountedEntries.length > 0 ? (
                                  mountedEntries.map(([pos, tire]) => (
                                    <tr key={tire.id} className="even:bg-[#fffbf7] hover:bg-[#fff7ed]">
                                      <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                                        {formatTirePosition(parseInt(pos), { short: true })}
                                      </td>
                                      <td className="py-2 px-3 font-mono font-bold text-[#9b1c1c]">
                                        {tire.serialNumber}
                                      </td>
                                      <td className="py-2 px-3 font-medium text-slate-800">
                                        {tire.brand}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-700">
                                        {tire.size}
                                      </td>
                                      <td className="py-2 px-3 text-slate-700">
                                        {getTireConditionMeta(tire.condition).label}
                                      </td>
                                    </tr>
                                  ))
                                ) : (
                                  <tr>
                                    <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                                      لا توجد إطارات مركبة حالياً على هذه المركبة
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                              <tfoot>
                                <tr className="bg-[#dfdfdf] font-extrabold text-slate-900 border-t border-slate-300">
                                  <td colSpan={3} className="py-2 px-3 text-right">
                                    إجمالي الإطارات المركّبة حالياً
                                  </td>
                                  <td colSpan={2} className="py-2 px-3 text-left tabular-nums">
                                    {mountedCount} عجلة ({emptyAxleSlots} موضع شاغر)
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>

                        {/* Section 2: Last 5 Maintenance Actions */}
                        <div>
                          <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] px-3.5 py-2 flex items-center justify-between gap-3 mb-2">
                            <h3 className="text-xs md:text-sm font-extrabold text-[#7f1d1d]">
                              آخر 5 إجراءات صيانة
                            </h3>
                            <span className="text-[11px] font-bold text-[#7f1d1d] tabular-nums">
                              {recentLogs.length} من أصل {logs.length} سجل
                            </span>
                          </div>
                          <div className="overflow-x-auto border border-[#e2e8f0]">
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-[#c85a11] text-white font-bold">
                                  <th className="py-2.5 px-3">التاريخ</th>
                                  <th className="py-2.5 px-3">نوع الإجراء</th>
                                  <th className="py-2.5 px-3">الموضع</th>
                                  <th className="py-2.5 px-3">الرقم التسلسلي</th>
                                  <th className="py-2.5 px-3">الفني</th>
                                  <th className="py-2.5 px-3">الملاحظات</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {recentLogs.length > 0 ? (
                                  recentLogs.map((log) => (
                                    <tr key={log.id} className="even:bg-[#fffbf7] hover:bg-[#fff7ed]">
                                      <td className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-700">
                                        {log.timestamp
                                          ? format(new Date(log.timestamp), 'dd/MM/yyyy')
                                          : '—'}
                                      </td>
                                      <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                                        {getActionLabel(log.action)}
                                      </td>
                                      <td className="py-2 px-3 text-slate-800 whitespace-nowrap">
                                        {formatTirePosition(log.positionIndex, { short: true })}
                                      </td>
                                      <td className="py-2 px-3 font-mono font-bold text-[#9b1c1c]">
                                        {log.tireSerialNumber && log.tireSerialNumber !== 'N/A'
                                          ? log.tireSerialNumber
                                          : '—'}
                                      </td>
                                      <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                                        {log.techName || '—'}
                                      </td>
                                      <td className="py-2 px-3 text-slate-600">
                                        {log.notes || '—'}
                                      </td>
                                    </tr>
                                  ))
                                ) : (
                                  <tr>
                                    <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                                      لا توجد إجراءات صيانة مسجلة لهذه المركبة
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                              <tfoot>
                                <tr className="bg-[#dfdfdf] font-extrabold text-slate-900 border-t border-slate-300">
                                  <td colSpan={4} className="py-2 px-3 text-right">
                                    إجمالي إجراءات الصيانة المسجلة للمركبة
                                  </td>
                                  <td colSpan={2} className="py-2 px-3 text-left tabular-nums">
                                    {logs.length} عملية
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>

                        {/* Grand Total Bar */}
                        <div className="bg-[#c85a11] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs md:text-sm font-extrabold">
                          <span>
                            ملخص المركبة ({vehicle.plateNumber}) : {mountedCount} عجلة مركّبة
                          </span>
                          <span className="text-[#fff7ed] text-[11px] md:text-xs font-bold tabular-nums">
                            المحاور: {mountedAxlePositions.length}/{totalCapacity} · الاحتياطي:{' '}
                            {mountedSparePositions.length} · الشواغر: {emptyAxleSlots} · سجل الصيانة:{' '}
                            {logs.length}
                          </span>
                        </div>

                        {/* Official Document Footer */}
                        <div className="pt-3 border-t border-[#e2e8f0] flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            {storeName || 'ورشة إطارات الشاحنات'} — نظام إدارة ورشة إطارات الشاحنات
                          </span>
                          <span className="tabular-nums">
                            إعداد: {profile?.name || user?.email || 'المستخدم'} ·{' '}
                            {format(new Date(), 'dd/MM/yyyy')}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })()}
              </div>

              {/* Modal Footer (Hidden in Print) */}
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0 print:hidden">
                <p className="text-xs font-medium text-slate-500 tabular-nums">
                  تم إنشاء هذا التقرير بتاريخ {format(new Date(), 'dd/MM/yyyy - HH:mm')}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsReportModalOpen(false)}
                    className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold transition-colors"
                  >
                    إغلاق
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-5 py-2 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة التقرير</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        title="مسح الرقم التسلسلي للإطار"
        subtitle="امسح باركود الإطار لإدراج رقمه التسلسلي ومطابقته تلقائياً مع المخزن"
        onScan={(code) => {
          const matchedStock = stockTires.find(
            (st) => st.serialNumber.trim().toLowerCase() === code.trim().toLowerCase()
          );
          if (matchedStock && (!activeTire || tireModalMode === 'replace')) {
            handleSelectStockTire(matchedStock.id);
          } else {
            setSerialNumber(code);
          }
        }}
      />

      <StockTirePickerModal
        isOpen={isStockPickerOpen}
        stockTires={stockTires}
        selectedTireId={replacementTireId}
        title={activeTire ? 'اختيار الإطار البديل من المخزن' : 'اختيار إطار من المخزن'}
        subtitle="ابحث بالرقم التسلسلي أو الماركة أو المقاس أو قم بالتصفية حسب الحالة"
        onSelect={(tire) => handleSelectStockTire(tire ? tire.id : '')}
        onOpenBarcodeScanner={() => setIsBarcodeScannerOpen(true)}
        onClose={() => setIsStockPickerOpen(false)}
      />

      <VehicleFormModal
        isOpen={isEditVehicleModalOpen}
        mode="edit"
        initialVehicle={vehicle}
        drivers={drivers}
        mountedTireCount={Object.keys(tires).length}
        minRequiredSlots={minRequiredSlots}
        isSubmitting={isEditingVehicle}
        error={editVehicleError}
        onClose={() => {
          if (!isEditingVehicle) {
            setIsEditVehicleModalOpen(false);
            setEditVehicleError(null);
          }
        }}
        onSubmit={handleSaveVehicleDetails}
      />

      <EditInstallDateModal
        target={editInstallDateTarget}
        onClose={() => setEditInstallDateTarget(null)}
        onSaved={fetchData}
      />

      <RevertActionModal
        target={revertTarget}
        onClose={() => setRevertTarget(null)}
        onReverted={() => {
          fetchData();
        }}
      />
    </div>
  );
}
