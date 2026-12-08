import { recoverAuthority } from '@rsksmart/rsk-contract-parser'

// RSKIP-545 PER_EMPTY_ACCOUNT_COST: the gas every tuple is charged up front
const GAS_PER_AUTHORIZATION = 25000

/**
 * The RSKIP-545 authorization tuples of a block's transactions, as transaction_authorization rows.
 * @param {Object[]} txs The block's transactions as the node returns them
 * @param {Object} block The block, with its number and gas limit
 * @param {BlockAddresses} addresses The block's addresses: each recovered authority joins them, and its code at the block is read through them once
 * @returns {Promise<Map<string, Object[]>>} Each tx hash to its rows
 */
export async function fetchAuthorizations (txs, block, addresses) {
  const rowsByTx = new Map(txs.map(tx => [tx.hash, authorizationRows(tx, block)]))
  for (const row of [...rowsByTx.values()].flat()) {
    // The address cache holds an empty or all-zero code as null; the row stores it as 0x
    row.authorityCode = row.authority ? (await addresses.add(row.authority).getCode()) || '0x' : null
  }
  return rowsByTx
}

function authorizationRows ({ hash, transactionIndex, authorizationList = [] }, block) {
  checkFitsGasLimit(authorizationList, hash, block)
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
    authority: recoverAuthority({ chainId, address, nonce, yParity, r, s })
  }))
}

function checkFitsGasLimit (authorizationList, hash, { number, gasLimit }) {
  if (!authorizationList.length) return
  if (!gasLimit) throw new Error(`Block ${number} has no gas limit: ${gasLimit}`)
  const allowed = Math.floor(gasLimit / GAS_PER_AUTHORIZATION)
  if (authorizationList.length > allowed) {
    throw new Error(`Tx ${hash} has ${authorizationList.length} authorizations, more than the ${allowed} the gas limit of block ${number} allows`)
  }
}
