import { topicSections } from '../utils/posts';
import { originalPost, studyUrl } from '../utils/studies';
import { gameTopic } from '../utils/study-markers.mjs';

// Only the names and facets are needed for site-wide lookup.
export async function GET() {
  const sections = await topicSections();
  return Response.json(sections.flatMap(({ topic, entries }) => entries.filter(entry => !originalPost(entry)).map(entry => {
    const { title, aliases, models, engine, status, attributes } = entry.data;
    const game = topic.id === gameTopic;
    const tags = [...models, engine, ...attributes.flatMap(group => group.values), game && status].filter(Boolean);
    return { title, url: studyUrl(entry), names: aliases.join(' · '), tags, topic: game ? undefined : topic.data.title };
  })));
}
