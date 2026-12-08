import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  BeerView,
  HostRound as HostRoundData,
  HostSnapshot,
  ParticipantView,
} from '@beer/shared';
import { BeerImage } from '../../components/BeerImage.tsx';
import { CancelTasting } from '../../components/CancelTasting.tsx';
import { ScoreSheetTable } from '../../components/ScoreSheetTable.tsx';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatNumber, formatScore, pad2 } from '../../lib/format.ts';
import type { RoomConnection } from '../../lib/socket.ts';
import { useCommand } from '../../lib/useCommand.ts';
import { errorMessage } from '../../lib/errors.ts';
import { TasterActions } from './TasterActions.tsx';

type Props = {
  snapshot: HostSnapshot;
  command: RoomConnection['command'];
  onRelink: (participant: ParticipantView) => void;
};

/** The dashboard while the tasting is under way (mockups "Round open" / "Round revealed"). */
export function HostRound({ snapshot, command, onRelink }: Props) {
  const { t } = useTranslation();
  const tasting = snapshot.tasting;
  const round = tasting?.round;
  const runner = useCommand(command);
  if (!tasting || !round) return null;
  const beer = snapshot.beers.find((b) => b.id === round.beerId);

  return (
    <div className="flex flex-1 flex-col">
      {round.status === 'OPEN' && beer ? (
        <RoundOpen
          snapshot={snapshot}
          round={round}
          beer={beer}
          runner={runner}
          onRelink={onRelink}
        />
      ) : (
        <RoundRevealed snapshot={snapshot} round={round} beer={beer} runner={runner} />
      )}
      {runner.error && (
        <p role="alert" className="pt-3 text-accent">
          {errorMessage(t, runner.error)}
        </p>
      )}
      <LineupPanel snapshot={snapshot} round={round} runner={runner} />
      <ProgressStrip snapshot={snapshot} />
    </div>
  );
}

type Runner = ReturnType<typeof useCommand>;
type RoundProps = { snapshot: HostSnapshot; round: HostRoundData; runner: Runner };

function BeerSpecs({ beer }: { beer: BeerView }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const specs = [
    beer.style && { label: t('beer.style'), value: beer.style },
    beer.abv !== null && { label: t('beer.abv'), value: `${formatNumber(beer.abv, locale)}%` },
    beer.volumeMl !== null && { label: t('beer.volume'), value: `${beer.volumeMl} ml` },
    beer.country && { label: t('beer.country'), value: beer.country },
  ].filter((s): s is { label: string; value: string } => Boolean(s));
  if (specs.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 border-t border-rule sm:grid-cols-4">
      {specs.map((s) => (
        <div key={s.label} className="flex flex-col gap-1 py-3">
          <dt className="font-mono text-sm text-muted">{s.label}</dt>
          <dd className="m-0 text-2xl font-medium">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RoundOpen({
  snapshot,
  round,
  beer,
  runner,
  onRelink,
}: RoundProps & { beer: BeerView; onRelink: (p: ParticipantView) => void }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);
  const active = snapshot.participants.filter((p) => !p.removed);
  const submitted = new Set(round.submittedBy);
  const missing = active.filter((p) => !submitted.has(p.id)).length;
  const position = snapshot.tasting?.progress?.position ?? round.index + 1;
  const reveal = (force: boolean) =>
    void runner.run('host:reveal', { roundIndex: round.index, force });

  return (
    <main className="flex flex-1 flex-col gap-10 pt-8 lg:flex-row lg:gap-0">
      <section className="flex min-w-0 gap-10 lg:flex-1 lg:pr-14">
        {beer.imageUrl && (
          <BeerImage
            key={beer.imageUrl}
            url={beer.imageUrl}
            alt={beer.name}
            className="hidden w-40 self-stretch md:flex lg:w-48"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-mono text-sm text-muted">No. {pad2(position)}</span>
          <h1
            className={`mt-2 pt-[0.14em] font-display leading-[1.02] font-extrabold uppercase ${
              beer.name.length > 18 ? 'text-6xl lg:text-8xl' : 'text-7xl lg:text-[8.25rem]'
            }`}
          >
            {beer.name}
          </h1>
          {beer.brewery && <span className="mt-4 text-2xl text-text-2">{beer.brewery}</span>}
          <div className="flex-1" />
          <div className="mt-8">
            <BeerSpecs beer={beer} />
            {beer.description && (
              <p className="border-t border-rule pt-3 text-lg text-muted">{beer.description}</p>
            )}
          </div>
        </div>
      </section>

      <aside className="flex flex-col lg:w-[25rem] lg:shrink-0 lg:border-l lg:border-rule lg:pl-12">
        <div className="flex items-baseline justify-between pb-3">
          <h2 className="font-display text-4xl font-extrabold uppercase">{t('host.scored')}</h2>
          <span className="font-mono text-2xl font-semibold">
            {active.length - missing}/{active.length}
          </span>
        </div>
        <ul className="border-b border-rule">
          {active.map((p) => {
            const done = submitted.has(p.id);
            return (
              <li
                key={p.id}
                className={`flex min-h-12 flex-wrap items-center border-t border-rule ${p.online ? '' : 'text-faint'}`}
              >
                <button
                  type="button"
                  aria-expanded={managing === p.id}
                  aria-label={t('host.manageLabel', { name: p.displayName })}
                  onClick={() => setManaging((m) => (m === p.id ? null : p.id))}
                  className="min-h-11 text-left text-xl font-medium"
                >
                  {p.displayName}
                </button>
                <span className={`ml-auto font-mono text-sm ${done ? 'text-text' : 'text-faint'}`}>
                  {done ? t('host.submitted') : p.online ? t('host.scoring') : t('host.offline')}
                </span>
                {managing === p.id && (
                  <span className="flex w-full justify-end pb-2">
                    <TasterActions
                      participant={p}
                      onRelink={() => onRelink(p)}
                      onRemove={() => {
                        setManaging(null);
                        void runner.run('host:removeParticipant', { participantId: p.id });
                      }}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex-1" />
        <div className="flex flex-col gap-2 pt-6">
          {snapshot.tasting?.allSubmitted ? (
            <button
              type="button"
              onClick={() => reveal(false)}
              disabled={runner.pending !== null}
              className="flex h-16 items-center justify-between rounded-sm bg-accent px-5 text-xl font-semibold text-on-accent hover:bg-accent-hover"
            >
              {t('host.allIn')}
              <span aria-hidden="true">→</span>
            </button>
          ) : confirming ? (
            <div className="flex flex-col gap-2">
              <span>{t('host.revealEarlyConfirm', { count: missing })}</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    reveal(true);
                  }}
                  className="h-12 flex-1 rounded-sm bg-accent font-semibold text-on-accent"
                >
                  {t('host.revealYes')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="h-12 rounded-sm border border-border px-4"
                >
                  {t('host.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={round.submittedBy.length === 0}
              className="flex h-16 items-center justify-between rounded-sm border border-accent px-5 text-lg font-semibold text-accent disabled:border-border disabled:text-faint"
            >
              {t('host.revealNow')}
              <span className="font-mono text-sm">{t('host.missing', { count: missing })}</span>
            </button>
          )}
          {round.submittedBy.length === 0 && !snapshot.tasting?.allSubmitted && (
            <span className="font-mono text-sm text-muted">{t('host.nobodyYet')}</span>
          )}
        </div>
      </aside>
    </main>
  );
}

function RoundRevealed({ snapshot, round, beer, runner }: RoundProps & { beer?: BeerView }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const tasting = snapshot.tasting!;
  const result = round.result;
  const nextUp = snapshot.beers.find((b) => b.id === tasting.nextUpBeerId);
  const nameOf = (id: string) => snapshot.participants.find((p) => p.id === id)?.displayName ?? '—';
  const scored = new Set(result?.sheets.map((s) => s.participantId));
  const missing = snapshot.participants.filter((p) => !p.removed && !scored.has(p.id));
  const position = tasting.progress?.position ?? round.index + 1;
  const busy = runner.pending !== null;

  return (
    <>
      <main className="flex flex-1 flex-col gap-10 pt-8 lg:flex-row lg:gap-0">
        <section className="flex flex-col lg:w-[27.5rem] lg:shrink-0 lg:pr-12">
          <span className="font-mono text-sm text-muted">No. {pad2(position)}</span>
          <h1
            className={`mt-1 pt-[0.14em] font-display leading-[1.02] font-extrabold uppercase ${
              (beer?.name.length ?? 0) > 18 ? 'text-5xl lg:text-6xl' : 'text-6xl lg:text-8xl'
            }`}
          >
            {beer?.name}
          </h1>
          <span className="mt-3 text-lg text-muted">
            {[beer?.brewery, beer?.style].filter(Boolean).join(' — ')}
          </span>
          <div className="flex-1" />
          {round.status === 'SKIPPED' ? (
            <p className="mt-8 font-mono text-muted">{t('host.skipped')}</p>
          ) : (
            <>
              <span className="mt-8 font-display text-[9rem] leading-[0.8] font-extrabold text-accent lg:text-[14rem]">
                {result?.score === null || result === null
                  ? '—'
                  : formatScore(result.score, locale)}
              </span>
              <span className="mt-4 font-mono text-sm text-muted">
                {t('host.averageOf', { count: result?.sheetCount ?? 0 })}
                {missing.length > 0 &&
                  ` ${t('host.didNotScore', { names: missing.map((p) => p.displayName).join(', ') })}`}
              </span>
            </>
          )}
        </section>

        {result && (
          <section className="min-w-0 overflow-x-auto lg:flex-1 lg:border-l lg:border-rule lg:pl-12">
            <ScoreSheetTable
              criteria={snapshot.criteria}
              sheets={result.sheets}
              nameOf={nameOf}
              missing={missing}
              criterionAverages={result.criterionAverages}
              score={result.score}
            />
          </section>
        )}
      </main>

      <footer className="mt-8 flex flex-wrap items-center gap-4 border-t border-rule pt-5">
        {nextUp && (
          <>
            <span className="font-mono text-sm text-muted">{t('host.nextUp')}</span>
            <span className="text-xl font-medium">
              {nextUp.name}
              {nextUp.brewery && (
                <span className="font-normal text-muted"> — {nextUp.brewery}</span>
              )}
            </span>
          </>
        )}
        <span className="flex-1" />
        {round.status === 'REVEALED' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runner.run('host:reopen', { roundIndex: round.index })}
            className="h-14 rounded-sm border border-border px-5 font-medium hover:border-text-2"
          >
            {t('host.reopen')}
          </button>
        )}
        {tasting.remainingCount > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runner.run('host:nextBeer', { roundIndex: round.index })}
            className="flex h-14 w-60 items-center justify-between rounded-sm bg-accent px-5 text-lg font-semibold text-on-accent hover:bg-accent-hover"
          >
            {t('host.nextBeer')}
            <span aria-hidden="true">→</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !tasting.canRevealFinal}
            onClick={() => void runner.run('host:revealFinal')}
            className="flex h-14 items-center justify-between gap-6 rounded-sm bg-accent px-5 text-lg font-semibold text-on-accent hover:bg-accent-hover"
          >
            {t('host.revealFinal')}
            <span aria-hidden="true">→</span>
          </button>
        )}
      </footer>
    </>
  );
}

function ProgressStrip({ snapshot }: { snapshot: HostSnapshot }) {
  const progress = snapshot.tasting?.progress;
  if (!progress) return null;
  return (
    <ol
      aria-hidden="true"
      className="mt-6 grid gap-2"
      style={{ gridTemplateColumns: `repeat(${progress.total}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: progress.total }, (_, i) => {
        const n = i + 1;
        const state = n < progress.position ? 'done' : n === progress.position ? 'now' : 'next';
        return (
          <li
            key={n}
            className={`border-t-[3px] pt-2 font-mono text-xs ${
              state === 'now'
                ? 'border-accent text-text'
                : state === 'done'
                  ? 'border-faint text-faint'
                  : 'border-rule text-faint'
            }`}
          >
            {pad2(n)}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Beers still to taste, each skippable, plus "End tasting now"
 * (DESIGN.md §3.3 steps 9 and 11). Folded away by default.
 */
function LineupPanel({ snapshot, round, runner }: RoundProps) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState<string | null>(null);
  const current = snapshot.beers.find((b) => b.id === round.beerId);
  const remaining = snapshot.beers.filter(
    (b) => !b.skipped && (b.tastingPosition ?? 0) > (current?.tastingPosition ?? 0),
  );
  const busy = runner.pending !== null;

  return (
    <details className="mt-6 border-t border-rule">
      <summary className="flex min-h-12 cursor-pointer items-center font-mono text-sm text-muted">
        {t('host.lineupPanel', { count: remaining.length })}
      </summary>
      {remaining.length === 0 ? (
        <p className="pb-3 text-muted">{t('host.noRemaining')}</p>
      ) : (
        <ol className="border-b border-rule">
          {remaining.map((beer) => (
            <li key={beer.id} className="flex min-h-12 items-center gap-4 border-t border-rule">
              <span className="font-medium">{beer.name}</span>
              {beer.brewery && <span className="text-sm text-muted">{beer.brewery}</span>}
              <span className="flex-1" />
              {confirm === beer.id ? (
                <span className="flex items-center gap-3">
                  <span className="text-text-2">{t('host.skipConfirm', { name: beer.name })}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirm(null);
                      void runner.run('host:skipUpcoming', { beerId: beer.id });
                    }}
                    className="min-h-11 font-medium text-accent"
                  >
                    {t('host.skipYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirm(null)}
                    className="min-h-11 text-muted hover:text-text"
                  >
                    {t('host.cancel')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirm(beer.id)}
                  aria-label={`${t('host.skip')} ${beer.name}`}
                  className="min-h-11 text-sm text-muted hover:text-text"
                >
                  {t('host.skip')}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {remaining.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 py-4">
          {confirm === 'end' ? (
            <>
              <span className="text-text-2">{t('host.endConfirm')}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirm(null);
                  void runner.run('host:endTasting', { roundIndex: round.index });
                }}
                className="h-11 rounded-sm bg-accent px-4 font-semibold text-on-accent"
              >
                {t('host.endYes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="min-h-11 text-muted hover:text-text"
              >
                {t('host.cancel')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={round.status === 'OPEN'}
                onClick={() => setConfirm('end')}
                className="h-11 rounded-sm border border-border px-4 font-medium hover:border-text-2 disabled:text-faint"
              >
                {t('host.endTasting')}
              </button>
              {round.status === 'OPEN' && (
                <span className="text-sm text-muted">{t('host.endNeedsReveal')}</span>
              )}
            </>
          )}
        </div>
      )}
      <CancelTasting
        code={snapshot.room.code}
        name={snapshot.room.name}
        className="border-t border-rule py-4"
      />
    </details>
  );
}
