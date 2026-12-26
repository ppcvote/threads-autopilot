// Tiny helpers shared by the command line entry points.
import { readFileSync, writeFileSync } from 'node:fs'

export function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) out[key] = true
      else { out[key] = next; i++ }
    } else out._.push(a)
  }
  return out
}

// Reads a text file as UTF-8, and also copes with the UTF-16 files that
// Windows PowerShell 5 produces when output is redirected with ">".
export function readText(path) {
  const buf = readFileSync(path)
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le')
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8')
  return buf.toString('utf8')
}

// Reads JSON from a file path, or parses the value itself when it looks like JSON.
export function readJson(value) {
  const v = String(value).trim()
  if (v.startsWith('{') || v.startsWith('[')) return JSON.parse(v)
  return JSON.parse(readText(v))
}

// Prints to the terminal, or writes UTF-8 to the file given with --out.
export function emit(args, text) {
  if (typeof args.out === 'string') {
    writeFileSync(args.out, text, 'utf8')
    console.error(`wrote ${args.out}`)
  } else {
    process.stdout.write(text)
  }
}
