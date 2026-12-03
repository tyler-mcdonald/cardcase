import { Route, Routes } from "react-router-dom";
import { AppLayout } from "./AppLayout";
import { AccountsPage } from "./routes/AccountsPage";
import { DemoPage } from "./routes/DemoPage";
import { LoginPage } from "./routes/LoginPage";
import { NotFoundPage } from "./routes/NotFoundPage";
import { SettingsPage } from "./routes/SettingsPage";
import { TransactionsPage } from "./routes/TransactionsPage";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { PublicLayout } from "@/layout/PublicLayout";

function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/demo" element={<DemoPage />} />
      </Route>
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AccountsPage />} />
        <Route path="transactions" element={<TransactionsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default App;
