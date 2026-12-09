import { Prisma } from '@prisma/client'
import { BigNumber } from 'bignumber.js'

const QUANTITY = /^0x(0|[1-9a-f][0-9a-f]*)$/

export function toDecimalString (quantity) {
  if (!QUANTITY.test(quantity)) throw new TypeError(`Not a hex quantity: ${quantity}`)
  return new BigNumber(quantity).toFixed()
}

export const toSmallInt = quantity => Number(toDecimalString(quantity))

export function toQuantity (decimalOrNumber) {
  const decimal = new Prisma.Decimal(decimalOrNumber)
  if (!decimal.isInteger() || decimal.isNegative()) throw new RangeError(`Not a quantity: ${decimalOrNumber}`)
  return `0x${new BigNumber(decimal.toFixed()).toString(16)}`
}

export const ifPresent = (value, convert) => value == null ? value : convert(value)
