import { rawTxToEntity, transactionEntityToRaw, rawReceiptToEntity } from '../converters/tx.converters'
import { rawAuthorizationToEntity, authorizationEntityToRaw } from '../converters/authorization.converters'
import { generateFindQuery } from './utils'

export function getTxRepository (prismaClient) {
  return {
    async findOne (query = {}, project = {}) {
      const txToReturn = await prismaClient.transaction.findFirst(generateFindQuery(query, project, {}, project))

      return txToReturn ? transactionEntityToRaw(txToReturn) : null
    },
    async find (query = {}, project = {}, sort = {}, limit = 0, isArray = true) {
      const txs = await prismaClient.transaction.findMany(generateFindQuery(query, project, {}, sort, limit))

      return txs.map(transactionEntityToRaw)
    },
    async countDocuments (query = {}) {
      return prismaClient.transaction.count({where: query})
    },
    async deleteMany (filter) {
      return prismaClient.transaction.deleteMany({where: filter})
    },
    insertOne (tx) {
      const transactionQueries = []

      transactionQueries.push(prismaClient.transaction.create({ data: rawTxToEntity(tx) }))
      transactionQueries.push(prismaClient.receipt.create({ data: rawReceiptToEntity(tx.receipt) }))
      if (tx.authorizations.length) {
        transactionQueries.push(prismaClient.transaction_authorization.createMany({ data: tx.authorizations.map(rawAuthorizationToEntity) }))
      }

      return transactionQueries
    },
    async findAuthorizations (transactionHashes) {
      const rows = await prismaClient.transaction_authorization.findMany({
        where: { transactionHash: { in: transactionHashes } },
        orderBy: [{ transactionIndex: 'asc' }, { index: 'asc' }]
      })

      return rows.map(authorizationEntityToRaw)
    },
    async getTransactionsCount () {
      const aggregationResult = await prismaClient.bo_number_transactions_daily_aggregated.aggregate({
        _sum: { numberOfTransactions: true }
      })

      return aggregationResult._sum.numberOfTransactions || 0
    },
    async getTransactionsCountLast30Days () {
      const thirtyDaysAgo = new Date()
      thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30)
      thirtyDaysAgo.setUTCHours(0, 0, 0, 0)

      const aggregationResult = await prismaClient.bo_number_transactions_daily_aggregated.aggregate({
        _sum: { numberOfTransactions: true },
        where: {
          date1: {
            gte: thirtyDaysAgo
          }
        }
      })

      return aggregationResult._sum.numberOfTransactions || 0
    }
  }
}
