/** Bounds what is kept of a question, as for a note Claude reports. */
const MOST = 160
/**
 * How much of a question has to stand in an older one to be the same, asked again. Of the replies
 * this was measured on, a repeated one shared 0.36 or more and a new one 0.25 or less.
 */
const SAME = 1 / 3

// "Archive this session?" and nothing more: the pane has a button for it, which goes away while a thread waits.
const ARCHIVE = [
  /^(?:那|现在|要不要|要|需要|可以|是否|我|帮你|把|将)*(?:这个|本|当前)?(?:会话)?(?:现在)?(?:可以|要)?归档(?:这个|本|当前)?(?:会话)?(?:了)?吗?？$/,
  /^(?:(?:do you )?want me to|would you like (?:me )?to|should i|shall i|can i|may i|ready to)?\s*archive (?:this|the) session(?: now)?\?$/i,
]

/**
 * The question a reply ends on, '' where it ends on none: its last line, or the last sentence of a
 * long one. A line quoted from elsewhere is not Claude's question, nor is one inside quotation marks.
 */
export const closing = (reply: string): string => {
  const line = reply.trimEnd().split('\n').at(-1) ?? ''
  if (/^\s*>/.test(line)) return ''
  const said = line
    .replace(/^\s*(?:[-*+]|\d+[.)]|#+)\s+/, '')
    .replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/[\s*_]+$/, '')
    .trim()
  if (!/[?？]$/.test(said)) return ''
  const last = said.split(/(?<=[。！？])|(?<=[.!?])\s+/).filter(one => one.trim() !== '').at(-1)?.trim() ?? said
  const clause = (last.split(/[，,；;：:]/).at(-1) ?? '').trim().replace(/\?$/, end => (/\p{Script=Han}/u.test(last) ? '？' : end))
  if (ARCHIVE.some(one => one.test(clause)) && (/session/i.test(clause) || /(?<!子)会话/.test(said))) return ''
  return [...said].length <= MOST ? said : last
}

/** Chinese has no spaces to part words by, so pairs of characters stand for them there. */
const partsOf = (text: string): Set<string> => {
  const low = text.toLowerCase()
  const pairs = (low.match(/\p{Script=Han}+/gu) ?? []).flatMap(run => [...run].slice(1).map((one, index) => `${[...run][index]}${one}`))
  return new Set([...pairs, ...(low.match(/[a-z]{4,}|\d+/g) ?? [])])
}

/** Whether `question` asks again what `note` already does. */
export const isSame = (question: string, note: string): boolean => {
  const parts = [...partsOf(question)]
  const known = partsOf(note)
  return parts.length > 0 && parts.filter(one => known.has(one)).length / parts.length >= SAME
}
