import { create } from 'zustand'
import { getSettings, onUpgradeBlocked, saveSettings } from '../lib/db'
import { DEFAULT_SETTINGS, type Settings } from '../lib/types'

interface SettingsState {
  settings: Settings
  loaded: boolean
  /** Why the database cannot be used: another tab holds the old one, or it will not open. */
  problem: 'blocked' | 'failed' | null
  load: () => Promise<void>
  update: (patch: Partial<Settings>) => Promise<void>
}

export const useSettings = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  problem: null,
  async load() {
    onUpgradeBlocked(() => set({ problem: 'blocked' }))
    try {
      const settings = await getSettings()
      set({ settings, loaded: true, problem: null })
      applyTheme(settings.theme)
    } catch {
      // Nothing is deleted or downgraded here: the data is most likely intact.
      set({ problem: 'failed' })
    }
  },
  async update(patch) {
    const settings = await saveSettings(patch)
    set({ settings })
    if (patch.theme) applyTheme(settings.theme)
  },
}))

export function applyTheme(theme: Settings['theme']) {
  if (typeof document === 'undefined') return
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  const resolved = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
  document.documentElement.dataset.theme = resolved
}
