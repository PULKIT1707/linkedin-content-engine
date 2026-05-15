import { Link } from 'react-router-dom'
import { useDrafts, useGenerationStats } from '../hooks/useDrafts'
import Card from '../components/common/Card'
import Button from '../components/common/Button'

function StatCard({ label, value, sub }) {
  return (
    <Card>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-2xl font-semibold text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </Card>
  )
}

const SKILL_LABELS = {
  'thought-leadership': 'Thought Leadership',
  'job-post': 'Job Post',
  'industry-insight': 'Industry Insight',
  'personal-story': 'Personal Story',
}

export default function Dashboard() {
  const { drafts, loading } = useDrafts(5)
  const stats = useGenerationStats()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Button as={Link} to="/create">+ New post</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Posts generated" value={stats.totalPosts} />
        <StatCard label="Total tokens used" value={stats.totalTokens.toLocaleString()} />
        <StatCard label="Cache hit rate" value={`${stats.cacheHitRate}%`} sub="lower cost per generation" />
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Recent drafts</h2>
        {loading ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : drafts.length === 0 ? (
          <Card>
            <p className="text-sm text-gray-500 text-center py-4">
              No drafts yet.{' '}
              <Link to="/create" className="text-linkedin hover:underline">Generate your first post</Link>
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {drafts.map(draft => (
              <Card key={draft.id} className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                      {SKILL_LABELS[draft.skill_id] ?? draft.skill_id}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      draft.stage === 'finalized' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {draft.stage}
                    </span>
                  </div>
                  <p className="text-sm text-gray-700 line-clamp-2">{draft.content}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {new Date(draft.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                {draft.metadata?.score && (
                  <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${
                    draft.metadata.score >= 8 ? 'bg-green-100 text-green-700' :
                    draft.metadata.score >= 6 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-600'
                  }`}>
                    {draft.metadata.score}/10
                  </span>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Quick start</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(SKILL_LABELS).map(([id, label]) => (
            <Link
              key={id}
              to={`/create?skill=${id}`}
              className="bg-white border border-gray-100 rounded-xl p-4 text-sm font-medium text-gray-700 hover:border-linkedin hover:text-linkedin transition-colors shadow-sm"
            >
              {label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
