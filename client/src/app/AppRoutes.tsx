import { Navigate, Route, Routes } from 'react-router';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { VerifyEmailPage } from '../features/auth/VerifyEmailPage';
import { CategoriesPage } from '../features/expenses/categories/CategoriesPage';
import { ExpensesPage } from '../features/expenses/ExpensesPage';
import { GroupPage } from '../features/groups/GroupPage';
import { GroupsPage } from '../features/groups/GroupsPage';
import { JoinGroupPage } from '../features/groups/JoinGroupPage';
import { HabitsPage } from '../features/habits/HabitsPage';
import { HubPage } from '../features/hub/HubPage';
import { ModulesPage } from '../features/modules/ModulesPage';
import { PaymentsPage } from '../features/payments/PaymentsPage';
import { ReminderCategoriesPage } from '../features/reminders/categories/ReminderCategoriesPage';
import { RemindersPage } from '../features/reminders/RemindersPage';
import { SplitsPage } from '../features/splits/SplitsPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { RequireModule } from './auth/RequireModule';
import { PublicOnly, RequireAuth } from './auth/guards';
import { Shell } from './shell/Shell';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<Shell />}>
          <Route index element={<HubPage />} />
          <Route element={<RequireModule module="expenses" />}>
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/expenses/categories" element={<CategoriesPage />} />
          </Route>
          <Route element={<RequireModule module="habits" />}>
            <Route path="/habits" element={<HabitsPage />} />
          </Route>
          <Route element={<RequireModule module="reminders" />}>
            <Route path="/reminders" element={<RemindersPage />} />
            <Route path="/reminders/categories" element={<ReminderCategoriesPage />} />
          </Route>
          <Route element={<RequireModule module="splits" />}>
            <Route path="/splits" element={<SplitsPage />} />
          </Route>
          <Route element={<RequireModule module="payments" />}>
            <Route path="/payments" element={<PaymentsPage />} />
          </Route>
          {/* Sin RequireModule: la pantalla misma dice que hay que activar Grupos. */}
          <Route path="/groups/join" element={<JoinGroupPage />} />
          <Route element={<RequireModule module="groups" />}>
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/groups/:id" element={<GroupPage />} />
          </Route>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/modules" element={<ModulesPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
