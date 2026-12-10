import { recoverAuthority } from '@rsksmart/rsk-contract-parser'

// RSKIP-545 PER_EMPTY_ACCOUNT_COST: the gas every tuple is charged up front
const GAS_PER_AUTHORIZATION = 25000

/**
 * The RSKIP-545 authorization tuples of a block's transactions, as transaction_authorization rows.
 * @param {Object[]} txs The block's transactions
 * @param {Object} block The block, with its number and gas limit
 * @param {BlockAddresses} addresses The block's addresses
 * @param {Object} log The logger
 * @returns {Promise<Map<string, Object[]>>} Each tx hash to its rows
 */
export async function fetchAuthorizations (txs, block, addresses, log) {
  const rowsByTx = new Map(txs.map(tx => [tx.hash, authorizationRows(tx, block, log)]))
  const rows = [...rowsByTx.values()].flat()
  const codes = await codesOf(distinctAuthorities(rows), addresses)
  for (const row of rows) row.authorityCode = row.authority ? codes.get(row.authority) : null
  return rowsByTx
}

const distinctAuthorities = rows => [...new Set(rows.map(row => row.authority).filter(Boolean))]

async function codesOf (authorities, addresses) {
  const codeOf = async authority => [authority, (await addresses.add(authority).getCode()) || '0x']
  return new Map(await Promise.all(authorities.map(codeOf)))
}

function authorizationRows ({ hash, transactionIndex, authorizationList = [] }, block, log) {
  checkFitsGasLimit(authorizationList, hash, block, log)
  return authorizationList.map(({ chainId, address, nonce, yParity, r, s }, index) => ({
    transactionHash: hash,
    index,
    blockNumber: block.number,
    transactionIndex,
    chainId,
    delegate: address,
    nonce,
    yParity,
    r,
    s,
    authority: recoverAuthority({ chainId, address, nonce, yParity, r, s }),
    status: null
  }))
}

function checkFitsGasLimit (authorizationList, hash, { number, gasLimit }, log) {
  if (!authorizationList.length || !gasLimit) return
  const allowed = Math.floor(gasLimit / GAS_PER_AUTHORIZATION)
  if (authorizationList.length > allowed) {
    log.warn(`Tx ${hash} has ${authorizationList.length} authorizations, more than the ${allowed} the gas limit of block ${number} allows`)
  }
}
