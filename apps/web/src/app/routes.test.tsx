import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../shared/api/client';
import { resetSessionRestore, SessionProvider } from '../shared/session/SessionContext';
import { ToastProvider, useToast } from '../shared/ui/Toast';
import { ForbiddenPage } from '../shared/ui/ForbiddenPage';
import { decide } from './guard';
import { RouteView } from './RouteView';
import { collectRoutes, routes, type FeatureRoute } from './routes';

const Page = () => <h1>Page</h1>;
const list: FeatureRoute[] = [
  { path: '/', component: Page, roles: 'public' },
  { path: '/client/chat', component: Page, roles: ['Client'] },
  { path: '/agent/claims', component: Page, roles: ['Agent'] },
];
const user = (role: 'Client' | 'Agent' | 'Manager' | 'Admin') => ({
  status: 'signed-in' as const,
  user: { id: 'u', email: 'u@example.com', fullName: 'U', role, status: 'Active' as const },
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('feature route discovery', () => {
  it('registers a feature route without editing the shared route list', () => {
    expect(routes.map((route) => route.path)).toContain('/');
  });

  it('derives roles from the first path segment unless the module says otherwise', () => {
    const r = collectRoutes({
      a: { path: '/agent/x', default: Page },
      b: { path: '/about', default: Page },
      c: { routes: [{ path: '/manager/y', component: Page }, { path: '/shared', component: Page, roles: ['Agent', 'Manager'] }] },
    });
    expect(r.map((x) => [x.path, x.roles])).toEqual([
      ['/agent/x', ['Agent']],
      ['/about', 'public'],
      ['/manager/y', ['Manager']],
      ['/shared', ['Agent', 'Manager']],
    ]);
  });
});

describe('route guard', () => {
  it('sends a signed-out visitor to login with the page to return to', () => {
    expect(decide('/client/chat', { status: 'signed-out' }, list)).toEqual({ kind: 'redirect', to: '/login?next=%2Fclient%2Fchat' });
  });

  it('a role cannot open another role’s route: 403 page with a link home', () => {
    expect(decide('/agent/claims', user('Client'), list)).toEqual({ kind: 'forbidden', home: '/client' });
    expect(decide('/client/chat', user('Agent'), list)).toEqual({ kind: 'forbidden', home: '/agent' });
    expect(decide('/admin', user('Manager'), list)).toEqual({ kind: 'forbidden', home: '/manager' });
  });

  it('renders own routes, public routes and "coming soon" for unbuilt nav pages', () => {
    expect(decide('/client/chat', user('Client'), list).kind).toBe('render');
    expect(decide('/', { status: 'signed-out' }, list).kind).toBe('render');
    expect(decide('/client/claims', user('Client'), list)).toEqual({ kind: 'coming-soon', role: 'Client' });
    expect(decide('/client/nowhere', user('Client'), list).kind).toBe('not-found');
  });

  it('a signed-in user on login goes home', () => {
    expect(decide('/login', user('Admin'), list)).toEqual({ kind: 'redirect', to: '/admin' });
  });
});

describe('states', () => {
  it('the 403 page says so and links home', () => {
    render(<ForbiddenPage homePath="/client" />);
    expect(screen.getByRole('heading', { name: "You don't have access to this page" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my home page' })).toHaveAttribute('href', '/client');
  });

  it('a toast renders and goes away', async () => {
    vi.useFakeTimers();
    function Button() {
      const toast = useToast();
      return <button onClick={() => toast('Saved', 'success')}>Save</button>;
    }
    render(
      <ToastProvider durationMs={1000}>
        <Button />
      </ToastProvider>,
    );
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    act(() => vi.advanceTimersByTime(1100));
    expect(screen.getByRole('status')).not.toHaveTextContent('Saved');
    vi.useRealTimers();
  });

  it('the public home renders for a signed-out visitor', async () => {
    resetSessionRestore();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    window.history.replaceState({}, '', '/');
    render(
      <SessionProvider>
        <RouteView />
      </SessionProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: /real person/ })).toBeInTheDocument();
  });

  it('redirects staff with mustChangePassword to /change-password', () => {
    const out = decide('/agent', {
      status: 'signed-in',
      user: { id: 'a1', email: 'a@test.local', fullName: 'Agent', role: 'Agent', status: 'Active', mustChangePassword: true },
    });
    expect(out).toEqual({ kind: 'redirect', to: '/change-password' });
  });
});
