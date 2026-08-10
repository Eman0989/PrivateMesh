/// <reference types="node" />

import {
  describe,
  expect,
  it,
  vi,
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
      'runs real secure FedAvg with redacted individual update responses',
      async () => {
        const api =
          new PrivateMeshClient(
            'http://127.0.0.1:8000',
          )

        const realSubmitUpdate =
          api.submitUpdate.bind(api)

        const submissionResponses:
          Awaited<
            ReturnType<
              PrivateMeshClient['submitUpdate']
            >
          >[] = []

        vi.spyOn(
          api,
          'submitUpdate',
        ).mockImplementation(
          async (
            experimentId,
            roundId,
            clientId,
            payload,
          ) => {
            const response =
              await realSubmitUpdate(
                experimentId,
                roundId,
                clientId,
                payload,
              )

            submissionResponses.push(
              response,
            )

            return response
          },
        )

        const result =
          await runMultiClientSimulation(
            api,
            {
              rounds: 1,
              datasetSize: 32,
              localEpochs: 1,
              learningRate: 0.01,
              institutions: [
                'northstar',
                'atlas',
              ],
              aggregationStrategy:
                'fedavg',
              experimentName:
                'Live secure aggregation proof',
              secureAggregation: {
                enabled: true,
                maskScale: 3,
              },
            },
          )

        expect(
          result.experiment
            .secure_aggregation_enabled,
        ).toBe(true)

        expect(
          result.experiment
            .secure_aggregation_mask_scale,
        ).toBe(3)

        expect(
          result.experiment.status,
        ).toBe('completed')

        expect(
          result.rounds,
        ).toHaveLength(1)

        expect(
          submissionResponses,
        ).toHaveLength(2)

        for (
          const submission
          of submissionResponses
        ) {
          expect(
            submission.update,
          ).not.toHaveProperty(
            'weights',
          )

          expect(
            submission.update,
          ).not.toHaveProperty(
            'bias',
          )

          expect(
            submission.update,
          ).toHaveProperty(
            'sample_count',
          )
        }

        const round =
          result.rounds[0]

        expect(
          round.aggregationStrategy,
        ).toBe('fedavg')

        expect(
          round.contributorCount,
        ).toBe(2)

        expect(
          round.totalSampleCount,
        ).toBe(64)

        const publicUpdates =
          await api.listUpdates(
            result.experiment.id,
            round.roundId,
          )

        expect(
          publicUpdates,
        ).toHaveLength(2)

        for (
          const update
          of publicUpdates
        ) {
          expect(
            update,
          ).not.toHaveProperty(
            'weights',
          )

          expect(
            update,
          ).not.toHaveProperty(
            'bias',
          )

          expect(
            update,
          ).toHaveProperty(
            'sample_count',
          )
        }

        const aggregate =
          await api.getAggregate(
            result.experiment.id,
            round.roundId,
          )

        expect(
          aggregate.strategy,
        ).toBe('fedavg')

        expect(
          aggregate.contributor_count,
        ).toBe(2)

        expect(
          aggregate.total_sample_count,
        ).toBe(64)

        expect(
          aggregate.weights,
        ).toHaveLength(12)

        expect(
          aggregate.weights.every(
            Number.isFinite,
          ),
        ).toBe(true)

        expect(
          Number.isFinite(
            aggregate.bias,
          ),
        ).toBe(true)
      },
      30_000,
    )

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
