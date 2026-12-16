import live2d from '../data/live2d-models.json';
import spine from '../data/spine-models.json';

export const modelCatalog = { live2d, spine };
export const modelGroups = [...new Set([...live2d, ...spine].map((model) => model.group))].sort(
  (a, b) => Number(a === 'Other') - Number(b === 'Other') || a.localeCompare(b)
);

// Validate the keys during the static build, before a duplicate can hide another model.
for (const [kind, models] of Object.entries(modelCatalog)) {
  const ids = new Set<string>();
  for (const { id } of models) {
    if (!id?.trim() || ids.has(id)) throw new Error(`Invalid or duplicate ${kind} id: ${id}`);
    ids.add(id);
  }
}
