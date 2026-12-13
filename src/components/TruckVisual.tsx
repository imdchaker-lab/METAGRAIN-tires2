import { Disc, LayoutGrid, ListTree, ChevronRight, Hash, Info, Plus, Shield } from 'lucide-react';
import { VehicleLayout, Tire } from '../types';
import { cn } from '../lib/utils';
import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  DEFAULT_SPARE_COUNT,
  MAX_SPARE_COUNT,
  SPARE_POSITION_BASE,
  getSpareSlotNumber,
  isSparePosition,
} from '../constants/vehicleLayouts';

interface TruckVisualProps {
  layout: VehicleLayout;
  tires: Record<number, Tire>; // key is positionIndex
  onSelectTire: (positionIndex: number, currentTire?: Tire) => void;
}

type ViewMode = 'visual' | 'tree';

export default function TruckVisual({ layout, tires, onSelectTire }: TruckVisualProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('visual');
  const [extraSpareSlots, setExtraSpareSlots] = useState(0);

  const sparePositions = useMemo(() => {
    const occupiedSpareIndices = Object.keys(tires)
      .map((k) => Number(k))
      .filter((pos) => isSparePosition(pos));
    const highestOccupiedSlot =
      occupiedSpareIndices.length > 0
        ? Math.max(...occupiedSpareIndices.map((p) => getSpareSlotNumber(p)))
        : 0;
    const count = Math.min(
      MAX_SPARE_COUNT,
      Math.max(DEFAULT_SPARE_COUNT + extraSpareSlots, highestOccupiedSlot)
    );
    return Array.from({ length: count }, (_, i) => SPARE_POSITION_BASE + i);
  }, [tires, extraSpareSlots]);

  const canAddMoreSpareSlot = sparePositions.length < MAX_SPARE_COUNT;
  const mountedSpareCount = sparePositions.filter((pos) => Boolean(tires[pos])).length;

  return (
    <div className="bg-white border border-slate-200 rounded-[2.5rem] shadow-sm overflow-hidden flex flex-col font-sans" dir="rtl">
      {/* Header / Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-6 border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-100 shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900">توزيع الإطارات</h3>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">نمط: {layout.name}</p>
          </div>
        </div>

        <div className="flex bg-slate-200/50 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('visual')}
            className={cn(
              "px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-bold transition-all",
              viewMode === 'visual' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
            )}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>رسم بياني</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={cn(
              "px-4 py-2 rounded-lg flex items-center gap-2 text-xs font-bold transition-all",
              viewMode === 'tree' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
            )}
          >
            <ListTree className="w-4 h-4" />
            <span>عرض شجري</span>
          </button>
        </div>
      </div>

      <div className="p-6 md:p-8 min-h-[500px] flex flex-col">
        <AnimatePresence mode="wait">
          {viewMode === 'visual' ? (
            <motion.div
              key="visual"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex-1 flex flex-col"
            >
              <div className="relative flex-1">
                {/* Chassis Center Line */}
                <div className="absolute top-0 bottom-0 left-1/2 w-20 -translate-x-1/2 bg-slate-100 border-x border-slate-200/50 z-0" />

                <div className="relative z-10 space-y-12 py-8">
                  {layout.axles.map((axle, axleIndex) => (
                    <div key={axleIndex} className="relative flex justify-between items-center max-w-xl mx-auto px-4 sm:px-12">
                      {/* Axle Line */}
                      <div className="absolute left-16 right-16 sm:left-24 sm:right-24 h-3 bg-slate-300 rounded-full z-0 shadow-inner" />

                      {/* Position Labels at center of axle */}
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white border border-slate-200 px-3 py-1 rounded-full text-[10px] font-bold text-slate-400 z-20 shadow-sm whitespace-nowrap">
                        المحور {axleIndex + 1}
                      </div>

                      {/* Left Side Tires */}
                      <div className="flex gap-2 sm:gap-3 z-10">
                        {[...Array(axle.tireCount / 2)].map((_, i) => {
                          const posIndex = calculatePositionIndex(layout, axleIndex, 'left', i);
                          const tire = tires[posIndex];
                          return (
                            <TireButton
                              key={posIndex}
                              tire={tire}
                              onClick={() => onSelectTire(posIndex, tire)}
                              label={posIndex + 1}
                            />
                          );
                        })}
                      </div>

                      {/* Right Side Tires */}
                      <div className="flex gap-2 sm:gap-3 z-10 flex-row-reverse">
                        {[...Array(axle.tireCount / 2)].map((_, i) => {
                          const posIndex = calculatePositionIndex(layout, axleIndex, 'right', i);
                          const tire = tires[posIndex];
                          return (
                            <TireButton
                              key={posIndex}
                              tire={tire}
                              onClick={() => onSelectTire(posIndex, tire)}
                              label={posIndex + 1}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Spare Tire Carrier Section (حامل العجلات الاحتياطية) */}
              <div className="mt-6 pt-6 border-t border-dashed border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">
                        العجلات الاحتياطية (الاستبنة)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        اضغط على أي خانة لإضافة أو إدارة عجلة احتياطية · المركب حالياً: {mountedSpareCount}
                      </p>
                    </div>
                  </div>
                  {canAddMoreSpareSlot && (
                    <button
                      type="button"
                      onClick={() => setExtraSpareSlots((prev) => prev + 1)}
                      className="text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة خانة احتياطية</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto">
                  {sparePositions.map((posIndex) => (
                    <SpareTireCard
                      key={posIndex}
                      posIndex={posIndex}
                      tire={tires[posIndex]}
                      onClick={() => onSelectTire(posIndex, tires[posIndex])}
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="tree"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="flex-1 space-y-6"
            >
              {layout.axles.map((axle, axleIndex) => (
                <div key={axleIndex} className="space-y-3">
                  <div className="flex items-center gap-2 text-slate-400">
                    <ChevronRight className="w-4 h-4 transform rotate-90" />
                    <span className="text-xs font-bold uppercase tracking-widest">المحور {axleIndex + 1} {axle.isSteering ? '(توجيه)' : ''}</span>
                    <div className="flex-1 h-px bg-slate-100" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold text-slate-300 mr-2">جهة اليسار</p>
                      {[...Array(axle.tireCount / 2)].map((_, i) => {
                        const posIndex = calculatePositionIndex(layout, axleIndex, 'left', i);
                        return <TreeTireItem key={posIndex} index={posIndex} tire={tires[posIndex]} onClick={() => onSelectTire(posIndex, tires[posIndex])} />;
                      })}
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold text-slate-300 mr-2">جهة اليمين</p>
                      {[...Array(axle.tireCount / 2)].map((_, i) => {
                        const posIndex = calculatePositionIndex(layout, axleIndex, 'right', i);
                        return <TreeTireItem key={posIndex} index={posIndex} tire={tires[posIndex]} onClick={() => onSelectTire(posIndex, tires[posIndex])} />;
                      })}
                    </div>
                  </div>
                </div>
              ))}

              {/* Spare Tires Group in Tree View */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-600 flex-1">
                    <Shield className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-bold">العجلات الاحتياطية (الاستبنة)</span>
                    <div className="flex-1 h-px bg-amber-100" />
                  </div>
                  {canAddMoreSpareSlot && (
                    <button
                      type="button"
                      onClick={() => setExtraSpareSlots((prev) => prev + 1)}
                      className="text-[11px] font-bold text-amber-700 hover:bg-amber-50 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>خانة إضافية</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sparePositions.map((posIndex) => (
                    <TreeTireItem
                      key={posIndex}
                      index={posIndex}
                      tire={tires[posIndex]}
                      onClick={() => onSelectTire(posIndex, tires[posIndex])}
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Legend */}
        <div className="mt-auto pt-8 flex flex-wrap justify-center gap-6 text-xs font-bold text-slate-400 border-t border-slate-50">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-indigo-600 rounded-sm shadow-sm" />
            <span>إطار مركب</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-slate-200 border border-slate-300 rounded-sm" />
            <span>موضع متاح</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-amber-500 rounded-sm" />
            <span>عجلة احتياطية</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function SpareTireCard({
  posIndex,
  tire,
  onClick,
}: {
  posIndex: number;
  tire?: Tire;
  onClick: () => void;
  key?: any;
}) {
  const spareNo = getSpareSlotNumber(posIndex);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full p-3.5 rounded-2xl border-2 transition-all flex items-center gap-3 text-right group relative overflow-hidden",
        tire
          ? "bg-slate-900 border-amber-500 text-white shadow-lg hover:-translate-y-0.5"
          : "bg-amber-50/40 border-dashed border-amber-300 text-slate-600 hover:border-amber-500 hover:bg-amber-50"
      )}
    >
      <div
        className={cn(
          "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors",
          tire
            ? "bg-amber-500/20 text-amber-400 border border-amber-400/30"
            : "bg-white text-amber-500 border border-amber-200 group-hover:bg-amber-500 group-hover:text-white"
        )}
      >
        {tire ? <Disc className="w-6 h-6" /> : <Plus className="w-5 h-5" />}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "text-[11px] font-bold",
              tire ? "text-amber-300" : "text-amber-700"
            )}
          >
            العجلة الاحتياطية {spareNo}
          </span>
          {tire && (
            <span className="text-[10px] font-bold text-slate-300 truncate">
              {tire.brand}
            </span>
          )}
        </div>
        {tire ? (
          <div className="mt-0.5">
            <p className="font-mono text-sm font-black text-white truncate">
              {tire.serialNumber}
            </p>
            <p className="text-[11px] text-slate-300 truncate">{tire.size}</p>
          </div>
        ) : (
          <p className="text-xs font-semibold text-slate-500 mt-0.5">
            اضغط لتركيب عجلة احتياطية
          </p>
        )}
      </div>

      <Info
        className={cn(
          "w-4 h-4 shrink-0 transition-opacity",
          tire ? "text-amber-300 opacity-70 group-hover:opacity-100" : "text-amber-400 opacity-60 group-hover:opacity-100"
        )}
      />
    </button>
  );
}

function TireButton({ tire, onClick, label }: { tire?: Tire, onClick: () => void, label: number, key?: any }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-14 h-24 rounded-xl border-2 transition-all flex flex-col items-center justify-center gap-2 group relative overflow-hidden",
        tire
          ? "bg-slate-900 border-indigo-500 text-white shadow-xl translate-y-[-2px] hover:translate-y-[-4px]"
          : "bg-slate-50 border-slate-200 text-slate-300 hover:border-slate-400 hover:bg-white"
      )}
    >
      {/* Tire Tread Pattern Background */}
      {tire && (
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="h-2 w-full border-b border-indigo-200 transform -skew-x-12" />
          ))}
        </div>
      )}

      <Disc className={cn("w-7 h-7 relative z-10", tire ? "text-indigo-400 animate-pulse-slow" : "text-slate-300")} />

      <div className="flex flex-col items-center relative z-10">
        {tire ? (
          <>
            <span className="text-[10px] font-mono leading-none rotate-90 my-2 whitespace-nowrap">{tire.serialNumber}</span>
            <div className="w-6 h-1 bg-indigo-500/30 rounded-full mt-1" />
          </>
        ) : (
          <span className="text-xs font-black">{label}</span>
        )}
      </div>

      {/* Hover Info Panel */}
      <div className="absolute inset-0 bg-indigo-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20">
        <Info className="w-6 h-6 text-white" />
      </div>
    </button>
  );
}

function TreeTireItem({ index, tire, onClick }: { index: number, tire?: Tire, onClick: () => void, key?: any }) {
  const spare = isSparePosition(index);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full flex items-center p-3 rounded-2xl border transition-all text-right",
        tire
          ? spare
            ? "bg-amber-50/40 border-amber-200 shadow-sm hover:border-amber-400"
            : "bg-white border-slate-200 shadow-sm hover:border-indigo-300"
          : spare
          ? "bg-amber-50/20 border-dashed border-amber-200 text-slate-400 hover:bg-amber-50/50 hover:border-amber-400"
          : "bg-slate-50/50 border-dashed border-slate-200 text-slate-400 hover:bg-white hover:border-slate-300"
      )}
    >
      <div className={cn(
        "w-10 h-10 rounded-xl flex items-center justify-center ml-4 shrink-0",
        tire
          ? spare
            ? "bg-amber-500 text-white"
            : "bg-indigo-600 text-white"
          : spare
          ? "bg-amber-100 text-amber-600"
          : "bg-slate-200 text-slate-400"
      )}>
        {tire ? <Disc className="w-5 h-5 flex-shrink-0" /> : spare ? <Plus className="w-5 h-5 flex-shrink-0" /> : <Hash className="w-5 h-5 flex-shrink-0" />}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-0.5">
          <span className={cn("text-[10px] font-black", spare ? "text-amber-700" : "text-slate-400")}>
            {spare ? `العجلة الاحتياطية ${getSpareSlotNumber(index)}` : `رقم الموضع: ${index + 1}`}
          </span>
          {tire && <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{tire.brand}</span>}
        </div>

        {tire ? (
          <div className="flex flex-col">
            <span className="text-sm font-bold text-slate-900 truncate">{tire.serialNumber}</span>
            <span className="text-[10px] text-slate-500">{tire.size} • {spare ? 'احتياطية' : tire.status === 'mounted' ? 'مركب' : tire.status}</span>
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-400">
            {spare ? 'خانة احتياطية فارغة' : 'موضع فارغ'}
          </span>
        )}
      </div>

      <ChevronRight className="w-4 h-4 text-slate-300 mr-2 shrink-0" />
    </button>
  );
}

function calculatePositionIndex(layout: VehicleLayout, axleIndex: number, side: 'left' | 'right', innerIndex: number): number {
  let startIndex = 0;
  for (let i = 0; i < axleIndex; i++) {
    startIndex += layout.axles[i].tireCount;
  }

  const axleTires = layout.axles[axleIndex].tireCount;
  if (side === 'left') {
    return startIndex + innerIndex;
  } else {
    return startIndex + (axleTires / 2) + innerIndex;
  }
}
