import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_BEERS } from '@beer/shared';
import { Button, FormError, TextField } from '../../components/form.tsx';
import { BeerImage } from '../../components/BeerImage.tsx';
import { CatalogSearch } from './CatalogSearch.tsx';
import { emptyBeer, parseDecimal, parseWholeNumber, type DraftBeer } from './draft.ts';

type Props = {
  beers: DraftBeer[];
  onChange: (beers: DraftBeer[]) => void;
  showErrors: boolean;
};

function beerMeta(beer: DraftBeer): string {
  const abv = parseDecimal(beer.abv);
  return [
    beer.brewery,
    beer.style,
    abv !== null && Number.isFinite(abv) ? `${beer.abv.trim()}%` : '',
  ]
    .filter((s) => s.trim())
    .join(' — ');
}

/**
 * The lineup: Vínbúðin search first; the manual form opens on request, or
 * when a beer is being edited.
 */
export function BeersStep({ beers, onChange, showErrors }: Props) {
  const { t } = useTranslation();
  const [form, setForm] = useState<DraftBeer>(emptyBeer);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const showForm = manualOpen || editingKey !== null;
  // Focus the first field whenever the form opens or switches beer.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0) formRef.current?.querySelector('input')?.focus();
  }, [focusRequest]);

  const set = (patch: Partial<DraftBeer>) => setForm((f) => ({ ...f, ...patch }));
  const abv = parseDecimal(form.abv);
  const volume = parseWholeNumber(form.volumeMl);
  const errors = {
    name: !form.name.trim() ? t('validation.required') : null,
    abv: abv !== null && (!Number.isFinite(abv) || abv > 100) ? t('validation.number') : null,
    volume:
      volume !== null && (!Number.isFinite(volume) || volume < 1) ? t('validation.number') : null,
  };
  const formValid = !errors.name && !errors.abv && !errors.volume;
  const full = beers.length >= MAX_BEERS && editingKey === null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!formValid || full) {
      setFormErrors(true);
      return;
    }
    onChange(
      editingKey === null ? [...beers, form] : beers.map((b) => (b.key === editingKey ? form : b)),
    );
    setForm(emptyBeer());
    setEditingKey(null);
    setFormErrors(false);
  }

  function edit(beer: DraftBeer) {
    setForm(beer);
    setEditingKey(beer.key);
    setFormErrors(false);
    setFocusRequest((n) => n + 1);
  }

  function openManual() {
    setManualOpen(true);
    setFocusRequest((n) => n + 1);
  }

  /** Cancels an edit, or closes manual entry. */
  function close() {
    setForm(emptyBeer());
    setEditingKey(null);
    setFormErrors(false);
    if (editingKey === null) setManualOpen(false);
  }

  return (
    <div className="flex flex-col gap-8">
      <CatalogSearch
        beers={beers}
        onAdd={(beer) => onChange([...beers, beer])}
        full={full}
        onManual={openManual}
      />

      {!showForm ? (
        <Button className="self-start" onClick={openManual}>
          + {t('create.beers.manualOpen')}
        </Button>
      ) : (
        <div className="flex flex-col gap-8 border-t border-rule pt-6">
          <div className="-mb-3 flex items-center justify-between gap-4">
            <h2 className="font-mono text-sm font-normal text-muted">
              {editingKey === null ? t('create.beers.manualTitle') : t('create.beers.editTitle')}
            </h2>
            {editingKey === null && (
              <button
                type="button"
                onClick={close}
                className="flex min-h-11 items-center gap-2 px-1 text-muted hover:text-text"
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  ×
                </span>
                {t('create.beers.manualClose')}
              </button>
            )}
          </div>
          <form ref={formRef} onSubmit={submit} className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            <TextField
              className="sm:col-span-2"
              label={`${t('create.beers.name')} *`}
              value={form.name}
              onChange={(name) => set({ name })}
              error={formErrors ? errors.name : null}
            />
            <TextField
              label={t('create.beers.brewery')}
              value={form.brewery}
              onChange={(brewery) => set({ brewery })}
            />
            <TextField
              label={t('create.beers.style')}
              value={form.style}
              onChange={(style) => set({ style })}
            />
            <TextField
              label={t('create.beers.abv')}
              inputMode="decimal"
              value={form.abv}
              onChange={(v) => set({ abv: v })}
              error={formErrors ? errors.abv : null}
            />
            <TextField
              label={t('create.beers.volume')}
              inputMode="numeric"
              value={form.volumeMl}
              onChange={(volumeMl) => set({ volumeMl })}
              error={formErrors ? errors.volume : null}
            />
            <TextField
              label={t('create.beers.country')}
              value={form.country}
              onChange={(country) => set({ country })}
            />
            <TextField
              className="sm:col-span-2"
              multiline
              label={t('create.beers.description')}
              value={form.description}
              onChange={(description) => set({ description })}
            />
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <Button type="submit" disabled={full}>
                {editingKey === null ? `+ ${t('create.beers.add')}` : t('create.beers.save')}
              </Button>
              {editingKey !== null && (
                <Button variant="text" onClick={close}>
                  {t('create.beers.cancel')}
                </Button>
              )}
            </div>
          </form>
        </div>
      )}

      <section aria-labelledby="beer-list-heading">
        <h2 id="beer-list-heading" className="mb-2 font-mono text-sm font-normal text-muted">
          {t('create.beers.count', { count: beers.length })}
        </h2>
        {beers.length === 0 ? (
          <p className="border-t border-rule pt-3 text-faint">{t('create.beers.empty')}</p>
        ) : (
          <ol className="border-b border-rule">
            {beers.map((beer, i) => (
              <li
                key={beer.key}
                className="flex min-h-14 items-center gap-4 border-t border-rule py-2"
              >
                <span className="w-7 font-mono text-sm text-faint">
                  {String(i + 1).padStart(2, '0')}
                </span>
                {beer.imageUrl && (
                  <BeerImage key={beer.imageUrl} url={beer.imageUrl} alt="" className="h-12 w-8" />
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{beer.name}</span>
                  {beerMeta(beer) && (
                    <span className="truncate text-sm text-muted">{beerMeta(beer)}</span>
                  )}
                </div>
                <Button
                  variant="text"
                  onClick={() => edit(beer)}
                  aria-label={t('create.beers.editLabel', { name: beer.name })}
                >
                  {t('create.beers.edit')}
                </Button>
                <Button
                  variant="text"
                  className="text-muted hover:text-text"
                  onClick={() => onChange(beers.filter((b) => b.key !== beer.key))}
                  aria-label={t('create.beers.removeLabel', { name: beer.name })}
                >
                  {t('create.beers.remove')}
                </Button>
              </li>
            ))}
          </ol>
        )}
        {showErrors && beers.length === 0 && (
          <div className="mt-3">
            <FormError>{t('validation.needBeer')}</FormError>
          </div>
        )}
      </section>
    </div>
  );
}
