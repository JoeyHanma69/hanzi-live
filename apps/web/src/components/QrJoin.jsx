import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

const copy = {
  alt: (url) => `QR code to join: ${url}`,
};

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** QR code that opens the join page with the room code filled in. Dark squares on chalk, so every phone can scan it. */
export function QrJoin({ url, size = 280 }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    // Colours come from the design tokens, so there is no second copy of the hex values here.
    QRCode.toDataURL(url, { width: size, margin: 2, color: { dark: token('--board'), light: token('--chalk') } })
      .then(setSrc)
      .catch(() => setSrc(''));
  }, [url, size]);

  return src ? <img src={src} width={size} height={size} alt={copy.alt(url)} className="qr" /> : null;
}
