import { createClient } from 'npm:@supabase/supabase-js'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

async function getGoogleToken(userId: string): Promise<string> {
  const { data } = await supabase
    .from('oauth_tokens')
    .select('access_token, refresh_token, expires_at')
    .eq('user_id', userId)
    .eq('service', 'google')
    .single()
  if (!data) throw new Error('Google Drive not connected. Go to Settings to connect.')

  // Refresh if expired
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    const refreshed = await refreshGoogleToken(data.refresh_token, userId)
    return refreshed
  }
  return data.access_token
}

async function refreshGoogleToken(refreshToken: string, userId: string): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const { access_token, expires_in } = await res.json()
  const expiresAt = new Date(Date.now() + expires_in * 1000).toISOString()
  await supabase
    .from('oauth_tokens')
    .update({ access_token, expires_at: expiresAt })
    .eq('user_id', userId)
    .eq('service', 'google')
  return access_token
}

Deno.serve(async (req) => {
  try {
    const { action, doc_id, user_id } = await req.json()

    if (action === 'read_doc') {
      const token = await getGoogleToken(user_id)
      // Normalize URL to doc ID
      const id = doc_id.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? doc_id
      const res = await fetch(
        `https://docs.googleapis.com/v1/documents/${id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!res.ok) throw new Error(`Google Docs API error: ${res.status}`)
      const doc = await res.json()
      // Extract plain text from document body
      const text = doc.body?.content
        ?.flatMap((el: any) => el.paragraph?.elements ?? [])
        .map((el: any) => el.textRun?.content ?? '')
        .join('')
        ?? 'Could not extract text from document.'
      return new Response(text, { headers: { 'Content-Type': 'text/plain' } })
    }

    if (action === 'oauth_callback') {
      // Exchange code for tokens
      const { code, user_id: uid } = await req.json()
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
          client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
          redirect_uri: `${Deno.env.get('SUPABASE_URL')}/functions/v1/gdrive-bridge`,
          grant_type: 'authorization_code',
        }),
      })
      const tokens = await res.json()
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      await supabase.from('oauth_tokens').upsert({
        user_id: uid,
        service: 'google',
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: expiresAt,
      })
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } })
    }

    return new Response('Unknown action', { status: 400 })
  } catch (err) {
    return new Response((err as Error).message, { status: 500 })
  }
})
