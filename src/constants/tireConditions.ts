import { TireCondition } from '../types';

export const TIRE_CONDITION_OPTIONS: {
  value: TireCondition;
  label: string;
  badgeClass: string;
}[] = [
  {
    value: 'new',
    label: 'جديدة',
    badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  {
    value: 'used',
    label: 'قديمة',
    badgeClass: 'bg-blue-100 text-blue-700 border-blue-200',
  },
  {
    value: 'worn',
    label: 'مستهلكة',
    badgeClass: 'bg-amber-100 text-amber-700 border-amber-200',
  },
  {
    value: 'damaged',
    label: 'تالفة',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
  },
];

export function getTireConditionMeta(condition?: string | null) {
  return (
    TIRE_CONDITION_OPTIONS.find((opt) => opt.value === condition) ||
    TIRE_CONDITION_OPTIONS[0]
  );
}
