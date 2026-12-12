import { FastifyWithZod, makeFastify } from '@rosen-bridge/fastify-enhanced';
import { HealthStatusLevel } from '@rosen-bridge/health-check';

import { healthRoutes } from '../../src/api/healthCheck';

const {
  mockGetHealthCheck,
  mockUpdateParam,
  mockGetHealthStatusWithParamId,
  mockGetHealthStatus,
} = vi.hoisted(() => ({
  mockGetHealthCheck: vi.fn(),
  mockUpdateParam: vi.fn(),
  mockGetHealthStatusWithParamId: vi.fn(),
  mockGetHealthStatus: vi.fn(),
}));

vi.mock('../../src/guard/healthCheck', () => ({
  getHealthCheck: mockGetHealthCheck,
}));

describe('healthCheck', () => {
  let mockedServer: FastifyWithZod;

  const sampleParamStatus = {
    id: 'test-param',
    title: 'Test Health Parameter',
    description: 'Sample parameter for unit testing',
    status: HealthStatusLevel.HEALTHY,
    lastCheck: new Date('2026-12-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockUpdateParam.mockResolvedValue(undefined);
    mockGetHealthStatusWithParamId.mockResolvedValue(sampleParamStatus);
    mockGetHealthStatus.mockResolvedValue([sampleParamStatus]);
    mockGetHealthCheck.mockResolvedValue({
      updateParam: mockUpdateParam,
      getHealthStatusWithParamId: mockGetHealthStatusWithParamId,
      getHealthStatus: mockGetHealthStatus,
    });

    mockedServer = await makeFastify();
    await mockedServer.register(healthRoutes);
  });

  afterEach(async () => {
    await mockedServer.close();
  });

  describe('PUT /health/parameter/:paramId', () => {
    /**
     * @target fastifyServer[PUT /health/parameter/:paramId] should reject unauthenticated requests
     * with 403 without invoking updateParam
     * @dependencies
     * - getHealthCheck
     * - mockedServer (Fastify with healthRoutes)
     * - Configs
     * @scenario
     * - send PUT /health/parameter/test-param without an Api-Key header
     * @expected
     * - it should return status code 403
     * - it should not invoke getHealthCheck or updateParam
     */
    it('should reject unauthenticated requests with 403 without invoking updateParam', async () => {
      const result = await mockedServer.inject({
        method: 'PUT',
        url: '/health/parameter/test-param',
      });

      expect(result.statusCode).toEqual(403);
      expect(result.json().message).toEqual(
        "Api-Key doesn't exist or it's wrong",
      );
      expect(mockGetHealthCheck).not.toHaveBeenCalled();
      expect(mockUpdateParam).not.toHaveBeenCalled();
    });

    /**
     * @target fastifyServer[PUT /health/parameter/:paramId] should reject requests with an invalid api key
     * @dependencies
     * - getHealthCheck
     * - mockedServer (Fastify with healthRoutes)
     * - Configs
     * @scenario
     * - send PUT /health/parameter/test-param with an incorrect Api-Key header
     * @expected
     * - it should return status code 403
     * - it should not invoke getHealthCheck or updateParam
     */
    it('should reject requests with an invalid api key', async () => {
      const result = await mockedServer.inject({
        method: 'PUT',
        url: '/health/parameter/test-param',
        headers: {
          'Api-Key': 'wrong-api-key',
        },
      });

      expect(result.statusCode).toEqual(403);
      expect(result.json().message).toEqual(
        "Api-Key doesn't exist or it's wrong",
      );
      expect(mockGetHealthCheck).not.toHaveBeenCalled();
      expect(mockUpdateParam).not.toHaveBeenCalled();
    });

    /**
     * @target fastifyServer[PUT /health/parameter/:paramId] should allow valid api key and invoke updateParam
     * @dependencies
     * - getHealthCheck
     * - mockedServer (Fastify with healthRoutes)
     * - Configs
     * @scenario
     * - send PUT /health/parameter/test-param with the valid Api-Key header
     * @expected
     * - it should return status code 200 with the updated parameter status
     * - it should invoke updateParam and getHealthStatusWithParamId with the paramId
     */
    it('should allow valid api key and invoke updateParam', async () => {
      const result = await mockedServer.inject({
        method: 'PUT',
        url: '/health/parameter/test-param',
        headers: {
          'Api-Key': 'hello',
        },
      });

      expect(result.statusCode).toEqual(200);
      expect(mockUpdateParam).toHaveBeenCalledTimes(1);
      expect(mockUpdateParam).toHaveBeenCalledWith('test-param');
      expect(mockGetHealthStatusWithParamId).toHaveBeenCalledWith('test-param');
      expect(result.json()).toEqual({
        id: sampleParamStatus.id,
        title: sampleParamStatus.title,
        description: sampleParamStatus.description,
        status: sampleParamStatus.status,
        lastCheck: sampleParamStatus.lastCheck.toISOString(),
      });
    });
  });

  describe('GET /health/status', () => {
    /**
     * @target fastifyServer[GET /health/status] should remain accessible without an api key
     * @dependencies
     * - getHealthCheck
     * - mockedServer (Fastify with healthRoutes)
     * @scenario
     * - send GET /health/status without an Api-Key header
     * @expected
     * - it should return status code 200 with health status list
     */
    it('should remain accessible without an api key', async () => {
      const result = await mockedServer.inject({
        method: 'GET',
        url: '/health/status',
      });

      expect(result.statusCode).toEqual(200);
      expect(mockGetHealthStatus).toHaveBeenCalledTimes(1);
      expect(result.json()).toHaveLength(1);
    });
  });
});
