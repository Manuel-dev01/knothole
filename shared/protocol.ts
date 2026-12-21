// The chat worker's IPC protocol: JSON frames over the FramedStream pipe
// (renderer ↔ window.bridge ↔ electron/main.js ↔ workers/chat.js).
// This file is the only definition of it. The UI imports these types directly;
// the Bare worker is JavaScript and references them through JSDoc (// @ts-check).

/** The worker's lifecycle. `starting` → `lobby` → `creating` | `joining` → `room`. */
export type WorkerState = 'starting' | 'lobby' | 'creating' | 'joining' | 'room'

/** Sticker drawings a person can pick. Rendered by the UI; only the id travels. */
export type StickerId = 'star' | 'moon' | 'cloud' | 'can' | 'bolt' | 'heart' | 'leaf' | 'flower'

/** Stored on this computer in app-storage/profile.json. */
export interface Profile {
  name: string | null
  sticker: StickerId | null
  color: string | null
}

/** Present once the worker is in a room. */
export interface RoomInfo {
  /** z32 blind-pairing invite; reusable. */
  invite: string
  /** Replicated room name, or null if none was set (rooms made before Phase 4). */
  name: string | null
  /** Hex key of this device's writer core, to tell our own messages apart. */
  writerKey: string
}

/** Written by the sender, so it is untrusted display data. */
export interface MessageInfo {
  name?: string
  /** Sender's clock, ms since epoch. */
  at?: number
  sticker?: string
  color?: string
  /** Sender's writer key (hex). Self-reported until Phase 5 adds member records. */
  writer?: string
}

export interface ChatMessage {
  id: string
  text: string
  info: MessageInfo | null
}

// ---- worker → UI ---------------------------------------------------------------

export interface StateEvent {
  type: 'state'
  state: WorkerState
  profile: Profile
  room: RoomInfo | null
  /** A human-readable problem with the last command, shown where it happened. */
  error: string | null
  /** Swarm suspended by the "Go offline" toggle. */
  offline: boolean
}

export interface MessagesEvent {
  type: 'messages'
  /** Oldest first, sorted by the sender's `info.at`. */
  messages: ChatMessage[]
}

export interface PeersEvent {
  type: 'peers'
  /** Open swarm connections right now. */
  count: number
}

export type WorkerEvent = StateEvent | MessagesEvent | PeersEvent

// ---- UI → worker ---------------------------------------------------------------

export type WorkerCommand =
  | { type: 'get-state' }
  | { type: 'set-profile'; name: string; sticker: StickerId; color: string }
  /** Lobby only. Needs a saved profile name. */
  | { type: 'create-room'; roomName: string }
  /** Lobby only. Needs a saved profile name. */
  | { type: 'join-room'; invite: string }
  /** While joining: stop waiting and go back to the lobby. */
  | { type: 'cancel-join' }
  | { type: 'add-message'; text: string }
  /** Test/demo toggle: suspend or resume the swarm. */
  | { type: 'set-offline'; offline: boolean }

export const STICKERS: readonly StickerId[] = [
  'star',
  'moon',
  'cloud',
  'can',
  'bolt',
  'heart',
  'leaf',
  'flower'
]

/** Sticker background colours (the brand palette). */
export const STICKER_COLORS: readonly string[] = [
  '#FFD23F',
  '#6EDCB0',
  '#7CC4FF',
  '#C8A8FF',
  '#FFB3C7',
  '#FF8A6B'
]

export const MAX_NAME_LENGTH = 40
export const MAX_ROOM_NAME_LENGTH = 60
