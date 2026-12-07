import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { displayImage } from '@beer/shared';

type Props = { url: string | null; alt: string; className?: string };

/**
 * Product photo with a plain placeholder when there is none or it fails to
 * load. Vínbúðin photos come through our cleaning endpoint without their
 * white background, so they sit straight on the dark theme (DESIGN.md §6.3);
 * any other image keeps a light panel behind it.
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
  const { src, transparent } = displayImage(url);
  return (
    <div
      className={`flex shrink-0 items-center justify-center ${
        transparent ? '' : 'bg-[#ffffff] p-2'
      } ${className}`}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(url)}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
}
