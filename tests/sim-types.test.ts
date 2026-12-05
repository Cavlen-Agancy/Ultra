import test from 'node:test'
import assert from 'node:assert/strict'
import { SIM_TYPE_OPTION, isSimTypeOption } from '../shared/sim-types.ts'

test('SIM type preset is complete in both languages', () => {
  assert.ok(SIM_TYPE_OPTION.nameAr.trim().length > 0)
  assert.ok(SIM_TYPE_OPTION.nameEn.trim().length > 0)
  assert.ok(SIM_TYPE_OPTION.values.length >= 4)
  for (const v of SIM_TYPE_OPTION.values) {
    assert.ok(v.valueAr.trim().length > 0, `missing Arabic label for ${v.valueEn}`)
    assert.ok(v.valueEn.trim().length > 0, `missing English label for ${v.valueAr}`)
  }
})

test('SIM type preset has no duplicate values', () => {
  const ar = SIM_TYPE_OPTION.values.map(v => v.valueAr)
  const en = SIM_TYPE_OPTION.values.map(v => v.valueEn.toLowerCase())
  assert.equal(new Set(ar).size, ar.length)
  assert.equal(new Set(en).size, en.length)
})

test('every Egyptian configuration is covered', () => {
  const en = SIM_TYPE_OPTION.values.map(v => v.valueEn.toLowerCase())
  for (const wanted of ['single sim', 'dual sim', 'nano-sim + esim', 'dual esim', 'esim only'])
    assert.ok(en.includes(wanted), `missing ${wanted}`)
})

test('detects an existing SIM-type option and ignores other options', () => {
  assert.equal(isSimTypeOption({ nameAr: 'نوع الشريحة', nameEn: 'SIM type' }), true)
  assert.equal(isSimTypeOption({ nameAr: '', nameEn: 'Sim type' }), true)
  assert.equal(isSimTypeOption({ nameAr: 'نوع الشريحه', nameEn: '' }), true)
  assert.equal(isSimTypeOption({ nameAr: 'السعة', nameEn: 'Storage' }), false)
  assert.equal(isSimTypeOption({ nameAr: 'اللون', nameEn: 'Color' }), false)
  assert.equal(isSimTypeOption({ nameAr: '', nameEn: '' }), false)
})

import { isSimTypeKey, mergeSimSpecs, simSpecRows } from '../shared/sim-types.ts'

test('spec rows use the preset spelling so products group in the filter', () => {
  const rows = simSpecRows([
    { valueAr: 'شريحتين eSIM', valueEn: 'dual esim' },
    { valueAr: 'شريحة واحدة', valueEn: 'Single SIM' },
    { valueAr: 'شريحة واحده', valueEn: '' },
    { valueAr: 'خاص', valueEn: 'Custom' },
  ])
  assert.deepEqual(rows.map(r => r.valueEn), ['Single SIM', 'Dual eSIM', 'Custom'])
  assert.ok(rows.every(r => r.keyEn === 'SIM type' && r.keyAr === 'نوع الشريحة'))
})

test('SIM type key detection', () => {
  assert.equal(isSimTypeKey({ keyEn: 'SIM type', keyAr: '' }), true)
  assert.equal(isSimTypeKey({ keyEn: '', keyAr: 'نوع الشريحه' }), true)
  assert.equal(isSimTypeKey({ keyEn: 'Storage', keyAr: 'السعة' }), false)
})

test('product page merges SIM rows into one line and leaves other specs alone', () => {
  const attrs = [
    { keyAr: 'السعة', keyEn: 'Storage', valueAr: '256', valueEn: '256' },
    { keyAr: 'نوع الشريحة', keyEn: 'SIM type', valueAr: 'شريحتين', valueEn: 'Dual SIM' },
    { keyAr: 'نوع الشريحة', keyEn: 'SIM type', valueAr: 'شريحتين eSIM', valueEn: 'Dual eSIM' },
    { keyAr: 'الرام', keyEn: 'RAM', valueAr: '8', valueEn: '8' },
  ]
  const out = mergeSimSpecs(attrs)
  assert.equal(out.length, 3)
  assert.equal(out[1]!.valueEn, 'Dual SIM · Dual eSIM')
  assert.equal(mergeSimSpecs(attrs.slice(0, 2)).length, 2)
})
