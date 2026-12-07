import { useTranslation } from 'react-i18next';
import { PrimaryLinkButton, SecondaryLinkButton } from '../../components/PrimaryButton.tsx';
import { MyTastings } from './MyTastings.tsx';

export function HomePage() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-1 flex-col">
      <h1 className="mt-10 font-display text-6xl leading-[0.9] font-extrabold uppercase sm:text-7xl">
        {t('home.title')}
      </h1>
      <p className="mt-4 max-w-md text-muted">{t('home.intro')}</p>

      <div className="mt-8 flex flex-col gap-3 sm:max-w-sm">
        <PrimaryLinkButton to="/create">{t('home.create')}</PrimaryLinkButton>
        <SecondaryLinkButton to="/join">{t('home.join')}</SecondaryLinkButton>
      </div>

      <MyTastings />
    </div>
  );
}
