// Drawings from the knothole prototype: UI icons, stickers (avatars), the tin cans.
// All decorative SVG is aria-hidden; meaning is always carried by text next to it.
import type { ReactNode } from 'react'
import { STICKERS, STICKER_COLORS, type StickerId } from '../../shared/protocol'

const INK = '#1B1712'
const CREAM = '#FFF3DF'

// ---- UI icons ---------------------------------------------------------------------

function svg(viewBox: string, children: ReactNode, props: Record<string, string | number> = {}) {
  return (
    <svg viewBox={viewBox} fill='none' stroke='currentColor' aria-hidden='true' {...props}>
      {children}
    </svg>
  )
}

export const Icon = {
  plus: () =>
    svg('0 0 16 16', <path d='M8 3v10M3 8h10' />, { strokeWidth: 2.2, strokeLinecap: 'round' }),
  link: () =>
    svg(
      '0 0 16 16',
      <path d='M6.5 9.5l3-3M7 4.5l1.2-1.2a2.5 2.5 0 013.5 3.5L10.5 8M9 11.5l-1.2 1.2a2.5 2.5 0 01-3.5-3.5L5.5 8' />,
      { strokeWidth: 1.9, strokeLinecap: 'round' }
    ),
  send: () =>
    svg('0 0 16 16', <path d='M2.5 8h10M9 4l4 4-4 4' />, {
      strokeWidth: 2.2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    }),
  gear: () =>
    svg(
      '0 0 20 20',
      <>
        <circle cx='10' cy='10' r='2.6' />
        <path d='M10 1.8v2.4M10 15.8v2.4M18.2 10h-2.4M4.2 10H1.8M15.8 4.2l-1.7 1.7M5.9 14.1l-1.7 1.7M15.8 15.8l-1.7-1.7M5.9 5.9L4.2 4.2' />
      </>,
      { strokeWidth: 1.8 }
    ),
  dots: () => (
    <svg viewBox='0 0 20 20' fill='currentColor' aria-hidden='true'>
      <circle cx='4' cy='10' r='1.7' />
      <circle cx='10' cy='10' r='1.7' />
      <circle cx='16' cy='10' r='1.7' />
    </svg>
  ),
  people: () =>
    svg(
      '0 0 20 20',
      <>
        <circle cx='7.5' cy='7' r='3' />
        <path d='M2 17c.6-3 2.8-4.6 5.5-4.6S12.4 14 13 17' />
        <path d='M13 4.3a3 3 0 010 5.4M15 12.6c1.6.5 2.6 2 3 4.4' />
      </>,
      { strokeWidth: 1.8 }
    ),
  rooms: () =>
    svg('0 0 20 20', <path d='M3 5h14M3 10h14M3 15h14' />, {
      strokeWidth: 1.9,
      strokeLinecap: 'round'
    }),
  back: () =>
    svg('0 0 20 20', <path d='M12 4l-6 6 6 6' />, {
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    }),
  info: () =>
    svg(
      '0 0 16 16',
      <>
        <circle cx='8' cy='8' r='6.2' />
        <path d='M8 7.3v4M8 4.8v.1' strokeLinecap='round' />
      </>,
      { strokeWidth: 1.8 }
    ),
  wifiOff: () =>
    svg(
      '0 0 18 18',
      <path d='M2 7a10 10 0 0114 0M4.8 9.8a6 6 0 018.4 0M7.6 12.6a2 2 0 012.8 0M2.5 2.5l13 13' />,
      { strokeWidth: 1.8, strokeLinecap: 'round' }
    ),
  wifi: () =>
    svg(
      '0 0 18 18',
      <path d='M2 7a10 10 0 0114 0M4.8 9.8a6 6 0 018.4 0M7.6 12.6a2 2 0 012.8 0' />,
      { strokeWidth: 1.8, strokeLinecap: 'round' }
    ),
  alone: () =>
    svg(
      '0 0 18 18',
      <>
        <circle cx='9' cy='9' r='6.8' />
        <path d='M9 5.4v4M9 12.4v.1' />
      </>,
      { strokeWidth: 1.8, strokeLinecap: 'round' }
    ),
  alert: () =>
    svg(
      '0 0 16 16',
      <>
        <path d='M8 1.8l6.6 11.6H1.4z' strokeLinejoin='round' />
        <path d='M8 6.3v3.4M8 11.7v.1' />
      </>,
      { strokeWidth: 1.9, strokeLinecap: 'round' }
    ),
  clock: () =>
    svg(
      '0 0 12 12',
      <>
        <circle cx='6' cy='6' r='4.6' />
        <path d='M6 3.6V6l1.6 1.1' strokeLinecap='round' />
      </>,
      { strokeWidth: 1.6 }
    ),
  check: () =>
    svg('0 0 12 12', <path d='M2.3 6.3l2.4 2.4 5-5.3' />, {
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    }),
  update: () =>
    svg('0 0 16 16', <path d='M13 8a5 5 0 11-1.5-3.6M13 2.5v3h-3' />, {
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    })
}

export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox='0 0 30 30' width={size} height={size} aria-hidden='true'>
      <circle cx='15' cy='15' r='11.5' fill='#FFD23F' stroke={INK} strokeWidth='3' />
      <ellipse cx='15' cy='15' rx='4' ry='5' fill={INK} />
    </svg>
  )
}

// ---- Presence / connection --------------------------------------------------------

export type PresenceKind = 'on' | 'away' | 'off'

const PRESENCE_LABEL: Record<PresenceKind, string> = {
  on: 'Online',
  away: 'Away',
  off: 'Offline'
}

/** Shape + word, never colour alone: filled dot, half dot, hollow ring. */
export function Presence({ kind, label }: { kind: PresenceKind; label?: string }) {
  return (
    <span className='pres'>
      <svg viewBox='0 0 12 12' aria-hidden='true'>
        {kind === 'on' && <circle cx='6' cy='6' r='5.2' fill='var(--on)' />}
        {kind === 'away' && (
          <>
            <circle cx='6' cy='6' r='4.6' fill='none' stroke='var(--away)' strokeWidth='1.6' />
            <path d='M6 1.4a4.6 4.6 0 010 9.2z' fill='var(--away)' />
          </>
        )}
        {kind === 'off' && (
          <circle cx='6' cy='6' r='4.3' fill='none' stroke='var(--off)' strokeWidth='1.8' />
        )}
      </svg>
      {label ?? PRESENCE_LABEL[kind]}
    </span>
  )
}

// ---- Stickers ---------------------------------------------------------------------

const STICKER_PATHS: Record<StickerId, ReactNode> = {
  star: <path d='M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z' />,
  moon: <path d='M15.5 3.5a8.5 8.5 0 1 0 5 13.6A9 9 0 0 1 15.5 3.5z' />,
  cloud: <path d='M7 18.5h10a4.2 4.2 0 0 0 .4-8.4 5.4 5.4 0 0 0-10.3-1A4.7 4.7 0 0 0 7 18.5z' />,
  can: (
    <>
      <path d='M7 5.5h10V19a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19z' />
      <path d='M7 9h10M7 16h10' fill='none' />
    </>
  ),
  bolt: <path d='M13.5 2.5L5 13.5h6l-1.5 8 9-11.5h-6z' />,
  heart: (
    <path d='M12 20.5s-8-4.8-8-10.8A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.7c0 6-8 10.8-8 10.8z' />
  ),
  leaf: (
    <>
      <path d='M4.5 19.5C4.5 10 11 4.5 19.5 4.5c0 8.5-5.5 15-15 15z' />
      <path d='M4.5 19.5L12 12' fill='none' />
    </>
  ),
  flower: (
    <>
      <circle cx='12' cy='6.8' r='3.3' />
      <circle cx='17.2' cy='12' r='3.3' />
      <circle cx='12' cy='17.2' r='3.3' />
      <circle cx='6.8' cy='12' r='3.3' />
      <circle cx='12' cy='12' r='2.4' fill={INK} />
    </>
  )
}

export const STICKER_LABEL: Record<StickerId, string> = {
  star: 'Star',
  moon: 'Moon',
  cloud: 'Cloud',
  can: 'Tin can',
  bolt: 'Lightning bolt',
  heart: 'Heart',
  leaf: 'Leaf',
  flower: 'Flower'
}

function hash(text: string) {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

/**
 * Sticker and colour for a person. Peer data is untrusted: unknown ids or colours
 * fall back to a drawing chosen from the name, so everyone always gets one.
 */
export function stickerFor(
  name: string,
  sticker?: string | null,
  color?: string | null
): { sticker: StickerId; color: string } {
  const h = hash(name || '?')
  const s = STICKERS.includes(sticker as StickerId)
    ? (sticker as StickerId)
    : STICKERS[h % STICKERS.length]
  const c =
    typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)
      ? color
      : STICKER_COLORS[h % STICKER_COLORS.length]
  return { sticker: s, color: c }
}

export function Sticker({
  sticker,
  color,
  size = 30
}: {
  sticker: StickerId
  color: string
  size?: number
}) {
  return (
    <span
      className='sticker'
      style={{ ['--s' as string]: `${size}px`, background: color }}
      aria-hidden='true'
    >
      <svg
        viewBox='0 0 24 24'
        fill={CREAM}
        stroke={INK}
        strokeWidth='1.8'
        strokeLinejoin='round'
        strokeLinecap='round'
      >
        {STICKER_PATHS[sticker]}
      </svg>
    </span>
  )
}

// ---- Tin cans: the string is slack (no one), wobbling (looking) or taut ------------

export function Cans({
  mode,
  className = ''
}: {
  mode: 'slack' | 'look' | 'taut'
  className?: string
}) {
  const reduce =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <svg className={'block h-[150px] w-full ' + className} viewBox='0 0 460 150' aria-hidden='true'>
      {mode === 'slack' && (
        <path
          d='M100 104C180 150 280 150 360 104'
          fill='none'
          stroke='#A69883'
          strokeWidth='3'
          strokeDasharray='2 9'
          strokeLinecap='round'
        />
      )}
      {mode === 'look' && (
        <path
          d='M100 100C170 130 290 70 360 100'
          fill='none'
          stroke='#FFD23F'
          strokeWidth='3.5'
          strokeLinecap='round'
        >
          {!reduce && (
            <animate
              attributeName='d'
              dur='1.6s'
              repeatCount='indefinite'
              values='M100 100C170 130 290 70 360 100;M100 100C170 70 290 130 360 100;M100 100C170 130 290 70 360 100'
            />
          )}
        </path>
      )}
      {mode === 'taut' && (
        <path d='M100 100L360 100' stroke='#6EDCB0' strokeWidth='3.5' strokeLinecap='round' />
      )}
      <Can x={74} fill='#6EDCB0' />
      <Can x={386} fill='#FFB3C7' flip />
    </svg>
  )
}

function Can({ x, fill, flip }: { x: number; fill: string; flip?: boolean }) {
  return (
    <g transform={`translate(${x} 40) ${flip ? 'scale(-1 1)' : ''}`}>
      <path
        d='M-26 0h52v62q0 8-8 8h-36q-8 0-8-8z'
        fill={fill}
        stroke={INK}
        strokeWidth='3.5'
        strokeLinejoin='round'
      />
      <ellipse cx='0' cy='0' rx='26' ry='8' fill={CREAM} stroke={INK} strokeWidth='3.5' />
      <path d='M-26 22h52M-26 50h52' stroke={INK} strokeWidth='2.5' opacity='.5' />
    </g>
  )
}

// ---- Lobby card drawings -----------------------------------------------------------

export function DoorDrawing() {
  return (
    <svg viewBox='0 0 200 96' aria-hidden='true'>
      <path
        d='M74 94V22q0-10 10-10h32q10 0 10 10v72'
        fill='#FF5A36'
        stroke={INK}
        strokeWidth='3.5'
        strokeLinejoin='round'
      />
      <rect
        x='80'
        y='26'
        width='40'
        height='15'
        rx='3'
        fill={CREAM}
        stroke={INK}
        strokeWidth='2.5'
      />
      <circle cx='114' cy='60' r='4' fill={INK} />
      <path d='M40 94h120' stroke={INK} strokeWidth='3.5' strokeLinecap='round' />
    </svg>
  )
}

export function PlaneDrawing() {
  return (
    <svg viewBox='0 0 200 96' aria-hidden='true'>
      <path
        d='M30 56L170 12 138 88 98 62z'
        fill={CREAM}
        stroke={INK}
        strokeWidth='3.5'
        strokeLinejoin='round'
      />
      <path
        d='M170 12L98 62l-4 28 18-20'
        fill='none'
        stroke={INK}
        strokeWidth='3.5'
        strokeLinejoin='round'
      />
    </svg>
  )
}
