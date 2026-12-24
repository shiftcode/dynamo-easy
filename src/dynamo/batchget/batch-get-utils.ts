/**
 * @module multi-model-requests/batch-get
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'
import { promiseDelay } from '../../helper/promise-delay.function'
import { randomExponentialBackoffTimer } from '../../helper/random-exponential-backoff-timer.generator'
import { BatchRetryOptions } from '../batch-retry-options.model'
import { BatchGetUnprocessedKeysError } from './batch-get-unprocessed-keys.error'
import {
  BATCH_GET_DEFAULT_MAX_DELAY,
  BATCH_GET_DEFAULT_MAX_RETRIES,
  BATCH_GET_DEFAULT_TIME_SLOT,
} from './batch-get.const'

/**
 * Function which executes batchGetItem operations until all given items (as params) are processed (fetched).
 * Between each follow-up request (in case of unprocessed items) a delay is interposed calculated by the given backoffTime and throttleTimeSlot.
 * Own backoff crucial: partially throttled batches succeed with `UnprocessedKeys` instead of throwing,
 * Resending instantly would likely hit the same throttled partitions again (hot loop of partial successes, adding load).
 * AWS recommends exponential backoff. @see https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_BatchGetItem.html
 * @param client
 * @param params containing the keys per table to create the batchGet operation
 * @param options see {@link BatchRetryOptions}. rejects with a {@link BatchGetUnprocessedKeysError} if there are still unprocessed keys after `maxRetries` follow-up requests
 * @hidden
 */
export function batchGetItemsFetchAll(
  client: DynamoDB.DynamoDBClient,
  params: DynamoDB.BatchGetItemInput,
  options: BatchRetryOptions = {},
): Promise<DynamoDB.BatchGetItemOutput> {
  const {
    backoffTimer = randomExponentialBackoffTimer,
    throttleTimeSlot = BATCH_GET_DEFAULT_TIME_SLOT,
    maxDelay = BATCH_GET_DEFAULT_MAX_DELAY,
    maxRetries = BATCH_GET_DEFAULT_MAX_RETRIES,
  } = options
  return fetchAll(client, params, backoffTimer(), throttleTimeSlot, maxDelay, maxRetries)
}

function fetchAll(
  client: DynamoDB.DynamoDBClient,
  params: DynamoDB.BatchGetItemInput,
  backoffTimer: IterableIterator<number>,
  throttleTimeSlot: number,
  maxDelay: number,
  maxRetries: number,
): Promise<DynamoDB.BatchGetItemOutput> {
  return client.send(new DynamoDB.BatchGetItemCommand(params)).then((response) => {
    if (hasUnprocessedKeys(response)) {
      if (maxRetries <= 0) {
        throw new BatchGetUnprocessedKeysError(response.UnprocessedKeys, response.Responses ?? {})
      }
      // in case of unprocessedKeys do a follow-up requests
      return (
        Promise.resolve(response.UnprocessedKeys)
          // delay before doing the follow-up request
          .then(promiseDelay(Math.min(backoffTimer.next().value * throttleTimeSlot, maxDelay)))
          .then((UnprocessedKeys) => {
            const nextParams = { ...params, RequestItems: UnprocessedKeys }
            // call recursively with the returned UnprocessedItems params
            return fetchAll(client, nextParams, backoffTimer, throttleTimeSlot, maxDelay, maxRetries - 1)
          })
          .then(combineBatchGetResponses(response), (err: unknown) => {
            if (err instanceof BatchGetUnprocessedKeysError) {
              // keep the items fetched by this request, the error only contains the ones of the follow-up requests
              const combined = combineBatchGetResponses(response)({ Responses: err.responses })
              throw new BatchGetUnprocessedKeysError(err.unprocessedKeys, combined.Responses ?? {})
            }
            throw err
          })
      )
    }
    // no follow-up request necessary, return result
    return response
  })
}

/**
 * @hidden
 */
export type BatchGetItemOutputWithUnprocessedKeys = DynamoDB.BatchGetItemOutput & {
  UnprocessedKeys: Record<string, DynamoDB.KeysAndAttributes>
}

/**
 * @hidden
 */
export function hasUnprocessedKeys(
  response: DynamoDB.BatchGetItemOutput,
): response is BatchGetItemOutputWithUnprocessedKeys {
  if (!response.UnprocessedKeys) {
    return false
  }
  return Object.values(response.UnprocessedKeys).some((t) => !!t && t.Keys && t.Keys.length > 0)
}

/**
 * combines a first with a second response. ConsumedCapacity is always from the latter.
 * @hidden
 */
export function combineBatchGetResponses(response1: DynamoDB.BatchGetItemOutput) {
  return (response2: DynamoDB.BatchGetItemOutput): DynamoDB.BatchGetItemOutput => {
    const tableNames: string[] = Object.keys(response1.Responses || {})

    Object.keys(response2.Responses || {})
      .filter((tn) => !tableNames.includes(tn))
      .forEach((tn) => tableNames.push(tn))

    const Responses = tableNames.reduce(
      (u, tableName) => ({
        ...u,
        [tableName]: [
          ...((response1.Responses && response1.Responses[tableName]) || []),
          ...((response2.Responses && response2.Responses[tableName]) || []),
        ],
      }),
      {},
    )
    return {
      ...response2,
      Responses,
    }
  }
}
