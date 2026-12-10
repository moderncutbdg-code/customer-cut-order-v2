import React, { useState } from 'react'
import { Sun, Moon } from 'lucide-react'
import { toggleTheme } from '../theme'

export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  )
  const label = theme === 'dark' ? 'Mode terang' : 'Mode gelap'
  return (
    <button
      type="button"
      className={`p-2 rounded-lg text-ink-700 hover:bg-slate-100 ${className}`}
      onClick={() => setTheme(toggleTheme())}
      aria-label={label}
      title={label}
    >
      {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  )
}
