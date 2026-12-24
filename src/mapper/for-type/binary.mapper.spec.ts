import { BinaryMapper } from './binary.mapper'

describe('binary mapper', () => {
  describe('to db', () => {
    it('should work', () => {
      const value = new Uint8Array([1, 2])
      expect(BinaryMapper.toDb(value)).toStrictEqual({ B: value })
    })

    it('should work (empty)', () => {
      expect(BinaryMapper.toDb(new Uint8Array(0))).toStrictEqual({ B: new Uint8Array(0) })
    })

    it('should throw for non binary values', () => {
      expect(() => BinaryMapper.toDb(<any>'AQI=')).toThrow()
      expect(() => BinaryMapper.toDb(<any>[1, 2])).toThrow()
      expect(() => BinaryMapper.toDb(<any>undefined)).toThrow()
    })
  })

  describe('from db', () => {
    it('should return the Uint8Array as it is', () => {
      const value = new Uint8Array([1, 2])
      expect(BinaryMapper.fromDb({ B: value })).toBe(value)
    })

    it('should work (empty)', () => {
      expect(BinaryMapper.fromDb({ B: new Uint8Array(0) })).toEqual(new Uint8Array(0))
    })

    it('should throw if not a binary attribute', () => {
      expect(() => BinaryMapper.fromDb(<any>{ S: 'AQI=' })).toThrow()
    })
  })
})
