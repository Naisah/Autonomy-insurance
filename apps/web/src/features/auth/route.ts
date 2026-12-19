import ChangePasswordPage from './ChangePasswordPage';
import LoginPage from './LoginPage';
import RegisterPage from './RegisterPage';

// Public pages (T061). /change-password needs a session but no particular role; the page sends
// a signed-out visitor to login itself.
export const routes = [
  { path: '/login', component: LoginPage, roles: 'public' as const },
  { path: '/register', component: RegisterPage, roles: 'public' as const },
  { path: '/change-password', component: ChangePasswordPage, roles: 'public' as const },
];
