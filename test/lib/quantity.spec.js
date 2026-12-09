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

  for (const notAQuantity of ['0x01', '0x', '33', '0X21', '0xAB']) {
    it(`refuses ${notAQuantity}, which would not read back as the same text`, () => {
      expect(() => toDecimalString(notAQuantity)).to.throw(TypeError)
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
