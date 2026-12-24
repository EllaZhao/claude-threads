// Draws the figures that have one area for each role, from docs/diagrams/<name>.json to <name>.en.svg and <name>.zh.svg.
//   node scripts/lanes.mjs    draws them all again. `npm run check` fails if a figure is not what this draws.
// One description holds both languages. Positions are in the figure's own units; nothing is laid out by itself.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const FOLDER = new URL('../docs/diagrams/', import.meta.url)
const ROUND = 12
// The colors, icons and card layout are those of the figures drawn with the svg-diagram skill, so that all figures look alike.
const LIGHT = { shell: '#F9F9FB', card: '#FFFFFF', panel: '#F1F4F8', line: '#E3EAF1', edge: '#D9E2EC', text: '#1D2430', soft: '#3E4757', flow: '#606B7C', user: '#756208', 'user-bg': '#F3F0E1', mod: '#2863AB', 'mod-bg': '#E2EAF4', ai: '#3A732C', 'ai-bg': '#E7F0E5', other: '#7C3D96', 'other-bg': '#F0E7F4', disk: '#3E4757', 'disk-bg': '#E6EBF1', alert: '#A8480B', 'alert-bg': '#FFF3E4', 'alert-edge': '#E0A266' }
const DARK = { shell: '#001C40', card: '#002453', panel: '#0B3266', line: '#1C3E6B', edge: '#2B5080', text: '#EEF4FC', soft: '#BFD0E5', flow: '#A3B3C9', user: '#CDB760', 'user-bg': '#19344F', mod: '#81B4F6', 'mod-bg': '#0D3466', ai: '#87C47A', 'ai-bg': '#0D3553', other: '#CFA8F2', 'other-bg': '#1E3266', disk: '#BFD0E5', 'disk-bg': '#143B6E', alert: '#F5B56B', 'alert-bg': '#3A3140', 'alert-edge': '#B9803F' }
const ICONS = {
  person: 'M-5 5Q0 -1 5 5M-2.5 -3.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0',
  step: 'M-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
  decision: 'M0 -6L6 0L0 6L-6 0Z',
  store: 'M-5 -4C-5 -6.5 5 -6.5 5 -4C5 -1.5 -5 -1.5 -5 -4V4C-5 6.5 5 6.5 5 4V-4',
  page: 'M-4 -6H1L4 -3V6H-4ZM-1.5 0H1.5M-1.5 3H1.5',
  pane: 'M-6 -5H6V5H-6ZM1.5 -5V5',
  bell: 'M-4.5 3.5C-3 2 -3.5 -5 0 -5C3.5 -5 3 2 4.5 3.5ZM-1.2 5.6H1.2',
  ai: 'M0 -6Q0.8 -0.8 6 0Q0.8 0.8 0 6Q-0.8 0.8 -6 0Q-0.8 -0.8 0 -6Z',
}
const vars = palette => Object.entries(palette).map(([key, value]) => `--${key}:${value}`).join(';')
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A line through `points`, across or down only, with round corners. */
const route = points => points.map(([x, y], i) => {
  if (i === 0) return `M${x} ${y}`
  const next = points[i + 1]
  if (!next) return `L${x} ${y}`
  const round = Math.min(ROUND, ...[points[i - 1], next].map(([a, b]) => Math.hypot(a - x, b - y) / 2))
  const toward = ([a, b]) => `${x + Math.sign(a - x) * round} ${y + Math.sign(b - y) * round}`
  return `L${toward(points[i - 1])}Q${x} ${y} ${toward(next)}`
}).join('')

/** About how wide `text` is: a Chinese character is as wide as the font is high, a letter a little over half of that. */
const widthOf = (text, size) => [...text].reduce((sum, one) => sum + (one.codePointAt(0) > 0x2e7f ? 1 : 0.56), 0) * size

export const draw = (spec, lang) => {
  const raw = text => typeof text === 'string' ? text : text[lang]
  const words = (x, y, text, { size = 12, weight = 400, fill = 'soft', anchor = 'start', room = Infinity } = {}) => {
    if (widthOf(raw(text), size) > room) throw new Error(`${spec.id}.${lang}: no room for "${raw(text)}"`)

    return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="var(--${fill})">${escape(raw(text))}</text>`
  }
  const icon = (x, y, name, tone) => [
    `<rect x="${x}" y="${y}" width="22" height="22" rx="6" fill="var(--${tone}-bg)"/>`,
    `<path transform="translate(${x + 11} ${y + 11})" d="${ICONS[name]}" fill="none" stroke="var(--${tone})" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  ]
  const line = (points, { hot, dashed } = {}) =>
    `<path d="${route(points)}" fill="none" stroke="var(--${hot ? 'alert' : 'flow'})" stroke-width="${hot ? 2 : 1.5}"${dashed ? ' stroke-dasharray="5 4"' : ''} marker-end="url(#${spec.id}-${hot ? 'alert' : 'flow'})"/>`
  const { width, height } = spec
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escape(raw(spec.title))}" font-family="'Noto Sans SC Variable','Noto Sans SC',-apple-system,'Segoe UI','PingFang SC',sans-serif">`,
    `<style>svg{${vars(LIGHT)}}@media (prefers-color-scheme:dark){svg{${vars(DARK)}}}</style>`,
    `<defs>${['flow', 'alert'].map(one => `<marker id="${spec.id}-${one}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--${one})"/></marker>`).join('')}</defs>`,
    `<rect width="${width}" height="${height}" rx="14" fill="var(--shell)"/>`,
    words(spec.margin, 32, spec.title, { size: 16, weight: 600, fill: 'text', room: width - 2 * spec.margin }),
    ...spec.panels.map(({ x, y, w, h }) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="var(--panel)"/>`),
    ...spec.rules.map(({ x, y, w }) => `<path d="M${x} ${y}H${x + w}" stroke="var(--edge)" stroke-dasharray="2 4"/>`),
    // A heading in the middle of its area: what it is, and in small what that means here.
    ...spec.heads.flatMap(({ x, y, w, h, tone, name, sub }) => [
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="var(--${tone}-bg)"/>`,
      words(x + w / 2, y + h / 2 + (sub ? -4 : 5), name, { size: 14, weight: 600, fill: tone, anchor: 'middle', room: w - 16 }),
      ...(sub ? [words(x + w / 2, y + h / 2 + 14, sub, { fill: tone, anchor: 'middle', room: w - 16 })] : []),
    ]),
    ...spec.rows.map(({ x, y, name }) => words(x, y, name, { weight: 600, fill: 'flow' })),
    ...spec.lines.map(({ points, ...kind }) => line(points, kind)),
    ...spec.labels.flatMap(({ x, y, text, hot }) => {
      const w = Math.ceil(widthOf(raw(text), 12)) + 12

      return [`<rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="6" fill="var(--card)"/>`, words(x, y + 4, text, { weight: 500, fill: hot ? 'alert' : 'flow', anchor: 'middle' })]
    }),
    ...spec.cards.flatMap(({ x, y, w = 200, tone, icon: glyph, name, text, hot }) => [
      `<rect x="${x}" y="${y}" width="${w}" height="70" rx="10" fill="var(--${hot ? 'alert-bg' : 'card'})" stroke="var(--${hot ? 'alert-edge' : 'edge'})"/>`,
      ...icon(x + 12, y + 9, glyph, hot ? 'alert' : tone),
      words(x + 42, y + 25, name, { size: 14, weight: 600, fill: hot ? 'alert' : 'text', room: w - 50 }),
      `<path d="M${x + 14} ${y + 38}H${x + w - 14}" stroke="var(--${hot ? 'alert-edge' : 'line'})"/>`,
      words(x + 14, y + 57, text, { room: w - 24 }),
    ]),
    ...spec.legend.flatMap(({ x, y, text, ...kind }) => [line([[x, y], [x + 34, y]], kind), words(x + 42, y + 4, text, { fill: kind.hot ? 'alert' : 'soft' })]),
    '</svg>',
    '',
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of readdirSync(FOLDER).filter(one => /^[a-z-]+\.json$/.test(one))) {
    const spec = JSON.parse(readFileSync(new URL(file, FOLDER), 'utf8'))
    if (`${spec.id}.json` !== file) throw new Error(`${file}: its id is ${spec.id}`)
    for (const lang of ['en', 'zh']) writeFileSync(new URL(`${spec.id}.${lang}.svg`, FOLDER), draw(spec, lang))
    console.log(`drew ${spec.id}`)
  }
}
