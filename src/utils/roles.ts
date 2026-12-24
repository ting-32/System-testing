import { UserRole } from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: '最高管理員',
  manager: '工廠主管',
  staff: '作業員工'
};

export const ROLE_OPTIONS: Array<{ value: UserRole; label: string; description: string }> = [
  { value: 'staff', label: ROLE_LABELS.staff, description: '僅能查看／回報被指派單據' },
  { value: 'manager', label: ROLE_LABELS.manager, description: '依權限矩陣開放營運功能' },
  { value: 'admin', label: ROLE_LABELS.admin, description: '具備完整系統與權限管理' }
];

export const getRoleLabel = (role?: string | null): string => {
  const normalized = String(role || '').toLowerCase() as UserRole;
  return ROLE_LABELS[normalized] || (role ? String(role) : '');
};
