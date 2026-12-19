import AdminPage from './AdminPage';

// web/admin (T073).
export const path = '/admin';
export const routes = [
  { path: '/admin/roles', component: AdminPage },
  { path: '/admin/reports', component: AdminPage },
  { path: '/admin/settings', component: AdminPage },
];
export default AdminPage;
