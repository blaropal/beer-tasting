import QRCode from 'qrcode';
import { useMemo } from 'react';

type Props = { value: string; size: number; label: string };

/** QR code as one SVG path: dark modules on the light text colour, with a quiet zone. */
export function QrCode({ value, size, label }: Props) {
  const { d, total } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const margin = 2;
    let path = '';
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.get(y, x)) path += `M${x + margin} ${y + margin}h1v1h-1z`;
      }
    }
    return { d: path, total: modules.size + margin * 2 };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="shrink-0"
    >
      <rect width={total} height={total} fill="var(--color-text)" />
      <path d={d} fill="var(--color-bg)" />
    </svg>
  );
}
