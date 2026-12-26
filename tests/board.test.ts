import { expect, test } from 'claude-code/testing'

import { EMPTY, about, answered, ask, begin, capture, change, deliver, endTurn, fade, find, gather, hear, held, isLeave, kept, link, linkOf, outgoing, readMark, readReply, readTold, readUpdates, move, report, reportedIn, say, settle, talk, threadOfKey, titleOf, typedText, writeMark, writeReply } from '../hooks/board'
import { closing } from '../hooks/question'
import { speak } from '../hooks/words'

test('a message held back twice is one thread', () => {
  const first = capture(EMPTY, '修一下登录', 1)
  expect(capture(first.board, '修一下登录', 2).board.threads.length).toBe(1)
})

test('one message splits, joins and settles', () => {
  let board = deliver(capture(EMPTY, '修登录，再看导出', 1).board, '修登录，再看导出', 'row-1', 2)
  expect(board.threads[0]?.status).toBe('working')
  const split = report(board, readUpdates([
    { id: 't1', title: '修登录', status: 'done', note: '已修好' },
    { from: 't1', title: '看导出', status: 'waiting', note: '用哪种格式？', options: ['CSV', 'JSON', 3] },
    { id: 't9', status: 'done' },
  ]), 3)
  board = split.board
  expect(split.lines).toEqual(['t1: done', 't2: waiting', 't9: no such thread'])
  expect(board.threads[1]?.uuid).toBe('row-1')
  expect(board.threads[1]?.options).toEqual(['CSV', 'JSON'])

  board = deliver(capture(board, '用 CSV', 4).board, '用 CSV', 'row-2', 5)
  board = report(board, readUpdates([{ id: 't3', into: 't2' }]), 6).board
  expect(board.threads.map(one => [one.id, one.status])).toEqual([['t1', 'done'], ['t2', 'working']])
})

test('a turn that ends without a report leaves the thread asking', () => {
  const board = deliver(capture(EMPTY, '查一下', 1).board, '查一下', 'row-1', 2)
  expect(endTurn(board, 'answer', 3).threads[0]?.status).toBe('miss')
  const later = report(board, readUpdates([{ id: 't1', status: 'background', note: '还在跑' }]), 3).board
  expect(endTurn(later, 'answer', 4).threads[0]?.status).toBe('background')
})

test('a reply is read for the question it ends on', () => {
  expect(closing('已发布，检查通过。\n\n要我现在更新示例页面吗？')).toBe('要我现在更新示例页面吗？')
  expect(closing('做完了。**要[推送](https://example.com/a?b)到 `main` 吗？**\n')).toBe('做完了。要推送到 main 吗？')
  expect(closing('All done.\n\n- Should I push it?')).toBe('Should I push it?')
  // Of a line too long to keep, its last sentence.
  expect(closing(`${'很长的说明，'.repeat(40)}到此为止。要继续吗？`)).toBe('要继续吗？')
  for (const none of ['', '已修好。', '要推送吗？\n\n先不推送。', '> 要推送吗？', '界面上写着「要推送吗？」', '```\nis it?\n```']) expect(closing(none)).toBe('')
  // The pane has a button for this one; another session, or anything else to decide, is a question.
  for (const none of ['要归档这个会话吗？', '都做完了，要现在归档这个会话吗?', '这个会话的事都做完了，要归档吗？', 'Archive this session?', 'All done. Do you want me to archive this session now?']) expect(closing(none)).toBe('')
  for (const some of ['子会话已经结束，要归档吗？', '要归档旧文档吗？', '归档这个会话前，要先推送吗？', 'Should I push it before I archive this session?']) expect(closing(some)).toBe(some)
})

test('a question that was reported nowhere makes the thread of the turn wait', () => {
  const ASK = '已发布。\n\n要我更新示例页面吗？'
  let board = deliver(capture(EMPTY, '发布', 1).board, '发布', 'row-1', 2)
  const state = (value: typeof board) => value.threads.map(one => [one.id, one.status, one.note])
  // Not reported at all, or as done before the question came.
  expect(state(ask(board, 't1', ASK, 2, 5))).toEqual([['t1', 'waiting', '要我更新示例页面吗？']])
  board = report(board, readUpdates([{ id: 't1', status: 'done', note: '已发布' }]), 3).board
  const asked = ask(board, 't1', ASK, 2, 5)
  expect(state(asked)).toEqual([['t1', 'waiting', '要我更新示例页面吗？']])
  // The result stays in the conversation of the thread, before the question.
  expect(talk(asked.threads[0]!).slice(-2).map(one => one.note)).toEqual(['已发布', '要我更新示例页面吗？'])
  expect(ask(board, 't1', '已发布。', 2, 5)).toBe(board)

  // Reported in this turn, on whichever thread: left as Claude set it.
  const split = report(board, readUpdates([{ from: 't1', title: '示例页面', status: 'waiting', note: '示例要换吗？', options: ['换'] }]), 4).board
  expect(ask(split, 't1', ASK, 2, 5)).toBe(split)
  // From an earlier turn: the same question again changes nothing, another one is new.
  const old = report(board, readUpdates([{ from: 't1', title: '示例页面', status: 'waiting', note: '示例页面还是旧的，更新示例页面吗？' }]), 4).board
  expect(ask(old, 't1', ASK, 5, 6)).toBe(old)
  expect(state(ask(old, 't1', '要删除临时文件吗？', 5, 6))[0]).toEqual(['t1', 'waiting', '要删除临时文件吗？'])

  // A turn that no message of the person began: the thread that was reported on in it.
  expect(state(ask(board, '', ASK, 2, 5))[0]?.[1]).toBe('waiting')
  expect(ask(board, '', ASK, 4, 5)).toBe(board)
  // One the person archived stays so.
  const put = change(board, 't1', one => move(one, 'resolved', one.note, 4))
  expect(ask(put, 't1', ASK, 2, 5)).toBe(put)
})

test('a question asked again before Claude got the answer from the pane makes no thread wait', () => {
  const ASK = '导出已修好。\n\n表头和编码还没定。\n\n一起处理掉可以吗？'
  let board = ['修导出', '看表头', '看编码'].reduce((all, text, index) => deliver(capture(all, text, 1).board, text, `row-${index}`, 1), EMPTY)
  board = report(board, readUpdates([
    { id: 't1', status: 'background', note: '复核中' },
    { id: 't2', status: 'waiting', note: '表头要加粗吗？' },
    { id: 't3', status: 'waiting', note: '换成 UTF-8 吗？' },
  ]), 2).board
  const reply = (all: typeof board, id: string, text: string, at: number) => change(all, id, one => say(move(one, 'queued', text, at), text, at, true))
  const finish = (all: typeof board) => report(all, readUpdates([{ id: 't1', status: 'done', note: '已修好' }]), 6).board
  expect(answered(board)).toEqual([])

  const both = finish(reply(reply(board, 't2', '加粗', 4), 't3', '换', 5))
  expect(answered(both).map(one => one.id)).toEqual(['t2', 't3'])
  expect(ask(both, '', ASK, 3, 7)).toBe(both)
  // Not answered yet, and asked again: Claude is told to set them to wait once more, which keeps what they ask.
  const again = report(finish(board), readUpdates([{ id: 't2', status: 'waiting' }, { id: 't3', status: 'waiting' }]), 6).board
  expect(ask(again, '', ASK, 3, 7)).toBe(again)
  expect(again.threads[1]?.note).toBe('表头要加粗吗？')

  // Once Claude has them, a question is a new one.
  const got = report(both, readUpdates([{ id: 't2', status: 'done', note: '已加粗' }, { id: 't3', status: 'done', note: '已换' }]), 9).board
  expect(answered(got)).toEqual([])
  expect(ask(got, 't3', '已换。\n\n要删除旧文件吗？', 8, 10).threads[2]?.status).toBe('waiting')

  // A word on a thread that asked nothing is no answer.
  const more = reply(finish(board), 't1', '再看一遍', 8)
  expect(answered(more)).toEqual([])
})

test('messages queued together all start, and the added note matches none', () => {
  const board = ['修登录', '查首页', '导出'].reduce((all, text) => capture(all, text, 1).board, EMPTY)
  const row = '修登录\n查首页\n[threads] Other open threads: t3 (queued) 导出.'
  const states = (value: typeof board) => value.threads.map(one => one.status)
  expect(states(deliver(board, row, 'row-1', 2))).toEqual(['working', 'working', 'queued'])
  expect(states(begin(board, row, 2))).toEqual(['working', 'working', 'queued'])
  expect(states(begin(board, '关于「导出」（t3）：修登录', 2))).toEqual(['queued', 'queued', 'working'])
})

test('joining keeps the words, and a stored 0.1.0 thread still reads', () => {
  let board = deliver(capture(EMPTY, '导出', 1).board, '导出', 'row-1', 2)
  board = report(board, readUpdates([{ id: 't1', status: 'done', note: '已导出' }]), 3).board
  board = deliver(capture(board, '再加表头', 4).board, '再加表头', 'row-2', 5)
  board = report(board, readUpdates([{ id: 't2', into: 't1', status: 'done', note: '表头加好了' }]), 6).board
  expect(talk(board.threads[0]!).map(one => [one.who, one.note, one.uuid])).toEqual([
    ['you', '导出', 'row-1'], ['claude', '已导出', undefined], ['you', '再加表头', 'row-2'], ['claude', '表头加好了', undefined],
  ])
  const old = { ...board.threads[0]!, log: [{ at: 1, status: 'queued' as const, note: '已记下' }, { at: 2, status: 'done' as const, note: '好了' }] }
  expect(talk(old).map(one => one.note)).toEqual(['好了'])
})

test('a reply from the pane belongs to the row that names its thread', () => {
  let board = deliver(capture(EMPTY, '导出', 1).board, '导出', 'row-1', 2)
  board = change(board, 't1', one => say(move(one, 'queued', '', 3), 'CSV', 3, true))
  board = capture(board, 'CSV 是什么', 4).board
  board = deliver(board, 'CSV 是什么', 'row-2', 5)
  expect(board.threads.map(one => [one.status, one.uuid])).toEqual([['queued', 'row-1'], ['working', 'row-2']])
  board = deliver(board, writeReply(board.threads[0]!, 'CSV'), 'row-3', 6)
  expect(board.threads.map(one => [one.status, one.uuid])).toEqual([['working', 'row-3'], ['working', 'row-2']])
})

test('a note on progress goes once something came after it', () => {
  let board = deliver(capture(EMPTY, '导出', 1).board, '导出', 'row-1', 2)
  board = report(board, readUpdates([{ id: 't1', status: 'working', note: '正在导出' }]), 3).board
  expect(talk(board.threads[0]!).map(one => one.note)).toEqual(['导出', '正在导出'])
  board = report(board, readUpdates([{ id: 't1', status: 'done', note: '导出好了' }]), 4).board
  expect(talk(board.threads[0]!).map(one => one.note)).toEqual(['导出', '导出好了'])
})

test('wrong input changes nothing', () => {
  expect(readUpdates('x')).toEqual([])
  expect(readUpdates([null, 4, { id: 5, status: 'resolved' }])).toEqual([{}])
  expect(report(EMPTY, [{}], 1).board).toEqual(EMPTY)
})

// What the desktop app puts ahead of the words typed in a side chat, and ahead of a reply to a selected passage.
const SIDE = '<system-reminder>\n## The user forked this session from another session\n</system-reminder>\n<system-reminder>\nsuggest nothing.\n</system-reminder>\n\n'
const QUOTED = '\n<!-- attach -->\n> 导出功能还缺哪些列？\n> \n> 表头要不要加粗？\n\n'

test('a side chat message is the words typed, not what the app put ahead of them', () => {
  expect(typedText(`${SIDE}还有别的列`, undefined)).toBe('还有别的列')
  expect(typedText(`${SIDE}${QUOTED}1. 表头少了一列`, undefined)).toBe('1. 表头少了一列')
  expect(typedText(SIDE, undefined)).toBe('')
  // Nothing typed under a passage: the passage is all there is.
  expect(typedText(QUOTED.trim(), undefined)).toMatch(/导出功能/)
  expect(typedText('<div> 为什么没对齐', undefined)).toBe('<div> 为什么没对齐')
  const text = `${SIDE}${QUOTED}1. 表头少了一列`
  const board = deliver(capture(EMPTY, typedText(text, undefined), 1).board, text, 'row-1', 2)
  expect(board.threads.map(one => [one.title, one.status, one.uuid])).toEqual([['1. 表头少了一列', 'working', 'row-1']])
})

const LINK = { key: 't1-a', session: 'local_abc-123', name: 'fix-login', state: '' as const, waitingFor: '', at: 3 }
/** A thread that was handed to a session of its own, which works on after the turn. */
const started = () => {
  const board = deliver(capture(EMPTY, '修登录', 1).board, '修登录', 'row-1', 2)
  return report(link(board, 't1', LINK), readUpdates([{ id: 't1', status: 'background', note: '已交给子会话' }]), 4).board
}

test('the line a started session is told by reads back, and nothing else does', () => {
  expect(readMark(`修登录\n\n${writeMark('main', 't1-a')}`)).toEqual({ id: 'main', key: 't1-a' })
  expect(readMark('[threads] The person follows each question')).toBeUndefined()
  expect([threadOfKey('t12-k3'), threadOfKey('x'), threadOfKey('')]).toEqual(['t12', '', ''])
})

test('a report is of the session its line names, not of every session the app lists beside it', () => {
  const note = 'The session "a" you started (local_abc-123) finished a turn.\nLinked sessions now: a = local_abc-123 (idle), b = local_def-456 (working).\nThe session "c" you started (local_0a1-777) finished a turn; you started (local_abc-123) again; you started (local_).'
  expect(reportedIn(note)).toEqual(['local_abc-123', 'local_0a1-777'])
  expect(reportedIn('local_abc-123 is listed, and nothing reported')).toEqual([])
})

test('a session that waits on the person holds its thread, until it goes on or the thread is archived', () => {
  const board = started()
  expect(held(board, board.threads[0]!)).toBeUndefined()
  // Older than the link, of another key, or of no known form: nothing changes.
  expect(hear(board, gather([['t1-a', { state: 'waiting', waitingFor: 'permission prompt', at: 2 }], ['t9-z', { state: 'waiting', waitingFor: '', at: 9 }], ['t1-b', undefined]]))).toBe(board)
  expect(readTold({ state: 'asleep', at: 5 })).toBeUndefined()
  expect(readTold('junk')).toBeUndefined()

  const waiting = hear(board, gather([['t1-a', readTold({ state: 'waiting', waitingFor: 'permission prompt', at: 5, words: '不该留下' })]]))
  expect(waiting.threads[0]?.status).toBe('background')
  expect(held(waiting, waiting.threads[0]!)).toEqual({ ...LINK, state: 'waiting', waitingFor: 'permission prompt', at: 5 })
  expect(isLeave(held(waiting, waiting.threads[0]!)!)).toBe(true)
  expect(hear(waiting, { 't1-a': { state: 'waiting', waitingFor: 'permission prompt', at: 6 } })).toBe(waiting)

  const busy = hear(waiting, { 't1-a': { state: 'busy', waitingFor: '', at: 7 } })
  expect(held(busy, busy.threads[0]!)).toBeUndefined()
  // Only Claude or the person settles a thread. Its session may go on after that and wait again: the
  // thread stays done, and is held all the same until the person archives it.
  const done = report(waiting, readUpdates([{ id: 't1', status: 'done', note: '登录已修好' }]), 8).board
  expect([done.threads[0]?.status, held(done, done.threads[0]!)?.name]).toEqual(['done', 'fix-login'])
  const archived = change(done, 't1', one => move(one, 'resolved', one.note, 9))
  expect(held(archived, archived.threads[0]!)).toBeUndefined()
  expect(isLeave({ ...LINK, state: 'waiting', waitingFor: 'input needed' })).toBe(false)
})

test('two sessions under one line: the one that needs the person speaks, as of the newest word', () => {
  expect(gather([
    ['t1-a', { state: 'busy', waitingFor: '', at: 9 }],
    ['t1-a', { state: 'waiting', waitingFor: 'input needed', at: 5 }],
    ['', { state: 'waiting', waitingFor: '', at: 5 }],
  ])).toEqual({ 't1-a': { state: 'waiting', waitingFor: 'input needed', at: 9 } })
})

test('a session is listed once, one Claude left unmarked is kept, and a joined thread keeps its sessions', () => {
  let board = link(started(), 't1', { ...LINK, name: 'fix-login-again' })
  expect(board.threads[0]?.links?.map(each => each.name)).toEqual(['fix-login-again'])
  board = deliver(capture(board, '登录页也看一下', 5).board, '登录页也看一下', 'row-2', 6)
  board = link(board, 't2', { ...LINK, key: '', session: 'local_def-456', name: 'login-page' })
  board = report(board, readUpdates([{ id: 't2', into: 't1', status: 'background' }]), 7).board
  expect(board.threads.map(one => one.links?.map(each => each.session))).toEqual([['local_abc-123', 'local_def-456']])
  // With no line in its brief, nothing it tells can be its own.
  expect(hear(board, gather([['', { state: 'waiting', waitingFor: '', at: 99 }]]))).toBe(board)
})

test('a copy of a started session does not speak in its name', () => {
  const child = settle({ ...EMPTY, up: { id: 'main', key: 't1-a' } }, 'child')
  expect(child.up).toEqual({ id: 'main', key: 't1-a' })
  expect(settle(child, 'child')).toBe(child)
  expect(settle(child, 'copy').up).toBeUndefined()
})

test('a session is found by the app\'s id of it or by its name, on a settled thread too, until the thread is archived', () => {
  let board = report(started(), readUpdates([{ id: 't1', status: 'done', note: '登录已修好' }]), 5).board
  expect(linkOf(board, 'local_abc-123')?.name).toBe('fix-login')
  expect(linkOf(board, 'fix-login')?.session).toBe('local_abc-123')
  expect([linkOf(board, ''), linkOf(board, 'researcher')]).toEqual([undefined, undefined])
  expect(kept(board).map(one => one.id)).toEqual(['t1'])
  board = change(board, 't1', one => move(one, 'resolved', one.note, 6))
  expect(kept(board)).toEqual([])
})

test('a short message is not found inside a longer one, in whichever order they queue up', () => {
  const states = (value: typeof EMPTY) => value.threads.map(one => [one.title, one.status])
  for (const texts of [['导出登录日志', '登录'], ['登录', '导出登录日志']]) {
    const board = texts.reduce((all, text) => capture(all, text, 1).board, EMPTY)
    const want = texts.map(text => [text, text === '登录' ? 'queued' : 'working'])
    expect(states(deliver(board, '导出登录日志', 'row-1', 2))).toEqual(want)
    expect(states(begin(board, '导出登录日志', 2))).toEqual(want)
    // The long one reached Claude already: its row still is not the short one's.
    expect(states(begin(deliver(board, '导出登录日志', 'row-1', 2), '导出登录日志', 3))).toEqual(want)
    // Both in one row are both delivered.
    expect(states(deliver(board, '导出登录日志\n登录', 'row-1', 2)).map(one => one[1])).toEqual(['working', 'working'])
  }
})

test('a message is still found where it was cut, was sent before, or has something beside it', () => {
  const long = `${'很长的一句话，'.repeat(60)}完`
  expect(deliver(capture(EMPTY, long, 1).board, long, 'row-1', 2).threads[0]?.status).toBe('working')
  let board = report(deliver(capture(EMPTY, '继续', 1).board, '继续', 'row-1', 2), readUpdates([{ id: 't1', status: 'done', note: '好了' }]), 3).board
  board = deliver(capture(board, '继续', 4).board, '继续', 'row-2', 5)
  expect(board.threads.map(one => [one.status, one.uuid])).toEqual([['done', 'row-1'], ['working', 'row-2']])
  expect(deliver(capture(EMPTY, '修登录', 1).board, '用户说：修登录（来自手机）', 'row-1', 2).threads[0]?.status).toBe('working')
})

test('a turn is about the last message that reached Claude, or the thread a reply names', () => {
  let board = deliver(capture(EMPTY, '修登录', 1).board, '修登录', 'row-1', 2)
  board = capture(board, '查首页', 3).board
  expect(about(board, '修登录')).toBe('t1')
  expect(about(board, '修登录\n查首页')).toBe('t2')
  expect(about(board, writeReply(board.threads[0]!, '快一点'))).toBe('t1')
  expect(about(board, '别的话')).toBe('')
})

test('a thread that was joined to another is found by its old id, through every join, and its sessions are listed once', () => {
  let board = link(started(), 't1', LINK)
  for (const [text, row] of [['再加验证码', 'row-2'], ['快一点', 'row-3']] as const) board = deliver(capture(board, text, 5).board, text, row, 6)
  board = link(link(board, 't2', LINK), 't3', { ...LINK, state: 'waiting', waitingFor: 'input needed', at: 7 })
  board = report(board, readUpdates([{ id: 't3', into: 't2' }, { id: 't2', into: 't1', status: 'background' }]), 8).board
  expect(board.threads.map(one => one.id)).toEqual(['t1'])
  expect([find(board, 't1')?.id, find(board, 't2')?.id, find(board, 't3')?.id, find(board, 't9'), find(board, '')]).toEqual(['t1', 't1', 't1', undefined, undefined])
  expect(board.threads[0]?.links?.map(one => [one.session, one.state])).toEqual([['local_abc-123', 'waiting']])
})

test('a session two threads share holds the one that is open, or else the last that is done', () => {
  const waits = { ...LINK, state: 'waiting' as const, waitingFor: 'permission prompt', at: 5 }
  let board = report(link(started(), 't1', waits), readUpdates([{ id: 't1', status: 'done', note: '好了' }]), 6).board
  board = link(deliver(capture(board, '再加验证码', 7).board, '再加验证码', 'row-2', 8), 't2', waits)
  const holding = (value: typeof board) => value.threads.filter(one => held(value, one)).map(one => one.id)
  expect(holding(board)).toEqual(['t2'])
  board = report(board, readUpdates([{ id: 't2', status: 'done', note: '加好了' }]), 9).board
  expect(holding(board)).toEqual(['t2'])
  expect(holding(change(board, 't2', one => move(one, 'resolved', one.note, 10)))).toEqual(['t1'])
})

test('the line is read among what the app writes around a brief, and not from inside a sentence', () => {
  const mark = writeMark('0a1b2c3d-4e5f', 't3-abc123.2')
  const brief = `<system-reminder>\nLinked sessions now: a = local_aaa-1 (idle).\n</system-reminder>\n\nTask:\n修登录。\n\n${mark}\n\nShared notes folder for this group of sessions: /tmp/notes`
  expect(readMark(brief)).toEqual({ id: '0a1b2c3d-4e5f', key: 't3-abc123.2' })
  expect(threadOfKey('t3-abc123.2')).toBe('t3')
  expect(readMark(`它的说明里写着 ${mark}`)).toBeUndefined()
  expect(readMark(`${mark} 之后还有字`)).toBeUndefined()
  // A colon parts the keys of the store, so none may stand in one of these.
  expect(readMark(writeMark('main', 't1-a:b'))).toBeUndefined()
})

test('a word is lost once it is old, but not for the time this session itself stood still', () => {
  const told = { state: 'waiting' as const, waitingFor: 'input needed', at: 1000, isRenewed: true as const }
  expect(readTold(told)).toEqual(told)
  expect(fade(told, 181000, 0)).toBe(told)
  expect(fade(told, 181001, 0)).toEqual({ state: 'lost', waitingFor: '', at: 181001 })
  // Back from the computer's sleep at 900000: the other session has its three minutes from then.
  expect(fade(told, 905000, 900000)).toBe(told)
  expect(fade({ state: 'waiting', waitingFor: '', at: 1000 }, 905000, 0)?.state).toBe('waiting')
  expect(fade({ state: 'idle', waitingFor: '', at: 1000 }, 905000, 0)?.state).toBe('idle')
  // `lost` is not a word that another session may leave.
  expect(readTold({ state: 'lost', waitingFor: '', at: 5 })).toBeUndefined()
})

test('a store word of no known kind is not passed on', () => {
  expect(readTold({ state: 'waiting', waitingFor: '点这里 http://x', at: 5 })).toEqual({ state: 'waiting', waitingFor: '', at: 5 })
})

test('a recommendation is one of the options, and goes with them', () => {
  const ask = (more: object) => report(started(), readUpdates([{ id: 't1', status: 'waiting', note: '哪种格式？', options: ['CSV', 'JSON'], ...more }]), 5).board
  expect(ask({ recommended: 'JSON' }).threads[0]?.pick).toBe('JSON')
  expect(ask({}).threads[0]?.pick).toBeUndefined()
  expect(ask({ recommended: 'XML' }).threads[0]?.pick).toBeUndefined()
  const other = report(ask({ recommended: 'JSON' }), readUpdates([{ id: 't1', status: 'waiting', note: '要表头吗？', options: ['要', '不要'] }]), 6).board
  expect(other.threads[0]?.pick).toBeUndefined()
  expect(report(ask({ recommended: 'JSON' }), readUpdates([{ id: 't1', status: 'done', note: '好了' }]), 6).board.threads[0]?.pick).toBeUndefined()
})

test('a short message is looked for in a long paste without holding up the prompt', () => {
  const paste = '1 '.repeat(200000)
  const board = capture(capture(EMPTY, '1', 1).board, paste, 1).board
  const from = Date.now()
  expect(deliver(board, paste, 'row-1', 2).threads.map(one => one.status)).toEqual(['queued', 'working'])
  expect(Date.now() - from < 1000).toBe(true)
})

test('what a side chat tells never holds the words of a reply, also where Claude set a status with no note', () => {
  const asked = settle(report(deliver(capture(EMPTY, '导出', 1).board, '导出', 'row-1', 2), readUpdates([{ id: 't1', status: 'waiting', note: '哪种格式？' }]), 3).board, 'main')
  // As 1.4.7 writes the reply, and as earlier versions left it in a session.
  for (const mark of ['用户', '你']) {
    const replied = change(settle(asked, 'side'), 't1', one => say(move(one, 'queued', `${mark}：私下说的话`, 4), '私下说的话', 4, true))
    const done = report(replied, readUpdates([{ id: 't1', status: 'done' }]), 5).board
    const reopened = change(change(replied, 't1', one => move(one, 'resolved', one.note, 5)), 't1', one => move(one, 'done', one.note, 6))
    expect([replied, done, reopened].map(one => outgoing(one).map(each => [each.status, each.note]))).toEqual([
      [['background', '等待 Claude 处理']], [['done', 'Claude 未说明结果']], [['done', 'Claude 未说明结果']],
    ])
  }
})

test('a thread is called by the words, not by the paths of the files sent with them', () => {
  const text = '@"/files/sample/intro-01.mp4"\n按这个样式做一段开场动画'
  const taken = capture(EMPTY, text, 1).board
  expect(taken.threads[0]?.title).toBe('按这个样式做一段开场动画')
  // The message is still found by all of its words, whether it opened the turn or came in during one.
  expect(deliver(taken, text, 'row-1', 2).threads[0]?.status).toBe('working')
  expect(deliver(taken, `<system-reminder>\nThe user sent:\n${text}\n</system-reminder>`, 'row-1', 2, true).threads[0]?.status).toBe('working')

  expect(titleOf('@"/a/one two.md" @"/a/b.md"\n对比这两份')).toBe('对比这两份')
  expect(titleOf('@/a/b.md 看一下')).toBe('看一下')
  expect(titleOf('看看 @"/a/b/报告.md" 有没有错')).toBe('看看 报告.md 有没有错')
  expect(titleOf('@"/a/b/示例目录/"')).toBe('示例目录')
  expect(titleOf('@"/a/page (1).html"\n\n<pasted_content id="0000">\n示例段落\n</pasted_content>')).toBe('示例段落')
  expect(titleOf('@reviewer 看一下，邮件 a@b.example')).toBe('@reviewer 看一下，邮件 a@b.example')
})

test('a reply is known by its opening in either language, whatever the language is now', () => {
  const asked = capture(EMPTY, '修一下登录', 1).board
  const thread = asked.threads[0]!
  const chinese = writeReply(thread, '先修登录')
  speak('English')
  const english = writeReply(thread, 'login first')
  expect(english).toBe('About “修一下登录” (t1): login first')
  expect(readReply(chinese)).toEqual({ id: 't1', text: '先修登录' })
  expect(about(asked, chinese)).toBe('t1')
  speak('中文')
  expect(readReply(english)).toEqual({ id: 't1', text: 'login first' })
  expect(about(asked, english)).toBe('t1')
  expect(about(asked, `A user message came in:\n${english}\n`, true)).toBe('t1')
  expect(readReply(`See this:\n${english}`)).toBeUndefined()
  // Its row is found in the transcript too.
  const replied = change(asked, 't1', one => say(one, 'login first', 5, true))
  expect(deliver(replied, english, 'row-9', 6).threads[0]?.uuid).toBe('row-9')
})

test('no words of the person cross from a side chat, in either language', () => {
  const chat = settle(settle(change(capture(EMPTY, '修一下登录', 1).board, 't1', one => move(one, 'waiting', '哪一个？', 2)), 'main'), 'side')
  for (const opening of ['用户：', '你：', 'User: ']) {
    const told = outgoing(change(chat, 't1', one => move(one, 'done', `${opening}secret`, 9)))
    expect(told[0]?.note).toBe('Claude 未说明结果')
  }
})
