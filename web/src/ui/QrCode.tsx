import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * Renders a crisp local QR code as a data-URI SVG/PNG (zero external network calls).
 */
export function QrCode({ value, size = 196, label = "QR code" }: QrCodeProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      color: { dark: "#0B0B0B", light: "#FFFFFF" },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!src) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-[16px] bg-white/10 animate-pulse"
        aria-label={`Loading ${label}`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={label}
      width={size}
      height={size}
      className="rounded-[16px] bg-white p-1.5 shadow-lg"
    />
  );
}
