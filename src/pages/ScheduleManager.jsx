import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import Card from '../components/common/Card'
import Button from '../components/common/Button'

export default function ScheduleManager() {
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('scheduled_posts')
      .select('id, scheduled_at, status, posted_at, linkedin_post_id, content_drafts(content, skill_id)')
      .order('scheduled_at', { ascending: true })
    setPosts(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function cancel(id) {
    await supabase.from('scheduled_posts').delete().eq('id', id)
    setPosts(prev => prev.filter(p => p.id !== id))
  }

  async function publishNow(post) {
    const { data: { user } } = await supabase.auth.getUser()
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/post-to-linkedin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        user_id: user.id,
        content: post.content_drafts?.content,
        scheduled_post_id: post.id,
      }),
    })
    if (res.ok) load()
  }

  const statusColor = {
    pending: 'bg-yellow-100 text-yellow-700',
    posted: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-600',
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold">Schedule Manager</h1>

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : posts.length === 0 ? (
        <Card>
          <p className="text-sm text-gray-500 text-center py-6">
            No scheduled posts. Go to{' '}
            <a href="/create" className="text-linkedin hover:underline">Create Content</a>{' '}
            to schedule your first post.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {posts.map(post => (
            <Card key={post.id}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusColor[post.status]}`}>
                      {post.status}
                    </span>
                    <span className="text-xs text-gray-500">
                      {post.status === 'posted' && post.posted_at
                        ? `Posted ${new Date(post.posted_at).toLocaleString()}`
                        : `Scheduled ${new Date(post.scheduled_at).toLocaleString()}`}
                    </span>
                  </div>
                  <p className="text-sm text-gray-700 line-clamp-3">
                    {post.content_drafts?.content ?? '—'}
                  </p>
                  {post.linkedin_post_id && (
                    <p className="text-xs text-gray-400 mt-1">LinkedIn ID: {post.linkedin_post_id}</p>
                  )}
                </div>
                {post.status === 'pending' && (
                  <div className="flex flex-col gap-2 shrink-0">
                    <Button variant="primary" onClick={() => publishNow(post)}>Post now</Button>
                    <Button variant="danger" onClick={() => cancel(post.id)}>Cancel</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
