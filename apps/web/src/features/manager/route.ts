import ManagerPage from './ManagerPage';

// web/manager (T072).
export const path = '/manager';
export const routes = [
  { path: '/manager/escalations', component: ManagerPage },
  { path: '/manager/reports', component: ManagerPage },
];
export default ManagerPage;
