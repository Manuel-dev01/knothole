import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from 'react'
import type { ChatMessage, Profile, RoomInfo } from '../../../shared/protocol'
import { Cans, Icon, Presence, Sticker, stickerFor } from '../art'
import { dayLabel, displayName, formatTime, isMine, peopleFrom, type Person } from '../lib'

export interface RoomProps {
  room: RoomInfo
  roomName: string
  profile: Profile
  messages: ChatMessage[]
  peers: number
  offline: boolean
  narrow: boolean
  onSend: (text: string) => void
  onCopyInvite: () => void
  onSetOffline: (offline: boolean) => void
  onOpenRooms: () => void
}

export function Room(props: RoomProps) {
  const { room, roomName, profile, messages, peers, offline, narrow } = props
  const [menuOpen, setMenuOpen] = useState(false)
  const [details, setDetails] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const people = useMemo(
    () => peopleFrom(messages, room.writerKey, profile.name),
    [messages, room.writerKey, profile.name]
  )
  const othersWrote = people.length > 0

  let banner = null
  if (offline) {
    banner = (
      <div className='banner' role='status'>
        <Icon.wifiOff />
        <div>
          <b>You’re offline.</b> Everyone shows offline because nobody’s connected to you. What you
          write is kept here and sends when you reconnect.
        </div>
      </div>
    )
  } else if (peers === 0 && othersWrote) {
    banner = (
      <div className='banner' role='status'>
        <Icon.alone />
        <div>
          <b>Nobody from this room is connected to you right now.</b> What you write is kept here
          and sends when someone’s online. You both need to be online at some point.
        </div>
      </div>
    )
  }

  return (
    <div className='relative flex h-full min-w-0 flex-1'>
      <div className='relative flex min-w-0 flex-1 flex-col'>
        <header className='flex h-[58px] flex-none items-center gap-2.5 border-b border-ln pr-2.5 pl-[18px]'>
          {narrow && (
            <button className='icon-btn -ml-2' aria-label='Your rooms' onClick={props.onOpenRooms}>
              <Icon.rooms />
            </button>
          )}
          <div className='min-w-0 flex-1'>
            <h1 className='truncate text-lg leading-tight font-extrabold tracking-[-0.03em]'>
              {roomName}
            </h1>
            <ConnLine offline={offline} peers={peers} />
          </div>
          <button className='btn btn-ghost !px-3 !py-2' onClick={props.onCopyInvite}>
            <Icon.link />
            <span className={narrow ? 'sr-only' : ''}>Copy invite</span>
          </button>
          {narrow && (
            <button
              className='icon-btn'
              aria-label='People in this room'
              onClick={() => setPeopleOpen(true)}
            >
              <Icon.people />
            </button>
          )}
          <button
            className='icon-btn'
            aria-label='Room menu'
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Icon.dots />
          </button>
        </header>
        {banner}
        <MessageList
          messages={messages}
          room={room}
          roomName={roomName}
          profile={profile}
          peers={peers}
          onCopyInvite={props.onCopyInvite}
        />
        <Composer roomName={roomName} onSend={props.onSend} />
        {menuOpen && (
          <RoomMenu
            offline={offline}
            onClose={() => setMenuOpen(false)}
            onCopy={() => {
              setMenuOpen(false)
              props.onCopyInvite()
            }}
            onDetails={() => {
              setMenuOpen(false)
              setDetails(true)
            }}
            onToggleOffline={() => {
              setMenuOpen(false)
              props.onSetOffline(!offline)
            }}
          />
        )}
      </div>

      {!narrow && <PeoplePanel profile={profile} people={people} peers={peers} offline={offline} />}
      {narrow && peopleOpen && (
        <Drawer side='right' onClose={() => setPeopleOpen(false)}>
          <PeoplePanel profile={profile} people={people} peers={peers} offline={offline} />
        </Drawer>
      )}

      {details && (
        <RoomDetails
          roomName={roomName}
          invite={room.invite}
          profile={profile}
          people={people}
          offline={offline}
          onCopy={props.onCopyInvite}
          onClose={() => setDetails(false)}
        />
      )}
    </div>
  )
}

function ConnLine({ offline, peers }: { offline: boolean; peers: number }) {
  if (offline) {
    return (
      <span className='pres'>
        <svg viewBox='0 0 34 12' style={{ width: 34, height: 12 }} aria-hidden='true'>
          <path d='M2 6h11M21 6h11' stroke='var(--off)' strokeWidth='2' strokeLinecap='round' />
          <path d='M14 3l2 6M18 3l2 6' stroke='var(--off)' strokeWidth='1.6' />
        </svg>
        You’re offline
      </span>
    )
  }
  if (peers === 0) {
    return (
      <span className='pres'>
        <svg viewBox='0 0 34 12' style={{ width: 34, height: 12 }} aria-hidden='true'>
          <path
            d='M2 3C10 14 24 14 32 3'
            fill='none'
            stroke='var(--off)'
            strokeWidth='2'
            strokeDasharray='1 4'
            strokeLinecap='round'
          />
        </svg>
        Not connected to anyone
      </span>
    )
  }
  return (
    <span className='pres'>
      <svg viewBox='0 0 34 12' style={{ width: 34, height: 12 }} aria-hidden='true'>
        <path d='M2 6h30' stroke='var(--on)' strokeWidth='2.4' strokeLinecap='round' />
      </svg>
      Connected to {peers === 1 ? '1 person' : `${peers} people`}
    </span>
  )
}

function MessageList({
  messages,
  room,
  roomName,
  profile,
  peers,
  onCopyInvite
}: {
  messages: ChatMessage[]
  room: RoomInfo
  roomName: string
  profile: Profile
  peers: number
  onCopyInvite: () => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const seen = useRef<Set<string> | null>(null)
  const stick = useRef(true)

  // Ids already on screen before this render; anything else animates in.
  const previously = seen.current
  useEffect(() => {
    seen.current = new Set(messages.map((m) => m.id))
  }, [messages])

  // Follow new messages unless the reader has scrolled up.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  if (messages.length === 0) {
    return (
      <div className='flex flex-1 items-center justify-center overflow-auto p-2.5'>
        <div className='max-w-[380px] text-center'>
          <Cans mode={peers > 0 ? 'taut' : 'slack'} className='mx-auto !h-[120px] !w-[220px]' />
          {peers > 0 ? (
            <>
              <h2 className='screen-title !text-[26px]'>No messages yet.</h2>
              <p className='lede'>Someone’s connected. Say hello.</p>
            </>
          ) : (
            <>
              <h2 className='screen-title !text-[26px]'>It’s just you, for now.</h2>
              <p className='lede'>
                No messages yet. Copy the invite to bring someone in. They can join while you’re
                online.
              </p>
              <div className='mt-[22px] flex justify-center'>
                <button className='btn' onClick={onCopyInvite}>
                  <Icon.link />
                  Copy invite
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  const rows: ReactNode[] = []
  let lastDay = ''
  for (const m of messages) {
    const day = dayLabel(m.info?.at)
    if (day !== lastDay) {
      rows.push(
        <div key={'day-' + m.id} className='day-rule'>
          {day}
        </div>
      )
      lastDay = day
    }
    const fresh = previously !== null && !previously.has(m.id) ? ' msg-new' : ''
    const time = formatTime(m.info?.at)
    if (isMine(m, room.writerKey, profile.name)) {
      rows.push(
        <div key={m.id} className={'flex max-w-[80%] flex-col items-end self-end' + fresh}>
          <div className='bubble-mine msg-text'>{m.text}</div>
          <div className='mt-1 text-xs text-tx3'>{time}</div>
        </div>
      )
    } else {
      const name = displayName(m)
      const look = stickerFor(name, m.info?.sticker, m.info?.color)
      rows.push(
        <div key={m.id} className={'flex max-w-[80%] items-start gap-2.5' + fresh}>
          <Sticker sticker={look.sticker} color={look.color} />
          <div className='min-w-0'>
            <div className='mb-px text-xs text-tx3'>
              <b className='mr-1.5 text-[13px] font-bold text-tx'>{name}</b>
              <span title={`Time from ${name}’s clock`}>{time}</span>
            </div>
            <div className='msg-text'>{m.text}</div>
          </div>
        </div>
      )
    }
  }

  return (
    <div
      ref={listRef}
      className='flex flex-1 flex-col gap-2.5 overflow-auto px-[18px] pt-3.5 pb-2'
      tabIndex={0}
      aria-label={`Messages in ${roomName}`}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
    >
      <div className='flex-1' />
      {rows}
    </div>
  )
}

function Composer({ roomName, onSend }: { roomName: string; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const t = ref.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = Math.min(120, t.scrollHeight) + 'px'
    // Scroll only once it hits the cap; otherwise rounding shows scrollbar arrows.
    t.style.overflowY = t.scrollHeight > 120 ? 'auto' : 'hidden'
  }, [text])

  function submit(e?: FormEvent) {
    e?.preventDefault()
    if (!text.trim()) return
    onSend(text)
    setText('')
  }

  return (
    <form className='composer' onSubmit={submit}>
      <label className='sr-only' htmlFor='composer'>
        Message {roomName}
      </label>
      <textarea
        id='composer'
        ref={ref}
        rows={1}
        autoFocus
        placeholder={`Message ${roomName}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        }}
      />
      <button className='btn' type='submit' aria-label='Send'>
        <Icon.send />
      </button>
    </form>
  )
}

function RoomMenu({
  offline,
  onClose,
  onCopy,
  onDetails,
  onToggleOffline
}: {
  offline: boolean
  onClose: () => void
  onCopy: () => void
  onDetails: () => void
  onToggleOffline: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>('button')
    first?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLButtonElement)
        const next = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
        items[next]?.focus()
      }
    }
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  return (
    <div className='menu' role='menu' aria-label='Room menu' ref={ref}>
      <button className='menu-item' role='menuitem' onClick={onCopy}>
        <Icon.link />
        Copy invite
      </button>
      <button className='menu-item' role='menuitem' onClick={onDetails}>
        <Icon.info />
        Room details
      </button>
      <hr className='mx-1 my-[5px] border-0 border-t border-ln' />
      <button
        className='menu-item'
        role='menuitemcheckbox'
        aria-checked={offline}
        onClick={onToggleOffline}
      >
        {offline ? <Icon.wifi /> : <Icon.wifiOff />}
        <span>
          {offline ? 'Go back online' : 'Go offline'}
          <small className='block text-xs font-medium text-tx3'>
            Disconnects on purpose, for testing
          </small>
        </span>
      </button>
    </div>
  )
}

function PeoplePanel({
  profile,
  people,
  peers,
  offline
}: {
  profile: Profile
  people: Person[]
  peers: number
  offline: boolean
}) {
  const me = stickerFor(profile.name ?? '', profile.sticker, profile.color)
  return (
    <aside
      className='h-full w-[206px] flex-none overflow-auto border-l border-ln bg-rail px-2.5 py-3'
      aria-label='People in this room'
    >
      <h2 className='section-label px-1.5 pt-1 pb-2.5'>In this room</h2>
      <div className='flex items-center gap-2.5 rounded-[10px] px-1.5 py-[7px]'>
        <Sticker sticker={me.sticker} color={me.color} />
        <div className='min-w-0 text-sm leading-tight font-semibold'>
          <span className='block truncate'>{profile.name} (you)</span>
          <small className='mt-[3px] block'>
            {offline ? <Presence kind='off' label='No connection' /> : <Presence kind='on' />}
          </small>
        </div>
      </div>
      {people.map((p) => (
        <div key={p.key} className='flex items-center gap-2.5 rounded-[10px] px-1.5 py-[7px]'>
          <Sticker sticker={p.sticker} color={p.color} />
          <div className='min-w-0 text-sm leading-tight font-semibold'>
            <span className='block truncate'>{p.name}</span>
            <small className='mt-[3px] block text-meta font-normal text-tx3'>
              last wrote {formatTime(p.lastAt) || 'earlier'}
              {p.lastAt && dayLabel(p.lastAt) !== 'Today'
                ? `, ${dayLabel(p.lastAt).toLowerCase()}`
                : ''}
            </small>
          </div>
        </div>
      ))}
      <p className='mx-1.5 mt-3 font-hand text-[17px] leading-[1.1] font-semibold text-tx3'>
        {offline
          ? 'they’re fine, you’re just not connected'
          : people.length
            ? `connected to you right now: ${peers}`
            : 'send the invite to fill this up'}
      </p>
    </aside>
  )
}

function Drawer({
  side,
  onClose,
  children
}: {
  side: 'left' | 'right'
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div className='scrim' onClick={onClose} />
      <div
        className={`absolute top-0 bottom-0 z-[22] shadow-[0_0_0_2px_#1B1712] ${side === 'left' ? 'left-0' : 'right-0'}`}
      >
        {children}
      </div>
    </>
  )
}
export { Drawer }

function RoomDetails({
  roomName,
  invite,
  profile,
  people,
  offline,
  onCopy,
  onClose
}: {
  roomName: string
  invite: string
  profile: Profile
  people: Person[]
  offline: boolean
  onCopy: () => void
  onClose: () => void
}) {
  const doneRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    doneRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const me = stickerFor(profile.name ?? '', profile.sticker, profile.color)

  return (
    <div className='scrim' onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className='dialog' role='dialog' aria-modal='true' aria-labelledby='details-title'>
        <h2
          id='details-title'
          className='text-2xl leading-[1.05] font-extrabold tracking-[-0.04em]'
        >
          {roomName}
        </h2>
        <p className='mt-2.5 leading-normal text-tx2'>
          It lives on the computers of the people in it, not on a server.
        </p>
        <h3 className='section-label mt-[18px] mb-1.5'>People</h3>
        <div className='flex items-center gap-2.5 py-1.5'>
          <Sticker sticker={me.sticker} color={me.color} size={28} />
          <div className='text-sm font-semibold'>
            {profile.name} (you)
            <small className='block'>
              {offline ? <Presence kind='off' label='No connection' /> : <Presence kind='on' />}
            </small>
          </div>
        </div>
        {people.map((p) => (
          <div key={p.key} className='flex items-center gap-2.5 py-1.5'>
            <Sticker sticker={p.sticker} color={p.color} size={28} />
            <div className='text-sm font-semibold'>{p.name}</div>
          </div>
        ))}
        <h3 className='section-label mt-[18px] mb-1.5'>Invite</h3>
        <div className='invite-box !mt-0'>
          <code>{invite}</code>
        </div>
        <h3 className='section-label mt-[18px] mb-1.5'>Good to know</h3>
        <ul className='facts !mt-0'>
          <li>“Online” means connected to you.</li>
          <li>Message order follows each sender’s clock.</li>
          <li>Offline messages need both people online at some point.</li>
        </ul>
        <div className='mt-[22px] flex flex-wrap justify-end gap-2.5'>
          <button className='btn btn-ghost' onClick={onCopy}>
            <Icon.link />
            Copy invite
          </button>
          <button className='btn' onClick={onClose} ref={doneRef}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
