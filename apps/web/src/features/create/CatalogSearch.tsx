import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CATALOG_QUERY_MAX,
  CATALOG_QUERY_MIN,
  catalogSearchResponseSchema,
  type CatalogBeer,
} from '@beer/shared';
import { BeerImage } from '../../components/BeerImage.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { apiJson } from '../../lib/api.ts';
import { formatNumber } from '../../lib/format.ts';
import { useDebounced } from '../../lib/useDebounced.ts';
import { catalogToDraft, type DraftBeer } from './draft.ts';

type Props = {
  beers: DraftBeer[];
  onAdd: (beer: DraftBeer) => void;
  full: boolean;
  /** Opens manual entry; offered when search is unavailable. */
  onManual: () => void;
};

/** Search the cached Vínbúðin catalog and add beers to the lineup (DESIGN.md §6.3). */
export function CatalogSearch({ beers, onAdd, full, onManual }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 250);
  const enabled = debounced.length >= CATALOG_QUERY_MIN;

  const search = useQuery({
    queryKey: ['catalog', debounced],
    queryFn: () =>
      apiJson(`/catalog/search?q=${encodeURIComponent(debounced)}`, catalogSearchResponseSchema),
    enabled,
    staleTime: 60_000,
  });

  const added = new Set(beers.filter((b) => b.externalId).map((b) => b.externalId));
  const meta = (b: CatalogBeer) =>
    [
      b.brewery,
      b.style,
      b.abv !== null && `${formatNumber(b.abv, locale)}%`,
      b.volumeMl !== null && `${b.volumeMl} ml`,
    ]
      .filter(Boolean)
      .join(' — ');

  return (
    <section className="flex flex-col gap-3">
      <label htmlFor={id} className="font-mono text-sm text-muted">
        {t('create.beers.searchLabel')}
      </label>
      <input
        id={id}
        type="search"
        value={query}
        maxLength={CATALOG_QUERY_MAX}
        placeholder={t('create.beers.searchPlaceholder')}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        className="h-12 w-full rounded-none border-0 border-b border-border bg-transparent px-0 text-lg text-text placeholder:text-faint focus:border-b-2 focus:border-accent focus-visible:outline-none"
      />
      <div aria-live="polite">
        {search.data?.syncedAt === null || search.isError ? (
          <p className="text-muted">
            {t('create.beers.searchUnavailable')}{' '}
            <button
              type="button"
              onClick={onManual}
              className="text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              {t('create.beers.manualOpen')}
            </button>
          </p>
        ) : enabled && search.data && search.data.beers.length === 0 ? (
          <p className="text-muted">{t('create.beers.noResults')}</p>
        ) : null}
      </div>
      {enabled && search.data && search.data.beers.length > 0 && (
        <ul aria-label={t('create.beers.results')} className="border-b border-rule">
          {search.data.beers.map((b) => {
            const isAdded = added.has(b.externalId);
            return (
              <li
                key={b.externalId}
                className="flex min-h-16 items-center gap-4 border-t border-rule py-2"
              >
                <BeerImage key={b.imageUrl} url={b.imageUrl} alt="" className="h-12 w-8" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{b.name}</span>
                  <span className="truncate text-sm text-muted">
                    {meta(b)}
                    {!b.available && ` — ${t('create.beers.notInStores')}`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isAdded || full}
                  onClick={() => onAdd(catalogToDraft(b))}
                  aria-label={isAdded ? undefined : t('create.beers.addLabel', { name: b.name })}
                  className="min-h-11 shrink-0 px-2 font-medium text-accent disabled:text-faint"
                >
                  {isAdded ? t('create.beers.added') : t('create.beers.addShort')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {search.data && search.data.syncedAt !== null && (
        <p className="font-mono text-xs text-faint">{t('create.beers.source')}</p>
      )}
    </section>
  );
}
