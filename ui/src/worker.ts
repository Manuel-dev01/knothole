// The one connection to the chat worker: subscribes to window.bridge and feeds a
// reducer. Components get state and a typed send(); nothing else talks to the bridge.
import { useEffect, useReducer, useCallback } from 'react'
import type {
  ChatMessage,
  Member,
  Profile,
  RoomInfo,
  WorkerCommand,
  WorkerEvent,
  WorkerState
} from '../../shared/protocol'

export const CHAT_WORKER = '/workers/chat.js'
export const UPDATER_WORKER = '/workers/main.js'

export interface ChatState {
  state: WorkerState
  profile: Profile
  room: RoomInfo | null
  error: string | null
  offline: boolean
  messages: ChatMessage[]
  /** Messages from this device that no peer holds yet. */
  queued: number
  /** Member records with this device's view of their presence. */
  members: Member[]
  peers: number
  /** The worker process exited; nothing restarts it. */
  crashed: boolean
  /** The updater has a new version staged. */
  updateReady: boolean
}

type Action =
  | { type: 'event'; event: WorkerEvent }
  | { type: 'crashed' }
  | { type: 'update-ready' }
  | { type: 'clear-error' }

const initial: ChatState = {
  state: 'starting',
  profile: { name: null, sticker: null, color: null },
  room: null,
  error: null,
  offline: false,
  messages: [],
  queued: 0,
  members: [],
  peers: 0,
  crashed: false,
  updateReady: false
}

function reducer(s: ChatState, a: Action): ChatState {
  switch (a.type) {
    case 'crashed':
      return { ...s, crashed: true }
    case 'update-ready':
      return { ...s, updateReady: true }
    case 'clear-error':
      return s.error ? { ...s, error: null } : s
    case 'event': {
      const e = a.event
      if (e.type === 'state') {
        return {
          ...s,
          state: e.state,
          profile: e.profile,
          room: e.room,
          error: e.error,
          offline: e.offline,
          messages: e.state === 'room' ? s.messages : [],
          members: e.state === 'room' ? s.members : []
        }
      }
      if (e.type === 'messages') return { ...s, messages: e.messages, queued: e.queued ?? 0 }
      if (e.type === 'presence') return { ...s, members: e.members }
      if (e.type === 'peers') return { ...s, peers: Math.max(0, e.count) }
      return s
    }
  }
}

const decoder = new TextDecoder('utf-8')

export function useWorker() {
  const [chat, dispatch] = useReducer(reducer, initial)

  useEffect(() => {
    const bridge = window.bridge
    const offs = [
      bridge.onWorkerIPC(CHAT_WORKER, (data) => {
        let event: WorkerEvent
        try {
          event = JSON.parse(decoder.decode(data))
        } catch {
          return
        }
        dispatch({ type: 'event', event })
      }),
      // Worker logs go to the devtools console; packaged tests read them there
      // (ELECTRON_ENABLE_LOGGING), e.g. the "Invite: …" line.
      bridge.onWorkerStdout(CHAT_WORKER, (data) => console.log(decoder.decode(data).trimEnd())),
      bridge.onWorkerStderr(CHAT_WORKER, (data) => console.error(decoder.decode(data).trimEnd())),
      bridge.onWorkerExit(CHAT_WORKER, () => dispatch({ type: 'crashed' })),
      bridge.onWorkerIPC(UPDATER_WORKER, (data) => {
        const message = decoder.decode(data)
        // Into the same event log as the chat worker's lines, so a packaged run shows
        // when an update was scheduled (random delay), fetched and applied.
        console.log(`[knothole] ${new Date().toISOString()} updater: ${message}`)
        if (message === 'updated') dispatch({ type: 'update-ready' })
      }),
      bridge.onWorkerStderr(UPDATER_WORKER, (data) =>
        console.error('updater:', decoder.decode(data).trimEnd())
      )
    ]

    // "Away" = this window is minimised or hidden. The main process reports it; not
    // document.hidden, which on Windows was also true for covered, non-minimised windows.
    const onVisible = (visible: boolean) => send({ type: 'set-visibility', visible })
    offs.push(bridge.onWindowVisible(onVisible))
    const onVisibility = () => {
      bridge.windowVisible().then(onVisible, (err) => console.error('window state:', err))
    }

    bridge.startWorker(UPDATER_WORKER).catch((err) => console.error('updater:', err))
    bridge
      .startWorker(CHAT_WORKER)
      .then(() => {
        send({ type: 'get-state' })
        onVisibility()
      })
      .catch((err) => {
        console.error('chat worker:', err)
        dispatch({ type: 'crashed' })
      })

    return () => offs.forEach((off) => off())
  }, [])

  const clearError = useCallback(() => dispatch({ type: 'clear-error' }), [])

  return { chat, send, clearError }
}

export function send(command: WorkerCommand) {
  return window.bridge.writeWorkerIPC(CHAT_WORKER, JSON.stringify(command))
}

export async function applyUpdate() {
  await window.bridge.applyUpdate()
  await window.bridge.appAfterUpdate()
}
