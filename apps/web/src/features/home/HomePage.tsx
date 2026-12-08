import { useTranslation } from 'react-i18next';
import { BottleMark } from '../../components/BottleMark.tsx';
import { PrimaryLinkButton, SecondaryLinkButton } from '../../components/PrimaryButton.tsx';
import { pad2 } from '../../lib/format.ts';
import { MyTastings } from './MyTastings.tsx';

type Step = { title: string; text: string };

/** The landing page: what the app is, how a tasting works, and the way in. */
export function HomePage() {
  const { t } = useTranslation();
  const steps = t('home.steps', { returnObjects: true }) as Step[];

  return (
    <div className="flex flex-1 flex-col">
      <section className="mt-10 flex items-end justify-between gap-8 sm:mt-14">
        <div className="flex min-w-0 flex-col">
          <span className="font-mono text-sm tracking-wide text-accent uppercase">
            {t('home.eyebrow')}
          </span>
          <h1 className="mt-3 font-display text-6xl leading-[0.9] font-extrabold uppercase sm:text-8xl">
            {t('home.title')}
          </h1>
          <p className="mt-5 max-w-md text-lg text-text-2">{t('home.intro')}</p>
        </div>
        <BottleMark
          strokeWidth={0.9}
          className="-mr-10 hidden h-60 w-60 shrink-0 text-accent sm:block"
        />
      </section>

      <div className="mt-9 grid gap-3 sm:grid-cols-2">
        <PrimaryLinkButton to="/create">{t('home.create')}</PrimaryLinkButton>
        <SecondaryLinkButton to="/join">{t('home.join')}</SecondaryLinkButton>
      </div>

      <MyTastings />

      <section aria-labelledby="how-heading" className="mt-16">
        <h2 id="how-heading" className="mb-2 font-mono text-sm font-normal text-muted">
          {t('home.howTitle')}
        </h2>
        <ol className="grid border-t border-rule sm:grid-cols-3">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="flex flex-col gap-1.5 border-b border-rule py-5 sm:border-b-0 sm:border-l sm:px-5 sm:first:border-l-0 sm:first:pl-0"
            >
              <span className="font-mono text-sm text-accent">{pad2(i + 1)}</span>
              <span className="font-display text-2xl leading-[1.12] font-extrabold uppercase">
                {step.title}
              </span>
              <span className="text-text-2">{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <footer className="mt-auto pt-16">
        <p className="border-t border-rule pt-4 font-mono text-xs text-faint">{t('home.credit')}</p>
      </footer>
    </div>
  );
}
