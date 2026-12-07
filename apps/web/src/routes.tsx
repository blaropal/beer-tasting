import type { RouteObject } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { NotFoundPage } from './features/placeholder/NotFoundPage.tsx';
import { PlaceholderPage } from './features/placeholder/PlaceholderPage.tsx';

/** Route table (DESIGN.md §11.1). Room routes are added from milestone 3 on. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'create', element: <PlaceholderPage titleKey="create.title" /> },
      { path: 'join', element: <PlaceholderPage titleKey="join.title" /> },
      { path: 'join/:code', element: <PlaceholderPage titleKey="join.title" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
