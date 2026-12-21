import { useState, type FormEvent } from 'react'
import {
  MAX_NAME_LENGTH,
  STICKERS,
  STICKER_COLORS,
  type Profile,
  type StickerId
} from '../../../shared/protocol'
import { Cans, Icon, STICKER_LABEL, Sticker } from '../art'

export interface ProfileDraft {
  name: string
  sticker: StickerId
  color: string
}

export function draftFrom(profile: Profile): ProfileDraft {
  return {
    name: profile.name ?? '',
    sticker: (STICKERS as string[]).includes(profile.sticker ?? '')
      ? (profile.sticker as StickerId)
      : 'can',
    color: profile.color ?? '#6EDCB0'
  }
}

/** Name + sticker + colour pickers; used on first launch and in Settings. */
export function ProfileFields({
  draft,
  onChange,
  error,
  autoFocus,
  stickerSize = 40
}: {
  draft: ProfileDraft
  onChange: (d: ProfileDraft) => void
  error: string | null
  autoFocus?: boolean
  stickerSize?: number
}) {
  return (
    <>
      <div className='mt-[22px]'>
        <label className='field-label' htmlFor='profile-name'>
          Your name
        </label>
        <input
          id='profile-name'
          className='input'
          autoFocus={autoFocus}
          autoComplete='off'
          maxLength={MAX_NAME_LENGTH}
          placeholder='e.g. Jo'
          value={draft.name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'profile-name-error' : undefined}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
        {error && (
          <p className='field-error' id='profile-name-error'>
            <Icon.alert />
            {error}
          </p>
        )}
      </div>
      <div className='mt-[22px]'>
        <span className='field-label' id='sticker-label'>
          Your sticker
        </span>
        <div className='mt-2 flex flex-wrap gap-2.5' role='group' aria-labelledby='sticker-label'>
          {STICKERS.map((s) => (
            <button
              key={s}
              type='button'
              className='pick-btn'
              aria-pressed={draft.sticker === s}
              aria-label={STICKER_LABEL[s]}
              onClick={() => onChange({ ...draft, sticker: s })}
            >
              <Sticker sticker={s} color={draft.color} size={stickerSize} />
            </button>
          ))}
        </div>
        <div className='mt-3 flex flex-wrap gap-2.5' role='group' aria-label='Sticker colour'>
          {STICKER_COLORS.map((c, i) => (
            <button
              key={c}
              type='button'
              className='pick-btn'
              aria-pressed={draft.color === c}
              aria-label={`Colour ${i + 1} of ${STICKER_COLORS.length}`}
              onClick={() => onChange({ ...draft, color: c })}
            >
              <span className='sticker' style={{ ['--s' as string]: '26px', background: c }} />
            </button>
          ))}
        </div>
        <p className='field-hint'>No photos: a sticker is all anyone sees.</p>
      </div>
    </>
  )
}

export function Welcome({
  profile,
  workerError,
  onSave
}: {
  profile: Profile
  workerError: string | null
  onSave: (d: ProfileDraft) => void
}) {
  const [draft, setDraft] = useState(() => draftFrom(profile))
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!draft.name.trim()) return setError('Add a name so people know it’s you.')
    onSave({ ...draft, name: draft.name.trim() })
  }

  return (
    <div className='grid h-full place-items-center overflow-auto p-7'>
      <form className='w-[min(500px,100%)]' onSubmit={submit} noValidate>
        <Cans mode='slack' className='!h-[110px]' />
        <h1 className='screen-title'>Hi. What should people call you?</h1>
        <p className='lede'>
          There’s no account. Your name and sticker stay on this computer and only go to rooms you
          join.
        </p>
        <ProfileFields
          draft={draft}
          onChange={(d) => {
            setDraft(d)
            setError(null)
          }}
          error={error ?? workerError}
          autoFocus
        />
        <div className='mt-[22px] flex flex-wrap items-center gap-2.5'>
          <button className='btn' type='submit'>
            That’s me
          </button>
          <span className='scrawl'>you can change this later</span>
        </div>
      </form>
    </div>
  )
}
