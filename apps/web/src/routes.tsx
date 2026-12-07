import type { RouteObject } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { CreatePage } from './features/create/CreatePage.tsx';
import { EditPage } from './features/create/EditPage.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { HostDashboardPage } from './features/host/HostDashboardPage.tsx';
import { JoinPage } from './features/join/JoinPage.tsx';
import { NotFoundPage } from './features/placeholder/NotFoundPage.tsx';
import { PairPage } from './features/pair/PairPage.tsx';
import { RemotePage } from './features/remote/RemotePage.tsx';
import { ResultsPage } from './features/results/ResultsPage.tsx';
import { TasterPage } from './features/taster/TasterPage.tsx';

/** Route table (DESIGN.md §11.1). */
export const routes: RouteObject[] = [
  // The dashboard and the taster's phone have their own chrome.
  { path: 'room/:code/host', element: <HostDashboardPage /> },
  { path: 'room/:code/taste', element: <TasterPage /> },
  { path: 'room/:code/results', element: <ResultsPage /> },
  { path: 'room/:code/remote', element: <RemotePage /> },
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'create', element: <CreatePage /> },
      { path: 'room/:code/edit', element: <EditPage /> },
      { path: 'join', element: <JoinPage /> },
      { path: 'join/:code', element: <JoinPage /> },
      { path: 'pair', element: <PairPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
