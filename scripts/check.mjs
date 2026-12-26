// The repository's own gate, run by `npm run check` and by the hooks in .githooks (docs/git-workflow.md).
// `--staged` reads what is staged instead of the files on disk. Uses only what Node ships with.
import { draw } from './lanes.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const isStaged = process.argv.includes('--staged')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const listed = git('ls-files', '-z', '--cached', ...(isStaged ? [] : ['--others', '--exclude-standard'])).split('\0').filter(Boolean)
const files = isStaged ? listed : listed.filter(path => existsSync(path))
const cache = new Map()
const read = path => {
  if (!cache.has(path)) cache.set(path, isStaged ? git('show', `:${path}`) : readFileSync(path, 'utf8'))
  return cache.get(path)
}
const failures = []
const fail = (path, line, why) => failures.push(`${path}${line ? `:${line}` : ''}: ${why}`)
const eachLine = (path, visit) => read(path).split('\n').forEach((line, i) => visit(line, i + 1))

// 1. Nothing private. A finding names the rule and the line, never the text.
const PRIVATE = [
  [/\/(?:Users|home)\/[A-Za-z0-9._-]+|\b[A-Z]:\\Users\\[A-Za-z0-9._-]+/, 'a home folder path'],
  [/\/private\/(?:tmp|var)\/|\/var\/folders\//, 'a temporary folder path'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'a full session id'],
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/, 'a private key'],
  [/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{35}|(?:AKIA|ASIA)[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})/, 'a key or token'],
  [/\bhttps?:\/\/[^/\s@'"`]+@/, 'credentials in an address'],
]
const MAIL = /[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g
const BAD_NAME = /(?:^|\/)(?:\.env(?!\.example)[^/]*|[^/]*\.(?:pem|key|p12|sqlite3?|db|bak|orig|tmp))$/i
// Names that must never appear, one a line, kept outside git. The gate runs without the file too.
const NAMES = 'tasks/private-names.txt'
const names = existsSync(NAMES) ? readFileSync(NAMES, 'utf8').split('\n').map(one => one.trim().toLowerCase()).filter(one => one && !one.startsWith('#')) : []
for (const path of files) {
  if (BAD_NAME.test(path)) fail(path, 0, 'a file of this kind does not belong in the repository')
  if (names.some(name => path.toLowerCase().includes(name))) fail(path, 0, 'a private name in the file name')
  eachLine(path, (line, n) => {
    for (const [pattern, why] of PRIVATE) if (pattern.test(line)) fail(path, n, why)
    for (const [, domain] of line.matchAll(MAIL)) if (!/(?:^|\.)example(?:\.com|\.org|\.net)?$/i.test(domain)) fail(path, n, 'an email address')
    if (names.some(name => line.toLowerCase().includes(name))) fail(path, n, 'a private name')
  })
}

// 2. Links, images and anchors in Markdown resolve. No mermaid.
const slug = title => title.replace(/`/g, '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
const prose = path => {
  let isCode = false
  return read(path).split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) return (isCode = !isCode), ''
    return isCode ? '' : line
  })
}
const markdown = files.filter(path => path.endsWith('.md'))
const anchors = path => new Set(prose(path).flatMap(line => /^#+ (.*)$/.exec(line)?.[1] ?? []).map(slug))
for (const path of markdown) {
  if (/^\s*(```|~~~)\s*mermaid/m.test(read(path))) fail(path, 0, 'draw figures as SVG, not mermaid')
  prose(path).forEach((line, i) => {
    for (const [, inline, image] of line.replace(/`[^`]*`/g, '``').matchAll(/\]\(([^)\s]+)\)|\bsrc="([^"]+)"/g)) {
      const target = inline ?? image
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
      const [file, anchor] = target.split('#')
      const found = file === '' ? path : posix.normalize(posix.join(posix.dirname(path), decodeURI(file)))
      if (!files.includes(found) && !files.some(one => one.startsWith(`${found.replace(/\/$/, '')}/`))) fail(path, i + 1, `dead link ${target}`)
      else if (anchor && found.endsWith('.md') && !anchors(found).has(decodeURI(anchor))) fail(path, i + 1, `no heading for ${target}`)
    }
  })
}

// 3. An English document and its Chinese version have the same shape, links and numbers of rows.
const shape = path => {
  const lines = prose(path)
  const count = pattern => lines.filter(line => pattern.test(line)).length
  return {
    headings: lines.flatMap(line => /^(#+) /.exec(line)?.[1].length ?? []).join(''),
    'table rows': count(/^\|/),
    'list items': count(/^\s*(?:-|\d+\.) /),
    'web links': lines.flatMap(line => line.match(/https?:\/\/[^\s)"`]+/g) ?? []).sort().join(' '),
  }
}
for (const path of markdown.filter(one => one.endsWith('.zh-CN.md'))) {
  const english = path.replace('.zh-CN.md', '.md')
  if (!files.includes(english)) { fail(path, 0, `no English version ${english}`); continue }
  const [en, zh] = [shape(english), shape(path)]
  for (const key of Object.keys(en)) if (en[key] !== zh[key]) fail(path, 0, `${key} differ from ${english}`)
}

// An English document or figure shows Chinese only in the link to its Chinese version. DESIGN.md is Chinese.
for (const path of files.filter(one => (one.endsWith('.md') && !one.endsWith('.zh-CN.md') && one !== 'DESIGN.md') || /\.en\.(?:svg|json)$/.test(one))) {
  eachLine(path, (line, n) => {
    if (/\p{Script=Han}/u.test(line.replace(/\[简体中文\]\([^)]*\.zh-CN\.md\)/g, ''))) fail(path, n, 'Chinese in an English document')
  })
}

// 4. Each figure keeps its description beside it, in both languages.
const figures = files.filter(path => path.startsWith('docs/diagrams/'))
const bare = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, '')
/** The boxes and arrows of a description, without their words. */
const outline = path => {
  const { nodes = [], edges = [] } = JSON.parse(read(path))
  return JSON.stringify([nodes.map(one => [one.id, one.lane, one.rows?.length]), edges.map(one => [one.from, one.to, one.type, one.label === undefined])])
}
for (const path of figures) {
  const [, name, lang, kind] = /^(.*?)(?:\.(en|zh))?\.(svg|json)$/.exec(path) ?? []
  if (!name || (kind === 'svg' && !lang)) { fail(path, 0, 'is named neither <name>.<en|zh>.svg nor .json'); continue }
  // scripts/lanes.mjs draws both languages from one description; the others have one for each.
  const isLanes = files.includes(`${name}.json`)
  if (!isLanes && kind === 'json' && lang === 'zh' && files.includes(`${name}.en.json`) && outline(path) !== outline(`${name}.en.json`)) fail(path, 0, `boxes or arrows differ from ${name}.en.json`)
  const needs = isLanes || !lang ? [`${name}.json`, `${name}.en.svg`, `${name}.zh.svg`] : ['en', 'zh'].flatMap(one => [`${name}.${one}.json`, `${name}.${one}.svg`])
  for (const need of needs) if (!files.includes(need)) fail(path, 0, `${need} is missing`)
  // Drawn elsewhere, so not drawn again here: at least every word of the description is in the figure.
  if (!isLanes && kind === 'json' && files.includes(`${name}.${lang}.svg`)) {
    const drawn = bare(read(`${name}.${lang}.svg`).replace(/<[^>]*>/g, ''))
    const { nodes = [], edges = [] } = JSON.parse(read(path))
    for (const text of [...nodes.flatMap(one => [one.label, ...(one.rows ?? []).map(row => row.text)]), ...edges.map(one => one.label)]) {
      if (text && !drawn.includes(bare(text))) fail(path, 0, `"${text}" is not in the figure; draw it again`)
    }
  }
  if (!isLanes || kind !== 'svg') continue
  try {
    if (read(path) !== draw(JSON.parse(read(`${name}.json`)), lang)) fail(path, 0, 'is not what its description draws; run node scripts/lanes.mjs')
  } catch (error) { fail(path, 0, `${name}.json cannot be drawn: ${error.message}`) }
}

// 5. Module boundaries (docs/architecture.md, section 3).
const IMPORTS = { 'hooks/words.ts': ['type ../types'], 'hooks/question.ts': [], 'hooks/board.ts': ['type ../types', './question', './words', 'type ./words'], 'hooks/icons.ts': ['type ../types'], 'hooks/register.tsx': ['claude-code', 'type claude-code', 'type ../types', './board', './icons', 'type ./icons', './words', 'type ./words'] }
for (const path of files.filter(one => /^hooks\/.*\.tsx?$/.test(one))) {
  const code = read(path)
  for (const [, isType, from] of code.matchAll(/^\s*(?:import|export) (type )?(?:[^;'"]*?from )?['"]([^'"]+)['"]/gm)) {
    if (!(IMPORTS[path] ?? []).includes(`${isType ?? ''}${from}`)) fail(path, 0, `may not import ${isType ?? ''}${from}`)
  }
  if (/\$\.(?:http|process|fs|model)\b|\$\[|\bfetch\b\s*\(|\bimport\(|\brequire\(|\beval\(|\bnew Function\b|\bWebSocket\b|\bglobalThis\b|\bprocess\./.test(code)) fail(path, 0, 'uses the network, a process, files or a model, or loads code')
  if (path !== 'hooks/register.tsx' && /\$\./.test(code)) fail(path, 0, 'calls the engine; only register.tsx may')
}

// 6. Product and architecture follow the code: no version of the mod and no date. A version Claude Code needs may stand.
for (const path of markdown.filter(one => /^docs\/(?:architecture|product)/.test(one))) {
  prose(path).forEach((line, i) => {
    if (/\b20\d\d-\d\d(?:-\d\d)?\b/.test(line)) fail(path, i + 1, 'states a date')
    if (/\b\d+\.\d+\.\d+\b/.test(line) && !/Claude Code/.test(line)) fail(path, i + 1, 'states a version of the mod')
  })
}

if (failures.length > 0) {
  console.error(failures.join('\n'))
  console.error(`check: ${failures.length} problem${failures.length === 1 ? '' : 's'}`)
  process.exit(1)
}
console.log(`check: ${files.length} ${isStaged ? 'staged ' : ''}files, no problems${names.length > 0 ? '' : ' (no local list of private names)'}`)
