import { ApiError } from '@/lib/api';
import { blockingItems } from '@/lib/volume-bundle';

const TYPE_LABELS = { VOLUME: 'Volume', ISSUE: 'Issue', ARTICLE: 'Article' } as const;

/** Explains why a whole volume was not submitted or approved, and names the items that stopped it. */
export function VolumeRefusal({ error, fallback }: { error: unknown; fallback: string }) {
  const items = blockingItems(error);
  return (
    <>
      <p>{error instanceof ApiError ? error.message : fallback}</p>
      {items.length > 0 && (
        <ul className="mt-2 max-h-60 list-disc space-y-1 overflow-y-auto pl-5">
          {items.map((item) => (
            <li key={`${item.type}:${item.id}`}>
              <span className="font-semibold">{TYPE_LABELS[item.type]}:</span> {item.title}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
