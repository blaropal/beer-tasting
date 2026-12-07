import type { RouteObject } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { CreatePage } from './features/create/CreatePage.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { HostDashboardPage } from './features/host/HostDashboardPage.tsx';
import { NotFoundPage } from './features/placeholder/NotFoundPage.tsx';
import { PlaceholderPage } from './features/placeholder/PlaceholderPage.tsx';

/** Route table (DESIGN.md §11.1). */
export const routes: RouteObject[] = [
  // The dashboard fills the shared screen, so it has its own chrome.
  { path: 'room/:code/host', element: <HostDashboardPage /> },
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'create', element: <CreatePage /> },
      { path: 'join', element: <PlaceholderPage titleKey="join.title" /> },
      { path: 'join/:code', element: <PlaceholderPage titleKey="join.title" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
