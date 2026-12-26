import type { Board, Entry, Link, Sent, Status, Thread, Told } from '../types'
import { closing, isSame } from './question'
import { REPLY, SAID, words as ui } from './words'
import type { Words } from './words'

export const EMPTY: Board = { last: 0, threads: [] }

// The board is written into the transcript as a whole, so each part is bounded.
const MOST_THREADS = 50
const MOST_LOG = 10
const MOST_LOG_SETTLED = 4
const MOST_WORDS = 240
const MOST_LINKS = 6
const MOST_JOINED = 20
// The first words kept of a message, to find its row by.
const MOST_QUOTE = 120
const REPORTED = ['working', 'background', 'waiting', 'done'] as const

export type Update = {
  id?: string
  from?: string
  into?: string
  title?: string
  status?: (typeof REPORTED)[number]
  note?: string
  options?: string[]
  recommended?: string
}

export const clip = (text: string, most: number): string => {
  const line = [...text.replace(/\s+/g, ' ').trim()]
  return line.length > most ? `${line.slice(0, most).join('')}…` : line.join('')
}

const isOpen = (thread: Thread): boolean =>
  thread.status !== 'done' && thread.status !== 'resolved'

export const openThreads = (board: Board): Thread[] => board.threads.filter(isOpen)

/** The thread `id`, or the one it was joined to: a line Claude was given before still names it. */
export const find = (board: Pick<Board, 'threads'>, id: string): Thread | undefined =>
  id === '' ? undefined : board.threads.find(one => one.id === id) ?? board.threads.find(one => one.joined?.includes(id))

/** Drops the oldest settled threads first; one that is open, or whose session waits on the person, is never dropped. */
const trim = (threads: Thread[]): Thread[] => {
  let extra = threads.length - MOST_THREADS
  const kept = extra <= 0 ? threads : threads.filter(one => isOpen(one) || held({ threads }, one) !== undefined || extra-- <= 0)
  return kept.map(one => (isOpen(one) || one.log.length <= MOST_LOG_SETTLED ? one : { ...one, log: one.log.slice(-MOST_LOG_SETTLED) }))
}

export const cut = (text: string, most: number): string => [...text.trim().slice(0, most * 2)].slice(0, most).join('')

/** The person's message as a project's task receives it: an envelope of its server's, after the paths of any images. */
const WAKE = /(?:@"[^"\n]+"[ \t]+)*<wake\b[^>]*>[\s\S]*?<\/wake>/g
const unwake = (text: string): string =>
  text.replace(WAKE, whole => {
    const said = [...whole.matchAll(/<message\b[^>]*\bfrom="human"[^>]*>([\s\S]*?)<\/message>/g)]
      .map(one => (one[1] ?? '').replace(/<attachment\b[^>]*>[\s\S]*?<\/attachment>/g, '').trim())
      .filter(Boolean)
      .join('\n')
    return said === '' ? whole : said.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  })
const isWake = (text: string): boolean => /^\s*(?:@"[^"\n]+"[ \t]+)*<wake\b/.test(text)

/**
 * The words alone. The desktop app puts reminders of its own ahead of what is typed in a side
 * chat, and the selected passage ahead of a reply to one; a passage sent by itself is kept.
 */
const bare = (text: string): string => {
  const said = text.replace(/^(?:\s*<system-reminder>[\s\S]*?<\/system-reminder>)+\s*/, '')
  const under = said.replace(/^\s*<!-- attach -->\n(?:>.*(?:\n|$))+\s*/, '')
  const own = under.trim() === '' ? said.replace(/^\s*<!-- attach -->\n/, '') : under
  // One quoted further down, in a log the person pasted, stays as it is.
  return isWake(own) ? unwake(own) : own
}

/** What the person typed: a mod that rewrote the prompt first may keep the words in a note beside it. */
export const typedText = (text: string, context: readonly string[] | undefined): string => {
  for (const note of context ?? []) {
    const original = /<original>\n([\s\S]*?)\n<\/original>/.exec(note)?.[1]
    if (original !== undefined) return bare(original)
  }
  return bare(text)
}

const write = (log: Entry[], entry: Entry): Entry[] => {
  const last = log.at(-1)
  return last?.who === entry.who && last?.note === entry.note
    ? [...log.slice(0, -1), { ...last, ...entry }]
    : [...log, entry].slice(-MOST_LOG)
}

/** With `who`, the note is also a line of the thread's conversation; without, it is the row's alone. */
export const move = (thread: Thread, status: Status, note: string, at: number, who?: Entry['who']): Thread => ({
  ...thread,
  status,
  note,
  at,
  base: undefined,
  options: status === 'waiting' ? thread.options : [],
  pick: status === 'waiting' ? thread.pick : undefined,
  log: who === undefined || note === '' ? thread.log : write(thread.log, { at, status, note, who }),
})

/** The person's words, added to the thread's conversation. */
export const say = (thread: Thread, text: string, at: number, isReply?: true): Thread => ({
  ...thread,
  log: write(thread.log, { at, status: thread.status, note: cut(text, MOST_WORDS), who: 'you', uuid: '', ...(isReply && { isReply }) }),
})

/** The lines to draw. A note on progress is left out once something came after it. */
export const talk = (thread: Thread): Entry[] =>
  thread.log.filter((one, index, all) => {
    // 0.1.0 named no speaker.
    if (one.who === undefined) return !['queued', 'working', 'resolved'].includes(one.status)
    return one.who !== 'claude' || one.status !== 'working' || index === all.length - 1
  })

const FILE = /@(?:"([^"\n]+)"|((?:~|\.{1,2})?\/[^\s"]+))/g
const fileName = (path: string): string => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** What a thread is called until Claude names it: the words, not the paths of the files sent ahead of them. */
export const titleOf = (text: string): string => {
  const said = text.replace(/<\/?pasted_content\b[^>\n]*>/g, ' ')
  const own = said.replace(/^(?:\s*@(?:"[^"\n]+"|(?:~|\.{1,2})?\/[^\s"]+)(?=\s|$))+/, '')
  const named = (own.trim() === '' ? said : own).replace(FILE, (_, quoted?: string, plain?: string) => fileName(quoted ?? plain ?? ''))
  return clip(named.trim() === '' ? text : named, 28)
}

const create = (id: string, title: string, quote: string, uuid: string, at: number): Thread => ({
  id, title, status: 'queued', note: '', options: [], quote, uuid, at, log: [],
})

export const capture = (board: Board, text: string, at: number): { board: Board; id: string } => {
  const quote = cut(text, MOST_QUOTE)
  const same = board.threads.find(one => one.status === 'queued' && one.uuid === '' && one.quote === quote)
  if (same) return { board, id: same.id }
  const last = board.last + 1
  const id = `t${last}`
  const thread = say(move(create(id, titleOf(text), quote, '', at), 'queued', ui().queued, at), text, at)
  return { board: { ...board, last, threads: trim([...board.threads, thread]) }, id }
}

export const drop = (board: Board, id: string): Board => ({
  ...board,
  threads: board.threads.filter(one => one.id !== id),
})

export const change = (board: Board, id: string, by: (thread: Thread) => Thread): Board => ({
  ...board,
  threads: board.threads.map(one => (one.id === id ? by(one) : one)),
})

/** What the person wrote, without the note this mod adds after it: titles there would match other messages. */
const words = (text: string): string => bare(text).split('[threads] ')[0] ?? ''

/**
 * What a message that came in while Claude worked reads as. The engine puts the whole of it in a
 * reminder with lines of its own around it, so what `bare` leaves out of any other row is the message here.
 */
const inner = (text: string): string => unwake(text.replace(/<\/?system-reminder>/g, ''))

/** Where `said` stands in `text` as a message of its own, on lines no other words share; -1 where it does not. */
const placeOf = (text: string, said: string, isCut: boolean): number => {
  // Looks at the line around each hit alone: a pasted log may hold a short message many times over.
  const isBlank = (at: number): boolean => text[at] === ' ' || text[at] === '\t'
  for (let at = text.indexOf(said); at >= 0; at = text.indexOf(said, at + 1)) {
    let from = at - 1
    while (from >= 0 && isBlank(from)) from--
    if (from >= 0 && text[from] !== '\n') continue
    let to = at + said.length
    while (!isCut && isBlank(to)) to++
    if (isCut || to >= text.length || text[to] === '\n' || text[to] === '\r') return at
  }
  return -1
}

/**
 * The threads whose messages a row holds. The longest is looked for first and then taken out, so
 * that a short message is not found inside another one. Words that stand on no line of their own
 * are looked for anywhere, but only in a row that holds no known message: the app may have put
 * something beside them. Never in a wrapped row, which may as well tell of something else.
 */
export const spoken = (board: Board, typed: string, isWrapped = false): Set<string> => {
  const by = new Map<string, { ids: string[]; isCut: boolean }>()
  const note = (words: string, id: string, most: number): void => {
    if (words === '') return
    const old = by.get(words)
    by.set(words, { ids: [...(old?.ids ?? []), id], isCut: old?.isCut === true || [...words].length >= most })
  }
  for (const one of board.threads) {
    note(one.quote, one.id, MOST_QUOTE)
    for (const entry of one.log) if (entry.who === 'you' && entry.uuid === '' && !entry.isReply) note(entry.note, one.id, MOST_WORDS)
  }
  const all = [...by].sort(([a], [b]) => b.length - a.length)
  const take = (placed: (text: string, words: string, isCut: boolean) => number): Set<string> => {
    let rest = typed
    const ids = new Set<string>()
    for (const [words, { ids: of, isCut }] of all) {
      const at = placed(rest, words, isCut)
      if (at < 0) continue
      of.forEach(id => ids.add(id))
      rest = `${rest.slice(0, at)}\0${rest.slice(at + words.length)}`
    }
    return ids
  }
  const own = take(placeOf)
  return own.size > 0 || isWrapped ? own : take((text, words) => text.indexOf(words))
}

const start = (thread: Thread, at: number): Thread =>
  thread.status === 'queued' ? move(thread, 'working', ui().working, at) : thread

/** The messages reached Claude in the row `uuid`, which holds several where they queued up together. */
export const deliver = (board: Board, text: string, uuid: string, at: number, isWrapped = false): Board => {
  const typed = isWrapped ? inner(text) : words(text)
  const said = readReply(typed) === undefined ? spoken(board, typed, isWrapped) : new Set<string>()
  const isSaid = (one: Entry, of: Thread): boolean =>
    one.who === 'you' && one.uuid === '' && (one.isReply ? typed.includes(`（${of.id}）：${one.note}`) || typed.includes(` (${of.id}): ${one.note}`) : said.has(of.id))
  const isIn = (one: Thread): boolean => one.log.some(entry => isSaid(entry, one))
  if (!board.threads.some(isIn)) return board
  return {
    ...board,
    threads: board.threads.map(one =>
      !isIn(one) ? one : start({ ...one, uuid, log: one.log.map(entry => (isSaid(entry, one) ? { ...entry, uuid } : entry)) }, at)),
  }
}

export const writeReply = (thread: Thread, text: string): string => ui().reply(thread.title, thread.id, text)

/** A message sent from the pane, taken apart again; undefined for any other. */
export const readReply = (text: string): { id: string; text: string } | undefined => {
  const found = REPLY.exec(text)
  const id = found?.[1] ?? found?.[2]
  return found?.index !== 0 || id === undefined ? undefined : { id, text: text.slice(found[0].length) }
}

/** The thread a reply names that stands on any line of `text`. */
const replied = (text: string): string | undefined => {
  const found = REPLY.exec(text)
  return found?.[1] ?? found?.[2]
}

/** The thread a turn that began on `text` is about: the last of its messages, or the one a reply from the pane names. */
export const about = (board: Board, text: string, isWrapped = false): string => {
  const typed = isWrapped ? inner(text) : words(text)
  const named = isWrapped ? replied(typed) : readReply(typed)?.id
  if (named !== undefined) return find(board, named)?.id ?? ''
  const said = spoken(board, typed, isWrapped)
  return board.threads.filter(one => (one.status === 'queued' || one.status === 'working') && said.has(one.id)).at(-1)?.id ?? ''
}

/** A turn began on `text`: recorded messages, or a reply sent from the pane, which names its thread. */
export const begin = (board: Board, text: string, at: number): Board => {
  const typed = words(text)
  const named = readReply(typed)?.id
  const said = named === undefined ? spoken(board, typed) : new Set([named])
  const isIn = (one: Thread): boolean => one.status === 'queued' && said.has(one.id)
  if (!board.threads.some(isIn)) return board
  return { ...board, threads: board.threads.map(one => (isIn(one) ? start(one, at) : one)) }
}

export const endTurn = (board: Board, reason: keyof Words['ended'], at: number): Board =>
  !board.threads.some(one => one.status === 'working')
    ? board
    : { ...board, threads: board.threads.map(one => (one.status === 'working' ? move(one, 'miss', ui().ended[reason], at, 'system') : one)) }

/** The threads whose question was answered from the pane while Claude worked: it gets each answer in a turn of its own, later. */
export const answered = (board: Board): Thread[] =>
  board.threads.filter(one => one.status === 'queued' && one.log.at(-1)?.isReply === true && one.log.findLast(entry => entry.who !== 'you')?.status === 'waiting')

/**
 * A turn's reply ended on a question that Claude reported nowhere: the thread `id` the turn was
 * about waits for its answer, or where it was about none, the one reported on last. Nothing is
 * done where a thread was set to wait since the turn began, or one waits with the same question,
 * nor while Claude has yet to get an answer: it may have asked for that one again, in any words.
 */
export const ask = (board: Board, id: string, reply: string, since: number, at: number): Board => {
  const question = closing(reply)
  if (question === '' || answered(board).length > 0) return board
  if (board.threads.some(one => one.status === 'waiting' && (one.at >= since || isSame(question, one.note)))) return board
  const own = find(board, id) ?? board.threads.filter(one => one.at >= since && one.log.at(-1)?.who === 'claude').sort((a, b) => b.at - a.at)[0]
  // One that is queued has its turn still to come, and one the person archived stays so.
  if (!own || own.status === 'queued' || own.status === 'resolved') return board
  return change(board, own.id, one => ({ ...move(one, 'waiting', clip(question, 160), at, 'claude'), options: [], pick: undefined }))
}

/** The board as the session `id` holds it: one that another session kept makes this a side chat of that one. */
export const settle = (board: Board, id: string): Board => {
  if (board.home === id) return board
  if (board.home === undefined) return { ...board, home: id }
  const asked = board.threads.filter(one => one.status === 'waiting' || one.status === 'miss')
  // A copy of a session that was started for a thread is not that session: it tells nothing in its name.
  return { ...board, home: id, from: { id: board.home, at: Object.fromEntries(asked.map(one => [one.id, one.at])) }, up: undefined }
}

/** What became here of the threads that waited where this side chat was split off. */
export const outgoing = (board: Board): Sent[] =>
  board.threads.flatMap((one): Sent[] => {
    const base = board.from?.at[one.id]
    if (base === undefined || base === one.at || one.status === 'resolved') return []
    // Under way there is work after the turn here: `working` would end as `miss` with this turn.
    const isUnderWay = one.status === 'queued' || one.status === 'working' || one.status === 'background'
    return [{
      id: one.id, base, at: one.at,
      status: isUnderWay ? 'background' : one.status,
      // The note of a queued thread is the person's own words, and stays so where Claude then sets a status alone.
      // Versions up to 1.4.6 opened such a note with 你, and a resumed session still holds them.
      note: one.status === 'queued' ? ui().queued : SAID.test(one.note) ? ui().unsaid : one.note,
    }]
  })

const SENT = ['background', 'waiting', 'miss', 'done'] as const

/** Reads what a side chat left in the store; anything of the wrong form is left out. */
export const readSent = (value: unknown): Sent[] => {
  const threads = typeof value === 'object' && value !== null ? (value as { threads?: unknown }).threads : undefined
  if (!Array.isArray(threads)) return []
  return threads.flatMap((raw: unknown): Sent[] => {
    if (typeof raw !== 'object' || raw === null) return []
    const { id, base, status, note, at } = raw as Record<string, unknown>
    const known = SENT.find(one => one === status)
    return typeof id === 'string' && typeof base === 'number' && typeof at === 'number' && typeof note === 'string' && known
      ? [{ id, base, at, note: clip(note, 160), status: known }]
      : []
  })
}

/**
 * Takes over what side chats tell. Ids alone would mix up threads, as both sessions go on counting
 * from the same number: a thread is the one meant while it stands as it did at the split, or as a
 * side chat last left it. One this session has moved since is its own again.
 */
export const absorb = (board: Board, sent: Sent[]): Board => {
  const isFor = (one: Thread, news: Sent): boolean =>
    one.id === news.id && news.at > one.at &&
    (one.base === news.base || (one.at === news.base && (one.status === 'waiting' || one.status === 'miss')))
  let next = board
  for (const news of [...sent].sort((a, b) => a.at - b.at)) {
    if (!next.threads.some(one => isFor(one, news))) continue
    next = change(next, news.id, one => ({
      ...move(one, news.status, `${ui().from}${news.note}`, news.at, news.status === 'background' ? undefined : 'claude'),
      base: news.base, options: [],
    }))
  }
  return next
}

/**
 * The line Claude ends a started session's brief with: who started it, and the key its state
 * comes back under, which names the thread. Claude writes it, since a hook that rewrote the
 * call would cost the other calls of that message their review in auto mode.
 */
export const writeMark = (parent: string, key: string): string => `[threads] parent=${parent} key=${key}`

/** The key for a session started for the thread `id` on the message of `at`; Claude adds .2, .3 … for further ones. */
export const keyFor = (id: string, at: number): string => `${id}-${at.toString(36)}`

/** The thread a key was made for. */
export const threadOfKey = (key: string): string => /^(t\d+)-/.exec(key)?.[1] ?? ''

/** The mark a brief carries, on a line of its own: the app writes notes of its own before and after what Claude wrote. */
export const readMark = (text: string): { id: string; key: string } | undefined => {
  const [, id, key] = /^\[threads\] parent=([\w-]+) key=(t\d+-[\w.]+)[ \t]*$/m.exec(text) ?? []
  return id === undefined || key === undefined ? undefined : { id, key }
}

/**
 * The app's ids of the sessions whose reports a text carries. The app lists every session this
 * one started beside them, so only the line that opens a report counts.
 */
export const reportedIn = (text: string): string[] => [...new Set([...text.matchAll(/you started \((local_[0-9a-f][0-9a-f-]{5,})\)/g)].map(one => one[1] ?? ''))]

export const link = (board: Board, id: string, made: Link): Board =>
  change(board, id, one => ({ ...one, links: [...(one.links ?? []).filter(old => old.session !== made.session), made].slice(-MOST_LINKS) }))

const STATES = ['busy', 'waiting', 'idle', 'gone'] as const
/** What an engine says it waits on; any other word a store holds is not passed on. */
const WAITS = ['permission prompt', 'input needed', 'dialog open', 'goal proposal', 'sandbox request', 'worker request']

/** Reads what a started session left in the store; anything of the wrong form is nothing. */
export const readTold = (value: unknown): Told | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const { state, waitingFor, at, isRenewed } = value as Record<string, unknown>
  const known = STATES.find(one => one === state)
  return known && typeof at === 'number' ? { state: known, waitingFor: WAITS.find(one => one === waitingFor) ?? '', at, ...(isRenewed === true && { isRenewed }) } : undefined
}

/** How long a started session may leave a word it renews every minute as it is. */
const LOST_MS = 180000

/**
 * The word of a session that was killed: it had said it was busy or waiting, and stopped renewing
 * that. `since` is from when on this session has been looking without a break: while the computer
 * slept, neither of the two could write.
 */
export const fade = (told: Told | undefined, now: number, since: number): Told | undefined =>
  told?.isRenewed && now - Math.max(told.at, since) > LOST_MS ? { state: 'lost', waitingFor: '', at: now } : told

const RANK: Record<Link['state'], number> = { waiting: 3, busy: 2, idle: 1, gone: 0, lost: 0, '': -1 }

/**
 * One word to each key. Where Claude gave two sessions the same line, the one that most needs
 * the person speaks for both, as of the newest word of either.
 */
export const gather = (told: readonly (readonly [string, Told | undefined])[]): Record<string, Told> => {
  const all: Record<string, Told> = {}
  for (const [key, news] of told) {
    if (!news || key === '') continue
    const old = all[key]
    const first = !old || RANK[news.state] > RANK[old.state] ? news : old
    all[key] = { ...first, at: Math.max(news.at, old?.at ?? 0) }
  }
  return all
}

/** Takes in what started sessions told, each under its key; the same board when nothing is newer. */
export const hear = (board: Board, told: Record<string, Told | undefined>): Board => {
  const isNews = (old: Link): boolean => {
    const news = told[old.key]
    return news !== undefined && news.at > old.at && (news.state !== old.state || news.waitingFor !== old.waitingFor)
  }
  if (!board.threads.some(one => one.links?.some(isNews))) return board
  return {
    ...board,
    threads: board.threads.map(one => (one.links?.some(isNews)
      ? { ...one, links: one.links.map(old => {
        const news = isNews(old) ? told[old.key] : undefined
        return news ? { ...old, state: news.state, waitingFor: news.waitingFor, at: news.at } : old
      }) }
      : one)),
  }
}

/**
 * The session that keeps a thread waiting on the person, where one does. A session goes on after
 * its thread is done, where the person writes to it there, so a done thread is held too, unless
 * another thread took the session over: an open one, or else the last that is done. Archiving a
 * thread lets go of it.
 */
export const held = (board: Pick<Board, 'threads'>, thread: Thread): Link | undefined => {
  if (thread.status === 'resolved') return undefined
  return thread.links?.find(link => {
    if (link.state !== 'waiting') return false
    if (isOpen(thread)) return true
    const sharing = board.threads.filter(one => one.status !== 'resolved' && one.links?.some(each => each.session === link.session))
    return !sharing.some(isOpen) && [...sharing].sort((a, b) => a.at - b.at).at(-1)?.id === thread.id
  })
}

/** Whether it is leave to act that the session waits for, not an answer. */
export const isLeave = (one: Link): boolean => one.waitingFor === 'permission prompt' || one.waitingFor === 'sandbox request'

/** Threads with sessions of their own that the person has not archived: a settled one may be taken up again. */
export const kept = (board: Board): Thread[] => board.threads.filter(one => one.status !== 'resolved' && (one.links?.length ?? 0) > 0)

/** The session a message is sent to, where the board knows it: by the app's id of it, or by its name. */
export const linkOf = (board: Board, to: string): Link | undefined =>
  to === '' ? undefined : board.threads.flatMap(one => one.links ?? []).reverse().find(one => one.session === to || one.name === to)

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined

/** Reads what the model sent; anything of the wrong type is left out. */
export const readUpdates = (value: unknown): Update[] => {
  if (!Array.isArray(value)) return []
  return value.slice(0, 20).flatMap((raw: unknown): Update[] => {
    if (typeof raw !== 'object' || raw === null) return []
    const { id, from, into, title, status, note, options, recommended } = raw as Record<string, unknown>
    return [{
      id: textOf(id), from: textOf(from), into: textOf(into), title: textOf(title), note: textOf(note),
      status: REPORTED.find(one => one === status),
      options: Array.isArray(options) ? options.flatMap(one => textOf(one) ?? []).slice(0, 4).map(one => clip(one, 60)) : undefined,
      recommended: typeof recommended === 'string' ? clip(recommended, 60) : undefined,
    }]
  })
}

/** What the person may answer with, and the one of them Claude recommends; only while the thread waits. */
const offer = (one: Thread, options: string[] | undefined, recommended: string | undefined): Thread => {
  if (one.status !== 'waiting') return { ...one, options: [], pick: undefined }
  const offered = options ?? one.options
  const pick = recommended ?? (options ? undefined : one.pick)
  return { ...one, options: offered, pick: offered.find(each => each === pick) }
}

export const report = (board: Board, updates: Update[], at: number): { board: Board; lines: string[] } => {
  const lines: string[] = []
  let next = board
  for (const { id, from, into, title, status, note, options, recommended } of updates) {
    const found = next.threads.find(one => one.id === id)
    if (id !== undefined && !found) {
      lines.push(`${id}: no such thread`)
      continue
    }
    if (found && into !== undefined) {
      const target = next.threads.find(one => one.id === into)
      if (!target || target.id === found.id) {
        lines.push(`${found.id}: cannot join ${into}`)
        continue
      }
      next = change(drop(next, found.id), target.id, one => {
        const theirs = found.links ?? []
        const links = [...(one.links ?? []).filter(old => !theirs.some(each => each.session === old.session)), ...theirs].slice(-MOST_LINKS)
        const joined = [...(one.joined ?? []), ...(found.joined ?? []), found.id].slice(-MOST_JOINED)
        const said = { ...one, uuid: found.uuid || one.uuid, joined, log: [...one.log, ...found.log].slice(-MOST_LOG), ...(links.length > 0 && { links }) }
        return move(said, status ?? 'working', clip(note ?? ui().working, 160), at, note === undefined ? undefined : 'claude')
      })
      next = change(next, target.id, one => offer(one, options, recommended))
      lines.push(`${found.id} joined ${target.id}`)
      continue
    }
    if (!found && title === undefined) {
      lines.push('a new thread needs a title')
      continue
    }
    let target = found
    if (!target) {
      const source = next.threads.find(one => one.id === from)
      const last = next.last + 1
      target = { ...create(`t${last}`, '', source?.quote ?? '', source?.uuid ?? '', at), log: source?.log.filter(one => one.who === 'you').slice(-1) ?? [] }
      next = { ...next, last, threads: trim([...next.threads, target]) }
    }
    next = change(next, target.id, one => {
      const named = title === undefined ? one : { ...one, title: clip(title, 40) }
      const settled = status ?? (one.status === 'queued' ? 'working' : one.status)
      const moved = status === undefined && note === undefined && found
        ? named
        : move(named, settled, clip(note ?? one.note, 160), at, note === undefined ? undefined : 'claude')
      return offer(moved, options, recommended)
    })
    lines.push(`${target.id}: ${next.threads.find(one => one.id === target.id)?.status}`)
  }
  return { board: next, lines }
}
