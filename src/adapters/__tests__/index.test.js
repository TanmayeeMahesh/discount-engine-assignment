import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CART_ACCEPT, CART_FORMATS, readCartFile } from '../index.js'

const sample = (name) => readFileSync(fileURLToPath(new URL(`../../../sample-data/${name}`, import.meta.url)), 'utf8')

describe('cart input registry', () => {
  it('lists the accepted formats for the uploader', () => {
    expect(CART_ACCEPT).toBe('.csv,.pdf,.json')
    expect(CART_FORMATS).toBe('CSV, PDF or JSON')
  })

  it('routes a JSON file to the JSON adapter', async () => {
    const { data, errors } = await readCartFile(new File([sample('cart.json')], 'cart.json'))
    expect(errors).toEqual([])
    expect(data).toHaveLength(6)
  })

  it('routes a CSV to the CSV adapter, whatever the case of the extension', async () => {
    const { data, errors } = await readCartFile(new File([sample('cart.csv')], 'CART.CSV'))
    expect(errors).toEqual([])
    expect(data).toHaveLength(6)
  })

  it('rejects an unsupported format by name', async () => {
    const result = await readCartFile(new File(['x'], 'cart.xlsx'))
    expect(result).toEqual({ data: [], errors: ["cart.xlsx isn't a supported cart file. Upload a .csv, .pdf or .json file."] })
  })

  it("enforces a reader's size limit before reading", async () => {
    const readers = [{ extension: '.txt', maxBytes: 3, read: async () => { throw new Error('should not read') } }]
    expect((await readCartFile(new File(['12345'], 'a.txt'), readers)).errors[0]).toMatch(/larger than/)
  })

  it('turns a crashing reader into a message, never an exception', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const readers = [{ extension: '.txt', read: async () => { throw new Error('boom') } }]
    expect(await readCartFile(new File(['x'], 'a.txt'), readers)).toEqual({ data: [], errors: ["Couldn't read a.txt. Please try again."] })
  })
})
