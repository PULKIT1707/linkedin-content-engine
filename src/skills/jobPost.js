import { BaseSkill } from './base'

export class JobPostSkill extends BaseSkill {
  id = 'job-post'
  name = 'Job Post'
  description = 'Attract top recruiter and talent-acquisition candidates.'
  tools = ['fetch_notion_brief', 'fetch_gdrive_doc']
  systemPrompt = `You are a recruiter-focused LinkedIn ghostwriter. Write job posts that lead with impact (what the hire will achieve), not requirements. Make the role sound like an opportunity, not a checklist. Be specific about team, mission, and growth.`
}
