import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import Card from '../components/common/Card'
import Button from '../components/common/Button'

const LINKEDIN_AUTH_URL = (clientId, redirectUri) =>
  `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=openid%20profile%20w_member_social`

export default function Settings() {
  const { user } = useAuth()
  const [profile, setProfile] = useState({ linkedin_headline: '', industry: '', voice_notes: '', notion_database_id: '', gdrive_folder_id: '' })
  const [notionToken, setNotionToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [connections, setConnections] = useState({ linkedin: false, google: false, notion: false })

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('*').eq('id', user.id).single()
      .then(({ data }) => { if (data) setProfile(data) })

    supabase.from('oauth_tokens').select('service').eq('user_id', user.id)
      .then(({ data }) => {
        const connected = {}
        data?.forEach(r => { connected[r.service] = true })
        setConnections(c => ({ ...c, ...connected }))
      })

    // Handle OAuth callback params
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const oauthType = params.get('oauth')
    if (code && oauthType === 'linkedin') {
      exchangeLinkedInCode(code)
      window.history.replaceState({}, '', '/settings')
    }
  }, [user])

  async function exchangeLinkedInCode(code) {
    const { data: { session } } = await supabase.auth.getSession()
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/post-to-linkedin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ action: 'oauth_callback', code, user_id: user.id }),
    })
    setConnections(c => ({ ...c, linkedin: true }))
  }

  async function saveProfile() {
    setSaving(true)
    await supabase.from('profiles').upsert({ id: user.id, ...profile })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function saveNotionToken() {
    await supabase.from('oauth_tokens').upsert({
      user_id: user.id,
      service: 'notion',
      access_token: notionToken,
    })
    setConnections(c => ({ ...c, notion: true }))
    setNotionToken('')
  }

  function connectLinkedIn() {
    const clientId = import.meta.env.VITE_LINKEDIN_CLIENT_ID
    const redirectUri = `${window.location.origin}/settings?oauth=linkedin`
    window.location.href = LINKEDIN_AUTH_URL(clientId, redirectUri)
  }

  function connectGoogle() {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
    const redirectUri = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gdrive-bridge`
    const url = `https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=https://www.googleapis.com/auth/documents.readonly&access_type=offline&prompt=consent`
    window.location.href = url
  }

  const connBadge = ok => (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ok ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
      {ok ? 'Connected' : 'Not connected'}
    </span>
  )

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      {/* Profile */}
      <Card>
        <h2 className="text-sm font-semibold text-gray-800 mb-4">Your profile</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">LinkedIn headline</label>
            <input
              value={profile.linkedin_headline ?? ''}
              onChange={e => setProfile(p => ({ ...p, linkedin_headline: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin"
              placeholder="Senior Recruiter @ Acme · Talent Acquisition"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Industry</label>
            <input
              value={profile.industry ?? ''}
              onChange={e => setProfile(p => ({ ...p, industry: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin"
              placeholder="Tech recruiting, SaaS, FinTech…"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Voice & tone notes</label>
            <textarea
              value={profile.voice_notes ?? ''}
              onChange={e => setProfile(p => ({ ...p, voice_notes: e.target.value }))}
              rows={3}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin resize-none"
              placeholder="Direct, no fluff. I use data. I don't use emojis. I hate buzzwords like 'synergy'."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notion content calendar database ID</label>
            <input
              value={profile.notion_database_id ?? ''}
              onChange={e => setProfile(p => ({ ...p, notion_database_id: e.target.value }))}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin font-mono"
              placeholder="abc123def456…"
            />
          </div>
          <Button onClick={saveProfile} disabled={saving}>
            {saving ? 'Saving…' : saved ? 'Saved!' : 'Save profile'}
          </Button>
        </div>
      </Card>

      {/* Connections */}
      <Card>
        <h2 className="text-sm font-semibold text-gray-800 mb-4">Integrations</h2>
        <div className="space-y-4">
          {/* LinkedIn */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-700">LinkedIn</p>
              <p className="text-xs text-gray-400">Required to publish posts directly</p>
            </div>
            <div className="flex items-center gap-3">
              {connBadge(connections.linkedin)}
              <Button variant="secondary" onClick={connectLinkedIn}>
                {connections.linkedin ? 'Reconnect' : 'Connect'}
              </Button>
            </div>
          </div>

          {/* Notion */}
          <div className="border-t border-gray-50 pt-4">
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-sm font-medium text-gray-700">Notion</p>
                <p className="text-xs text-gray-400">Read briefs & sync to content calendar</p>
              </div>
              {connBadge(connections.notion)}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={notionToken}
                onChange={e => setNotionToken(e.target.value)}
                placeholder="secret_xxx… (Notion integration token)"
                className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin font-mono"
              />
              <Button variant="secondary" onClick={saveNotionToken} disabled={!notionToken}>Save</Button>
            </div>
          </div>

          {/* Google Drive */}
          <div className="border-t border-gray-50 pt-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-700">Google Drive</p>
              <p className="text-xs text-gray-400">Read Google Docs as source material</p>
            </div>
            <div className="flex items-center gap-3">
              {connBadge(connections.google)}
              <Button variant="secondary" onClick={connectGoogle}>
                {connections.google ? 'Reconnect' : 'Connect'}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
