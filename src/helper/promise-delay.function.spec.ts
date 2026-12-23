import { promiseDelay } from './promise-delay.function'

describe('PromiseDelay', () => {
  const myVal = { myVal: true }
  const delay = 300

  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('should delay a promise value', async () => {
    const resolved = jest.fn()
    const promise = promiseDelay<typeof myVal>(delay)(myVal).then(resolved)

    jest.advanceTimersByTime(delay - 1)
    await Promise.resolve()
    expect(resolved).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    await promise
    expect(resolved).toHaveBeenCalledWith(myVal)
  })
})
