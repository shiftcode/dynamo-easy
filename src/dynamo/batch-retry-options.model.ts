/**
 * @module multi-model-requests
 */

/**
 * Options for the follow-up requests of batch get / batch write requests.
 * DynamoDB returns the keys / items it could not process (e.g. when throttled), they are requested again after a delay
 * of `backoffTimer value * throttleTimeSlot` ms (at most `maxDelay`), up to `maxRetries` times.
 */
export interface BatchRetryOptions {
  /**
   * creates the generator which returns the number of time slots to wait before the next follow-up request.
   * default: exponential backoff with full jitter
   */
  backoffTimer?: () => IterableIterator<number>

  /**
   * duration of a time slot in ms. default: 1000
   */
  throttleTimeSlot?: number

  /**
   * upper bound in ms for a single delay. default: 20000
   */
  maxDelay?: number

  /**
   * max number of follow-up requests, the request rejects if there are still unprocessed keys / items afterwards.
   * Use `Infinity` to repeat until everything is processed. default: 10
   */
  maxRetries?: number
}
