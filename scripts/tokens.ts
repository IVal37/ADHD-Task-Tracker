// Reads colours from src/styles/tokens.css so no colour is written twice.
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')

const all = (name: string) =>
  [...css.matchAll(new RegExp(String.raw`--${name}:\s*(#[0-9a-fA-F]{6})`, 'g'))].map(m => m[1]!)

const first = (name: string, index = 0) => {
  const value = all(name)[index]
  if (!value) throw new Error(`tokens.css: --${name} (match ${index}) not found`)
  return value
}

export const tokens = {
  groundDay: first('ground', 0),
  groundDusk: first('ground', 1),
  lit: first('lit'),
  onLit: first('on-lit'),
}
