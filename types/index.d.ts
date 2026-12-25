/** `background` is work that outlives the turn; `miss` is a turn that ended with no result reported. */
export type Status = 'queued' | 'working' | 'background' | 'waiting' | 'miss' | 'done' | 'resolved'

/** One line of a thread's own conversation. `who` and `uuid` are absent on what version 0.1.0 stored. */
export type Entry = {
  at: number
  status: Status
  note: string
  who?: 'you' | 'claude' | 'system'
  /** The transcript row of a message of the person's; '' until it is known. */
  uuid?: string
  /** Sent from the pane, so its row names the thread. */
  isReply?: true
}

export type Thread = {
  id: string
  title: string
  status: Status
  note: string
  options: string[]
  /** The one of `options` Claude recommends. */
  pick?: string | undefined
  /** The first characters of the message, to find its row by. */
  quote: string
  /** The transcript row of the message; '' until the row is known. */
  uuid: string
  at: number
  log: Entry[]
  /** `at` as it stood when a side chat took the thread along, on one whose state came from there. */
  base?: number | undefined
  /** The sessions this one started for the thread. */
  links?: Link[] | undefined
  /** The threads that were joined to this one, by id. */
  joined?: string[] | undefined
}

/**
 * A session started for a thread, and what that session's engine last said of itself.
 * `state` is the engine's word, never Claude's: '' until the session said anything, `gone` once it ended. `lost` alone is this
 * session's: the other one, which had more to do, stopped renewing its word without ending.
 */
export type Link = {
  /** What the session's brief ended with, under which its word comes back; '' where Claude left the line out. */
  key: string
  /** The app's id of the session (`local_…`); '' until its start answered. */
  session: string
  name: string
  state: '' | 'busy' | 'waiting' | 'idle' | 'gone' | 'lost'
  /** What it waits on, as its engine names it, while `state` is `waiting`. */
  waitingFor: string
  at: number
}

/**
 * What a started session tells of itself, through the store all sessions share: never words.
 * `isRenewed`: it writes this again every minute for as long as it holds, so an old one means that
 * the session is no more. Versions up to 1.4.7 do not, and their word stands.
 */
export type Told = { state: Link['state']; waitingFor: string; at: number; isRenewed?: true }

/**
 * A side chat is a session of its own that starts with a copy of this. `home` is the session the
 * board belongs to; `from`, in a side chat, the one it was copied from, with the `at` of each
 * thread that waited there.
 */
export type Board = {
  last: number
  threads: Thread[]
  home?: string
  from?: { id: string; at: Record<string, number> }
  /** In a session another one started for a thread of its own: that session, and the key its brief carried. */
  up?: { id: string; key: string } | undefined
}

/** What a side chat tells of a thread, through the store all sessions share: never the person's words. */
export type Sent = { id: string; base: number; status: Status; note: string; at: number }

/** `sent` counts the replies: the field is a new, empty one after each. `isTyped`: it holds words. */
export type View = { open: string; folded: string[]; sent: number; isTyped: boolean }

/** What the mod saw of the app, for Claude to read back through the tool when something is wrong. */
export type Diag = {
  pane: string
  surfaces: string[]
  /** Kinds of prompt seen, and why one was not recorded; never its text. */
  origins: string[]
  skipped: string[]
  /** The name the reporting tool was registered under. */
  tool: string
  scroll: string
  faults: string[]
}

declare module 'claude-code' {
  interface PluginState {
    threads: { board: Shaped<Board>; view: Shaped<View>; diag: Shaped<Diag> }
  }
}
