import { expect } from 'chai'
import { Prisma } from '@prisma/client'
import { toDecimalString, toQuantity, toSmallInt } from '../../src/lib/quantity'

const quantities = [
  ['0x0', '0'],
  ['0x21', '33'],
  ['0xffffffffffffffff', '18446744073709551615'],
  [`0x${'f'.repeat(64)}`, '115792089237316195423570985008687907853269984665640564039457584007913129639935']
]

describe('quantity', () => {
  for (const [hex, decimal] of quantities) {
    it(`stores ${hex} as ${decimal} and reads the stored Decimal back as ${hex}`, () => {
      expect(toDecimalString(hex)).to.equal(decimal)
      expect(toQuantity(new Prisma.Decimal(decimal))).to.equal(hex)
    })
  }

  it('stores a small int as a number and reads it back as the node\'s hex', () => {
    expect(toSmallInt('0x1')).to.equal(1)
    expect(toQuantity(1)).to.equal('0x1')
  })

  for (const [hex, decimal, quantity] of [['0x00', '0', '0x0'], ['0x0021', '33', '0x21'], ['0xAB', '171', '0xab'], ['0xaB', '171', '0xab']]) {
    it(`stores ${hex} as its value, ${decimal}, and reads it back as ${quantity}`, () => {
      expect(toDecimalString(hex)).to.equal(decimal)
      expect(toQuantity(new Prisma.Decimal(decimal))).to.equal(quantity)
    })
  }

  it('stores a small int written with a leading zero as its value', () => {
    expect(toSmallInt('0x01')).to.equal(1)
  })

  for (const notHex of ['0x', '33', '0X21', '0x1g', '-0x1', ' 0x1', 33]) {
    it(`refuses ${JSON.stringify(notHex)}, which is not hex`, () => {
      expect(() => toDecimalString(notHex)).to.throw(TypeError)
    })
  }

  it('refuses a negative stored value', () => {
    expect(() => toQuantity(new Prisma.Decimal('-1'))).to.throw(RangeError)
    expect(() => toQuantity(-1)).to.throw(RangeError)
  })

  it('refuses a fractional stored value', () => {
    expect(() => toQuantity(new Prisma.Decimal('1.5'))).to.throw(RangeError)
    expect(() => toQuantity(1.5)).to.throw(RangeError)
  })
})
