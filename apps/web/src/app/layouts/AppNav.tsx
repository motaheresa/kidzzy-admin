import {
  BarChart3Icon,
  BellRingIcon,
  BookOpenIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  HistoryIcon,
  HouseIcon,
  KeyRoundIcon,
  MegaphoneIcon,
  PresentationIcon,
  UsersRoundIcon,
  WalletIcon,
} from 'lucide-react';
import { SectionNav, type SectionNavItem } from './SectionNav';

/** The main sections, in the wireframe's order. A new screen adds its link here. */
const NAV_ITEMS: SectionNavItem[] = [
  { to: '/', label: 'الرئيسية', icon: HouseIcon, end: true },
  { to: '/groups', label: 'الجروبات', icon: UsersRoundIcon, permission: 'groups.read' },
  { to: '/materials', label: 'المواد', icon: BookOpenIcon, permission: 'materials.read' },
  { to: '/students', label: 'الطلاب', icon: GraduationCapIcon, permission: 'students.read' },
  { to: '/instructors', label: 'المدرسين', icon: PresentationIcon, permission: 'instructors.read' },
  {
    to: '/payments',
    label: 'المدفوعات',
    icon: WalletIcon,
    permission: 'payments.read',
    scope: 'any',
  },
  {
    to: '/reports',
    label: 'التقارير',
    icon: BarChart3Icon,
    permission: 'reports.read',
    scope: 'any',
  },
  {
    to: '/announcements',
    label: 'الاعلانات',
    icon: MegaphoneIcon,
    permission: 'announcements.send',
    scope: 'any',
  },
  {
    to: '/audit-log',
    label: 'سجل التغييرات',
    icon: HistoryIcon,
    permission: 'audit.read',
    scope: 'any',
  },
  {
    to: '/reminder-rules',
    label: 'قواعد التذكير',
    icon: BellRingIcon,
    permission: 'reminders.manage',
    scope: 'any',
  },
  {
    to: '/session-evaluations',
    label: 'تقييمات السيشنز',
    icon: ClipboardListIcon,
    permission: 'session_evaluations.read',
    scope: 'any',
  },
  {
    to: '/settings/integration-keys',
    label: 'مفاتيح الربط',
    icon: KeyRoundIcon,
    permission: 'integrations.manage',
    scope: 'any',
  },
  {
    to: '/settings/evaluations',
    label: 'التقييمات',
    icon: ClipboardCheckIcon,
    permission: 'evaluations.manage',
    scope: 'any',
  },
];

/**
 * The app's main navigation, under the header: the shared SectionNav (icons across the top, the
 * label from `sm` up) with the app's sections, at the width of the app's content.
 */
export function AppNav() {
  return <SectionNav label="الأقسام" items={NAV_ITEMS} maxWidth="max-w-5xl" />;
}
