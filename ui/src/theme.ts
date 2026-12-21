// Theme preference: dark (default), light, or follow the system.
// Stored per computer in localStorage; it is a convenience, so failures are ignored.

export type ThemePref = 'dark' | 'light' | 'system'

const KEY = 'knothole-theme'
const media = window.matchMedia('(prefers-color-scheme: light)')

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'system' || v === 'dark') return v
  } catch {}
  return 'dark'
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref)
  } catch {}
  apply(pref)
}

function apply(pref: ThemePref) {
  const theme = pref === 'system' ? (media.matches ? 'light' : 'dark') : pref
  document.documentElement.dataset.theme = theme
}

export function applyStoredTheme() {
  apply(getThemePref())
  media.addEventListener('change', () => {
    if (getThemePref() === 'system') apply('system')
  })
}
