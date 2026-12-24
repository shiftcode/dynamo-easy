/**
 * @module multi-model-requests/batch-write
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'
import { BatchRetryOptions } from '../batch-retry-options.model'
import { createToKeyFn, toDb } from '../../mapper/mapper'
import { ModelConstructor } from '../../model/model-constructor'
import { getTableName } from '../get-table-name.function'
import { batchWriteItemsWriteAll } from './batch-write-utils'
import { BATCH_WRITE_MAX_REQUEST_ITEM_COUNT } from './batch-write.const'

/**
 * Request class for the BatchWriteItem operation. Put or delete multiple items in one or more table.
 */
export class BatchWriteRequest {
  readonly params: DynamoDB.BatchWriteItemInput & { RequestItems: Record<string, DynamoDB.WriteRequest[]> }
  private itemCount = 0

  constructor(readonly client: DynamoDB.DynamoDBClient) {
    this.params = {
      RequestItems: {},
    }
  }

  /**
   * return ConsumedCapacity of the corresponding tables in the response
   */
  returnConsumedCapacity(value: DynamoDB.ReturnConsumedCapacity): this {
    this.params.ReturnConsumedCapacity = value
    return this
  }

  /**
   * return item collection metrics.
   */
  returnItemCollectionMetrics(value: DynamoDB.ReturnItemCollectionMetrics): this {
    this.params.ReturnItemCollectionMetrics = value
    return this
  }

  /**
   * add keys for deletion
   * @param modelClazz the corresponding ModelConstructor
   * @param keys an array of partials of T that contains PartitionKey and SortKey (if necessary). Throws if missing.
   */
  delete<T>(modelClazz: ModelConstructor<T>, keys: Array<Partial<T>>): this {
    this.requestItems(modelClazz, keys.map(this.createDeleteRequest(modelClazz)))
    return this
  }

  /**
   * add items to put
   * @param modelClazz the corresponding ModelConstructor
   * @param items the items to put
   */
  put<T>(modelClazz: ModelConstructor<T>, items: T[]): this {
    this.requestItems(modelClazz, items.map(this.createPutRequest(modelClazz)))
    return this
  }

  /**
   * execute request
   * @param options options for the follow-up requests in case of unprocessed items
   */
  exec(options?: BatchRetryOptions): Promise<void> {
    return this.write(options).then(() => {
      return
    })
  }

  /**
   * execute request and return (last) response
   * @param options options for the follow-up requests in case of unprocessed items
   */
  execFullResponse(options?: BatchRetryOptions): Promise<DynamoDB.BatchWriteItemCommandOutput> {
    return this.write(options)
  }

  private requestItems(modelClazz: ModelConstructor<any>, items: DynamoDB.WriteRequest[]) {
    if (this.itemCount + items.length > BATCH_WRITE_MAX_REQUEST_ITEM_COUNT) {
      throw new Error(`batch write takes at max ${BATCH_WRITE_MAX_REQUEST_ITEM_COUNT} items`)
    }
    const tableName = getTableName(modelClazz)
    this.params.RequestItems[tableName] = this.params.RequestItems[tableName] || []
    this.params.RequestItems[tableName].push(...items)
    this.itemCount += items.length
  }

  private write(options?: BatchRetryOptions) {
    return batchWriteItemsWriteAll(this.client, { ...this.params }, options)
  }

  private createDeleteRequest = <T>(modelClazz: ModelConstructor<T>) => {
    const toKey = createToKeyFn(modelClazz)
    return (item: Partial<T>): DynamoDB.WriteRequest => ({ DeleteRequest: { Key: toKey(item) } })
  }

  private createPutRequest = <T>(modelClazz: ModelConstructor<T>) => {
    return (item: T): DynamoDB.WriteRequest => ({ PutRequest: { Item: toDb(item, modelClazz) } })
  }
}
