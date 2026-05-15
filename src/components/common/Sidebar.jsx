import { NavLink } from 'react-router-dom'

const nav = [
  { to: '/', label: 'Dashboard', icon: '▦' },
  { to: '/create', label: 'Create Content', icon: '✦' },
  { to: '/schedule', label: 'Schedule', icon: '◷' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
]

export default function Sidebar() {
  return (
    <aside className="w-56 bg-white border-r border-gray-100 flex flex-col py-6 px-3 gap-1 shrink-0">
      <div className="flex items-center gap-2 px-3 mb-6">
        <div className="w-7 h-7 rounded bg-linkedin flex items-center justify-center text-white text-xs font-bold">in</div>
        <span className="font-semibold text-sm text-gray-800">Content Engine</span>
      </div>
      {nav.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
              isActive
                ? 'bg-blue-50 text-linkedin font-medium'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
            }`
          }
        >
          <span>{icon}</span>
          {label}
        </NavLink>
      ))}
    </aside>
  )
}
