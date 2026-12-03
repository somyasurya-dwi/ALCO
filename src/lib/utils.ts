import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function mgLToBac100ml(mgPerL: number | null | undefined): string {
  if (mgPerL === null || mgPerL === undefined || Number.isNaN(mgPerL)) return '—';
  return `${(mgPerL * 210).toFixed(1)} mg/100 mL`;
}

export function formatMgL(mgPerL: number | null | undefined): string {
  if (mgPerL === null || mgPerL === undefined || Number.isNaN(mgPerL)) return '—';
  return `${mgPerL.toFixed(3)} mg/L`;
}

export function formatIstTime(isoOrStr: string): string {
  if (!isoOrStr) return '—';
  // Stored timestamps are already formatted in IST 24-hour (YYYY-MM-DD HH:mm:ss)
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(isoOrStr)) {
    return isoOrStr.slice(11, 19);
  }
  const d = new Date(isoOrStr);
  if (Number.isNaN(d.getTime())) return isoOrStr;
  return d.toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' });
}

export function formatIstDateTime(isoOrStr: string): string {
  if (!isoOrStr) return '—';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(isoOrStr)) return `${isoOrStr} IST`;
  const d = new Date(isoOrStr);
  if (Number.isNaN(d.getTime())) return isoOrStr;
  return (
    d.toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata'
    }) + ' IST'
  );
}
