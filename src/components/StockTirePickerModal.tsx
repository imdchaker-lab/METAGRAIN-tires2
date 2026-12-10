import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Disc, Filter, PackageOpen, ScanBarcode, Search, X } from 'lucide-react';
import { Tire } from '../types';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';

interface StockTirePickerModalProps {
  isOpen: boolean;
  stockTires: Tire[];
  selectedTireId: string;
  title?: string;
  subtitle?: string;
  onSelect: (tire: Tire | null) => void;
  onOpenBarcodeScanner?: () => void;
  onClose: () => void;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export default function StockTirePickerModal({
  isOpen,
  stockTires,
  selectedTireId,
  title = 'اختيار إطار من المخزن',
  subtitle = 'ابحث بالرقم التسلسلي أو الماركة أو المقاس ثم اضغط على الإطار لاختياره',
  onSelect,
  onOpenBarcodeScanner,
  onClose,
}: StockTirePickerModalProps) {
  const [search, setSearch] = useState('');
  const [conditionFilter, setConditionFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setConditionFilter('all');
      setBrandFilter('all');
    }
  }, [isOpen]);

  const availableBrands = useMemo(() => {
    return Array.from(
      new Set(
        stockTires
          .map((t) => (t.brand || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [stockTires]);

  const filteredTires = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockTires.filter((tire) => {
      const matchesSearch =
        !q ||
        (tire.serialNumber || '').toLowerCase().includes(q) ||
        (tire.brand || '').toLowerCase().includes(q) ||
        (tire.size || '').toLowerCase().includes(q);
      const matchesCondition =
        conditionFilter === 'all' || (tire.condition || 'new') === conditionFilter;
      const matchesBrand =
        brandFilter === 'all' || (tire.brand || '').trim() === brandFilter;
      return matchesSearch && matchesCondition && matchesBrand;
    });
  }, [stockTires, search, conditionFilter, brandFilter]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 16 }}
            className="relative w-full max-w-2xl bg-white rounded-[2rem] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            dir="rtl"
          >
            {/* Header */}
            <div className="p-6 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-md shadow-indigo-600/20">
                  <Disc className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900 truncate">{title}</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold tabular-nums shrink-0">
                      {stockTires.length} متوفر
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500 shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search & Filters */}
            <div className="p-4 bg-white border-b border-slate-100 space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث بالرقم التسلسلي، الماركة، أو المقاس..."
                    className="w-full pr-10 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  />
                </div>
                {onOpenBarcodeScanner && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBarcodeScanner();
                    }}
                    className="px-3.5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    title="مسح باركود الإطار"
                  >
                    <ScanBarcode className="w-4 h-4" />
                    <span>مسح باركود</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[140px]">
                  <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  <select
                    value={conditionFilter}
                    onChange={(e) => setConditionFilter(e.target.value)}
                    className="w-full pr-8 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 appearance-none focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="all">كل الحالات</option>
                    {TIRE_CONDITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {availableBrands.length > 0 && (
                  <div className="relative flex-1 min-w-[140px]">
                    <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    <select
                      value={brandFilter}
                      onChange={(e) => setBrandFilter(e.target.value)}
                      className="w-full pr-8 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 appearance-none focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      <option value="all">كل الماركات</option>
                      {availableBrands.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Stock Tire List */}
            <div className="flex-1 overflow-y-auto p-4 bg-slate-50/60">
              {stockTires.length === 0 ? (
                <div className="py-14 text-center text-slate-400">
                  <PackageOpen className="w-12 h-12 mx-auto mb-3 opacity-40" />
                  <p className="font-bold text-slate-600">لا توجد إطارات متوفرة في المخزن حالياً</p>
                  <p className="text-xs mt-1">يمكنك إدخال بيانات الإطار يدوياً في النافذة السابقة</p>
                </div>
              ) : filteredTires.length === 0 ? (
                <div className="py-14 text-center text-slate-400">
                  <Search className="w-10 h-10 mx-auto mb-3 opacity-35" />
                  <p className="font-bold text-slate-600">لا توجد إطارات تطابق معايير البحث</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setConditionFilter('all');
                      setBrandFilter('all');
                    }}
                    className="mt-3 text-xs font-bold text-indigo-600 hover:underline"
                  >
                    إعادة ضبط البحث والفلاتر
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredTires.map((tire) => {
                    const isSelected = tire.id === selectedTireId;
                    const conditionMeta = getTireConditionMeta(tire.condition);
                    return (
                      <button
                        key={tire.id}
                        type="button"
                        onClick={() => {
                          onSelect(tire);
                          onClose();
                        }}
                        className={cn(
                          'w-full text-right p-4 rounded-2xl border-2 transition-all flex items-start justify-between gap-3 group',
                          isSelected
                            ? 'bg-indigo-50/70 border-indigo-500 shadow-sm'
                            : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-md'
                        )}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={cn(
                              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors',
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-500 group-hover:bg-indigo-50 group-hover:text-indigo-600'
                            )}
                          >
                            {isSelected ? <Check className="w-5 h-5" /> : <Disc className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono font-black text-sm text-slate-900 truncate">
                              #{tire.serialNumber}
                            </p>
                            <p className="text-xs font-bold text-slate-700 truncate mt-0.5">
                              {tire.brand || 'بدون ماركة'}
                            </p>
                            <p className="text-[11px] text-slate-500 font-medium truncate">
                              {tire.size || 'بدون مقاس'}
                            </p>
                          </div>
                        </div>

                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0',
                            conditionMeta.badgeClass
                          )}
                        >
                          {conditionMeta.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 bg-white border-t border-slate-200 flex items-center justify-between gap-3">
              {selectedTireId ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelect(null);
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
                >
                  إلغاء الاختيار (إدخال يدوي)
                </button>
              ) : (
                <span className="text-xs text-slate-500 font-medium">
                  عرض {filteredTires.length} من أصل {stockTires.length} إطار
                </span>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                إغلاق
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
