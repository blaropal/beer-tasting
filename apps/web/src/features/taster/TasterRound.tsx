import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CriterionView, TasterRound as Round, TasterSnapshot } from '@beer/shared';
import { BeerImage } from '../../components/BeerImage.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { errorMessage } from '../../lib/errors.ts';
import { formatNumber, formatScore } from '../../lib/format.ts';
import type { RoomConnection } from '../../lib/socket.ts';
import { useCommand } from '../../lib/useCommand.ts';
import { ScoreForm } from './ScoreForm.tsx';
import { saveSheetDraft } from './sheetDraft.ts';

type Props = { snapshot: TasterSnapshot; command: RoomConnection['command'] };

/** The taster's phone during a round (mockups "Phone · Scoring" / "Round result"). */
export function TasterRound({ snapshot, command }: Props) {
  const { t } = useTranslation();
  const round = snapshot.round;
  const runner = useCommand(command);
  const [editing, setEditing] = useState(false);
  // Leave edit mode when a new round arrives.
  const [editingRound, setEditingRound] = useState<number | null>(null);
  if (round && editingRound !== round.index) {
    setEditingRound(round.index);
    setEditing(false);
  }

  if (!round) {
    return <p className="mt-10 text-lg">{t('taster.waitingNext')}</p>;
  }

  async function submit(scores: Record<string, number>, note: string | null) {
    const ok = await runner.run('taster:submitSheet', {
      roundIndex: round!.index,
      scores,
      ...(note !== null && { note }),
    });
    if (ok) {
      saveSheetDraft(snapshot.room.code, round!.index, null);
      setEditing(false);
    }
  }

  return (
    <div className="flex flex-col">
      <BeerHeader round={round} />
      {round.reopened && round.status === 'OPEN' && (
        <p role="status" className="mt-4 border-l-2 border-accent pl-3 text-text-2">
          {t('taster.reopened')}
        </p>
      )}

      {round.status === 'REVEALED' ? (
        <RoundResultView
          round={round}
          criteria={snapshot.criteria}
          shared={snapshot.room.sharedComments}
        />
      ) : round.mySheet && !editing ? (
        <Submitted round={round} criteria={snapshot.criteria} onEdit={() => setEditing(true)} />
      ) : (
        <ScoreForm
          key={round.index}
          code={snapshot.room.code}
          round={round}
          criteria={snapshot.criteria}
          submitting={runner.pending !== null}
          sharedComments={snapshot.room.sharedComments}
          onSubmit={(scores, note) => void submit(scores, note)}
        />
      )}

      {runner.error && (
        <p role="alert" className="mt-3 text-accent">
          {errorMessage(t, runner.error)}
        </p>
      )}
    </div>
  );
}

function BeerHeader({ round }: { round: Round }) {
  const locale = useLocale();
  const { beer } = round;
  const meta = [
    beer.brewery,
    beer.style,
    beer.abv !== null && `${formatNumber(beer.abv, locale)}%`,
    beer.volumeMl !== null && `${beer.volumeMl} ml`,
  ].filter(Boolean);
  return (
    <div className="mt-5 flex items-center gap-4 border-b border-rule pb-4">
      {beer.imageUrl && (
        <BeerImage key={beer.imageUrl} url={beer.imageUrl} alt="" className="h-28 w-16" />
      )}
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="font-display text-5xl leading-[1.02] font-extrabold uppercase">
          {beer.name}
        </h1>
        {meta.length > 0 && <span className="text-muted">{meta.join(' — ')}</span>}
      </div>
    </div>
  );
}

function SheetTable({
  criteria,
  mine,
  group,
}: {
  criteria: CriterionView[];
  mine: Record<string, number>;
  group?: Record<string, number | null>;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="font-mono text-sm text-muted">
          <th scope="col" className="pb-2 text-left font-normal">
            {t('taster.criterion')}
          </th>
          <th scope="col" className="w-16 pb-2 text-right font-normal">
            {t('taster.you')}
          </th>
          {group && (
            <th scope="col" className="w-16 pb-2 text-right font-normal">
              {t('taster.group')}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {criteria.map((c) => {
          const g = group?.[c.id];
          return (
            <tr key={c.id} className="h-11 border-t border-rule">
              <th scope="row" className="text-left font-normal">
                {c.name}
              </th>
              <td className="text-right font-mono font-semibold text-accent">
                {mine[c.id] === undefined ? '–' : formatNumber(mine[c.id]!, locale)}
              </td>
              {group && (
                <td className="text-right font-mono text-text-2">
                  {g === null || g === undefined ? '–' : formatNumber(g, locale)}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Submitted({
  round,
  criteria,
  onEdit,
}: {
  round: Round;
  criteria: CriterionView[];
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const sheet = round.mySheet!;
  return (
    <div className="mt-6 flex flex-col gap-5">
      <div>
        <h2 className="font-display text-4xl font-extrabold uppercase">{t('taster.submitted')}</h2>
        <p className="mt-1 text-text-2">{t('taster.waitingReveal')}</p>
      </div>
      <SheetTable criteria={criteria} mine={sheet.scores} />
      <div className="flex items-baseline justify-between font-mono text-sm text-muted">
        <span>{t('taster.yourTotal')}</span>
        <span className="text-xl font-semibold text-text">{formatScore(sheet.total, locale)}</span>
      </div>
      {sheet.note && <p className="text-text-2">{sheet.note}</p>}
      <button
        type="button"
        onClick={onEdit}
        className="h-12 rounded-sm border border-border font-medium hover:border-text-2"
      >
        {t('taster.edit')}
      </button>
    </div>
  );
}

function RoundResultView({
  round,
  criteria,
  shared,
}: {
  round: Round;
  criteria: CriterionView[];
  shared: boolean;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const result = round.result!;
  const sheet = round.mySheet;
  return (
    <div className="mt-6 flex flex-col gap-5">
      <div className="flex border-y border-rule">
        <div className="flex flex-1 flex-col gap-0.5 py-3.5">
          <span className="font-mono text-sm text-muted">{t('taster.you')}</span>
          <span className="font-display text-7xl leading-[0.9] font-extrabold text-accent">
            {sheet ? formatScore(sheet.total, locale) : '–'}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 border-l border-rule py-3.5 pl-5">
          <span className="font-mono text-sm text-muted">
            {t('taster.groupCount', { count: result.sheetCount })}
          </span>
          <span className="font-display text-7xl leading-[0.9] font-extrabold">
            {result.score === null ? '–' : formatScore(result.score, locale)}
          </span>
        </div>
      </div>
      {sheet && (
        <SheetTable criteria={criteria} mine={sheet.scores} group={result.criterionAverages} />
      )}
      {sheet?.note && (
        <div className="border-t border-rule pt-3">
          <span className="font-mono text-sm text-muted">
            {shared ? t('taster.yourComment') : t('taster.yourNote')}
          </span>
          <p className="mt-1">{sheet.note}</p>
        </div>
      )}
      <p className="text-muted">{t('taster.bigScreen')}</p>
    </div>
  );
}
