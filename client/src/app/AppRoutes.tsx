import { Navigate, Route, Routes } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ExpensesPage } from '../features/expenses/ExpensesPage';
import { HabitsPage } from '../features/habits/HabitsPage';
import { HubPage } from '../features/hub/HubPage';
import { ModulesPage } from '../features/modules/ModulesPage';
import { PublicOnly, RequireAuth } from './auth/guards';
import { Shell } from './shell/Shell';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<Shell />}>
          <Route index element={<HubPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/habits" element={<HabitsPage />} />
          <Route path="/modules" element={<ModulesPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
