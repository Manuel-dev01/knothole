import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { MAX_ROOM_NAME_LENGTH } from '../../../shared/protocol'
import { Cans, DoorDrawing, Icon, PlaneDrawing } from '../art'

// How long "Looking for someone in the room…" waits before it explains more.
// A UX pause, not a measurement.
const STILL_LOOKING_AFTER_MS = 20_000

function Center({ width = 460, children }: { width?: number; children: ReactNode }) {
  return (
    <div className='grid h-full place-items-center overflow-auto p-7'>
      <div style={{ width: `min(${width}px, 100%)` }}>{children}</div>
    </div>
  )
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type='button' className='btn btn-ghost mb-[18px]' onClick={onClick}>
      <Icon.back />
      Back
    </button>
  )
}

export function LobbyHome({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  return (
    <Center width={560}>
      <p className='scrawl'>nothing here yet. that’s fine!</p>
      <h1 className='screen-title mt-1.5'>Start a room, or hop into one.</h1>
      <div className='mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2'>
        <button className='choice bg-butter' onClick={onCreate} autoFocus>
          <DoorDrawing />
          <b>Make a room</b>
          <span>Name it, then send one invite to everyone.</span>
        </button>
        <button className='choice bg-sky' onClick={onJoin}>
          <PlaneDrawing />
          <b>Join with an invite</b>
          <span>Someone sent you one? Paste it in.</span>
        </button>
      </div>
    </Center>
  )
}

export function CreateRoom({
  error,
  onBack,
  onSubmit,
  onEdit
}: {
  error: string | null
  onBack: () => void
  onSubmit: (roomName: string) => void
  onEdit: () => void
}) {
  const [name, setName] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const shown = localError ?? error

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setLocalError('Give the room a name.')
    onSubmit(name.trim())
  }

  return (
    <Center>
      <form onSubmit={submit} noValidate>
        <BackButton onClick={onBack} />
        <h1 className='screen-title'>Name your room</h1>
        <p className='lede'>Everyone in it will see this name. You’re the one who picks it.</p>
        <div className='mt-[22px]'>
          <label className='field-label' htmlFor='room-name'>
            Room name
          </label>
          <input
            id='room-name'
            className='input'
            autoFocus
            autoComplete='off'
            maxLength={MAX_ROOM_NAME_LENGTH}
            placeholder='e.g. Friday crew'
            value={name}
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? 'room-name-error' : undefined}
            onChange={(e) => {
              setName(e.target.value)
              setLocalError(null)
              onEdit()
            }}
          />
          {shown && (
            <p className='field-error' id='room-name-error'>
              <Icon.alert />
              {shown}
            </p>
          )}
        </div>
        <div className='mt-[22px] flex flex-wrap items-center gap-2.5'>
          <button className='btn' type='submit'>
            Make it
          </button>
          <span className='scrawl'>next: your invite</span>
        </div>
      </form>
    </Center>
  )
}

export function JoinRoom({
  invite,
  error,
  onInvite,
  onBack,
  onSubmit
}: {
  invite: string
  error: string | null
  onInvite: (v: string) => void
  onBack: () => void
  onSubmit: () => void
}) {
  const [localError, setLocalError] = useState<string | null>(null)
  const shown = localError ?? error

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!invite.trim()) return setLocalError('Paste the invite first.')
    onSubmit()
  }

  return (
    <Center>
      <form onSubmit={submit} noValidate>
        <BackButton onClick={onBack} />
        <h1 className='screen-title'>Join with an invite</h1>
        <p className='lede'>Paste the invite someone sent you.</p>
        <div className='mt-[22px]'>
          <label className='field-label' htmlFor='invite'>
            Invite
          </label>
          <textarea
            id='invite'
            className='input input-mono'
            rows={3}
            autoFocus
            spellCheck={false}
            autoComplete='off'
            placeholder='Paste the invite here'
            value={invite}
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? 'invite-error' : undefined}
            onChange={(e) => {
              onInvite(e.target.value)
              setLocalError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          {shown && (
            <p className='field-error' id='invite-error'>
              <Icon.alert />
              {shown}
            </p>
          )}
        </div>
        <div className='mt-[22px] flex flex-wrap items-center gap-2.5'>
          <button className='btn' type='submit'>
            Join room
          </button>
        </div>
      </form>
    </Center>
  )
}

export function Creating() {
  return (
    <Center width={500}>
      <div role='status'>
        <Cans mode='look' />
        <h1 className='screen-title'>Making your room…</h1>
        <p className='lede'>This only takes a moment.</p>
      </div>
    </Center>
  )
}

export function Joining({ onCancel }: { onCancel: () => void }) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLong(true), STILL_LOOKING_AFTER_MS)
    return () => clearTimeout(t)
  }, [])

  return (
    <Center width={500}>
      <div role='status'>
        <Cans mode='look' />
        <h1 className='screen-title'>
          {long ? 'Still looking…' : 'Looking for someone in the room…'}
        </h1>
        {long ? (
          <>
            <p className='lede'>
              To let you in, someone who’s already in the room needs to be online. You can keep this
              open and it’ll carry on looking.
            </p>
            <ul className='facts'>
              <li>Ask the person who sent the invite to open knothole.</li>
              <li>
                If you’re both on very strict networks, like some offices or schools, you may not be
                able to connect. Trying from a different network can help.
              </li>
            </ul>
          </>
        ) : (
          <p className='lede'>
            As soon as someone from the room is online, you’re let in automatically.
          </p>
        )}
      </div>
      <div className='mt-[22px] flex flex-wrap items-center gap-2.5'>
        <button className='btn btn-ghost' onClick={onCancel} autoFocus>
          Cancel
        </button>
        {long && <span className='scrawl'>still going, no rush</span>}
      </div>
    </Center>
  )
}

export function InviteReady({
  roomName,
  invite,
  copied,
  onCopy,
  onDone
}: {
  roomName: string
  invite: string
  copied: boolean
  onCopy: () => void
  onDone: () => void
}) {
  return (
    <Center width={500}>
      <p className='scrawl'>{roomName} is ready ✶</p>
      <h1 className='screen-title mt-1.5'>Here’s your invite</h1>
      <p className='lede'>
        Send it however you like: a message, an email, a note. They paste it into their own
        knothole. It’s one invite for everyone, and it keeps working.
      </p>
      <div className='invite-box'>
        <code>{invite}</code>
        <div className='mt-3'>
          <button className='btn' onClick={onCopy} autoFocus>
            <Icon.link />
            {copied ? 'Copied' : 'Copy invite'}
          </button>
        </div>
      </div>
      <ul className='facts'>
        <li>Anyone with this invite can join, so share it only with people you want in.</li>
        <li>People get in automatically, as long as someone already in the room is online.</li>
      </ul>
      <div className='mt-[22px]'>
        <button className='btn btn-ghost' onClick={onDone}>
          Go to {roomName}
        </button>
      </div>
    </Center>
  )
}
