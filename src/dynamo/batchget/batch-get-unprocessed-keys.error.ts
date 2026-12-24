/**
 * @module multi-model-requests/batch-get
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'

/**
 * Thrown by batch get requests when there are still unprocessed keys after the max number of follow-up requests.
 */
export class BatchGetUnprocessedKeysError extends Error {
  readonly name = 'BatchGetUnprocessedKeysError'

  /**
   * @param unprocessedKeys the keys per table which were not processed (raw attributes).
   * Can be used as `RequestItems` of a `BatchGetItemCommand`.
   * @param responses the items per table which were fetched until the request gave up (raw attributes, use `fromDb` to map them)
   */
  constructor(
    readonly unprocessedKeys: Record<string, DynamoDB.KeysAndAttributes>,
    readonly responses: Record<string, Array<Record<string, DynamoDB.AttributeValue>>>,
  ) {
    const count = Object.values(unprocessedKeys).reduce((sum, table) => sum + (table.Keys?.length ?? 0), 0)
    super(`batch get: ${count.toString()} unprocessed key(s) left after max retries`)
  }
}
