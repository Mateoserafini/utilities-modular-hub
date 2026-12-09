import { LogOut } from 'lucide-react';
import { NavLink } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { useMe } from '../../features/profile/useMe';
import { Avatar } from '../../shared/components/Avatar';
import { NAV_ITEMS } from './nav';

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { state, logout } = useAuth();
  const { data: me } = useMe();
  const items = NAV_ITEMS.filter(
    (item) => !item.module || (me?.modules.find((m) => m.key === item.module)?.enabled ?? true),
  );

  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <p className="px-3 pt-2 text-base font-semibold tracking-tight">Utilities Hub</p>
      <nav aria-label="Principal" className="flex flex-col gap-1">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`
            }
          >
            <Icon aria-hidden size={18} />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4">
        {state.user && (
          <NavLink
            to="/profile"
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`
            }
          >
            <Avatar name={state.user.name} url={state.user.avatarUrl} />
            <span className="truncate">{state.user.name}</span>
          </NavLink>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className="flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-surface hover:text-ink"
        >
          <LogOut aria-hidden size={18} />
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
