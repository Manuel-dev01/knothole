import type { Profile } from '../../../shared/protocol'
import { Icon, Logo, Presence, Sticker, stickerFor } from '../art'

/**
 * Left rail: wordmark, settings, rooms, and you. One room per install for now;
 * the list is where a room switcher goes later.
 */
export function Rail({
  profile,
  roomName,
  inRoom,
  offline,
  updateReady,
  updating,
  onSettings,
  onOpenRoom,
  onCreate,
  onJoin,
  onUpdate
}: {
  profile: Profile
  roomName: string | null
  inRoom: boolean
  offline: boolean
  updateReady: boolean
  updating: boolean
  onSettings: () => void
  onOpenRoom: () => void
  onCreate: (() => void) | null
  onJoin: (() => void) | null
  onUpdate: () => void
}) {
  const me = stickerFor(profile.name ?? '', profile.sticker, profile.color)
  return (
    <nav
      className='flex h-full w-[214px] flex-none flex-col border-r border-ln bg-rail'
      aria-label='Your rooms'
    >
      <div className='flex items-center justify-between pt-3 pr-2.5 pb-2 pl-3.5'>
        <span className='flex items-center gap-[7px] text-lg leading-none font-extrabold tracking-[-0.04em]'>
          <Logo />
          knothole
        </span>
        <button className='icon-btn' aria-label='Settings' onClick={onSettings}>
          <Icon.gear />
        </button>
      </div>

      <h2 className='section-label px-3.5 pt-2.5 pb-1.5'>Rooms</h2>
      <div className='flex-1 overflow-auto px-2'>
        {roomName ? (
          <button
            className='flex w-full items-center gap-2.5 rounded-[10px] p-2 text-left text-tx2 hover:bg-surf2 aria-[current=true]:bg-surf aria-[current=true]:text-tx aria-[current=true]:shadow-[inset_0_0_0_2px_var(--ln2)]'
            aria-current={inRoom}
            onClick={onOpenRoom}
          >
            <span
              className='grid size-[30px] flex-none place-items-center rounded-[9px] border-2 border-ink bg-pink text-sm font-extrabold text-ink'
              aria-hidden='true'
            >
              {[...roomName][0]?.toUpperCase()}
            </span>
            <span className='min-w-0 flex-1 truncate font-semibold'>{roomName}</span>
          </button>
        ) : (
          <p className='px-1.5 py-2 font-hand text-[19px] leading-[1.1] font-semibold text-tx3'>
            no rooms yet
          </p>
        )}
      </div>

      {(onCreate || onJoin) && (
        <div className='grid gap-2 border-t border-ln p-2.5'>
          {onCreate && (
            <button className='btn w-full !justify-start !px-3 !py-2.5 !text-sm' onClick={onCreate}>
              <Icon.plus />
              Make a room
            </button>
          )}
          {onJoin && (
            <button
              className='btn btn-sky w-full !justify-start !px-3 !py-2.5 !text-sm'
              onClick={onJoin}
            >
              <Icon.link />
              Join with an invite
            </button>
          )}
        </div>
      )}

      {updateReady && (
        <div className='border-t border-ln p-2.5' role='status'>
          <button
            className='btn btn-mint w-full !justify-start !px-3 !py-2.5 !text-sm'
            onClick={onUpdate}
            aria-busy={updating}
          >
            <Icon.update />
            {updating ? 'Restarting…' : 'Update ready, restart'}
          </button>
        </div>
      )}

      <div className='flex items-center gap-2.5 border-t border-ln px-3 py-2.5'>
        <Sticker sticker={me.sticker} color={me.color} />
        <div className='min-w-0 text-sm leading-tight font-bold'>
          <span className='block truncate'>{profile.name}</span>
          <small className='mt-[3px] block font-normal'>
            {offline ? <Presence kind='off' label='No connection' /> : <Presence kind='on' />}
          </small>
        </div>
      </div>
    </nav>
  )
}
