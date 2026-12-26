// Theme provider: light / dark / system with no flash on load
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

export type Theme = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'hb-theme'

interface ThemeContextValue {
  theme: Theme
  setTheme: (t: Theme) => void
  isDark: boolean
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function resolveEffectiveTheme(theme: Theme, prefersDark?: boolean): 'light' | 'dark' {
  if (theme === 'system') {
    if (typeof prefersDark === 'boolean') return prefersDark ? 'dark' : 'light'
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
      ? 'dark'
      : 'light'
  }
  return theme
}

export function applyThemeToDocument(
  eff: 'light' | 'dark',
  root: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null
): void {
  if (!root) return
  root.classList.toggle('dark', eff === 'dark')
  root.setAttribute('data-theme', eff)
  root.style.colorScheme = eff
}

function getEffective(theme: Theme): 'light' | 'dark' {
  return resolveEffectiveTheme(theme)
}

function applyTheme(t: Theme): void {
  applyThemeToDocument(getEffective(t))
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY)
      if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
    } catch {
      // Ignore storage errors
    }
    return 'system'
  })

  const setTheme = (t: Theme) => {
    setThemeState(t)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t)
    } catch {
      // Ignore storage errors
    }
    applyTheme(t)
  }

  // Apply on mount and whenever theme changes
  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  // Follow OS preference changes when theme is 'system'
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => {
      if (theme === 'system') applyTheme('system')
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [theme])

  const isDark = getEffective(theme) === 'dark'

  return (
    <ThemeContext.Provider value={{ theme, setTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
