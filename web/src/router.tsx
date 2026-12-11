import type { RouteObject } from "react-router-dom";
import { AppLayout } from "./AppLayout";
import { AccountsPage } from "./routes/AccountsPage";
import { DemoPage } from "./routes/DemoPage";
import { LoginPage } from "./routes/LoginPage";
import { NotFoundPage } from "./routes/NotFoundPage";
import { SettingsPage } from "./routes/SettingsPage";
import { TransactionsPage } from "./routes/TransactionsPage";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { PublicLayout } from "@/layout/PublicLayout";
import { RootLayout } from "@/layout/RootLayout";

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/demo", element: <DemoPage /> },
        ],
      },
      {
        element: (
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <AccountsPage /> },
          { path: "transactions", element: <TransactionsPage /> },
          { path: "settings", element: <SettingsPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
