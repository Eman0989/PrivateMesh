/// <reference types="node" />

import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  PrivateMeshClient,
} from '../api/privateMeshClient'

import {
  runMultiClientSimulation,
} from './multiClientSimulation'

const runIntegration =
  process.env.PRIVATEMESH_INTEGRATION === '1'
    ? describe
    : describe.skip

runIntegration(
  'multi-client simulation integration',
  () => {
    it(
      'runs four real clients through two FastAPI FedAvg rounds',
      async () => {
        const api =
          new PrivateMeshClient(
            'http://127.0.0.1:8000',
          )

        const result =
          await runMultiClientSimulation(
            api,
            {
              rounds: 2,
              datasetSize: 64,
              localEpochs: 1,
              learningRate: 0.01,
              experimentName:
                'Live four-bank federation',
            },
          )

        expect(
          result.clients,
        ).toHaveLength(4)

        expect(
          result.clients.map(
            ({ institution }) =>
              institution,
          ),
        ).toEqual([
          'northstar',
          'atlas',
          'meridian',
          'nova',
        ])

        expect(
          result.rounds,
        ).toHaveLength(2)

        for (
          const round
          of result.rounds
        ) {
          expect(
            round.participantCount,
          ).toBe(4)

          expect(
            round.contributorCount,
          ).toBe(4)

          expect(
            round.totalSampleCount,
          ).toBe(256)

          expect(
            round.weightedTrainingLoss,
          ).not.toBeNull()

          expect(
            round.weightedTrainingAccuracy,
          ).not.toBeNull()
        }

        expect(
          result.rounds.map(
            ({ roundNumber }) =>
              roundNumber,
          ),
        ).toEqual([1, 2])

        expect(
          result.experiment.status,
        ).toBe('completed')

        console.log(
          JSON.stringify(
            {
              experiment:
                result.experiment.id,
              status:
                result.experiment.status,
              clients:
                result.clients.map(
                  (client) => ({
                    institution:
                      client.institution,
                    samples:
                      client.datasetSize,
                    fraudRate:
                      client.fraudRate,
                  }),
                ),
              rounds:
                result.rounds,
            },
            null,
            2,
          ),
        )
      },
      30_000,
    )
  },
)
