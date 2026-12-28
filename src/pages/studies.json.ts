import { getStudies } from '../utils/posts';
import { studyUrl } from '../utils/studies';

// Only the names and facets are needed for site-wide lookup.
export async function GET() {
  const cases = await getStudies();
  return Response.json(cases.map(entry => {
    const { title, aliases, models, engine, status, attributes } = entry.data;
    const tags = [...models, engine, ...attributes.flatMap(group => group.values), status].filter(Boolean);
    return { title, url: studyUrl(entry), names: aliases.join(' · '), tags };
  }));
}
