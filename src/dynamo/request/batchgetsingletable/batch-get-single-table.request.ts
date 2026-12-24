/**
 * @module store-requests
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'
import { BatchRetryOptions } from '../../batch-retry-options.model'
import { promiseTap } from '../../../helper/promise-tap.function'
import { createLogger, Logger } from '../../../logger/logger'
import { createToKeyFn, fromDb } from '../../../mapper/mapper'
import { Attributes } from '../../../mapper/type/attribute.type'
import { ModelConstructor } from '../../../model/model-constructor'
import { batchGetItemsFetchAll } from '../../batchget/batch-get-utils'
import { BATCH_GET_MAX_REQUEST_ITEM_COUNT } from '../../batchget/batch-get.const'
import { BaseRequest } from '../base.request'
import { addProjectionExpressionParam } from '../helper/add-projection-expression-param.function'
import { BatchGetSingleTableResponse } from './batch-get-single-table.response'

/**
 * Request class for BatchGetItem operation which supports a single model class only.
 */
export class BatchGetSingleTableRequest<T, T2 extends Partial<T> = T> extends BaseRequest<
  T,
  T2,
  DynamoDB.BatchGetItemInput & { RequestItems: NonNullable<DynamoDB.BatchGetItemInput['RequestItems']> },
  BatchGetSingleTableRequest<T, T2>
> {
  private readonly logger: Logger

  constructor(client: DynamoDB.DynamoDBClient, modelClazz: ModelConstructor<T>, keys: Array<Partial<T>>) {
    super(client, modelClazz)
    this.logger = createLogger('dynamo.request.BatchGetSingleTableRequest', modelClazz)

    if (keys.length > BATCH_GET_MAX_REQUEST_ITEM_COUNT) {
      throw new Error(`you can request at max ${BATCH_GET_MAX_REQUEST_ITEM_COUNT} items per request`)
    }

    this.params.RequestItems = {
      [this.tableName]: {
        Keys: keys.map(createToKeyFn(modelClazz)),
      },
    }
  }

  /**
   * Determines the read consistency model: If set to true, then the operation uses strongly consistent reads; otherwise, the operation uses eventually consistent reads.
   */
  consistentRead(value: boolean = true): this {
    this.params.RequestItems[this.tableName].ConsistentRead = value
    return this
  }

  /**
   * Specifies the list of model attributes to be returned from the table instead of returning the entire document
   * @param attributesToGet List of model attributes to be returned
   */
  projectionExpression(...attributesToGet: Array<keyof T | string>): BatchGetSingleTableRequest<T, Partial<T>> {
    addProjectionExpressionParam(attributesToGet, this.params.RequestItems[this.tableName], this.metadata)
    return this
  }

  /**
   * fetch all entries and return the raw response (without parsing the attributes to js objects)
   * @param options options for the follow-up requests in case of unprocessed keys
   */
  execNoMap(options?: BatchRetryOptions): Promise<DynamoDB.BatchGetItemOutput> {
    return this.fetch(options)
  }

  /**
   * fetch all entries and return an object containing the mapped items and the other response data
   * @param options options for the follow-up requests in case of unprocessed keys
   */
  execFullResponse(options?: BatchRetryOptions): Promise<BatchGetSingleTableResponse<T2>> {
    return this.fetch(options)
      .then(this.mapResponse)
      .then(
        promiseTap((response) => {
          this.logger.debug('mapped items', response.Items)
        }),
      )
  }

  /**
   * fetch all entries and return the parsed items
   * @param options options for the follow-up requests in case of unprocessed keys
   */
  exec(options?: BatchRetryOptions): Promise<T2[]> {
    return this.fetch(options)
      .then(this.mapResponse)
      .then((r) => r.Items)
      .then(
        promiseTap((items) => {
          this.logger.debug('mapped items', items)
        }),
      )
  }

  private mapResponse = (response: DynamoDB.BatchGetItemOutput) => {
    let items: T2[] = []
    if (response.Responses && Object.keys(response.Responses).length && response.Responses[this.tableName]) {
      const mapped: T2[] = response.Responses[this.tableName].map((attributeMap) =>
        fromDb(<Attributes<T2>>attributeMap, <any>this.modelClazz),
      )
      items = mapped
    }
    return {
      Items: items,
      UnprocessedKeys: response.UnprocessedKeys,
      ConsumedCapacity: response.ConsumedCapacity,
    }
  }

  private fetch(options?: BatchRetryOptions) {
    this.logger.debug('request', this.params)
    return batchGetItemsFetchAll(this.client, { ...this.params }, options).then(
      promiseTap((response) => {
        this.logger.debug('response', response)
      }),
    )
  }
}
