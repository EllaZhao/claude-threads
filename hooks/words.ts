import type { Link, Status } from '../types'

// Every word the pane, the status bar and the messages it sends are made of, in both languages.
// DESIGN.md holds the rules for the Chinese ones, the README the list of labels.

export type Words = {
  status: Record<Status, string>
  /** What a thread is called while a session started for it waits for leave to act. */
  approval: string
  group: { attention: string; progress: string; done: string; archived: string }
  /** What a started session is doing; one that waits is told by `status.waiting` or `approval`. */
  state: Record<Exclude<Link['state'], 'waiting'>, string>
  session: (name: string) => string
  waits: (name: string, isLeave: boolean) => string
  /** Claude's own question, and beside it a session that waits. */
  also: (note: string, waits: string) => string
  answerThere: (waits: string) => string
  replyStays: string
  /** Between the parts of a label that is read out. */
  comma: string
  now: string
  minutes: (count: number) => string
  hours: (count: number) => string
  days: (count: number) => string
  attention: (count: number) => string
  attentionShort: (count: number) => string
  progressShort: (count: number) => string
  calm: string
  empty: string
  user: string
  /** How the note of a thread opens while it holds the user's own words. */
  said: string
  from: string
  view: string
  ask: string
  open: string
  back: string
  jump: string
  archive: string
  unarchive: string
  archiveSession: string
  send: string
  folded: string
  unfolded: string
  answerHint: string
  addHint: string
  afterThis: string
  underWay: string
  /** Sent to Claude in the user's name. */
  askText: string
  /** Asks for a check of the code first: the mod cannot make it, and the app archives over uncommitted work. Gives no leave to push or delete (decision 23). */
  archiveText: string
  reply: (title: string, id: string, text: string) => string
  command: string
  opened: string
  notOpened: (why: string) => string
  notSent: (why: string) => string
  nothingToSend: string
  cannotOpen: (name: string) => string
  cannotJump: (why: string) => string
  noJumpHere: string
  /** Notes of this mod's own, kept with the thread in the language they were written in. */
  queued: string
  working: string
  unsaid: string
  ended: Record<'answer' | 'aborted' | 'refusal' | 'error', string>
}

const ZH: Words = {
  status: { waiting: '待回答', miss: '无结果', working: '进行中', background: '后台运行', queued: '排队中', done: '已完成', resolved: '已归档' },
  approval: '待授权',
  group: { attention: '待处理', progress: '进行中', done: '已完成', archived: '已归档' },
  state: { '': '已启动', busy: '进行中', idle: '本轮已结束', gone: '已关闭', lost: '已失联' },
  session: name => `子会话${name === '' ? '' : `「${name}」`}`,
  waits: (name, isLeave) => `子会话${name === '' ? '' : `「${name}」`}等待${isLeave ? '授权' : '回答'}`,
  also: (note, waits) => `${note}（另外，${waits}）`,
  answerThere: waits => `${waits}，需在该子会话中处理。`,
  replyStays: '此处的回复仅发送至主会话，子会话不会收到。',
  comma: '，',
  now: '刚刚',
  minutes: count => `${count} 分钟前`,
  hours: count => `${count} 小时前`,
  days: count => `${count} 天前`,
  attention: count => `${count} 个问题待处理`,
  attentionShort: count => `${count} 个待处理`,
  progressShort: count => `${count} 个进行中`,
  calm: '没有待处理的问题',
  empty: '问题的进度和结果将显示在此处',
  user: '用户',
  said: '用户：',
  from: 'Side chat：',
  view: '查看',
  ask: '询问结果',
  open: '打开子会话',
  back: '返回',
  jump: '在对话中查看',
  archive: '归档',
  unarchive: '取消归档',
  archiveSession: '归档会话',
  send: '发送',
  folded: '已折叠',
  unfolded: '已展开',
  answerHint: '回答 Claude…',
  addHint: '补充或追问…',
  afterThis: '当前任务完成后处理',
  underWay: '正在处理…',
  askText: '目前进展如何？结果是什么？',
  archiveText: '归档这个会话。归档前先核对：本会话的改动已全部提交并推送，创建的工作树和分支已清理。全部满足或没有改动文件时才归档；否则先不归档，列出未完成的项并等待确认，不要自行推送或删除。',
  reply: (title, id, text) => `关于「${title}」（${id}）：${text}`,
  command: '打开问题进度面板',
  opened: '已打开 Threads 面板。',
  notOpened: why => `面板未能显示（${why}）。`,
  notSent: why => `发送失败：${why}`,
  nothingToSend: '请输入内容后再发送',
  cannotOpen: name => `无法打开，请在侧边栏中打开子会话${name === '' ? '' : `「${name}」`}`,
  cannotJump: why => `无法跳转：${why}`,
  noJumpHere: '当前界面不支持',
  queued: '等待 Claude 处理',
  working: 'Claude 正在处理',
  unsaid: 'Claude 未说明结果',
  ended: {
    answer: '本轮已结束，Claude 未报告结果',
    aborted: '本轮已中断，暂无结果',
    refusal: '本轮未完成，暂无结果',
    error: '本轮出错，暂无结果',
  },
}

const EN: Words = {
  status: { waiting: 'Needs an answer', miss: 'No result', working: 'In progress', background: 'In background', queued: 'Queued', done: 'Done', resolved: 'Archived' },
  approval: 'Needs approval',
  group: { attention: 'Needs attention', progress: 'In progress', done: 'Done', archived: 'Archived' },
  state: { '': 'Started', busy: 'In progress', idle: 'Turn ended', gone: 'Closed', lost: 'Out of reach' },
  session: name => (name === '' ? 'Started session' : `Session “${name}”`),
  waits: (name, isLeave) => `${name === '' ? 'A started session' : `Session “${name}”`} is waiting for ${isLeave ? 'approval' : 'an answer'}`,
  also: (note, waits) => `${note} (Also: ${waits})`,
  answerThere: waits => `${waits}. Approve or answer in that session.`,
  replyStays: 'A reply here goes to the main session only; the started session does not receive it.',
  comma: ', ',
  now: 'just now',
  minutes: count => `${count} min ago`,
  hours: count => `${count} h ago`,
  days: count => `${count} d ago`,
  attention: count => (count === 1 ? '1 thread needs attention' : `${count} threads need attention`),
  attentionShort: count => (count === 1 ? '1 needs attention' : `${count} need attention`),
  progressShort: count => `${count} in progress`,
  calm: 'Nothing needs attention',
  empty: 'The progress and results of questions appear here',
  user: 'User',
  said: 'User: ',
  from: 'Side chat: ',
  view: 'View',
  ask: 'Request result',
  open: 'Open session',
  back: 'Back',
  jump: 'Show in conversation',
  archive: 'Archive',
  unarchive: 'Unarchive',
  archiveSession: 'Archive session',
  send: 'Send',
  folded: 'Folded',
  unfolded: 'Unfolded',
  answerHint: 'Answer Claude…',
  addHint: 'Add or ask…',
  afterThis: 'Starts after the current task',
  underWay: 'Working on it…',
  askText: 'What is the status, and what is the result?',
  archiveText: 'Archive this session. Check first that every change made in it is committed and pushed, and that the worktrees and branches it created are cleaned up. Archive only if all of that holds or no files were changed. Otherwise do not archive: list what is left and wait for confirmation, without pushing or deleting anything.',
  reply: (title, id, text) => `About “${title}” (${id}): ${text}`,
  command: 'Open the pane that tracks each question',
  opened: 'The Threads pane is open.',
  notOpened: why => `The pane could not be shown (${why}).`,
  notSent: why => `Not sent: ${why}`,
  nothingToSend: 'Enter a message before sending',
  cannotOpen: name => `Could not open it. Open ${name === '' ? 'the started session' : `session “${name}”`} from the sidebar`,
  cannotJump: why => `Could not go there: ${why}`,
  noJumpHere: 'not supported here',
  queued: 'Waiting for Claude',
  working: 'Claude is working on it',
  unsaid: 'Claude gave no result',
  ended: {
    answer: 'The turn ended, and Claude reported no result',
    aborted: 'The turn was interrupted; no result yet',
    refusal: 'The turn was not completed; no result yet',
    error: 'The turn failed; no result yet',
  },
}

/** The value of the option `language` that stands for English; any other is Chinese, as before there was one. */
export const ENGLISH = 'English'

let current = ZH
/** Set once, as the module loads: the engine loads it anew when the option changes. */
export const speak = (language: unknown): void => {
  current = language === ENGLISH ? EN : ZH
}
export const words = (): Words => current

/**
 * How a message sent from the pane opens. Both forms are read whatever the language is now: a
 * resumed session holds what was sent in the other. The id is in the first group or the second.
 */
export const REPLY = /^(?:关于「[^\n]*?」（(t\d+)）：|About “[^\n]*?” \((t\d+)\): )/m
/** How the note of a thread opens that holds the user's words, in every version and language. */
export const SAID = /^(?:用户：|你：|User: )/
