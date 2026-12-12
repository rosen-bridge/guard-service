import rateLimit from '@fastify/rate-limit';
import { blake2b } from 'blakejs';
import { toString as uint8ArrayToString } from 'uint8arrays';

import {
  FastifyReply,
  FastifyRequest,
  FastifyWithZod,
  makeFastify,
} from '@rosen-bridge/fastify-enhanced';

import { authRoutes } from '../../src/api/auth';
import Configs from '../../src/configs/configs';
import TssHandler from '../../src/handlers/tssHandler';
import {
  authenticateKey,
  authenticateTssApiKey,
} from '../../src/utils/authentication';

describe('auth', () => {
  describe('POST /auth', () => {
    let mockedServer: FastifyWithZod;

    beforeEach(async () => {
      mockedServer = await makeFastify();
      await mockedServer.register(rateLimit, {
        max: Configs.apiMaxRequestsPerMinute,
        timeWindow: '1 minute',
      });
      mockedServer.register(authRoutes);
    });

    afterEach(() => {
      mockedServer.close();
    });

    /**
     * @target fastifyServer[POST /auth] should respond with success message when api key is correct
     * @dependencies
     * @scenario
     * - send a request to the server
     * - check the result
     * @expected
     * - it should return status code 200
     */
    it('should respond with success message when api key is correct', async () => {
      // act
      const result = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
        headers: {
          'Api-Key': 'hello',
        },
      });

      // assert
      expect(result.statusCode).toEqual(200);
      expect(result.json().message).toEqual('ok');
    });

    /**
     * @target fastifyServer[POST /auth] should respond with error when api key is incorrect
     * @dependencies
     * @scenario
     * - send a request to the server
     * - check the result
     * @expected
     * - it should return status code 403
     */
    it('should respond with error when api key is incorrect', async () => {
      // act
      const result = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
        headers: {
          'Api-Key': 'hello-wrong',
        },
      });

      // assert
      expect(result.statusCode).toEqual(403);
      expect(result.json().message).toEqual(
        "Api-Key doesn't exist or it's wrong",
      );
    });

    /**
     * @target fastifyServer[POST /auth] should respond with error when api key is missing
     * @dependencies
     * @scenario
     * - send a request to the server
     * - check the result
     * @expected
     * - it should return status code 403
     */
    it('should respond with error when api key is missing', async () => {
      // act
      const result = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
      });

      // assert
      expect(result.statusCode).toEqual(403);
      expect(result.json().message).toEqual(
        "Api-Key doesn't exist or it's wrong",
      );
    });

    /**
     * @target fastifyServer[POST /auth] should respond with error when rate limit is triggered
     * @dependencies
     * @scenario
     * - in the test config set rate limit of this route to 2
     * - send 3 requests to the server
     * - check the responses
     * @expected
     * - all 3 responses should contain x-ratelimit-limit header with the value of 2
     * - for the first request
     *   - response status should not be 429
     *   - response header x-ratelimit-remaining should be 1
     * - for the second request
     *   - response status should not be 429
     *   - response header x-ratelimit-remaining should be 0
     * - for the third request
     *   - response status should be 429
     *   - response header x-ratelimit-remaining should be 0
     */
    it('should respond with error when rate limit is triggered', async () => {
      // act
      const responses = [];
      for (
        let i = 1;
        i <= Configs.apiMaxRequestsPerMinutePostRoutes + 1;
        i += 1
      ) {
        const response = await mockedServer.inject({
          method: 'POST',
          url: '/auth',
          headers: {
            'Api-Key': 'hello',
          },
        });

        responses.push(response);
      }

      // assert
      expect(responses[0].statusCode).not.toEqual(429);
      expect(responses[0].headers['x-ratelimit-remaining']).toEqual('1');
      expect(responses[0].headers['x-ratelimit-limit']).toEqual('2');

      expect(responses[1].statusCode).not.toEqual(429);
      expect(responses[1].headers['x-ratelimit-remaining']).toEqual('0');
      expect(responses[1].headers['x-ratelimit-limit']).toEqual('2');

      expect(responses[2].statusCode).toEqual(429);
      expect(responses[2].headers['x-ratelimit-remaining']).toEqual('0');
      expect(responses[2].headers['x-ratelimit-limit']).toEqual('2');
    });

    /**
     * @target fastifyServer[POST /auth] should respond with 403 for empty or shorter api keys
     * @dependencies
     * - mockedServer (Fastify with authRoutes)
     * - Configs
     * @scenario
     * - send requests with empty and shorter api keys
     * @expected
     * - both requests should return status code 403
     */
    it('should respond with 403 for empty or shorter api keys', async () => {
      const shortRes = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
        headers: {
          'Api-Key': 'a',
        },
      });
      const emptyRes = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
        headers: {
          'Api-Key': '',
        },
      });

      expect(shortRes.statusCode).toEqual(403);
      expect(emptyRes.statusCode).toEqual(403);
    });

    /**
     * @target fastifyServer[POST /auth] should respond with 403 for a longer api key
     * @dependencies
     * - mockedServer (Fastify with authRoutes)
     * - Configs
     * @scenario
     * - send a request with a longer api key
     * @expected
     * - it should return status code 403
     */
    it('should respond with 403 for a longer api key', async () => {
      const longRes = await mockedServer.inject({
        method: 'POST',
        url: '/auth',
        headers: {
          'Api-Key': 'hello-with-a-much-longer-byte-length',
        },
      });

      expect(longRes.statusCode).toEqual(403);
    });

    /**
     * @target authenticateKey should respond with 403 when api-key header is a non-string array
     * @dependencies
     * - Configs
     * @scenario
     * - invoke authenticateKey with an array api-key header value
     * @expected
     * - response status should be 403 and next should not be called
     */
    it('should respond with 403 when api-key header is a non-string array', () => {
      const send = vi.fn();
      const status = vi.fn().mockReturnValue({ send });
      const next = vi.fn();

      authenticateKey(
        {
          headers: { 'api-key': ['hello', 'extra'] },
          routeOptions: { url: '/auth' },
        } as unknown as FastifyRequest,
        { status } as unknown as FastifyReply,
        next,
      );

      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(403);
      expect(send).toHaveBeenCalledWith({
        message: "Api-Key doesn't exist or it's wrong",
      });
    });

    /**
     * @target fastifyServer[POST /auth] should validate matching and wrong keys with salted apiKeyHash
     * @dependencies
     * - mockedServer (Fastify with authRoutes)
     * - Configs
     * @scenario
     * - configure a valid salted hash in Configs.apiKeyHash
     * - send requests with valid and invalid api keys
     * @expected
     * - valid key returns 200 and invalid key returns 403
     */
    it('should validate matching and wrong keys with salted apiKeyHash', async () => {
      const originalApiKeyHash = Configs.apiKeyHash;
      try {
        const saltBytes = Buffer.from('0123456789abcdef', 'utf-8');
        const saltBase64 = saltBytes.toString('base64');
        const saltedPass = Buffer.concat([saltBytes, Buffer.from('hello')]);
        const hashBase64 = uint8ArrayToString(
          blake2b(saltedPass, undefined, 32),
          'base64pad',
        );
        Configs.apiKeyHash = `$${saltBase64}$${hashBase64}`;

        const validSaltedRes = await mockedServer.inject({
          method: 'POST',
          url: '/auth',
          headers: {
            'Api-Key': 'hello',
          },
        });
        const wrongSaltedRes = await mockedServer.inject({
          method: 'POST',
          url: '/auth',
          headers: {
            'Api-Key': 'wrong',
          },
        });
        expect(validSaltedRes.statusCode).toEqual(200);
        expect(wrongSaltedRes.statusCode).toEqual(403);
      } finally {
        Configs.apiKeyHash = originalApiKeyHash;
      }
    });

    /**
     * @target fastifyServer[POST /auth] should reject malformed salted hashes missing hash segment
     * @dependencies
     * - mockedServer (Fastify with authRoutes)
     * - Configs
     * @scenario
     * - configure salted hashes without a non-empty hash segment ($onlysalt and $onlysalt$)
     * - send POST /auth requests
     * @expected
     * - both requests return 403 without throwing
     */
    it('should reject malformed salted hashes missing hash segment', async () => {
      const originalApiKeyHash = Configs.apiKeyHash;
      try {
        for (const malformedHash of ['$onlysalt', '$onlysalt$']) {
          Configs.apiKeyHash = malformedHash;
          const res = await mockedServer.inject({
            method: 'POST',
            url: '/auth',
            headers: {
              'Api-Key': 'hello',
            },
          });
          expect(res.statusCode).toEqual(403);
        }
      } finally {
        Configs.apiKeyHash = originalApiKeyHash;
      }
    });

    /**
     * @target fastifyServer[POST /auth] should reject malformed salted hash with empty salt even when digest matches
     * @dependencies
     * - mockedServer (Fastify with authRoutes)
     * - Configs
     * @scenario
     * - compute a valid blake2b digest for 'hello' with empty salt and configure Configs.apiKeyHash as $$<validDigest>
     * - send POST /auth request with 'hello'
     * @expected
     * - it returns 403 because the empty-salt guard rejects the hash before digest acceptance
     */
    it('should reject malformed salted hash with empty salt even when digest matches', async () => {
      const originalApiKeyHash = Configs.apiKeyHash;
      try {
        const emptySaltDigest = uint8ArrayToString(
          blake2b(Buffer.from('hello'), undefined, 32),
          'base64pad',
        );
        Configs.apiKeyHash = `$$${emptySaltDigest}`;
        const res = await mockedServer.inject({
          method: 'POST',
          url: '/auth',
          headers: {
            'Api-Key': 'hello',
          },
        });
        expect(res.statusCode).toEqual(403);
      } finally {
        Configs.apiKeyHash = originalApiKeyHash;
      }
    });
  });

  describe('authenticateTssApiKey', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    /**
     * @target authenticateTssApiKey should reject unset, empty, and different-length keys, and accept matching key
     * @dependencies
     * - TssHandler.getTssApiKey
     * @scenario
     * - mock TssHandler.getTssApiKey to return undefined (unset runtime state) and empty string
     * - mock TssHandler.getTssApiKey to return a non-empty secret and test mismatched-length and matching keys
     * @expected
     * - unset, empty, and different-length keys return 403 without calling next
     * - exact matching key invokes next
     */
    it('should reject unset, empty, and different-length keys, and accept matching key', () => {
      const invoke = (headerValue: unknown) => {
        const send = vi.fn();
        const status = vi.fn().mockReturnValue({ send });
        const next = vi.fn();
        authenticateTssApiKey(
          {
            headers: { 'api-key': headerValue },
            routeOptions: { url: '/tss/sign/ecdsa' },
          } as unknown as FastifyRequest,
          { status } as unknown as FastifyReply,
          next,
        );
        return { send, status, next };
      };

      const tssKeySpy = vi.spyOn(TssHandler, 'getTssApiKey');
      tssKeySpy.mockReturnValue(undefined as unknown as string);
      const unsetExpectedEmptyKey = invoke('');
      expect(unsetExpectedEmptyKey.next).not.toHaveBeenCalled();
      expect(unsetExpectedEmptyKey.status).toHaveBeenCalledWith(403);

      const unsetExpectedNonEmptyKey = invoke('some-key');
      expect(unsetExpectedNonEmptyKey.next).not.toHaveBeenCalled();
      expect(unsetExpectedNonEmptyKey.status).toHaveBeenCalledWith(403);

      tssKeySpy.mockReturnValue('');
      const emptyExpectedEmptyKey = invoke('');
      expect(emptyExpectedEmptyKey.next).not.toHaveBeenCalled();
      expect(emptyExpectedEmptyKey.status).toHaveBeenCalledWith(403);

      const emptyExpectedNonEmptyKey = invoke('some-key');
      expect(emptyExpectedNonEmptyKey.next).not.toHaveBeenCalled();
      expect(emptyExpectedNonEmptyKey.status).toHaveBeenCalledWith(403);

      tssKeySpy.mockReturnValue('tss-secret-key');
      const shortRes = invoke('short');
      expect(shortRes.next).not.toHaveBeenCalled();
      expect(shortRes.status).toHaveBeenCalledWith(403);

      const longRes = invoke('tss-secret-key-much-longer');
      expect(longRes.next).not.toHaveBeenCalled();
      expect(longRes.status).toHaveBeenCalledWith(403);

      const validRes = invoke('tss-secret-key');
      expect(validRes.next).toHaveBeenCalledTimes(1);
      expect(validRes.status).not.toHaveBeenCalled();
    });
  });
});
