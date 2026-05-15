import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'

export default function Header() {
  const { user } = useAuth()

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  return (
    <header className="h-14 bg-white border-b border-gray-100 flex items-center justify-between px-6 shrink-0">
      <span className="text-sm text-gray-500">{user?.email}</span>
      <button
        onClick={handleSignOut}
        className="text-sm text-gray-500 hover:text-gray-800 transition-colors"
      >
        Sign out
      </button>
    </header>
  )
}
