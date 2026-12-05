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
