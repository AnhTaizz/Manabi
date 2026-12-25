import { t } from '../i18n/vi'

const LOCALE = 'vi-VN'

/** A stopwatch reading in Vietnamese notation: 9,4 or 1:05,2. */
export function formatMs(ms: number): string {
  const total = Math.max(0, ms)
  const minutes = Math.floor(total / 60000)
  const seconds = Math.floor((total % 60000) / 1000)
  const tenths = Math.floor((total % 1000) / 100)
  return minutes > 0
    ? `${minutes}:${String(seconds).padStart(2, '0')},${tenths}`
    : `${seconds},${tenths}`
}

export function formatNumber(value: number): string {
  return value.toLocaleString(LOCALE)
}

/** A share from 0 to 100, with at most one decimal: 33,3%. */
export function formatPercent(value: number): string {
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: 1 })}%`
}

export function formatRelative(timestamp: number, now = Date.now()): string {
  const diff = now - timestamp
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return t.time.now
  if (diff < hour) return t.time.minutes(Math.floor(diff / minute))
  if (diff < day) return t.time.hours(Math.floor(diff / hour))
  if (diff < 7 * day) return t.time.days(Math.floor(diff / day))
  return new Date(timestamp).toLocaleDateString(LOCALE)
}
