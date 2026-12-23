/**
 * An open book whose two pages read as an M. Kept in step with
 * public/favicon.svg; the tile behind it is what carries it on either theme.
 */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#4255ff" />
      <path d="M6 8.5 15 13v12.5L6 21z" fill="#fff" />
      <path d="M26 8.5 17 13v12.5l9-4.5z" fill="#c3caff" />
    </svg>
  )
}
