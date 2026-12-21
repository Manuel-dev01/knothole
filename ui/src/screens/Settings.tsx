import { useState, type FormEvent } from 'react'
import type { Profile } from '../../../shared/protocol'
import { Icon } from '../art'
import { getThemePref, setThemePref, type ThemePref } from '../theme'
import { ProfileFields, draftFrom, type ProfileDraft } from './Welcome'

const THEMES: { id: ThemePref; label: string }[] = [
  { id: 'dark', label: 'Dark (default)' },
  { id: 'light', label: 'Light' },
  { id: 'system', label: 'System' }
]

export function Settings({
  profile,
  version,
  narrow,
  onSave,
  onClose,
  onOpenRooms
}: {
  profile: Profile
  version: string
  narrow: boolean
  onSave: (d: ProfileDraft) => void
  onClose: () => void
  onOpenRooms: () => void
}) {
  const [draft, setDraft] = useState(() => draftFrom(profile))
  const [error, setError] = useState<string | null>(null)
  const [theme, setTheme] = useState(getThemePref)

  function save(e: FormEvent) {
    e.preventDefault()
    if (!draft.name.trim()) return setError('Add a name so people know it’s you.')
    onSave({ ...draft, name: draft.name.trim() })
  }

  return (
    <div className='flex h-full min-w-0 flex-1 flex-col'>
      <header className='flex h-[58px] flex-none items-center gap-2.5 border-b border-ln px-2.5'>
        {narrow && (
          <button className='icon-btn' aria-label='Your rooms' onClick={onOpenRooms}>
            <Icon.rooms />
          </button>
        )}
        <button className='btn btn-ghost !px-3 !py-2' onClick={onClose}>
          <Icon.back />
          Back
        </button>
      </header>
      <div className='flex-1 overflow-auto px-7 py-6'>
        <h1 className='screen-title !text-3xl'>Settings</h1>

        <form className='max-w-[560px] border-b border-ln py-[18px]' onSubmit={save} noValidate>
          <h2 className='text-[17px] leading-tight font-extrabold tracking-[-0.02em]'>You</h2>
          <ProfileFields
            draft={draft}
            onChange={(d) => {
              setDraft(d)
              setError(null)
            }}
            error={error}
            stickerSize={36}
          />
          <p className='field-hint'>
            Your new name and sticker show on messages you send from now on.
          </p>
          <button className='btn mt-4' type='submit'>
            Save
          </button>
        </form>

        <section className='max-w-[560px] border-b border-ln py-[18px]'>
          <h2 className='mb-2.5 text-[17px] leading-tight font-extrabold tracking-[-0.02em]'>
            Theme
          </h2>
          <div className='flex flex-wrap gap-2' role='radiogroup' aria-label='Theme'>
            {THEMES.map((t) => (
              <button
                key={t.id}
                className='chip-radio'
                role='radio'
                aria-checked={theme === t.id}
                onClick={() => {
                  setTheme(t.id)
                  setThemePref(t.id)
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section className='max-w-[560px] border-b border-ln py-[18px]'>
          <h2 className='mb-2.5 text-[17px] leading-tight font-extrabold tracking-[-0.02em]'>
            How knothole behaves
          </h2>
          <ul className='facts !mt-0'>
            <li>“Online” means connected to you.</li>
            <li>Message order follows each sender’s clock.</li>
            <li>Two people both behind very strict networks may not connect.</li>
            <li>Offline messages need both people online at some point.</li>
            <li>Messages are plain text.</li>
          </ul>
        </section>

        <section className='max-w-[560px] py-[18px]'>
          <h2 className='mb-2.5 text-[17px] leading-tight font-extrabold tracking-[-0.02em]'>
            About
          </h2>
          <p className='leading-relaxed text-tx2'>
            Version {version} · Open source, Apache-2.0
            <br />
            Built on Holepunch’s Pear stack: Hyperswarm, Autobase and blind pairing.
          </p>
        </section>
      </div>
    </div>
  )
}
