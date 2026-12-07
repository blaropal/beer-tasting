import { useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = { url: string | null; alt: string; className?: string };

/**
 * Product photo with a plain placeholder when there is none or it fails to
 * load (Vínbúðin image URLs are derived, not guaranteed; DESIGN.md §6.1).
 * Photos sit on a light panel because product shots have white backgrounds.
 */
export function BeerImage({ url, alt, className = '' }: Props) {
  const { t } = useTranslation();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!url || failedUrl === url) {
    return (
      <div
        role="img"
        aria-label={t('beer.noImage')}
        className={`flex shrink-0 items-end justify-center bg-surface pb-2 font-mono text-xs text-faint ${className}`}
      >
        <span aria-hidden="true">{t('beer.noImage')}</span>
      </div>
    );
  }
  return (
    <div className={`flex shrink-0 items-center justify-center bg-[#ffffff] p-2 ${className}`}>
      <img
        src={url}
        alt={alt}
        loading="lazy"
        onError={() => setFailedUrl(url)}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
}
