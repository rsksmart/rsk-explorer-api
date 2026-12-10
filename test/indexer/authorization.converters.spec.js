import { expect } from 'chai'
import { Prisma } from '@prisma/client'
import { rawAuthorizationToEntity, authorizationEntityToRaw } from '../../src/converters/authorization.converters'

const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const row = {
  transactionHash: pad('7a07', 64),
  index: 0,
  blockNumber: 7,
  transactionIndex: 1,
  chainId: '0x21',
  delegate: pad('c0de01', 40),
  nonce: '0x9',
  yParity: '0x1',
  r: '0x1',
  s: '0x2',
  authority: pad('a11ce', 40),
  authorityCode: '0x',
  status: null
}

describe('# authorization converters', function () {
  it('writes the chain id and nonce as decimal strings and the y parity as a number, and every other field unchanged', () => {
    expect(rawAuthorizationToEntity(row)).to.deep.equal({ ...row, chainId: '33', nonce: '9', yParity: 1 })
  })

  it('reads the chain id, nonce and y parity back as hex quantities, and every other field unchanged', () => {
    const stored = { ...row, chainId: new Prisma.Decimal('33'), nonce: new Prisma.Decimal('9'), yParity: 1 }

    expect(authorizationEntityToRaw(stored)).to.deep.equal(row)
  })
})
