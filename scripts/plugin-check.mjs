// Runs the mod's tests and `claude plugin validate`, and fails on a type error too: validate can print one and
// still end with "Validation passed".
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const run = command => {
  const done = spawnSync('claude', ['plugin', command, '.'], { cwd: root, encoding: 'utf8' })
  const text = `${done.stdout ?? ''}${done.stderr ?? ''}`
  if (done.error) {
    console.error('claude is not installed, so the tests did not run')
    process.exit(1)
  }
  return { text, isBad: done.status !== 0 }
}
const test = run('test')
const validate = run('validate')
const isTypeError = /\bTS\d{4,5}\b/.test(validate.text)
if (test.isBad) console.error(test.text)
if (validate.isBad || isTypeError) console.error(validate.text)
if (test.isBad || validate.isBad || isTypeError) process.exit(1)
console.log(`plugin: ${/(\d+) pass/.exec(test.text)?.[1] ?? 'all'} tests pass, validation passes`)
