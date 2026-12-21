import EscalationsPage from './EscalationsPage';
import ManagerPage from './ManagerPage';
import ManagerReportsPage from './ReportsPage';

// web/manager (T072): team desk, escalation queue and team reports.
export const path = '/manager';
export const routes = [
  { path: '/manager/escalations', component: EscalationsPage },
  { path: '/manager/reports', component: ManagerReportsPage },
];
export default ManagerPage;
