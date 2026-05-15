import { ThoughtLeadershipSkill } from './thoughtLeadership'
import { JobPostSkill } from './jobPost'
import { IndustryInsightSkill } from './industryInsight'
import { PersonalStorySkill } from './personalStory'

const registry = new Map()

registry.set('thought-leadership', new ThoughtLeadershipSkill())
registry.set('job-post', new JobPostSkill())
registry.set('industry-insight', new IndustryInsightSkill())
registry.set('personal-story', new PersonalStorySkill())

export { registry }

export function getSkill(id) {
  return registry.get(id)
}

export function getAllSkills() {
  return Array.from(registry.values())
}
