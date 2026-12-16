import { BcThing } from './BcThing'
import { formatEvent } from './Event'
import { txTypes } from '../../lib/types'
import { getTxOrEventId } from '../../lib/ids'
import TxTrace from './TxTrace'
import { Addresses } from './Addresses'
import { convertUnixTimestampToISO, isBlockObject } from '../../lib/utils'
import { getBlock } from './BlockSummary'
import { getNativeContractName } from '../../lib/NativeContracts'

export class Tx extends BcThing {
  /**
   * Creates a Tx instance
   * @param {string} hash The transaction hash
   * @param {number} timestamp The transaction timestamp
   * @param {Object} options The options object
   * @param {Addresses} options.addresses The Addresses instance
   * @param {Object[]} options.authorizations This transaction's authorization rows
   * @param {Set<string>} options.blockAuthorities The authorities recovered from the block's tuples whose code at the block end is empty or a delegation
   */
  constructor (hash, timestamp, { addresses, txData, blockTrace, blockData, traceData, nod3, initConfig, notTrace, receipt, log, authorizations, blockAuthorities } = {}) {
    if (!hash || !timestamp || !authorizations || !blockAuthorities) throw new Error(`Tx, missing arguments`)
    super({ nod3, initConfig, log })
    if (!this.isTxOrBlockHash(hash)) throw new Error(`Tx, ${hash} is not a tx hash`)
    this.hash = hash
    this.timestamp = timestamp
    this.txData = txData
    this.receipt = receipt
    this.toAddress = undefined
    this.blockData = blockData
    this.authorizations = authorizations
    this.blockAuthorities = blockAuthorities
    if (blockTrace) traceData = getTraceDataFromBlock(hash, blockTrace)
    addresses = addresses || new Addresses({ nod3, initConfig })
    this.addresses = addresses
    this.trace = (!notTrace) ? new TxTrace(hash, { traceData, timestamp, nod3, initConfig, log }) : undefined
    this.data = {
      tx: {},
      events: [],
      tokenAddresses: []
    }
  }
  async fetch (force) {
    try {
      let { fetched, hash, blockData } = this
      if (fetched && !force) return this.getData()
      let tx = await this.getTx()
      if (!tx) throw new Error('Error getting tx')
      await this.setBlockData(tx)
      let addressOptions = this.addressOptions()
      await this.setToAddress(tx)
      this.addresses.add(tx.from, addressOptions)
      tx.authorizations = this.authorizations

      // scrape contract addresses created by EOAs
      let { contractAddress } = tx.receipt
      if (contractAddress) this.addresses.add(contractAddress, addressOptions)

      let { events, contracts } = await this.decodeLogsAndAddresses(tx, addressOptions)
      tx = this.txFormat(tx, events)
      let { logs } = tx.receipt
      if (logs.length !== events.length) {
        throw new Error(`Error decoding events ${hash}`)
      }

      // replace logs with log and event
      tx.receipt.logs = events
      this.setData({ events })

      // get token addresses balances
      let tokenAddressesBalances = []
      for (let contractAddress in contracts) {
        let contract = contracts[contractAddress]
        let balances = await contract.fetchTokenAddressesBalances(blockData.number)
        tokenAddressesBalances = tokenAddressesBalances.concat(balances)
      }
      this.setData({ tokenAddresses: tokenAddressesBalances })

      if (this.trace) {
        let traceData = await this.trace.fetch()
        let { internalTransactions, addresses, suicides } = await this.trace.getInternalTransactionsData()
        addresses.forEach(address => this.addresses.add(address, addressOptions))
        for (const itx of suicides) {
          const Addr = this.addresses.add(itx.action.address)
          if (!await this.isDelegatedInBlock(Addr)) Addr.suicide(itx)
        }
        this.setData({ trace: traceData, internalTransactions, suicides })
      }
      this.setData({ tx })
      this.fetched = true
      return this.getData()
    } catch (err) {
      return Promise.reject(err)
    }
  }
  async setBlockData ({ blockHash }) {
    try {
      let { blockData, nod3 } = this
      if (!isBlockObject(blockData) || blockData.hash !== blockHash) {
        blockData = await getBlock(blockHash, false, nod3)
        this.blockData = blockData
      }
    } catch (err) {
      return Promise.reject(err)
    }
  }
  async setToAddress ({ to }) {
    try {
      let { isAddress, toAddress } = this
      if (toAddress !== undefined) return toAddress
      if (to !== null) {
        if (!isAddress(to)) throw new Error(`Invalid address ${to}`)
        this.toAddress = this.addresses.add(to, this.addressOptions())
        await this.toAddress.fetch()
      } else {
        this.toAddress = null
      }
      return this.toAddress
    } catch (err) {
      return Promise.reject(err)
    }
  }

  async getTx () {
    try {
      let txHash = this.hash
      let { txData } = this
      if (!this.isTxData(txData)) {
        txData = await this.getTransactionByHash(txHash)
        this.txData = txData
      }
      if (txData.hash !== txHash) throw new Error(`Error getting tx: ${txHash}, hash received:${txData.hash}`)
      let { receipt } = this
      if (!receipt) {
        receipt = await this.getTxReceipt(txHash)
        if (!receipt) throw new Error(`The Tx ${txHash} .receipt is: ${receipt} `)
      }
      this.receipt = receipt
      let { timestamp } = this
      if (!timestamp) timestamp = await getTimestampFromBlock(txData, this.nod3)
      let tx = createTxObject(txData, { timestamp, receipt })
      if (!tx.transactionIndex) tx.transactionIndex = receipt.transactionIndex
      return tx
    } catch (err) {
      return Promise.reject(err)
    }
  }

  getTransactionByHash (txHash) {
    return this.nod3.eth.getTransactionByHash(txHash)
  }

  getTxReceipt (txHash) {
    return this.nod3.eth.getTransactionReceipt(txHash)
  }

  txFormat (tx, events) {
    let type = txTypes.default
    const receipt = tx.receipt || {}
    let { toAddress } = this
    // a log the recipient emitted as a delegated account proves its delegate's code ran in this tx
    const recipientIsDelegated = !!toAddress && (toAddress.isDelegated() ||
      events.some(event => event.isDelegatedEmitter && event.address === toAddress.address))
    if (toAddress && (toAddress.isContract() || recipientIsDelegated)) type = txTypes.call
    let nativeType = txTypes[getNativeContractName(tx.to)]
    if (nativeType) type = nativeType
    if (this.isAddress(receipt.contractAddress)) type = txTypes.contract
    tx.txType = type
    tx.txId = getTxOrEventId(tx)
    tx.gasUsed = tx.receipt.gasUsed

    const timestampDate = convertUnixTimestampToISO(tx.timestamp)

    tx.date = timestampDate // date
    tx.datetime = timestampDate // date and time

    return tx
  }

  // RSKIP-545 with RSKIP-701: SELFDESTRUCT run by a delegated account moves its balance and keeps the account.
  // An authority of a tuple in this block counts too: a revocation later in the block leaves no code at its end.
  async isDelegatedInBlock (Addr) {
    if (this.blockAuthorities.has(Addr.address)) return true
    await Addr.getCode()
    return Addr.isDelegated()
  }

  isTxData (data) {
    if (!data || typeof data !== 'object') return
    return data.hash && data.blockHash && data.input
  }
  addressOptions () {
    let block = this.blockData
    return { block }
  }

  async decodeLogsAndAddresses (tx, { addressOptions } = {}) {
    try {
      addressOptions = addressOptions || this.addressOptions()
      const { receipt } = tx
      const logs = [...receipt.logs]
      const events = []
      const contracts = {}
      for (let index in logs) {
        events[index] = null
        let log = logs[index]
        let { address } = log
        const emitter = await logEmitter(this.addresses, address, addressOptions.block)
        const contract = await emitter.getContract()

        if (emitter.isDelegated()) {
          events[index] = formatEvent(log, tx)
          events[index].isDelegatedEmitter = true
        } else if (!contract) {
          this.log.error(`Missing contract for: ${address}`)
          this.log.trace(JSON.stringify(log))
          // add log as event
          events[index] = formatEvent(log, tx)
        } else {
          contracts[address] = contract
          await contract.fetch()
          const contractParser = contract.getParser()
          let [event] = contractParser.parseTxLogs([log])
          events[index] = formatEvent(event, tx)
          const { _addresses } = event
          for (let address of _addresses) {
            // FUTURE: split this logic. Not all contracts are tokens, this means we cant assume that detected addresses from ALL events will be token addresses
            contract.addTokenAddress(address, {
              blockNumber: addressOptions.block.number,
              blockHash: addressOptions.block.hash
            })
            this.addresses.add(address, addressOptions)
          }
        }
      }
      return { events, contracts }
    } catch (err) {
      return Promise.reject(err)
    }
  }
}

// The emitter of a log in the block, with the code that tells how to read the log.
// A contract that logs an event in the block it self-destructs has no code at the block end;
// likewise, an account whose delegation is cleared in the block holds delegation code only before it.
export async function logEmitter (addresses, address, block) {
  const atBlock = addresses.add(address, { block })
  await atBlock.getCode()
  if (atBlock.isNative || atBlock.isContract() || atBlock.isDelegated()) return atBlock
  const beforeBlock = addresses.createAddress(address, { block: block.number - 1 })
  await beforeBlock.getCode()
  return beforeBlock
}

export function createTxObject (tx, { timestamp, receipt }) {
  if (!Object.keys(tx).length) throw new Error('invalid tx')
  if (!Object.keys(receipt).length) throw new Error('invalid tx receipt')
  // TODO check timestamp
  tx.timestamp = timestamp
  tx.status = receipt.status
  tx.isSuccessful = receipt.status === '0x1'
  tx.receipt = receipt
  return tx
}

export function getTraceDataFromBlock (hash, blockTrace) {
  if (!Array.isArray(blockTrace)) return
  return blockTrace.filter(({ transactionHash }) => transactionHash === hash)
}

export async function getTimestampFromBlock ({ blockHash }, nod3) {
  try {
    let data = await nod3.eth.getBlok(blockHash)
    let { timestamp } = data
    return timestamp
  } catch (err) {
    return Promise.reject(err)
  }
}
export { txTypes }
export default Tx
