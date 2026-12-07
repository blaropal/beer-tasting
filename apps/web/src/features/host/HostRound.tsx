import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { BeerView, HostRound as HostRoundData, HostSnapshot } from '@beer/shared';
import { useLocale } from '../../hooks/useLocale.ts';
import { formatNumber, formatScore, pad2 } from '../../lib/format.ts';
import type { RoomConnection } from '../../lib/socket.ts';
import { useCommand } from '../../lib/useCommand.ts';
import { errorMessage } from '../../lib/errors.ts';

type Props = { snapshot: HostSnapshot; command: RoomConnection['command'] };

/** The dashboard while the tasting is under way (mockups "Round open" / "Round revealed"). */
export function HostRound({ snapshot, command }: Props) {
  const { t } = useTranslation();
  const tasting = snapshot.tasting;
  const round = tasting?.round;
  const runner = useCommand(command);
  if (!tasting || !round) return null;
  const beer = snapshot.beers.find((b) => b.id === round.beerId);

  return (
    <div className="flex flex-1 flex-col">
      {round.status === 'OPEN' && beer ? (
        <RoundOpen snapshot={snapshot} round={round} beer={beer} runner={runner} />
      ) : (
        <RoundRevealed snapshot={snapshot} round={round} beer={beer} runner={runner} />
      )}
      {runner.error && (
        <p role="alert" className="pt-3 text-accent">
          {errorMessage(t, runner.error)}
        </p>
      )}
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

function RoundOpen({ snapshot, round, beer, runner }: RoundProps & { beer: BeerView }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const active = snapshot.participants.filter((p) => !p.removed);
  const submitted = new Set(round.submittedBy);
  const missing = active.filter((p) => !submitted.has(p.id)).length;
  const position = snapshot.tasting?.progress?.position ?? round.index + 1;
  const reveal = (force: boolean) =>
    void runner.run('host:reveal', { roundIndex: round.index, force });

  return (
    <main className="flex flex-1 flex-col gap-10 pt-8 lg:flex-row lg:gap-0">
      <section className="flex min-w-0 flex-col lg:flex-1 lg:pr-14">
        <span className="font-mono text-sm text-muted">No. {pad2(position)}</span>
        <h1 className="mt-2 font-display text-7xl leading-[0.88] font-extrabold uppercase lg:text-[8.25rem]">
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
                className={`flex min-h-12 items-center border-t border-rule ${p.online ? '' : 'text-faint'}`}
              >
                <span className="text-xl font-medium">{p.displayName}</span>
                <span className={`ml-auto font-mono text-sm ${done ? 'text-text' : 'text-faint'}`}>
                  {done ? t('host.submitted') : p.online ? t('host.scoring') : t('host.offline')}
                </span>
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
          <h1 className="mt-1 font-display text-6xl leading-[0.92] font-extrabold uppercase lg:text-8xl">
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
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-right align-bottom text-muted">
                  <th scope="col" className="pb-2 text-left font-medium">
                    {t('host.taster')}
                  </th>
                  {snapshot.criteria.map((c) => (
                    <th key={c.id} scope="col" className="px-2 pb-2 font-medium">
                      {c.name}
                      <br />
                      <span className="font-mono text-xs text-faint">{c.weight}%</span>
                    </th>
                  ))}
                  <th scope="col" className="pb-2 pl-2 font-semibold text-text">
                    {t('host.total')}
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono text-xl">
                {result.sheets.map((s) => (
                  <tr key={s.participantId} className="h-13 border-t border-rule text-right">
                    <th scope="row" className="text-left font-sans font-medium">
                      {nameOf(s.participantId)}
                    </th>
                    {snapshot.criteria.map((c) => (
                      <td key={c.id} className="px-2">
                        {s.scores[c.id] === undefined ? '–' : formatNumber(s.scores[c.id]!, locale)}
                      </td>
                    ))}
                    <td className="pl-2 font-semibold">{formatScore(s.total, locale)}</td>
                  </tr>
                ))}
                {missing.map((p) => (
                  <tr key={p.id} className="h-13 border-t border-rule text-right text-faint">
                    <th scope="row" className="text-left font-sans font-medium">
                      {p.displayName}
                    </th>
                    {snapshot.criteria.map((c) => (
                      <td key={c.id} className="px-2">
                        –
                      </td>
                    ))}
                    <td className="pl-2">–</td>
                  </tr>
                ))}
                <tr className="h-15 border-t-2 border-text text-right">
                  <th scope="row" className="text-left font-sans font-semibold">
                    {t('host.average')}
                  </th>
                  {snapshot.criteria.map((c) => {
                    const avg = result.criterionAverages[c.id];
                    return (
                      <td key={c.id} className="px-2">
                        {avg === null || avg === undefined ? '–' : formatNumber(avg, locale)}
                      </td>
                    );
                  })}
                  <td className="pl-2 font-semibold text-accent">
                    {result.score === null ? '–' : formatScore(result.score, locale)}
                  </td>
                </tr>
              </tbody>
            </table>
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
