import { expect } from 'chai'
import { getTxRepository } from '../../src/repositories/tx.repository'
import { rawAuthorizationToEntity } from '../../src/converters/authorization.converters'

const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const hash = pad('7a07', 64)
const row = index => ({ transactionHash: hash, index, blockNumber: 7, transactionIndex: 0, chainId: '0x21', delegate: pad('c0de01', 40), nonce: '0x0', yParity: '0x0', r: '0x1', s: '0x1', authority: pad('de1e9a7ed', 40), authorityCode: '0x' })

// a Prisma client whose writes return the table they write to; createMany also returns its rows
const prismaClient = {
  transaction: { create: ({ data }) => ({ table: 'transaction', hash: data.hash }) },
  receipt: { create: () => ({ table: 'receipt' }) },
  transaction_authorization: { createMany: ({ data }) => ({ table: 'transaction_authorization', data }) }
}

describe('# tx repository insertOne', function () {
  it('writes a tx\'s authorization rows after the tx, converted, and none for a tx without them', () => {
    const txRepository = getTxRepository(prismaClient)
    const tx = authorizations => ({ hash, receipt: { logs: [] }, authorizations })

    const queries = txRepository.insertOne(tx([row(0), row(1)]))

    expect(queries.map(({ table }) => table)).to.deep.equal(['transaction', 'receipt', 'transaction_authorization'])
    expect(queries[2].data).to.deep.equal([row(0), row(1)].map(rawAuthorizationToEntity))
    expect(txRepository.insertOne(tx([])).map(({ table }) => table)).to.deep.equal(['transaction', 'receipt'])
  })
})
