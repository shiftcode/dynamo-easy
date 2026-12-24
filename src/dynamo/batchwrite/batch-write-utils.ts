/**
 * @module multi-model-requests/batch-write
 */
import * as DynamoDB from '@aws-sdk/client-dynamodb'
import { promiseDelay } from '../../helper/promise-delay.function'
import { randomExponentialBackoffTimer } from '../../helper/random-exponential-backoff-timer.generator'
import { BatchRetryOptions } from '../batch-retry-options.model'
import { BatchWriteUnprocessedItemsError } from './batch-write-unprocessed-items.error'
import {
  BATCH_WRITE_DEFAULT_MAX_DELAY,
  BATCH_WRITE_DEFAULT_MAX_RETRIES,
  BATCH_WRITE_DEFAULT_TIME_SLOT,
} from './batch-write.const'

/**
 * Function which executes batchWriteItem operations until all given items (as params) are processed (written).
 * Between each follow-up request (in case of unprocessed items) a delay is interposed calculated by the given backoffTime and throttleTimeSlot.
 * Own backoff crucial: partially throttled batches succeed with `UnprocessedItems` instead of throwing,
 * Resending instantly would likely hit the same throttled partitions again (hot loop of partial successes, adding load).
 * AWS recommends exponential backoff. @see https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_BatchWriteItem.html
 * @param client
 * @param params containing the items per table to create the batchWrite operation
 * @param options see {@link BatchRetryOptions}. rejects with a {@link BatchWriteUnprocessedItemsError} if there are still unprocessed items after `maxRetries` follow-up requests
 * @hidden
 */
export function batchWriteItemsWriteAll(
  client: DynamoDB.DynamoDBClient,
  params: DynamoDB.BatchWriteItemInput,
  options: BatchRetryOptions = {},
): Promise<DynamoDB.BatchWriteItemCommandOutput> {
  const {
    backoffTimer = randomExponentialBackoffTimer,
    throttleTimeSlot = BATCH_WRITE_DEFAULT_TIME_SLOT,
    maxDelay = BATCH_WRITE_DEFAULT_MAX_DELAY,
    maxRetries = BATCH_WRITE_DEFAULT_MAX_RETRIES,
  } = options
  return writeAll(client, params, backoffTimer(), throttleTimeSlot, maxDelay, maxRetries)
}

function writeAll(
  client: DynamoDB.DynamoDBClient,
  params: DynamoDB.BatchWriteItemInput,
  backoffTimer: IterableIterator<number>,
  throttleTimeSlot: number,
  maxDelay: number,
  maxRetries: number,
): Promise<DynamoDB.BatchWriteItemCommandOutput> {
  return client.send(new DynamoDB.BatchWriteItemCommand(params)).then((response) => {
    if (hasUnprocessedItems(response)) {
      if (maxRetries <= 0) {
        throw new BatchWriteUnprocessedItemsError(response.UnprocessedItems)
      }
      // in case of unprocessedItems do a follow-up requests
      return (
        Promise.resolve(response.UnprocessedItems)
          // delay before doing the follow-up request
          .then(promiseDelay(Math.min(backoffTimer.next().value * throttleTimeSlot, maxDelay)))
          .then((unprocessedKeys) => {
            const nextParams: DynamoDB.BatchWriteItemInput = { ...params, RequestItems: unprocessedKeys }
            // call recursively with the returned UnprocessedItems params
            return writeAll(client, nextParams, backoffTimer, throttleTimeSlot, maxDelay, maxRetries - 1)
          })
      )
      // no combining of responses necessary, only the last response is returned
    }
    // no follow-up request necessary, return result
    return response
  })
}

/**
 * @hidden
 */
export type BatchWriteItemOutputWithUnprocessedItems = DynamoDB.BatchWriteItemOutput & {
  UnprocessedItems: Record<string, DynamoDB.WriteRequest[]>
}

/**
 * @hidden
 */
export function hasUnprocessedItems(
  response: DynamoDB.BatchWriteItemOutput,
): response is BatchWriteItemOutputWithUnprocessedItems {
  if (!response.UnprocessedItems) {
    return false
  }
  return Object.values(response.UnprocessedItems).some((t) => !!t && t.length > 0)
}
