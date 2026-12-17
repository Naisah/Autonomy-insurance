// Roles, their home pages and their navigation (spec 06 section 2, "Nav by role").
export type Role = 'Client' | 'Agent' | 'Manager' | 'Admin';

export const ROLE_HOME: Record<Role, string> = {
  Client: '/client',
  Agent: '/agent',
  Manager: '/manager',
  Admin: '/admin',
};

export interface NavItem {
  label: string;
  path: string;
}

export const NAV: Record<Role, NavItem[]> = {
  Client: [
    { label: 'Home', path: '/client' },
    { label: 'Chat', path: '/client/chat' },
    { label: 'Estimate', path: '/client/estimate' },
    { label: 'Claims', path: '/client/claims' },
    { label: 'Profile', path: '/client/profile' },
  ],
  Agent: [
    { label: 'Clients', path: '/agent' },
    { label: 'Estimates', path: '/agent/estimates' },
    { label: 'Chats', path: '/agent/chats' },
    { label: 'Claims', path: '/agent/claims' },
  ],
  Manager: [
    { label: 'Team', path: '/manager' },
    { label: 'Escalations', path: '/manager/escalations' },
    { label: 'Reports', path: '/manager/reports' },
  ],
  Admin: [
    { label: 'Accounts', path: '/admin' },
    { label: 'Roles', path: '/admin/roles' },
    { label: 'Reports', path: '/admin/reports' },
    { label: 'Settings', path: '/admin/settings' },
  ],
};

// The role that owns a path by its first segment, or null for public paths.
export function roleForPath(path: string): Role | null {
  const seg = path.split('/')[1] ?? '';
  const match = (Object.entries(ROLE_HOME) as [Role, string][]).find(([, home]) => home === `/${seg}`);
  return match ? match[0] : null;
}
