import { useEffect, useState } from 'react'
import type { ChatMessage, StickerId } from '../../shared/protocol'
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
  lastAt: number
}

/**
 * Everyone else who has written in the room, newest first, from their latest message.
 * Phase 5 replaces this with member records and real presence.
 */
export function peopleFrom(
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
    byKey.set(key, { key, name, lastAt: at, ...stickerFor(name, m.info?.sticker, m.info?.color) })
  }
  return [...byKey.values()].sort((a, b) => b.lastAt - a.lastAt)
}

export function displayName(m: ChatMessage) {
  const name = typeof m.info?.name === 'string' ? m.info.name.trim() : ''
  return name || 'Someone'
}
