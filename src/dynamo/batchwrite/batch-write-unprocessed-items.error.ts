/**
 * @module multi-model-requests/batch-write
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'

/**
 * Thrown by batch write requests when there are still unprocessed items after the max number of follow-up requests.
 * All other items of the request were written.
 */
export class BatchWriteUnprocessedItemsError extends Error {
  readonly name = 'BatchWriteUnprocessedItemsError'

  /**
   * @param unprocessedItems the put / delete requests per table which were not processed (raw attributes).
   * Can be used as `RequestItems` of a `BatchWriteItemCommand`.
   */
  constructor(readonly unprocessedItems: Record<string, DynamoDB.WriteRequest[]>) {
    const count = Object.values(unprocessedItems).reduce((sum, requests) => sum + requests.length, 0)
    super(`batch write: ${count.toString()} unprocessed item(s) left after max retries`)
  }
}
