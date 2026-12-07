import { useTranslation } from 'react-i18next';
import { ORDER_MODES, type OrderMode } from '@beer/shared';
import { moveItem, type DraftBeer } from './draft.ts';

type Props = {
  beers: DraftBeer[];
  orderMode: OrderMode;
  onChange: (patch: { beers?: DraftBeer[]; orderMode?: OrderMode }) => void;
};

/** Reorder with up/down buttons (keyboard- and touch-friendly), or pick random. */
export function OrderStep({ beers, orderMode, onChange }: Props) {
  const { t } = useTranslation();
  const random = orderMode === 'RANDOM';

  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 font-mono text-sm text-muted">{t('create.order.label')}</legend>
        <div className="flex flex-wrap gap-x-8">
          {ORDER_MODES.map((mode) => (
            <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-3 text-lg">
              <input
                type="radio"
                name="orderMode"
                value={mode}
                checked={orderMode === mode}
                onChange={() => onChange({ orderMode: mode })}
                className="h-5 w-5 accent-accent"
              />
              {mode === 'MANUAL' ? t('create.order.manual') : t('create.order.random')}
            </label>
          ))}
        </div>
        {random && <p className="mt-2 text-muted">{t('create.order.randomHint')}</p>}
      </fieldset>

      <ol className={`border-b border-rule ${random ? 'opacity-60' : ''}`}>
        {beers.map((beer, i) => (
          <li key={beer.key} className="flex min-h-14 items-center gap-4 border-t border-rule">
            <span className="w-7 font-mono text-sm text-faint">
              {random ? '—' : String(i + 1).padStart(2, '0')}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{beer.name}</span>
            {!random && (
              <span className="flex">
                <button
                  type="button"
                  aria-label={t('create.order.moveUp', { name: beer.name })}
                  disabled={i === 0}
                  onClick={() => onChange({ beers: moveItem(beers, i, i - 1) })}
                  className="h-11 w-11 text-lg text-text-2 hover:text-text disabled:text-rule"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={t('create.order.moveDown', { name: beer.name })}
                  disabled={i === beers.length - 1}
                  onClick={() => onChange({ beers: moveItem(beers, i, i + 1) })}
                  className="h-11 w-11 text-lg text-text-2 hover:text-text disabled:text-rule"
                >
                  ↓
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
