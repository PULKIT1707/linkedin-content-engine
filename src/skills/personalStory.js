import { BaseSkill } from './base'

export class PersonalStorySkill extends BaseSkill {
  id = 'personal-story'
  name = 'Personal Story'
  description = 'Share a career moment that teaches a lesson.'
  tools = ['fetch_notion_brief', 'fetch_gdrive_doc']
  systemPrompt = `You are a LinkedIn storytelling ghostwriter. Turn a career experience into a post that follows: hook → situation → conflict/lesson → insight → call to action. Make it human and specific. No corporate-speak. First person.`
}
