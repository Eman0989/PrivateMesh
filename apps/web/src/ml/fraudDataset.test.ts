import {
  describe,
  expect,
  it,
} from 'vitest'

import { generateFraudDataset } from './fraudDataset'
import { FRAUD_FEATURE_COUNT } from './types'

describe('generateFraudDataset', () => {
  it('creates the requested number of transactions', () => {
    const dataset = generateFraudDataset({
      institution: 'northstar',
      size: 250,
      seed: 42,
    })

    expect(dataset.transactions).toHaveLength(250)
    expect(dataset.featureCount).toBe(FRAUD_FEATURE_COUNT)
  })

  it('produces exactly twelve normalized features', () => {
    const dataset = generateFraudDataset({
      institution: 'atlas',
      size: 100,
      seed: 11,
    })

    for (const transaction of dataset.transactions) {
      expect(transaction.features).toHaveLength(
        FRAUD_FEATURE_COUNT,
      )

      for (const feature of transaction.features) {
        expect(feature).toBeGreaterThanOrEqual(0)
        expect(feature).toBeLessThanOrEqual(1)
      }
    }
  })

  it('creates binary fraud labels', () => {
    const dataset = generateFraudDataset({
      institution: 'meridian',
      size: 500,
      seed: 99,
    })

    for (const transaction of dataset.transactions) {
      expect([0, 1]).toContain(transaction.label)
    }
  })

  it('is deterministic for the same seed', () => {
    const first = generateFraudDataset({
      institution: 'nova',
      size: 50,
      seed: 12345,
    })

    const second = generateFraudDataset({
      institution: 'nova',
      size: 50,
      seed: 12345,
    })

    expect(first).toEqual(second)
  })

  it('changes when the seed changes', () => {
    const first = generateFraudDataset({
      institution: 'northstar',
      size: 50,
      seed: 10,
    })

    const second = generateFraudDataset({
      institution: 'northstar',
      size: 50,
      seed: 20,
    })

    expect(first.transactions).not.toEqual(
      second.transactions,
    )
  })

  it('tracks fraud statistics consistently', () => {
    const dataset = generateFraudDataset({
      institution: 'atlas',
      size: 2000,
      seed: 2026,
    })

    expect(
      dataset.fraudCount + dataset.legitimateCount,
    ).toBe(dataset.transactions.length)

    expect(dataset.fraudRate).toBeCloseTo(
      dataset.fraudCount /
        dataset.transactions.length,
    )

    expect(dataset.fraudCount).toBeGreaterThan(0)
    expect(dataset.legitimateCount).toBeGreaterThan(0)
  })

  it('creates non-identical institution distributions', () => {
    const northstar = generateFraudDataset({
      institution: 'northstar',
      size: 5000,
      seed: 88,
    })

    const nova = generateFraudDataset({
      institution: 'nova',
      size: 5000,
      seed: 88,
    })

    expect(northstar.fraudRate).not.toBe(
      nova.fraudRate,
    )
  })

  it('rejects invalid dataset sizes', () => {
    expect(() =>
      generateFraudDataset({
        institution: 'northstar',
        size: 0,
        seed: 42,
      }),
    ).toThrow('positive integer')
  })
})
