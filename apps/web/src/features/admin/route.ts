import AdminPage from './AdminPage';
import AccountsPage from './AccountsPage';
import SystemReportsPage from './SystemReportsPage';
import SettingsPage from './SettingsPage';

// web/admin (T073): the console (create account), Roles (accounts), Reports, Settings.
export const path = '/admin';
export const routes = [
  { path: '/admin/roles', component: AccountsPage },
  { path: '/admin/reports', component: SystemReportsPage },
  { path: '/admin/settings', component: SettingsPage },
];
export default AdminPage;
