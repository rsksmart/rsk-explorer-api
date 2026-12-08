import { expect } from 'chai'
import sinon from 'sinon'
import { getTxRepository } from '../../src/repositories/tx.repository'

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
  it('writes a tx\'s authorization rows after the tx, and none for a tx without them', () => {
    const txRepository = getTxRepository(prismaClient)
    const tx = authorizations => ({ hash, receipt: { logs: [] }, authorizations })

    const queries = txRepository.insertOne(tx([row(0), row(1)]))

    expect(queries.map(({ table }) => table)).to.deep.equal(['transaction', 'receipt', 'transaction_authorization'])
    expect(queries[2].data).to.deep.equal([row(0), row(1)])
    expect(txRepository.insertOne(tx([])).map(({ table }) => table)).to.deep.equal(['transaction', 'receipt'])
  })
})

// Postgres reads these rows through their primary key, which already holds list order, so only the query shows the order asked for
describe('# tx repository findAuthorizations', function () {
  it('asks for the rows of the given txs, in block order and then list order', () => {
    const findMany = sinon.stub().resolves([])
    const txRepository = getTxRepository({ transaction_authorization: { findMany } })

    txRepository.findAuthorizations([hash])

    expect(findMany.args).to.deep.equal([[{
      where: { transactionHash: { in: [hash] } },
      orderBy: [{ transactionIndex: 'asc' }, { index: 'asc' }]
    }]])
  })
})
