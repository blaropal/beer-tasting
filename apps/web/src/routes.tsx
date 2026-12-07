import type { RouteObject } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { JoinPage } from './features/join/JoinPage.tsx';
import { PairPage } from './features/pair/PairPage.tsx';
import { NotFoundPage } from './features/placeholder/NotFoundPage.tsx';

/**
 * Route table (DESIGN.md §11.1). The landing, join and pair pages load
 * eagerly (what a phone opens first); the rest load on demand.
 */
export const routes: RouteObject[] = [
  // The dashboard, phone views and results have their own chrome.
  {
    path: 'room/:code/host',
    lazy: async () => ({
      Component: (await import('./features/host/HostDashboardPage.tsx')).HostDashboardPage,
    }),
  },
  {
    path: 'room/:code/taste',
    lazy: async () => ({
      Component: (await import('./features/taster/TasterPage.tsx')).TasterPage,
    }),
  },
  {
    path: 'room/:code/results',
    lazy: async () => ({
      Component: (await import('./features/results/ResultsPage.tsx')).ResultsPage,
    }),
  },
  {
    path: 'room/:code/remote',
    lazy: async () => ({
      Component: (await import('./features/remote/RemotePage.tsx')).RemotePage,
    }),
  },
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      {
        path: 'create',
        lazy: async () => ({
          Component: (await import('./features/create/CreatePage.tsx')).CreatePage,
        }),
      },
      {
        path: 'room/:code/edit',
        lazy: async () => ({
          Component: (await import('./features/create/EditPage.tsx')).EditPage,
        }),
      },
      { path: 'join', element: <JoinPage /> },
      { path: 'join/:code', element: <JoinPage /> },
      { path: 'pair', element: <PairPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
