import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptOrigin } from 'claude-code'

const PANE = {
  plugin: 'threads', component: 'Pane', requestId: 'threads',
  props: { title: 'Threads', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const
const TOOL = 'mcp__threads__report'

const toasts: string[] = []
/** What stood in the status bar, oldest first. */
const pinned: string[] = []
/** The session the engine says it is, and the store every session shares. */
let session = 'main'
const shared = new Map<string, unknown>()
/** How many writes the store still refuses, as it does when it cannot get its lock. */
let refused = 0

/** Stands for the engine: `sent` holds each prompt that went through, with its context. */
const engine = (on: On, isAgentRunning = false, open: () => object = () => ({ isPlaced: true }), rewrite?: string, isFree?: Promise<void>) => {
  const sent: { text: string; context: readonly string[] }[] = []
  toasts.length = 0
  pinned.length = 0
  session = 'main'
  shared.clear()
  refused = 0
  const clock = mock.clock(on, { now: 1000 })
  on('session.id', () => ({ value: session }))
  on('store.get', (_, e) => ({ value: shared.get(e.key) }))
  on('store.set', (_, e) => {
    if (refused-- > 0) throw new Error('store is locked')
    shared.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    shared.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...shared.keys()] }))
  on('command.register', () => ({ value: { command: 'threads' } }))
  on('tool.register', () => ({ value: { tool: TOOL } }))
  on('ui.open', () => ({ value: open() }) as never)
  on('ui.status', (_, e) => {
    pinned.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined }
  })
  on('ui.panes', () => ({ value: [] }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.messages', () => ({ value: [] }))
  on('agent.list', () => ({ value: isAgentRunning ? [{ id: 'a', type: 'Explore', status: 'running', taskStatus: 'running' }] : [] }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  on('prompt.submit', async (_, e) => {
    // What the pane sends waits for the running turn to end.
    if (isFree && e.text.startsWith('关于')) await isFree
    sent.push({ text: e.text, context: e.context ?? [] })
    return { text: rewrite ?? e.text, context: e.context, origin: e.origin }
  })
  return Object.assign(sent, { clock })
}
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const END = { answer: 'ok', durationMs: 1, isAborted: false, turnId: 'u1', reason: 'answer' } as const

for (const kind of ['composer', 'bridge'] as const) {
  test(`a ${kind} prompt is recorded, and a turn with no report shows it`, async ($, on) => {
    const sent = engine(on)
    await $.session.start(START)
    await $.prompt.submit({ text: '修一下登录', wait: false, origin: { kind } as PromptOrigin } as never)
    expect(sent[0]?.context.at(-1)).toMatch(/This message is thread t1/)
    await $.turn.start({ text: '修一下登录', turnId: 'u1' } as never)
    await $.turn.complete(END as never)

    for (const surface of ['desktop', 'mobile'] as const) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect((await ui.find({ type: 'Text', text: /待处理$/ }))?.text).toBe('1 个问题待处理')
      expect((await ui.find({ type: 'Text', text: /^无结果/ }))?.text).toBe('无结果 · ')
      await ui.unmount()
    }
  })
}

test('the detail view and the minimized pane draw on each surface', async ($, on) => {
  engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '导出报表', wait: false, origin: { kind: 'composer' } } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '导出报表', status: 'waiting', note: '哪种格式？', options: ['CSV'] }] } as never)
  for (const surface of ['desktop', 'mobile'] as const) {
    const small = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, placement: 'widget' } } as never) as never as { find: (at: object) => Promise<{ text?: string } | undefined>; unmount: () => Promise<void> }
    expect(await small.find({ type: 'Text', text: /^1 个待处理$/ })).toBeDefined()
    await small.unmount()
    const ui = await $.ui.mount({ ...PANE, surface })
    // The desktop app draws icons; elsewhere a character stands for each.
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.includes('<svg')).toBe(surface === 'desktop')
    expect(drawn.includes('✋')).toBe(surface !== 'desktop')
    await ui.press({ key: 'row:t1' })
    expect((await ui.find({ type: 'Text', text: /哪种格式/ }))?.text).toBe('哪种格式？')
    expect(await ui.find({ key: 'option:t1:0' })).toBeDefined()
    await ui.press({ key: 'back' })
    await ui.unmount()
  }
})

test('a prompt that opens with a tag of its own is recorded', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '<div> 为什么没对齐', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent[0]?.context.length).toBe(1)
})

test('a pane no window could show opens when one attaches, and once', async ($, on) => {
  let opened = 0
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  engine(on, false, () => (opened++ === 0 ? { isPlaced: false, reason: 'no-surface' } : { isPlaced: true }))
  await $.session.start(START)
  expect(opened).toBe(0)
  await $.prompt.submit({ text: '查首页', wait: false, origin: { kind: 'composer' } } as never)
  await $.session.attach({ surface: 'desktop', clientId: 'a' })
  await $.session.attach({ surface: 'desktop', clientId: 'a' })
  expect(opened).toBe(2)
})

test('machine-made prompts and commands are left alone', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: 'done', wait: false, origin: { kind: 'task-notification' } } as never)
  await $.prompt.submit({ text: 'from a script', wait: false, origin: { kind: 'sdk' } } as never)
  await $.prompt.submit({ text: '<bash-input>ls</bash-input><bash-stdout>a</bash-stdout>', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.map(one => one.context.length)).toEqual([0, 0, 0])
})

test('a running agent keeps its thread working', async ($, on) => {
  engine(on, true)
  await $.session.start(START)
  await $.prompt.submit({ text: '查一下', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: '查一下', turnId: 'u1' } as never)
  await $.turn.complete(END as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /待处理/ }))?.text).toBe('没有待处理的问题')
  await ui.unmount()
})

test('a question asked after the report still needs an answer', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  const turn = async (text: string, turnId: string, answer: string, reason = 'answer') => {
    await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
    await $.turn.start({ text, turnId } as never)
    await sent.clock.advance(10)
    const id = /This message is thread (t\d+)/.exec(sent.at(-1)?.context.at(-1) ?? '')?.[1]
    await $.tool.call({ tool: TOOL, updates: [{ id, title: text, status: 'done', note: '已完成' }] } as never)
    await sent.clock.advance(10)
    await $.turn.complete({ ...END, turnId, answer, reason, isAborted: reason === 'aborted' } as never)
  }
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // What was cut off is not asked, and to archive there is a button.
  await turn('发布', 'u1', '要我更新示例页面吗？', 'aborted')
  await turn('检查', 'u2', '都好了。\n\n要归档这个会话吗？')
  expect(await ui.find({ key: 'archive-session' })).toBeDefined()
  await turn('部署', 'u3', '已部署。\n\n要我更新示例页面吗？')
  expect((await ui.find({ type: 'Text', text: /待处理$/ }))?.text).toBe('1 个问题待处理')
  expect(await ui.find({ type: 'Text', text: /^要我更新示例页面吗？$/ })).toBeDefined()
  expect(await ui.find({ key: 'archive-session' })).toBeUndefined()
  expect(pinned.at(-1)).toMatch(/1 个问题待处理/)
  // The next message brings Claude the question, so that an answer finds its thread.
  await $.prompt.submit({ text: '更新', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/t3 “部署” asked: “要我更新示例页面吗？”/)
  await ui.unmount()
})

test('a question answered from the pane while Claude works is not asked again', async ($, on) => {
  let free = () => {}
  const isFree = new Promise<void>(done => { free = done })
  const sent = engine(on, false, undefined, undefined, isFree)
  await $.session.start(START)
  const report = async (updates: object[]): Promise<string> => JSON.stringify(await $.tool.call({ tool: TOOL, updates } as never))
  for (const text of ['修导出', '看表头', '看编码']) await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: '修导出\n看表头\n看编码', turnId: 'u1' } as never)
  await sent.clock.advance(10)
  expect(await report([
    { id: 't1', title: '修导出', status: 'background', note: '复核中' },
    { id: 't2', title: '看表头', status: 'waiting', note: '表头要加粗吗？', options: ['加粗'] },
    { id: 't3', title: '看编码', status: 'waiting', note: '换成 UTF-8 吗？' },
  ])).not.toMatch(/Asked before|Answered in the pane/)
  await $.turn.complete(END as never)

  // The check comes back in a turn no message of the person began.
  await sent.clock.advance(10)
  await $.turn.start({ text: '<task-notification>', turnId: 'u2' } as never)
  await sent.clock.advance(10)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'option:t2:0' })
  await sent.clock.advance(10)
  const told = await report([{ id: 't1', status: 'done', note: '已修好' }])
  expect(told).toMatch(/Answered in the pane, and handed to you after this turn: t2\. Do not ask/)
  expect(told).toMatch(/Asked before and still waiting in the pane: t3\. Do not/)
  await $.turn.complete({ ...END, turnId: 'u2', answer: '已修好。\n\n一起处理掉可以吗？' } as never)
  expect(await ui.find({ type: 'Text', text: /^一起处理掉可以吗？$/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^1 个问题待处理$/ })).toBeDefined()

  free()
  await sent.clock.settle()
  expect(await report([{ id: 't2', status: 'done', note: '已加粗' }])).not.toMatch(/Answered in the pane/)
  await ui.unmount()
})

test('open a thread, answer it, resolve it', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '导出报表', wait: false, origin: { kind: 'composer' } } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '导出报表', status: 'waiting', note: '哪种格式？', options: ['CSV', 'JSON'] }] } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'row:t1' })
  // Room below the field, or the pane cuts its focus ring.
  expect(JSON.stringify(await ui.drawn())).toContain('"paddingBottom":"sm"')
  // The person's words sit on the accent blue; a gray would read as a button.
  expect(JSON.stringify(await ui.drawn())).toContain('"backgroundColor":"#257de029"')
  await ui.press({ key: 'option:t1:0' })
  expect(sent.at(-1)?.text).toBe('关于「导出报表」（t1）：CSV')
  expect(await ui.find({ type: 'Text', text: /^CSV$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /正在处理/ })).toBeDefined()
  // A field that was sent from is replaced by an empty one.
  expect(await ui.find({ key: 'reply:t1:0' })).toBeUndefined()
  await ui.input({ key: 'reply:t1:1', text: '再加表头' })
  expect(sent.at(-1)?.text).toMatch(/：再加表头$/)
  const count = sent.length
  await ui.input({ key: 'reply:t1:2', text: '  ' })
  expect(sent.length).toBe(count)
  // The arrow is there only while the field holds words, and sends them.
  expect(await ui.find({ key: 'send' })).toBeUndefined()
  await ui.input({ key: 'reply:t1:2', text: '用箭头发', kind: 'change' })
  await ui.press({ key: 'send' })
  expect(sent.at(-1)?.text).toMatch(/：用箭头发$/)
  expect(await ui.find({ key: 'send' })).toBeUndefined()
  // Words typed for one thread are not sent to another.
  await ui.input({ key: 'reply:t1:3', text: '没发的', kind: 'change' })
  await ui.press({ key: 'back' })
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ key: 'send' })).toBeUndefined()
  // The session can be archived once nothing is open; a thread archived goes back to the list.
  await ui.press({ key: 'back' })
  expect(await ui.find({ key: 'archive-session' })).toBeUndefined()
  await ui.press({ key: 'row:t1' })
  await ui.press({ key: 'resolve' })
  expect(await ui.find({ key: 'row:t1' })).toBeUndefined()
  await ui.press({ key: 'archive-session' })
  // Claude is to check the code first, and the press gives no leave to push or delete.
  expect(sent.at(-1)?.text).toMatch(/^归档这个会话。归档前先核对：.*提交并推送.*工作树和分支.*否则先不归档.*不要自行推送或删除。$/)
  await ui.press({ key: 'fold:Resolved' })
  expect(await ui.find({ key: 'row:t1' })).toBeDefined()
  await ui.unmount()
})

test('a message is found again in the chat, and the report draws a card', async ($, on) => {
  engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '查首页', wait: false, origin: { kind: 'composer' } } as never)
  await $.session.append({ message: { type: 'user', role: 'user', content: [{ type: 'text', text: '查首页' }] }, door: 'prompt', origin: { kind: 'composer' }, uuid: 'row-1' } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '查首页', status: 'done', note: '没问题' }] } as never)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // The kit has no transcript to scroll: what is checked is that a jump that fails says so.
  await pane.press({ key: 'row:t1' })
  await pane.press({ key: 'jump' })
  expect(toasts.at(-1)).toMatch(/无法跳转/)
  await pane.press({ key: 'back' })
  await pane.unmount()

  const card = await $.ui.mount({ plugin: 'threads', component: 'ToolUse', requestId: 'use-1', surface: 'desktop', props: { tool_use_id: 'use-1', tool: TOOL, input: {}, isRunning: false, isErrored: false, isInterrupted: false, isExpanded: false, output: 't1: done' } } as never) as never as { press: (at: { key: string }) => Promise<void>; unmount: () => Promise<void> }
  await card.press({ key: 'view:t1' })
  await card.unmount()
})

for (const isAbove of [true, false]) {
  test(`a prompt another mod rewrote ${isAbove ? 'before' : 'after'} this mod saw it keeps the typed words`, async ($, on) => {
    engine(on, false, undefined, isAbove ? undefined : 'why is it slow')
    await $.session.start(START)
    await $.prompt.submit({
      text: isAbove ? 'why is it slow' : '为什么慢', wait: false, origin: { kind: 'composer' },
      ...(isAbove ? { context: ['<original>\n为什么慢\n</original>'] } : {}),
    } as never)
    await $.turn.start({ text: 'why is it slow', turnId: 'u1' } as never)
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /^为什么慢$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Claude 正在处理$/ })).toBeDefined()
    await ui.unmount()
  })
}

test('a board an earlier version stored is declined', async ($, on) => {
  engine(on)
  on('state.get', () => ({ value: { value: { items: 1 }, version: 1 } }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/问题的进度和结果将显示在此处/)
  await ui.unmount()
})

test('a message sent while a question waits is told of it, and only a report changes it', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '接着做导出', wait: false, origin: { kind: 'composer' } } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '导出反馈', status: 'waiting', note: '导出功能还缺哪些列？' }] } as never)
  // As a side chat sends it: the app's reminder first, then the words.
  const text = '<system-reminder>\nThe user forked this session\n</system-reminder>\n\n表头少了一列'
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  const told = sent.at(-1)?.context.at(-1) ?? ''
  expect(told).toMatch(/t1 “导出反馈” asked: “导出功能还缺哪些列？”/)
  expect(told).toMatch(/first report/)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // Nothing is guessed from a message alone: it may be about something else.
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  expect(await ui.find({ type: 'Text', text: /^表头少了一列$/ })).toBeDefined()
  await $.tool.call({ tool: TOOL, updates: [{ id: 't2', into: 't1' }] } as never)
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  await ui.unmount()

  // With nothing waiting, nothing is said of it.
  await $.prompt.submit({ text: '另一件事', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).not.toMatch(/asked:/)
})

const ask = async ($: Engine): Promise<void> => {
  await $.session.start(START)
  await $.prompt.submit({ text: '接着做导出', wait: false, origin: { kind: 'composer' } } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '导出反馈', status: 'waiting', note: '还缺哪些列？' }] } as never)
}

test('a side chat tells the session it came from what became of its question, and nothing else', async ($, on) => {
  const sent = engine(on)
  await ask($)
  expect(shared.size).toBe(0)
  // The app copies the conversation, the kept board with it, into a session of its own.
  session = 'side'
  await sent.clock.advance(1000)
  await $.prompt.submit({ text: '表头少了一列', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/split off from another.* t1 /)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't2', title: '表头', status: 'done', note: '表头已修好' }] } as never)
  await sent.clock.settle()
  expect(shared.size).toBe(0)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '表头已补齐' }] } as never)
  await sent.clock.settle()
  expect([...shared]).toEqual([['from:main:side', { at: 2000, threads: [{ id: 't1', base: 1000, status: 'done', note: '表头已补齐', at: 2000 }] }]])
  // A reply from the pane is on its way: said without the person's words.
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'row:t1' })
  await ui.input({ key: 'reply:t1:0', text: '私下说的话' })
  await sent.clock.settle()
  expect(JSON.stringify([...shared])).toMatch(/"background"/)
  expect(JSON.stringify([...shared])).not.toMatch(/私下/)
  await ui.unmount()
})

test('the session it came from shows it, without a prompt and past the end of a turn', async ($, on) => {
  const sent = engine(on)
  await ask($)
  await $.prompt.submit({ text: '另一件事', wait: false, origin: { kind: 'composer' } } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const put = (threads: unknown[]) => shared.set('from:main:side', { at: 2000, threads })
  // Its own t2 is another question than the side chat's, and a t1 that has moved since is not the one asked.
  put([{ id: 't2', base: 1, status: 'done', note: '不相干', at: 2000 }, { id: 't1', base: 999, status: 'done', note: '过时', at: 2000 }, 'junk'])
  await sent.clock.advance(6000)
  expect((await ui.find({ type: 'Text', text: /待处理/ }))?.text).toBe('1 个问题待处理')
  expect(await ui.find({ type: 'Text', text: /不相干|过时/ })).toBeUndefined()

  put([{ id: 't1', base: 1000, status: 'background', note: 'Claude 正在处理', at: 3000 }])
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Side chat：Claude 正在处理$/ })).toBeDefined()
  await $.turn.complete(END as never)
  expect(await ui.find({ type: 'Text', text: /^Side chat：Claude 正在处理$/ })).toBeDefined()

  put([{ id: 't1', base: 1000, status: 'done', note: '表头已补齐', at: 4000 }])
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^Side chat：表头已补齐$/ })).toBeDefined()

  // Once this session says something of it, that stands.
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'waiting', note: '还有别的吗？' }] } as never)
  put([{ id: 't1', base: 1000, status: 'done', note: '迟到的', at: 99000 }])
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^还有别的吗？$/ })).toBeDefined()
  await ui.unmount()
})

const STARTER = 'mcp__ccd_session__start_session'
const OPENER = 'mcp__ccd_window__open_session_in'
const STARTED = 'Started session "修登录" (session_id: local_abc-123, name: fix-login). It runs on its own.'

/** Stands for the app's tools: `started` holds each brief as the session would get it, `opened` each session shown. */
const app = (on: On, answers: string[] = [STARTED]) => {
  const started: string[] = []
  const opened: unknown[] = []
  const state = { isShown: true }
  on('tool.call', { tool: STARTER }, (_, e) => {
    const answer = answers[started.length] ?? answers.at(-1) ?? ''
    started.push(String((e as unknown as { prompt?: unknown }).prompt))
    return { ref: 'r', result: answer, text: answer, ...(answer.startsWith('Not started') && { isError: true }) } as never
  })
  on('tool.call', { tool: OPENER }, (_, e) => {
    const { session_id, target } = e as unknown as { session_id: string; target: string }
    opened.push([session_id, target])
    return { ref: 'r', result: 'ok', text: 'ok', ...(!state.isShown && { isError: true }) } as never
  })
  on('tool.call', { tool: 'SendMessage' }, () => ({ ref: 'r', result: 'delivered', text: 'delivered' }) as never)
  on('tool.call', { tool: 'mcp__ccd_session_mgmt__send_message' }, () => ({ ref: 'r', result: 'delivered', text: 'delivered' }) as never)
  on('session.state', (_, e) => ({ status: e.status }))
  return { started, opened, state }
}
/** The line the brief asks Claude to end a started session's prompt with. */
const markIn = (context: readonly string[] | undefined): string => /\[threads\] parent=\S+ key=\S+/.exec(context?.at(-1) ?? '')?.[0] ?? ''

/** A question, and a session Claude starts for it with the brief's line, left working in the background. */
const dispatch = async ($: Engine, sent: { context: readonly string[] }[], text = '修一下登录', name = 'fix-login'): Promise<string> => {
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  const mark = markIn(sent.at(-1)?.context)
  const id = /key=(t\d+)-/.exec(mark)?.[1] ?? ''
  await $.turn.start({ text, turnId: 'u1' } as never)
  await $.tool.call({ tool: STARTER, initiation: 'user_asked', title: text, name, prompt: `${text}。\n\n${mark}` } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id, title: text, status: 'background', note: '已交给子会话' }] } as never)
  await $.turn.complete(END as never)
  return mark
}

test('a session started for a thread shows there when it waits on the person, with no turn here', async ($, on) => {
  const sent = engine(on)
  const { started, opened, state } = app(on)
  await $.session.start(START)
  const mark = await dispatch($, sent)
  expect(mark).toMatch(/^\[threads\] parent=main key=t1-\w+$/)
  // The call goes on as Claude made it: the hook reads, and changes nothing.
  expect(started).toEqual([`修一下登录。\n\n${mark}`])
  const key = mark.split('key=')[1]

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  // The session's engine says it waits for leave: only its state crosses, and no turn runs here.
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 5000 })
  await sent.clock.advance(6000)
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  expect((await ui.find({ type: 'Text', text: /^待授权/ }))?.text).toBe('待授权 · ')
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」等待授权$/ })).toBeDefined()
  expect(sent.length).toBe(1)

  // It is answered in that session: the pane leads there, and says that a reply would come here.
  await ui.press({ key: 'row:t1' })
  await ui.press({ key: 'open:t1:local_abc-123' })
  expect(opened).toEqual([['local_abc-123', 'split']])
  expect(toasts.length).toBe(0)
  // Where the app cannot show it, the person is told where it is.
  state.isShown = false
  await ui.press({ key: 'open:t1:local_abc-123' })
  expect(toasts.at(-1)).toMatch(/侧边栏.*fix-login/)
  expect(await ui.find({ type: 'Text', text: /需在该子会话中处理/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /子会话不会收到/ })).toBeDefined()
  expect(await ui.find({ key: 'reply:t1:0' })).toBeDefined()
  await ui.press({ key: 'back' })

  // A question is another word, and the thread is its own again once the session goes on.
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'input needed', at: 6000 })
  await sent.clock.advance(6000)
  expect((await ui.find({ type: 'Text', text: /^待回答/ }))?.text).toBe('待回答 · ')
  shared.set(`up:main:${key}:child`, { state: 'busy', waitingFor: '', at: 7000 })
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^已交给子会话$/ })).toBeDefined()
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ key: 'reply:t1:0' })).toBeDefined()
  await ui.unmount()

  // The next message is told where the thread's work is.
  await $.prompt.submit({ text: '登录修得怎么样了', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/Sessions started for threads: t1 → fix-login \(local_abc-123\)/)
})

test('a start that made no session, a copy of this one, or one with no thread leaves nothing; one with no line is still listed', async ($, on) => {
  const sent = engine(on)
  const { started } = app(on, [STARTED, 'Not started: the turn began by itself.', STARTED, STARTED.replace('local_abc-123', 'local_def-456')])
  await $.session.start(START)
  await $.tool.call({ tool: STARTER, title: '无关', prompt: '没有问题在办' } as never)
  await $.prompt.submit({ text: '修一下登录', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.start({ text: '修一下登录', turnId: 'u1' } as never)
  await $.tool.call({ tool: STARTER, title: '修登录', prompt: '应用没让启动' } as never)
  await $.tool.call({ tool: STARTER, title: '分支', context: 'fork', prompt: '带着整段对话' } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'background', note: '没派出去' }] } as never)
  expect(started).toEqual(['没有问题在办', '应用没让启动', '带着整段对话'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ type: 'Text', text: /子会话/ })).toBeUndefined()

  // Claude left the line out: the session is listed and can be opened, though it can tell nothing.
  await $.tool.call({ tool: STARTER, title: '修登录', name: 'no-line', prompt: '修好登录页的报错。' } as never)
  expect(await ui.find({ type: 'Text', text: /^子会话「no-line」/ })).toBeDefined()
  expect(await ui.find({ key: 'open:t1:local_def-456' })).toBeDefined()
  shared.set('up:main::child', { state: 'waiting', waitingFor: 'permission prompt', at: 9000 })
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /需在该子会话中处理/ })).toBeUndefined()
  await ui.unmount()
})

test('a session started for a thread tells its state, and never words', async ($, on) => {
  const sent = engine(on)
  app(on)
  session = 'child'
  await $.session.start(START)
  await $.session.state({ status: 'busy' } as never)
  await sent.clock.settle()
  // Any other session tells nobody.
  expect(shared.size).toBe(0)
  await $.prompt.submit({ text: '<system-reminder>\n应用的说明\n</system-reminder>\nTask:\n修好登录页的报错。\n\n[threads] parent=main key=t1-a\n\nShared notes folder: /tmp/notes', wait: false, origin: { kind: 'sdk' } } as never)
  await sent.clock.settle()
  expect(sent.at(-1)?.context.length).toBe(0)
  expect(shared.get('up:main:t1-a:child')).toEqual({ state: 'busy', waitingFor: '', at: 1000, isRenewed: true })
  await sent.clock.advance(1000)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await sent.clock.settle()
  expect([...shared]).toEqual([['up:main:t1-a:child', { state: 'waiting', waitingFor: 'permission prompt', at: 2000, isRenewed: true }]])
  // What the person types there is a question of that session's own, as in any session.
  await $.prompt.submit({ text: '先别动数据库', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/This message is thread t1/)
  expect(JSON.stringify([...shared])).not.toMatch(/数据库/)
  await $.session.state({ status: 'idle' } as never)
  await sent.clock.settle()
  expect(shared.get('up:main:t1-a:child')).toEqual({ state: 'idle', waitingFor: '', at: 2000 })
})

test('a turn the app began with a started session\'s report is told which thread it is of, and no other', async ($, on) => {
  const sent = engine(on)
  app(on, [STARTED, STARTED.replace('local_abc-123', 'local_def-456').replace('fix-login', 'export')])
  await $.session.start(START)
  await dispatch($, sent)
  await dispatch($, sent, '导出报表', 'export')
  // The app names every session this one started beside the report of one.
  const note = '<system-reminder>\nThe session "修登录" you started (local_abc-123) finished a turn. It reported: "好了"\n</system-reminder>\n<system-reminder>\nLinked sessions now: fix-login = local_abc-123 (idle), export = local_def-456 (working).\n</system-reminder>\n\n<side-sessions-event>None of the sessions you started is working now.</side-sessions-event>'
  await $.prompt.submit({ text: note, wait: false, origin: { kind: 'sdk' } } as never)
  const told = sent.at(-1)?.context.at(-1) ?? ''
  expect(told).toMatch(/t1 \(background\) “修一下登录” ← fix-login \(local_abc-123\)/)
  expect(told).not.toMatch(/t2|export/)
  expect(told).toMatch(/mcp__threads__report/)
  // The report is no question of the person's.
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'row:t3' })).toBeUndefined()
  await ui.unmount()
  // A session whose thread was settled may report again: that thread is named, and no other.
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '登录已修好' }] } as never)
  await $.prompt.submit({ text: note, wait: false, origin: { kind: 'sdk' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/t1 \(done\) “修一下登录”/)
  expect(sent.at(-1)?.context.at(-1)).not.toMatch(/t2|export/)
  // A session the board never heard of: only a thread at work with no session of its own could be its.
  const stranger = note.replace('you started (local_abc-123)', 'you started (local_999-999)')
  await $.prompt.submit({ text: stranger, wait: false, origin: { kind: 'sdk' } } as never)
  expect(sent.at(-1)?.context.length).toBe(0)
})

test('a later message sent on to a session takes that session along, so its wait shows on the new thread', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const mark = await dispatch($, sent)
  const key = mark.split('key=')[1]
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '登录已修好' }] } as never)

  // The next message is told of the settled thread's session, and Claude sends it on there.
  await $.prompt.submit({ text: '登录页再加个验证码', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent.at(-1)?.context.at(-1)).toMatch(/Sessions started for threads: t1 \(done\) → fix-login \(local_abc-123\)/)
  await $.turn.start({ text: '登录页再加个验证码', turnId: 'u2' } as never)
  await $.tool.call({ tool: 'SendMessage', to: 'someone-else', message: '无关' } as never)
  await $.tool.call({ tool: 'SendMessage', to: 'local_abc-123', message: '再加个验证码' } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't2', title: '加验证码', status: 'background', note: '已转给子会话' }] } as never)
  await $.turn.complete({ ...END, turnId: 'u2' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 9000 })
  await sent.clock.advance(6000)
  // The settled thread stays settled; the one the person follows now shows the wait.
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  await ui.press({ key: 'row:t2' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」等待授权，需在该子会话中处理。$/ })).toBeDefined()
  expect(await ui.find({ key: 'open:t2:local_abc-123' })).toBeDefined()
  await ui.unmount()
})

const SECOND = STARTED.replace('local_abc-123', 'local_def-456').replace('name: fix-login', 'name: export')
/** A message as the engine brings it in: typed, put in the transcript, and begun on. */
const type = async ($: Engine, text: string, row: string): Promise<void> => {
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  await reach($, text, row)
}
const reach = async ($: Engine, text: string, row: string): Promise<void> => {
  await $.session.append({ message: { type: 'user', role: 'user', content: [{ type: 'text', text }] }, door: 'prompt', origin: { kind: 'composer' }, uuid: row } as never)
}
/** What came in while Claude works, in the form the engine was seen to give it (2.1.354). */
const cutIn = async ($: Engine, text: string, row: string): Promise<void> => {
  const wrapped = `<system-reminder>\nThe user sent a new message while you were working:\n${text}\n\nThis is how Claude Code surfaces messages the user sends mid-turn. Address the message above as you continue this turn.\n</system-reminder>`
  await $.session.append({ message: { type: 'attachment', name: 'queued_command', role: 'user', content: [{ type: 'text', text: wrapped }] }, door: 'delivery', origin: { kind: 'composer' }, uuid: row } as never)
}
const waits = (key: string, child: string, waitingFor = 'permission prompt', at = 9000): void => {
  shared.set(`up:main:${key}:${child}`, { state: 'waiting', waitingFor, at })
}

test('one message split into two threads: each session is of its own thread, with a state of its own', async ($, on) => {
  const sent = engine(on)
  app(on, [STARTED, SECOND])
  await $.session.start(START)
  await type($, '修登录，再做导出', 'row-1')
  const first = markIn(sent.at(-1)?.context)
  const told = await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '修登录' }, { from: 't1', title: '做导出', status: 'background' }] } as never) as never as { result?: unknown }
  const second = /\[threads\] parent=main key=t2-\w+/.exec(JSON.stringify(told))?.[0] ?? ''
  expect(second).not.toBe('')
  await $.tool.call({ tool: STARTER, name: 'fix-login', prompt: `修登录\n\n${first}` } as never)
  await $.tool.call({ tool: STARTER, name: 'export', prompt: `做导出\n\n${second}` } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'background' }] } as never)

  waits(second.split('key=')[1] ?? '', 'child-2')
  shared.set(`up:main:${first.split('key=')[1]}:child-1`, { state: 'busy', waitingFor: '', at: 9000 })
  await sent.clock.advance(6000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  await ui.press({ key: 'row:t2' })
  expect(await ui.find({ type: 'Text', text: /^子会话「export」等待授权，/ })).toBeDefined()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /等待(?:授权|回答)/ })).toBeUndefined()
  await ui.unmount()
})

test('two sessions on one thread, told apart by the end of the key', async ($, on) => {
  const sent = engine(on)
  app(on, [STARTED, SECOND])
  await $.session.start(START)
  await type($, '修登录', 'row-1')
  expect(sent.at(-1)?.context.at(-1)).toMatch(/add \.2 to the key/)
  const mark = markIn(sent.at(-1)?.context)
  await $.tool.call({ tool: STARTER, name: 'fix-login', prompt: `甲\n\n${mark}` } as never)
  await $.tool.call({ tool: STARTER, name: 'export', prompt: `乙\n\n${mark}.2` } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'background' }] } as never)
  waits(`${mark.split('key=')[1]}.2`, 'child-2')
  await sent.clock.advance(6000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^子会话「export」等待授权$/ })).toBeDefined()
  await ui.unmount()
})

test('a message joined to an older thread before its session starts: the session is of that thread', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  await type($, '出一个方案', 'row-1')
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'waiting', note: '开工吗？' }] } as never)
  await $.turn.complete(END as never)
  await type($, '开工', 'row-2')
  const mark = markIn(sent.at(-1)?.context)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't2', into: 't1', status: 'background', note: '交给子会话' }] } as never)
  await $.tool.call({ tool: STARTER, name: 'fix-login', prompt: `做\n\n${mark}` } as never)
  await $.turn.complete(END as never)
  waits(mark.split('key=')[1] ?? '', 'child')
  await sent.clock.advance(6000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」等待授权$/ })).toBeDefined()
  expect(await ui.find({ key: 'row:t2' })).toBeUndefined()
  await ui.unmount()
})

test('a session that waits after its thread is done shows there, and the thread is done again once it goes on', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const key = (await dispatch($, sent)).split('key=')[1] ?? ''
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '登录已修好' }] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ key: 'archive-session' })).toBeDefined()
  // The person wrote to the session itself, which now asks for leave.
  waits(key, 'child')
  await sent.clock.advance(6000)
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」等待授权$/ })).toBeDefined()
  expect(await ui.find({ key: 'archive-session' })).toBeUndefined()
  shared.set(`up:main:${key}:child`, { state: 'idle', waitingFor: '', at: 9900 })
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^登录已修好$/ })).toBeDefined()
  expect(await ui.find({ key: 'archive-session' })).toBeDefined()
  // Cut off while it waits, it says no more: archiving the thread lets go of it.
  waits(key, 'child', 'input needed', 20000)
  await sent.clock.advance(6000)
  await ui.press({ key: 'row:t1' })
  await ui.press({ key: 'resolve' })
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  await ui.unmount()
})

test('a question of Claude\'s own is not hidden by a session that waits', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const key = (await dispatch($, sent)).split('key=')[1] ?? ''
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'waiting', note: '要验证码吗？', options: ['要', '不要'] }] } as never)
  waits(key, 'child')
  await sent.clock.advance(6000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^要验证码吗？（另外，子会话「fix-login」等待授权）$/ })).toBeDefined()
  expect(await ui.find({ key: 'option:t1:0' })).toBeDefined()
  expect(await ui.find({ key: 'open:t1:local_abc-123' })).toBeDefined()
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ type: 'Text', text: /需在该子会话中处理/ })).toBeDefined()
  await ui.press({ key: 'option:t1:1' })
  expect(sent.at(-1)?.text).toMatch(/：不要$/)
  await ui.unmount()
})

test('a message still in the queue does not take the session the running turn writes to', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  await dispatch($, sent)
  await type($, '登录页再加个验证码', 'row-2')
  await $.turn.start({ text: '登录页再加个验证码', turnId: 'u2' } as never)
  await $.prompt.submit({ text: '顺便看看首页', wait: false, origin: { kind: 'composer' } } as never)
  await $.tool.call({ tool: 'SendMessage', to: 'local_abc-123', message: '再加个验证码' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'row:t3' })
  expect(await ui.find({ type: 'Text', text: /子会话/ })).toBeUndefined()
  await ui.press({ key: 'back' })
  await ui.press({ key: 'row:t2' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」/ })).toBeDefined()
  await ui.press({ key: 'back' })
  // Once it reached Claude, what is sent on is of that message.
  await cutIn($, '顺便看看首页', 'row-3')
  await $.tool.call({ tool: 'mcp__ccd_session_mgmt__send_message', session_id: 'local_abc-123', message: '看看首页' } as never)
  await ui.press({ key: 'row:t3' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」/ })).toBeDefined()
  await ui.unmount()
})

test('a session that waited before its start came back is heard', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  await type($, '修登录', 'row-1')
  const mark = markIn(sent.at(-1)?.context)
  waits(mark.split('key=')[1] ?? '', 'child', 'permission prompt', 1500)
  await sent.clock.advance(3000)
  await $.tool.call({ tool: STARTER, name: 'fix-login', prompt: `做\n\n${mark}` } as never)
  await sent.clock.advance(6000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^子会话「fix-login」等待授权$/ })).toBeDefined()
  await ui.unmount()
})

const BRIEF = '修好登录页的报错。\n\n[threads] parent=main key=t1-a'
const CHILD = 'up:main:t1-a:child'

test('a state the store refused is told again, one it holds is not, and a copy of the session tells nothing', async ($, on) => {
  const sent = engine(on)
  app(on)
  session = 'child'
  await $.session.start(START)
  await $.prompt.submit({ text: BRIEF, wait: false, origin: { kind: 'sdk' } } as never)
  await sent.clock.settle()
  refused = 1
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await sent.clock.settle()
  expect((shared.get(CHILD) as { state?: string }).state).toBe('idle')
  await sent.clock.advance(6000)
  const told = shared.get(CHILD) as { state?: string; at?: number }
  expect(told.state).toBe('waiting')
  await sent.clock.advance(20000)
  expect(shared.get(CHILD)).toEqual(told)
  // Split off from it, with its board and before a word was typed there.
  session = 'copy'
  await $.session.state({ status: 'busy' } as never)
  await sent.clock.advance(6000)
  expect([...shared]).toEqual([[CHILD, told]])
})

test('a started session renews the word that it waits, and one that has nothing under way does not', async ($, on) => {
  const sent = engine(on)
  app(on)
  session = 'child'
  await $.session.start(START)
  await $.prompt.submit({ text: BRIEF, wait: false, origin: { kind: 'sdk' } } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' } as never)
  await sent.clock.settle()
  expect(shared.get(CHILD)).toEqual({ state: 'waiting', waitingFor: 'permission prompt', at: 1000, isRenewed: true })
  await sent.clock.advance(65000)
  const renewed = shared.get(CHILD) as { state?: string; at: number }
  expect(renewed.state).toBe('waiting')
  expect(renewed.at >= 61000).toBe(true)
  await $.session.state({ status: 'idle' } as never)
  await sent.clock.settle()
  const idle = shared.get(CHILD) as { at: number }
  await sent.clock.advance(200000)
  expect(shared.get(CHILD)).toEqual({ state: 'idle', waitingFor: '', at: idle.at })
})

test('a started session that was killed while it waited is out of reach after three minutes, not waiting for good', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const key = (await dispatch($, sent)).split('key=')[1]
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 5000, isRenewed: true })
  await sent.clock.advance(120000)
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  await sent.clock.advance(75000)
  expect(await ui.find({ type: 'Text', text: /^没有待处理的问题$/ })).toBeDefined()
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ type: 'Text', text: /^已失联$/ })).toBeDefined()
  await ui.press({ key: 'back' })
  // It was only held up, and writes again.
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 200000, isRenewed: true })
  await sent.clock.advance(6000)
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  await ui.unmount()
})

test('a started session of a version that renews nothing goes on waiting', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const key = (await dispatch($, sent)).split('key=')[1]
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  shared.set(`up:main:${key}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 5000 })
  await sent.clock.advance(400000)
  expect((await ui.find({ type: 'Text', text: /个问题待处理/ }))?.text).toBe('1 个问题待处理')
  await ui.unmount()
})

test('a started session that was cut off and is opened again says that it waits no more', async ($, on) => {
  const sent = engine(on)
  app(on)
  session = 'child'
  on('session.end', () => ({ sessionId: 'child' }) as never)
  await $.session.start(START)
  await $.prompt.submit({ text: BRIEF, wait: false, origin: { kind: 'sdk' } } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' } as never)
  await $.session.end({ reason: 'other' } as never)
  await sent.clock.settle()
  expect((shared.get(CHILD) as { state?: string }).state).toBe('gone')
  await $.session.start(START)
  await sent.clock.settle()
  expect((shared.get(CHILD) as { state?: string }).state).toBe('idle')
})

test('only the first a session hears can be a brief', async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  session = 'other'
  await type($, '查首页', 'row-1')
  await $.prompt.submit({ text: `子会话的说明是：\n${BRIEF}`, wait: false, origin: { kind: 'task-notification' } } as never)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' } as never)
  await sent.clock.advance(6000)
  expect(shared.size).toBe(0)
})

for (const surface of ['desktop', 'mobile', 'terminal'] as const) {
  test(`what can be answered is answered from the list too, by the same buttons (${surface})`, async ($, on) => {
    const sent = engine(on)
    await $.session.start(START)
    await type($, '导出报表', 'row-1')
    await $.tool.call({ tool: TOOL, updates: [{ id: 't1', title: '导出报表', status: 'waiting', note: '哪种格式？', options: ['CSV', 'JSON'], recommended: 'JSON' }] } as never)
    const ui = await $.ui.mount({ ...PANE, surface } as never) as never as { find: (at: object) => Promise<{ props?: Record<string, unknown> } | undefined>; press: (at: object) => Promise<void>; unmount: () => Promise<void> }
    const variants = async () => [(await ui.find({ key: 'option:t1:0' }))?.props?.variant, (await ui.find({ key: 'option:t1:1' }))?.props?.variant]
    expect(await variants()).toEqual(['secondary', 'primary'])
    await ui.press({ key: 'row:t1' })
    expect(await variants()).toEqual(['secondary', 'primary'])
    await ui.press({ key: 'back' })
    await ui.press({ key: 'option:t1:1' })
    expect(sent.at(-1)?.text).toBe('关于「导出报表」（t1）：JSON')
    expect(await ui.find({ key: 'option:t1:1' })).toBeUndefined()
    // A turn that ended with nothing reported can be asked after from the list as well.
    await type($, '查首页', 'row-2')
    await $.turn.complete(END as never)
    await ui.press({ key: 'ask:t2' })
    expect(sent.at(-1)?.text).toMatch(/（t2）：目前进展如何/)
    await ui.unmount()
  })
}

test('the words of a row keep off the edge the pointer fills it to', async ($, on) => {
  engine(on)
  await $.session.start(START)
  await type($, '导出报表', 'row-1')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  for (const key of ['row:t1', 'fold:Working']) {
    const drawn = JSON.stringify(await ui.find({ key }))
    expect(drawn).toContain('"paddingX":"sm"')
  }
  expect(JSON.stringify(await ui.find({ key: 'row:t1' }))).toContain('"paddingY":"sm"')
  await ui.unmount()
})

test('a message sent while Claude works is under way once it came in, is found in the chat, and is missed when nothing is said of it', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await type($, '修登录', 'row-1')
  await $.prompt.submit({ text: '查首页', wait: false, origin: { kind: 'composer' } } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^排队中/ })).toBeDefined()
  // What tells of something else and only holds the words does not start it.
  await cutIn($, 'A task ended: 查首页 was named in it', 'row-2')
  expect(await ui.find({ type: 'Text', text: /^排队中/ })).toBeDefined()
  await cutIn($, '查首页', 'row-3')
  expect(await ui.find({ type: 'Text', text: /^排队中/ })).toBeUndefined()
  await ui.press({ key: 'row:t2' })
  expect(await ui.find({ key: 'jump' })).toBeDefined()
  await ui.press({ key: 'back' })
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '好了' }] } as never)
  await $.turn.complete(END as never)
  await ui.press({ key: 'ask:t2' })
  expect(sent.at(-1)?.text).toMatch(/（t2）：目前进展如何/)
  // A reply from the pane comes in the same way.
  await cutIn($, sent.at(-1)?.text ?? '', 'row-4')
  await ui.press({ key: 'row:t2' })
  expect(await ui.find({ type: 'Text', text: /正在处理/ })).toBeDefined()
  await ui.unmount()
})

for (const surface of ['desktop', 'mobile', 'terminal'] as const) {
  test(`on ${surface} the pane is drawn the same at every width, so the surface alone fits it as its edge is dragged`, async ($, on) => {
    engine(on)
    await $.session.start(START)
    await type($, '修登录', 'row-1')
    await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'waiting', note: '用哪种？', options: ['短信', '邮箱'] }] } as never)
    const drawn: { list: string; page: string }[] = []
    // Each draw numbers its handlers anew.
    const plain = (tree: unknown) => JSON.stringify(tree, (key, value) => (key === 'handle' ? undefined : value))
    for (const bodyColumns of [24, 48, 160]) {
      const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns } })
      const list = plain(await ui.find({ type: 'Box' }))
      await ui.press({ key: 'row:t1' })
      const page = plain(await ui.find({ type: 'Box' }))
      await ui.press({ key: 'back' })
      drawn.push({ list, page })
      await ui.unmount()
    }
    expect(drawn[0]?.list).toContain('修登录')
    expect(drawn[0]?.page).toContain('"width":"80%"')
    expect(drawn[1]).toEqual(drawn[0])
    expect(drawn[2]).toEqual(drawn[0])
  })
}

const RELAY = `<relay from="coordinator" session="session_x" current-time="2026-01-02T03:04:07Z">
  The note below was written by the coordinator session, a Claude session, not by your user.
  <note>
      请把导出功能做完。
  </note>
</relay>`
const wakeOf = (said: string, before = '') => `${before}<wake reason="mention" current-time="2026-01-02T03:04:06Z">
  <project id="chan_x" type="project">
    <message trigger="true" from="human" trust="principal" author-id="user_x" id="cmsg_x" sent-at="2026-01-02T03:04:05Z" mention="true">${said}
      <attachment kind="image" name="image.png" id="file_x"></attachment>
    </message>
  </project>
</wake>
`

test('a task a project hands on is no question of the person, and Claude is asked to add it', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: RELAY, wait: false, origin: { kind: 'projects-relay' } } as never)
  const told = sent[0]?.context.at(-1) ?? ''
  expect(told).toMatch(/relayed by the coordinator/)
  expect(told).toMatch(/"title"/)
  expect(told).not.toMatch(/This message is thread/)

  await $.tool.call({ tool: TOOL, updates: [{ title: '做导出功能', status: 'background', note: '正在写导出代码' }] } as never)
  await $.prompt.submit({ text: `<project_claude_message session="x" thread_id="y">\n${RELAY}\n</project_claude_message>`, wait: false, origin: { kind: 'task-notification' } } as never)
  expect(sent[1]?.context.at(-1)).toMatch(/t1 \(background\) “做导出功能”/)

  await $.prompt.submit({ text: 'done', wait: false, origin: { kind: 'task-notification' } } as never)
  expect(sent[2]?.context).toEqual([])
})

test('the pane opens with the first thread, also one Claude added', async ($, on) => {
  let opened = 0
  engine(on, false, () => {
    opened++
    return { isPlaced: true }
  })
  await $.session.start(START)
  await $.tool.call({ tool: TOOL, updates: [{ title: '做导出功能', status: 'background', note: '进行中' }] } as never)
  expect(opened).toBe(1)
  await $.tool.call({ tool: TOOL, updates: [{ title: '另一件', status: 'background', note: '进行中' }] } as never)
  expect(opened).toBe(1)
})

for (const before of ['', '@"/uploads/image.png" ']) {
  test(`a message sent in a project shows its words alone${before === '' ? '' : ', beside an image'}`, async ($, on) => {
    engine(on)
    await $.session.start(START)
    const text = wakeOf('报表能不能加上数量 &amp; 单价', before)
    await $.prompt.submit({ text, wait: false, origin: { kind: 'bridge' } } as never)
    await $.session.append({ message: { type: 'user', role: 'user', content: [{ type: 'text', text }] }, door: 'prompt', origin: { kind: 'bridge' }, uuid: 'row-1' } as never)
    const ran = await $.tool.call({ tool: TOOL, diagnostics: true } as never)
    // Found in the conversation again, and titled by the words.
    expect(JSON.stringify(ran)).toMatch(/t1[\\]*",[\\]*"working[\\]*",true,[\\]*"报表能不能加上数量 & 单价/)
    expect(JSON.stringify(ran)).not.toMatch(/<wake/)
  })
}

test('each decision is asked for as a thread of its own', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  await $.prompt.submit({ text: '评估一下', wait: false, origin: { kind: 'composer' } } as never)
  expect(sent[0]?.context.at(-1)).toMatch(/one decision/)
  const asked = JSON.stringify(await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'waiting', note: '按这个做吗？' }] } as never))
  expect(asked).toMatch(/anything else the person has to decide/)
  const done = JSON.stringify(await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'done', note: '好了' }] } as never))
  expect(done).not.toMatch(/has to decide/)
})

test('a project message that came while Claude works is found in the chat; one quoted in a paste stays as typed', async ($, on) => {
  engine(on)
  await $.session.start(START)
  const text = wakeOf('再加上单价')
  await $.prompt.submit({ text, wait: false, origin: { kind: 'bridge' } } as never)
  const row = `<system-reminder>\nThe user sent a new message while you were working:\n${text}\n\nAddress it.\n</system-reminder>`
  await $.session.append({ message: { type: 'user', role: 'user', name: 'queued_command', content: [{ type: 'text', text: row }] }, door: 'attachment', origin: { kind: 'bridge' }, uuid: 'row-1' } as never)
  await $.prompt.submit({ text: `看这段日志\n${text}`, wait: false, origin: { kind: 'composer' } } as never)
  const ran = JSON.stringify(await $.tool.call({ tool: TOOL, diagnostics: true } as never))
  expect(ran).toMatch(/t1[\\]*",[\\]*"working[\\]*",true,[\\]*"再加上单价/)
  expect(ran).toMatch(/看这段日志 <wake/)
})

const ENGLISH = { options: { language: 'English' } } as const

test('in English no word of the pane is Chinese, on the list or on the page of a thread', ENGLISH, async ($, on) => {
  const sent = engine(on)
  app(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  const isEnglish = async (): Promise<void> => {
    for (const type of ['Text', 'Button'] as const) expect((await ui.find({ type, text: /\p{Script=Han}/u }))?.text).toBeUndefined()
  }
  expect((await ui.find({ type: 'Text' }))?.text).toBe('The progress and results of questions appear here')
  await $.prompt.submit({ text: 'Fix the login', wait: false, origin: { kind: 'composer' } } as never)
  expect(await ui.find({ type: 'Text', text: /^Nothing needs attention$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Waiting for Claude$/ })).toBeDefined()
  await isEnglish()
  await $.turn.start({ text: 'Fix the login', turnId: 'u1' } as never)
  await $.turn.complete(END as never)
  expect(await ui.find({ type: 'Text', text: /^1 thread needs attention$/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^No result/ }))?.text).toBe('No result · ')
  await isEnglish()

  // A session started for it waits: said on the list and on its page.
  const mark = markIn(sent.at(-1)?.context)
  await $.tool.call({ tool: STARTER, initiation: 'user_asked', title: 'Fix', name: 'fix-login', prompt: `Fix it.\n\n${mark}` } as never)
  await $.tool.call({ tool: TOOL, updates: [{ id: 't1', status: 'background', note: 'Handed on' }] } as never)
  shared.set(`up:main:${mark.split('key=')[1]}:child`, { state: 'waiting', waitingFor: 'permission prompt', at: 5000 })
  await sent.clock.advance(6000)
  expect(await ui.find({ type: 'Text', text: /^Session “fix-login” is waiting for approval$/ })).toBeDefined()
  await isEnglish()
  await ui.press({ key: 'row:t1' })
  expect(await ui.find({ type: 'Text', text: /^The turn ended, and Claude reported no result$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Session “fix-login” is waiting for approval\. Approve or answer in that session\.$/ })).toBeDefined()
  await isEnglish()

  // What the pane sends opens in English, and is known again as this thread's.
  await ui.input({ key: 'reply:t1:0', text: 'login first' })
  await sent.clock.settle()
  expect(sent.at(-1)?.text).toBe('About “Fix the login” (t1): login first')
  await isEnglish()
  await ui.unmount()
  expect(pinned.at(-1)).toMatch(/\/threads/)
  expect(pinned.join('')).not.toMatch(/\p{Script=Han}/u)
})

test('the note on a message stays short: every message pays for it', async ($, on) => {
  const sent = engine(on)
  await $.session.start(START)
  for (const text of ['first', 'second']) await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
  // The first one also asks for the earlier questions; the second names the thread that is open.
  expect(sent[1]?.context.at(-1)?.length ?? 9999).toBeLessThan(1500)
})
