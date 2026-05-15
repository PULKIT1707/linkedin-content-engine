import { createClient } from 'npm:@supabase/supabase-js'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

async function getLinkedInToken(userId: string): Promise<{ token: string; sub: string }> {
  const { data } = await supabase
    .from('oauth_tokens')
    .select('access_token, refresh_token, expires_at')
    .eq('user_id', userId)
    .eq('service', 'linkedin')
    .single()
  if (!data) throw new Error('LinkedIn not connected. Go to Settings to connect.')

  // LinkedIn tokens last 60 days — refresh not supported in basic OAuth
  // Just return and let the caller handle expiry errors
  return { token: data.access_token, sub: '' }
}

async function getUserSub(token: string): Promise<string> {
  const res = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const { sub } = await res.json()
  return sub
}

async function publishPost(token: string, authorSub: string, content: string): Promise<string> {
  const res = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: `urn:li:person:${authorSub}`,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text: content },
          shareMediaCategory: 'NONE',
        },
      },
      visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
    }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`LinkedIn publish failed: ${res.status} — ${body}`)
  }
  const data = await res.json()
  return data.id
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    })
  }

  try {
    const body = await req.json()

    // OAuth callback — exchange code for token
    if (body.action === 'oauth_callback') {
      const { code, user_id } = body
      const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: Deno.env.get('LINKEDIN_CLIENT_ID')!,
          client_secret: Deno.env.get('LINKEDIN_CLIENT_SECRET')!,
          redirect_uri: `${Deno.env.get('APP_URL')}/settings?oauth=linkedin`,
        }),
      })
      const tokens = await res.json()
      if (!tokens.access_token) throw new Error('LinkedIn OAuth failed: ' + JSON.stringify(tokens))

      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      await supabase.from('oauth_tokens').upsert({
        user_id,
        service: 'linkedin',
        access_token: tokens.access_token,
        expires_at: expiresAt,
      })
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } })
    }

    // Publish a post
    const { user_id, content, draft_id, scheduled_post_id } = body
    const { token } = await getLinkedInToken(user_id)
    const sub = await getUserSub(token)
    const postId = await publishPost(token, sub, content)

    // Update scheduled_post record if provided
    if (scheduled_post_id) {
      await supabase
        .from('scheduled_posts')
        .update({ status: 'posted', posted_at: new Date().toISOString(), linkedin_post_id: postId })
        .eq('id', scheduled_post_id)
    }

    // Also update draft stage
    if (draft_id) {
      await supabase.from('content_drafts').update({ stage: 'finalized' }).eq('id', draft_id)
    }

    return new Response(
      JSON.stringify({ ok: true, linkedin_post_id: postId }),
      { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }
})
