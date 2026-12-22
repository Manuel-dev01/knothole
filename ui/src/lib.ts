import { useEffect, useState } from 'react'
import type { ChatMessage, Member, PresenceState, StickerId } from '../../shared/protocol'
import { stickerFor } from './art'

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setMatches(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return matches
}

export function formatTime(at: number | undefined) {
  if (!at || !Number.isFinite(at)) return ''
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function dayLabel(at: number | undefined) {
  if (!at || !Number.isFinite(at)) return 'Earlier'
  const d = new Date(at)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
}

/** True if this device wrote the message. Old messages without a writer key fall back to the name. */
export function isMine(m: ChatMessage, writerKey: string | undefined, myName: string | null) {
  if (m.info?.writer) return m.info.writer === writerKey
  return !!myName && m.info?.name === myName
}

export interface Person {
  key: string
  name: string
  sticker: StickerId
  color: string
  /** When they last wrote (their clock), 0 if never. */
  lastAt: number
  /** null for someone known only from messages (no member record, e.g. an older version). */
  state: PresenceState | null
  lastSeen: number | null
}

/**
 * Everyone else in the room: member records (with presence) first, then anyone who has
 * only written messages. Connected people come first, then most recent writers.
 */
export function peopleOf(
  members: Member[],
  messages: ChatMessage[],
  writerKey: string | undefined,
  myName: string | null
): Person[] {
  const authors = new Map(peopleFrom(messages, writerKey, myName).map((p) => [p.key, p]))
  const out: Person[] = []
  for (const m of members) {
    if (m.you) continue
    const wrote = authors.get(m.writerKey)
    authors.delete(m.writerKey)
    out.push({
      key: m.writerKey,
      name: m.name,
      ...stickerFor(m.name, m.sticker, m.color),
      lastAt: wrote?.lastAt ?? 0,
      state: m.state,
      lastSeen: m.lastSeen
    })
  }
  out.push(...authors.values())
  const rank = (p: Person) => (p.state === 'online' ? 0 : p.state === 'away' ? 1 : 2)
  return out.sort((a, b) => rank(a) - rank(b) || b.lastAt - a.lastAt)
}

/** "412 ms", "3.4 s", "2 min": a measured duration, shortened for display. */
export function formatMs(ms: number) {
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min`
  return `${(ms / 3_600_000).toFixed(1)} h`
}

/** "14:02", or "14:02, yesterday" when not today. */
export function whenLabel(at: number) {
  const day = dayLabel(at)
  return formatTime(at) + (day === 'Today' ? '' : ', ' + day.toLowerCase())
}

/**
 * Everyone else who has written in the room, newest first, from their latest message.
 * peopleOf() uses it for authors with no member record (e.g. messages written before member records existed).
 */
function peopleFrom(
  messages: ChatMessage[],
  writerKey: string | undefined,
  myName: string | null
): Person[] {
  const byKey = new Map<string, Person>()
  for (const m of messages) {
    if (isMine(m, writerKey, myName)) continue
    const name = displayName(m)
    const key = m.info?.writer || 'name:' + name
    const at = m.info?.at ?? 0
    const prev = byKey.get(key)
    if (prev && prev.lastAt > at) continue
    byKey.set(key, {
      key,
      name,
      lastAt: at,
      state: null,
      lastSeen: null,
      ...stickerFor(name, m.info?.sticker, m.info?.color)
    })
  }
  return [...byKey.values()].sort((a, b) => b.lastAt - a.lastAt)
}

export function displayName(m: ChatMessage) {
  const name = typeof m.info?.name === 'string' ? m.info.name.trim() : ''
  return name || 'Someone'
}
