import fastifyCors, { FastifyCorsOptions } from '@fastify/cors';

import { FastifyRequest } from '@rosen-bridge/fastify-enhanced';

import Configs from '../../src/configs/configs';
import { initApiServer } from '../../src/jobs/apiServer';

const { mockRegister, mockGet, mockListen } = vi.hoisted(() => ({
  mockRegister: vi.fn().mockResolvedValue(undefined),
  mockGet: vi.fn(),
  mockListen: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@rosen-bridge/fastify-enhanced', async () => {
  const actual = await vi.importActual<
    typeof import('@rosen-bridge/fastify-enhanced')
  >('@rosen-bridge/fastify-enhanced');
  return {
    ...actual,
    makeFastify: vi.fn().mockResolvedValue({
      register: mockRegister,
      get: mockGet,
      listen: mockListen,
    }),
  };
});

type CorsDelegator = (
  req: FastifyRequest,
  callback: (error: Error | null, corsOptions?: FastifyCorsOptions) => void,
) => void;

describe('apiServer', () => {
  describe('CORS origin delegator', () => {
    const originalAllowedOrigins = [...Configs.apiAllowedOrigins];

    const getCorsDelegator = async (
      allowedOrigins: string[],
    ): Promise<CorsDelegator> => {
      Configs.apiAllowedOrigins = allowedOrigins;
      await initApiServer();
      const corsCall = mockRegister.mock.calls.find(
        ([plugin]) => plugin === fastifyCors,
      );
      expect(corsCall).toBeDefined();
      const delegatorFactory = corsCall![1] as () => CorsDelegator;
      return delegatorFactory();
    };

    beforeEach(() => {
      mockRegister.mockClear();
      mockGet.mockClear();
      mockListen.mockClear();
    });

    afterEach(() => {
      Configs.apiAllowedOrigins = [...originalAllowedOrigins];
    });

    /**
     * @target initApiServer CORS delegator should allow an exact configured origin
     * and invoke callback strictly once
     * @dependencies
     * - @rosen-bridge/fastify-enhanced (makeFastify)
     * - Configs
     * @scenario
     * - configure apiAllowedOrigins with an exact allowed origin
     * - initialize apiServer and capture the fastifyCors delegator
     * - invoke delegator with the exact allowed origin header
     * @expected
     * - callback should be invoked strictly once with (null, { origin: true })
     */
    it('should allow an exact configured origin and invoke callback strictly once', async () => {
      const delegator = await getCorsDelegator(['https://allowed.example.com']);
      const callback = vi.fn();

      delegator(
        {
          headers: { origin: 'https://allowed.example.com' },
        } as unknown as FastifyRequest,
        callback,
      );

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(null, { origin: true });
    });

    /**
     * @target initApiServer CORS delegator should reject a substring-spoofed origin
     * @dependencies
     * - @rosen-bridge/fastify-enhanced (makeFastify)
     * - Configs
     * @scenario
     * - configure apiAllowedOrigins with https://allowed.example.com
     * - invoke delegator with https://allowed.example.com.attacker.test
     * @expected
     * - callback should be invoked strictly once with (null, { origin: false })
     */
    it('should reject a substring-spoofed origin', async () => {
      const delegator = await getCorsDelegator(['https://allowed.example.com']);
      const callback = vi.fn();

      delegator(
        {
          headers: { origin: 'https://allowed.example.com.attacker.test' },
        } as unknown as FastifyRequest,
        callback,
      );

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(null, { origin: false });
    });

    /**
     * @target initApiServer CORS delegator should reject a host-only allowlist entry
     * when request sends a full origin
     * @dependencies
     * - @rosen-bridge/fastify-enhanced (makeFastify)
     * - Configs
     * @scenario
     * - configure apiAllowedOrigins with a host-only value (allowed.example.com)
     * - invoke delegator with full origin https://allowed.example.com
     * @expected
     * - callback should be invoked strictly once with (null, { origin: false })
     */
    it('should reject a host-only allowlist entry when request sends a full origin', async () => {
      const delegator = await getCorsDelegator(['allowed.example.com']);
      const callback = vi.fn();

      delegator(
        {
          headers: { origin: 'https://allowed.example.com' },
        } as unknown as FastifyRequest,
        callback,
      );

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(null, { origin: false });
    });

    /**
     * @target initApiServer CORS delegator should reject requests with a missing origin header
     * @dependencies
     * - @rosen-bridge/fastify-enhanced (makeFastify)
     * - Configs
     * @scenario
     * - configure apiAllowedOrigins with https://allowed.example.com
     * - invoke delegator with no origin header
     * @expected
     * - callback should be invoked strictly once with (null, { origin: false })
     */
    it('should reject requests with a missing origin header', async () => {
      const delegator = await getCorsDelegator(['https://allowed.example.com']);
      const callback = vi.fn();

      delegator({ headers: {} } as unknown as FastifyRequest, callback);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(null, { origin: false });
    });
  });
});
