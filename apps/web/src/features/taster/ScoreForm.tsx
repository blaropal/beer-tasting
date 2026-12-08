import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isValidScore,
  COMMENT_MAX,
  NOTE_MAX,
  SCORE_MAX,
  SCORE_MIN,
  SCORE_STEP,
  toNumber,
  weightedTotal,
  type CriterionView,
  type TasterRound,
} from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatNumber, formatScore } from '../../lib/format.ts';
import { loadSheetDraft, saveSheetDraft } from './sheetDraft.ts';

type Scores = Record<string, number | null>;

type Props = {
  code: string;
  round: TasterRound;
  criteria: CriterionView[];
  submitting: boolean;
  /** The note is a shared one-line comment (DESIGN.md §11.4), else a private note. */
  sharedComments: boolean;
  onSubmit: (scores: Record<string, number>, note: string | null) => void;
};

/**
 * One slider per criterion, no default value: untouched means unscored
 * (DESIGN.md §11.4). Unsent input survives a refresh.
 */
export function ScoreForm({ code, round, criteria, submitting, sharedComments, onSubmit }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [draft, setDraft] = useState(() => {
    const saved = loadSheetDraft(code, round.index);
    if (saved) return saved;
    const scores: Scores = {};
    for (const c of criteria) scores[c.id] = round.mySheet?.scores[c.id] ?? null;
    return { scores, note: round.mySheet?.note ?? '' };
  });

  useEffect(() => saveSheetDraft(code, round.index, draft), [code, round.index, draft]);

  const filled = criteria.filter((c) => isValidScore(draft.scores[c.id]));
  const complete = filled.length === criteria.length;
  const total = complete
    ? toNumber(weightedTotal(draft.scores as Record<string, number>, criteria))
    : null;

  const setScore = (id: string, value: number) =>
    setDraft((d) => ({ ...d, scores: { ...d.scores, [id]: value } }));

  function submit() {
    if (!complete) return;
    const note = draft.note.trim();
    onSubmit(draft.scores as Record<string, number>, note ? note : null);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col"
    >
      {criteria.map((c) => (
        <ScoreSlider
          key={c.id}
          criterion={c}
          value={draft.scores[c.id] ?? null}
          onChange={(v) => setScore(c.id, v)}
        />
      ))}

      <div className="mt-5 flex flex-col gap-2">
        {sharedComments ? (
          <CommentField value={draft.note} onChange={(note) => setDraft((d) => ({ ...d, note }))} />
        ) : (
          <NoteField value={draft.note} onChange={(note) => setDraft((d) => ({ ...d, note }))} />
        )}
      </div>

      <div className="mt-4 flex items-baseline justify-between font-mono text-sm text-muted">
        <span>{t('taster.yourTotal')}</span>
        <span className="text-xl font-semibold text-text">
          {total === null ? '–' : formatScore(total, locale)}
        </span>
      </div>

      <button
        type="submit"
        disabled={!complete || submitting}
        className="sticky bottom-3 mt-5 flex h-14 items-center justify-between rounded-sm bg-accent px-5 text-lg font-semibold text-on-accent hover:bg-accent-hover disabled:bg-surface disabled:text-muted"
      >
        {t('taster.submit')}
        <span className="font-mono text-sm">
          {complete
            ? '→'
            : t('taster.scoredCount', { done: filled.length, total: criteria.length })}
        </span>
      </button>
      <span className="sr-only" aria-live="polite">
        {total === null ? '' : `${t('taster.yourTotal')} ${formatNumber(total, locale, 2)}`}
      </span>
    </form>
  );
}

function ScoreSlider({
  criterion,
  value,
  onChange,
}: {
  criterion: CriterionView;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const unscored = value === null;
  const middle = (SCORE_MIN + SCORE_MAX) / 2;

  return (
    <div className="flex flex-col gap-1 border-b border-rule pt-3.5 pb-2.5">
      <div className="flex items-baseline gap-2.5">
        <label htmlFor={id} className="text-lg font-medium">
          {criterion.name}
        </label>
        <span className="font-mono text-sm text-faint">{criterion.weight}%</span>
        <output
          htmlFor={id}
          className={`ml-auto font-mono text-2xl font-semibold ${unscored ? 'text-faint' : 'text-accent'}`}
        >
          {unscored ? '–' : formatNumber(value, locale)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={SCORE_MIN}
        max={SCORE_MAX}
        step={SCORE_STEP}
        value={value ?? middle}
        aria-valuetext={unscored ? t('taster.unscored') : formatNumber(value, locale)}
        onChange={(e) => onChange(Number(e.target.value))}
        // A tap exactly on the resting thumb fires no change event; count it as a score.
        onClick={(e) => unscored && onChange(Number(e.currentTarget.value))}
        className={`h-8 w-full accent-accent ${unscored ? 'opacity-30' : ''}`}
      />
    </div>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="font-medium">
        {t('taster.note')} <span className="font-normal text-muted">— {t('taster.noteHint')}</span>
      </label>
      <textarea
        id={id}
        value={value}
        maxLength={NOTE_MAX}
        rows={3}
        placeholder={t('taster.notePlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        className="resize-none rounded-sm border border-border bg-transparent px-3 py-2.5 text-base text-text placeholder:text-faint focus:border-accent focus-visible:outline-none"
      />
    </>
  );
}

/** A one-line comment the group sees on the big screen after the reveal. */
function CommentField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="font-medium">
        {t('taster.comment')}{' '}
        <span className="font-normal text-muted">— {t('taster.commentHint')}</span>
      </label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={COMMENT_MAX}
        enterKeyHint="done"
        placeholder={t('taster.commentPlaceholder')}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 rounded-sm border border-border bg-transparent px-3 text-base text-text placeholder:text-faint focus:border-accent focus-visible:outline-none"
      />
    </>
  );
}
