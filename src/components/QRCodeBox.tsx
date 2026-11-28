import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QRCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QRCodeBox({ value, size = 168, label }: QRCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0A0E17',
        light: '#F8FAFC',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-xs text-slate-500"
      >
        Generating QR...
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div className="p-2.5 bg-slate-50 rounded-xl border border-amber-400/30">
        <img
          src={dataUrl}
          alt={label || 'Session QR Code'}
          width={size}
          height={size}
          className="block rounded-md"
        />
      </div>
      {label && <span className="text-xs text-slate-400">{label}</span>}
    </div>
  );
}
