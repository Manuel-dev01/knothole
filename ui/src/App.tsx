import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Cans, Icon, Logo } from './art'
import { useMediaQuery } from './lib'
import { applyUpdate, send, useWorker } from './worker'
import { CreateRoom, Creating, InviteReady, Joining, JoinRoom, LobbyHome } from './screens/Lobby'
import { Rail } from './screens/Rail'
import { Drawer, Room } from './screens/Room'
import { Settings } from './screens/Settings'
import { Welcome, type ProfileDraft } from './screens/Welcome'

type LobbyStep = 'home' | 'create' | 'join'

const version = window.bridge.pkg().version

export function App() {
  const { chat, clearError } = useWorker()
  const narrow = useMediaQuery('(max-width: 759px)')

  const [step, setStep] = useState<LobbyStep>('home')
  const [inviteDraft, setInviteDraft] = useState('')
  const [justCreated, setJustCreated] = useState(false)
  const [settings, setSettings] = useState(false)
  const [railOpen, setRailOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const showToast = useCallback((text: string) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }, [])

  const roomName = chat.room ? (chat.room.name ?? 'Untitled room') : null

  // Moments worth announcing: a join that went through.
  const prevState = useRef(chat.state)
  useEffect(() => {
    if (prevState.current === 'joining' && chat.state === 'room' && roomName) {
      showToast(chat.room?.name ? `You’re in ${chat.room.name}` : 'You’re in the room')
      setInviteDraft('')
    }
    if (chat.state === 'lobby' && prevState.current === 'creating') setJustCreated(false)
    prevState.current = chat.state
  }, [chat.state, roomName, showToast])

  // The other moment worth announcing: the queue emptied because a peer got the messages.
  const prevQueued = useRef(chat.queued)
  useEffect(() => {
    const before = prevQueued.current
    prevQueued.current = chat.queued
    if (before > 0 && chat.queued === 0 && chat.state === 'room') {
      showToast(before === 1 ? 'Your queued message was sent' : 'Your queued messages were sent')
    }
  }, [chat.queued, chat.state, showToast])

  useEffect(() => {
    document.title = roomName ? `${roomName} · knothole` : 'knothole'
  }, [roomName])

  function goStep(s: LobbyStep) {
    clearError()
    setSettings(false)
    setRailOpen(false)
    setStep(s)
  }

  async function copyInvite() {
    if (!chat.room) return
    try {
      await window.bridge.writeClipboard(chat.room.invite)
      setCopied(true)
      showToast('Invite copied')
    } catch {
      showToast('Couldn’t copy. Select the invite and copy it by hand.')
    }
  }

  function saveProfile(d: ProfileDraft) {
    send({ type: 'set-profile', name: d.name, sticker: d.sticker, color: d.color })
  }

  async function restartForUpdate() {
    setUpdating(true)
    try {
      await applyUpdate()
    } catch (err) {
      setUpdating(false)
      showToast('The update didn’t apply: ' + (err as Error).message)
    }
  }

  // ---- full-window states -----------------------------------------------------------

  if (chat.crashed) {
    return (
      <Splash title='knothole stopped working in the background.'>
        Close the window and open knothole again. Your messages are kept on this computer.
      </Splash>
    )
  }
  if (chat.state === 'starting') return <Splash title='Opening knothole…' />
  if (chat.state === 'lobby' && !chat.profile.name) {
    return <Welcome profile={chat.profile} workerError={chat.error} onSave={saveProfile} />
  }

  // ---- rail + main --------------------------------------------------------------------

  const inLobby = chat.state === 'lobby'
  const rail = (
    <Rail
      profile={chat.profile}
      roomName={roomName}
      inRoom={chat.state === 'room' && !settings && !justCreated}
      offline={chat.offline}
      updateReady={chat.updateReady}
      updating={updating}
      onSettings={() => {
        setSettings(true)
        setRailOpen(false)
      }}
      onOpenRoom={() => {
        setSettings(false)
        setJustCreated(false)
        setRailOpen(false)
      }}
      onCreate={inLobby ? () => goStep('create') : null}
      onJoin={inLobby ? () => goStep('join') : null}
      onUpdate={restartForUpdate}
    />
  )

  let main
  if (settings) {
    main = (
      <Settings
        profile={chat.profile}
        version={version}
        narrow={narrow}
        onSave={(d) => {
          saveProfile(d)
          showToast('Saved')
        }}
        onClose={() => setSettings(false)}
        onOpenRooms={() => setRailOpen(true)}
      />
    )
  } else if (chat.state === 'lobby') {
    if (step === 'create') {
      main = (
        <CreateRoom
          error={chat.error}
          onBack={() => goStep('home')}
          onEdit={clearError}
          onSubmit={(name) => {
            setJustCreated(true)
            setCopied(false)
            send({ type: 'create-room', roomName: name })
          }}
        />
      )
    } else if (step === 'join') {
      main = (
        <JoinRoom
          invite={inviteDraft}
          error={chat.error}
          onInvite={(v) => {
            setInviteDraft(v)
            clearError()
          }}
          onBack={() => goStep('home')}
          onSubmit={() => send({ type: 'join-room', invite: inviteDraft.trim() })}
        />
      )
    } else {
      main = <LobbyHome onCreate={() => goStep('create')} onJoin={() => goStep('join')} />
    }
  } else if (chat.state === 'creating') {
    main = <Creating />
  } else if (chat.state === 'joining') {
    main = <Joining onCancel={() => send({ type: 'cancel-join' })} />
  } else if (chat.room && roomName && justCreated) {
    main = (
      <InviteReady
        roomName={roomName}
        invite={chat.room.invite}
        copied={copied}
        onCopy={copyInvite}
        onDone={() => setJustCreated(false)}
      />
    )
  } else if (chat.room && roomName) {
    main = (
      <Room
        room={chat.room}
        roomName={roomName}
        profile={chat.profile}
        messages={chat.messages}
        queued={chat.queued}
        members={chat.members}
        peers={chat.peers}
        offline={chat.offline}
        narrow={narrow}
        onSend={(text) => send({ type: 'add-message', text })}
        onCopyInvite={copyInvite}
        onSetOffline={(offline) => send({ type: 'set-offline', offline })}
        onOpenRooms={() => setRailOpen(true)}
      />
    )
  }

  const inComposerView = chat.state === 'room' && !settings && !justCreated
  // Screens without their own header get a slim bar in narrow windows to reach the rail.
  const needsBar = narrow && !settings && !(chat.state === 'room' && !justCreated)

  return (
    <div className='relative flex h-full min-h-0'>
      {!narrow && rail}
      <main className='relative flex min-w-0 flex-1 flex-col'>
        {needsBar && (
          <div className='flex h-[58px] flex-none items-center gap-2.5 border-b border-ln px-2.5'>
            <button className='icon-btn' aria-label='Your rooms' onClick={() => setRailOpen(true)}>
              <Icon.rooms />
            </button>
            <span className='flex items-center gap-[7px] text-lg font-extrabold tracking-[-0.04em]'>
              <Logo />
              knothole
            </span>
          </div>
        )}
        <div className='flex min-h-0 flex-1'>{main}</div>
      </main>
      {narrow && railOpen && (
        <Drawer side='left' onClose={() => setRailOpen(false)}>
          {rail}
        </Drawer>
      )}
      {toast && (
        <div className={'toast' + (inComposerView ? '' : ' !bottom-7')} role='status'>
          {toast}
        </div>
      )}
    </div>
  )
}

function Splash({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className='grid h-full place-items-center p-7'>
      <div className='w-[min(460px,100%)] text-center' role='status'>
        <Cans mode='slack' />
        <h1 className='screen-title !text-[28px]'>{title}</h1>
        {children && <p className='lede'>{children}</p>}
      </div>
    </div>
  )
}
