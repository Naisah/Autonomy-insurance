import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate } from '../shared/navigation';
import { resetSessionRestore, SessionProvider } from '../shared/session/SessionContext';
import { pageTitle, RouteView } from './RouteView';
import type { FeatureRoute } from './routes';

// Every page had the same tab title, and focus stayed on the nav link after a page change, so a
// screen reader announced nothing.
const Home = () => <h1>Home page</h1>;
const Chat = () => <h1>Chat page</h1>;
const list: FeatureRoute[] = [
  { path: '/login', component: Home, roles: 'public' },
  { path: '/register', component: Chat, roles: 'public' },
];

afterEach(() => vi.unstubAllGlobals());

describe('page titles and focus after navigation', () => {
  it('names each page from the nav or a known title', () => {
    expect(pageTitle('/client/claims')).toBe('Claims');
    expect(pageTitle('/admin/settings')).toBe('Settings');
    expect(pageTitle('/login')).toBe('Sign in');
    expect(pageTitle('/nowhere')).toBeNull();
  });

  it('sets the tab title and moves focus to the new page heading', async () => {
    resetSessionRestore();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    window.history.replaceState({}, '', '/login');
    render(
      <SessionProvider>
        <RouteView routes={list} />
      </SessionProvider>,
    );
    await screen.findByRole('heading', { name: 'Home page' });
    expect(document.title).toBe('Sign in · Autonomy Insurance');
    expect(document.activeElement).not.toBe(screen.getByRole('heading', { name: 'Home page' }));

    act(() => navigate('/register'));
    const heading = await screen.findByRole('heading', { name: 'Chat page' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.title).toBe('Create account · Autonomy Insurance');
  });
});
