import { BcThing } from './BcThing'
import Tx, { logEmitter } from './Tx'
import { fetchAuthorizations } from './BlockAuthorizations'
import BlockTrace from './BlockTrace'
import { BlockAddresses } from './BlockAddresses'
import { isBlockHash } from '../../lib/utils'
import { isAddress } from '@rsksmart/rsk-utils/dist/addresses'
import config from '../../lib/config'
import { txRepository } from '../../repositories'
import { delegateOf } from '@rsksmart/rsk-contract-parser'

export class BlockSummary extends BcThing {
  constructor (hashOrNumber, { nod3, log, initConfig, replace }) {
    super({ nod3, initConfig, log, name: 'Summary' })
    this.hashOrNumber = hashOrNumber
    this.replace = replace
    this.Addresses = undefined
    this.data = {
      block: null,
      transactions: [],
      internalTransactions: [],
      addresses: [],
      tokenAddresses: [],
      events: []
    }
  }
  async fetch (forceFetch, skipDb) {
    try {
      let { fetched } = this
      if (fetched && !forceFetch) {
        return this.getData()
      }
      let blockData = await this.getBlockData()
      const { hash } = blockData
      if (!skipDb) {
        let dbData = await this.getBlockSummaryFromDb(hash)
        if (dbData && dbData.data) {
          const { nod3, initConfig, replace } = this
          const transactions = await withStoredAuthorizations(dbData.data)
          const events = await withDelegatedEmitters(dbData.data, new BlockAddresses(blockData, { nod3, initConfig, replace }))
          this.setData({ ...dbData.data, transactions, events })
          this.fetched = true
          return this.getData()
        }
      }
      let Addresses = await this.getAddresses()
      let Txs = await this.createTxs(blockData, Addresses)
      let txsData = await this.fetchItems(Txs)
      let transactions = txsData.map(d => d.tx)
      this.setData({ transactions })
      let events = [].concat(...txsData.map(d => d.events))
      let internalTransactions = [].concat(...txsData.map(d => d.internalTransactions))
      let tokenAddresses = [].concat(...txsData.map(d => d.tokenAddresses))
      let suicides = [].concat(...txsData.map(d => d.suicides))
      let addresses = await Addresses.fetch()
      this.setData({ internalTransactions, events, addresses, tokenAddresses, suicides })
      this.fetched = true
      return this.getData()
    } catch (err) {
      return Promise.reject(err)
    }
  }
  async createTxs (blockData, addresses) {
    try {
      let { nod3, initConfig, log } = this
      let { timestamp, transactions, hash } = blockData
      let blockTrace = new BlockTrace(hash, { nod3, log, initConfig })
      blockTrace = await blockTrace.fetchFromNode()

      let txs = []
      let receipts = []

      const txsChunks = []
      for (let i = 0; i <= transactions.length; i += config.blocks.batchRequestSize) {
        txsChunks.push(transactions.slice(i, i + config.blocks.batchRequestSize))
      }

      for (const txChunk of txsChunks) {
        txs.push(...(await nod3.batchRequest(txChunk.map(hash => ['eth.getTransactionByHash', hash]))))
        receipts.push(...(await nod3.batchRequest(txChunk.map(hash => ['eth.getTransactionReceipt', hash]))))
      }

      const authorizationsByTx = await fetchAuthorizations(txs, blockData, addresses, log)
      const blockAuthorities = new Set([...authorizationsByTx.values()].flat().filter(mayBeDelegated).map(row => row.authority))
      return transactions.map(hash => {
        let txData = txs.find(tx => tx.hash === hash)
        let receipt = receipts.find(re => re.transactionHash === hash)
        return new Tx(hash, timestamp, { txData, receipt, blockTrace, blockData, addresses, authorizations: authorizationsByTx.get(hash), blockAuthorities, nod3, initConfig })
      })
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async getBlockData () {
    try {
      let { block } = this.getData()
      if (block) return block
      let { nod3, hashOrNumber } = this
      block = await getBlock(hashOrNumber, false, nod3)
      if (block) {
        this.setData({ block })
        return block
      }
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async fetchItems (items) {
    const fetched = []
    for (const item of items) {
      fetched.push(await item.fetch())
    }

    return fetched
  }

  async getAddresses () {
    try {
      let { Addresses, nod3, initConfig, replace } = this
      if (!Addresses) {
        let blockData = await this.getBlockData()
        Addresses = new BlockAddresses(blockData, { nod3, initConfig, replace })
        let { miner } = blockData
        let options = { block: blockData }
        Addresses.add(miner, options)
        let summariesAddresses = await this.getSummariesAddresses()
        for (let address of summariesAddresses) {
          if (isAddress(address)) Addresses.add(address, options)
        }
        this.Addresses = Addresses
      }
      return Addresses
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async getSummariesAddresses () {
    try {
      const { number } = await this.getBlockData()
      const summaries = await this.getBlockSummariesByNumber(number)
      const addresses = [...new Set([].concat(...summaries.map(({ addresses }) => addresses)))]
      return addresses
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async getBlockSummaryFromDb (hash) {
    try {
      if (!isBlockHash(hash)) throw new Error(`Invalid blockHash ${hash}`)
      let data = await this.repository.findOne({ hash }, {})
      return data
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async getBlockSummariesByNumber (number) {
    try {
      const blockNumber = parseInt(number)
      if (isNaN(blockNumber)) throw new Error(`Invalid blockNumber ${number}`)
      let res = await this.repository.find({ blockNumber }, {})
      return res
    } catch (err) {
      return Promise.reject(err)
    }
  }
}

// RSKIP-545 rejects a tuple whose authority has code, so an authority holding a contract's code at the block end was never delegated
const mayBeDelegated = ({ authority, authorityCode }) => !!authority && (authorityCode === '0x' || !!delegateOf(authorityCode))

// A stored summary holds its txs without their authorization rows, which saving the block writes again
async function withStoredAuthorizations ({ transactions }) {
  const rows = await txRepository.findAuthorizations(transactions.map(tx => tx.hash))
  const rowsByTx = Map.groupBy(rows, row => row.transactionHash)
  return transactions.map(tx => ({ ...tx, authorizations: rowsByTx.get(tx.hash) || [] }))
}

// A stored summary holds its events without the delegated emitter mark, which a delegated account's undecoded log carries
async function withDelegatedEmitters ({ events }, addresses) {
  const undecodedEmitters = new Set(events.filter(event => !event.event).map(event => event.address))
  const delegatedEmitters = new Set()
  for (const address of undecodedEmitters) {
    const emitter = await logEmitter(addresses, address, addresses.block)
    if (emitter.isDelegated()) delegatedEmitters.add(address)
  }
  return events.map(event => delegatedEmitters.has(event.address) ? { ...event, isDelegatedEmitter: true } : event)
}

export async function getBlock (hashOrNumber, txArr = false, nod3) {
  try {
    let blockData = await nod3.eth.getBlock(hashOrNumber, txArr)
    if (blockData) blockData._received = Date.now()
    return blockData
  } catch (err) {
    return Promise.reject(err)
  }
}

export async function deleteBlockSummaryFromDb (hash) {
  try {
    if (!isBlockHash(hash)) throw new Error(`Invalid blockHash ${hash}`)
    let res = this.repository.deleteOne({ hash })
    return res
  } catch (err) {
    return Promise.reject(err)
  }
}

export default BlockSummary
