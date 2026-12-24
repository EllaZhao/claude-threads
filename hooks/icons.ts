import type { Status } from '../types'

// Lucide (https://lucide.dev), ISC; some drawings are from Feather, MIT. See LICENSE-lucide.txt.
const DRAWN = {
  waiting: '<path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/><path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5"/><path d="M12 17h.01"/>',
  miss: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  working: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  background: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  queued: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  done: '<circle cx="12" cy="12" r="10"/><path d="m16 9-5.5 5.5L8 12"/>',
  resolved: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  open: '<path d="m6 9 6 6 6-6"/>',
  folded: '<path d="m9 18 6-6-6-6"/>',
} satisfies Record<Status | 'send' | 'back' | 'open' | 'folded', string>

export type IconName = keyof typeof DRAWN

// The app draws an Svg as a picture, which no theme color reaches. These read
// at 3:1 or better on its light page and on its dark one.
const AMBER = '#b7791f'
const BLUE = '#2f7fe0'
const GREEN = '#2f9e55'
const GRAY = '#808080'
const INK: Record<IconName, string> = {
  waiting: AMBER, miss: AMBER, working: BLUE, background: BLUE, queued: GRAY, done: GREEN, resolved: GRAY,
  send: '#ffffff', back: GRAY, open: GRAY, folded: GRAY,
}

export const iconOf = (name: IconName): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${INK[name]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${DRAWN[name]}</svg>`
