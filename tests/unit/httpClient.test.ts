import { sendHttpRequest } from '../../src/alerting/httpsClient';
import * as http from 'http';

describe('httpClient', () => {
  let server: http.Server;
  let serverPort: number;

  function startTestServer(
    handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
  ): Promise<void> {
    return new Promise((resolve) => {
      server = http.createServer(handler);
      server.listen(0, () => {
        const address = server.address();
        serverPort = typeof address === 'object' && address ? address.port : 0;
        resolve();
      });
    });
  }

  afterEach((done) => {
    if (server && server.listening) {
      server.close(done);
    } else {
      done();
    }
  });

  test('should send POST request and return response', async () => {
    await startTestServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        // Echo back what we received
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ received: JSON.parse(body) }));
      });
    });

    const result = await sendHttpRequest({
      url: `http://localhost:${serverPort}/test`,
      method: 'POST',
      headers: {},
      body: JSON.stringify({ hello: 'world' }),
    });

    expect(result.statusCode).toBe(200);
    const parsed = JSON.parse(result.body);
    expect(parsed.received.hello).toBe('world');
  });

  test('should include custom headers in the request', async () => {
    let receivedAuth = '';

    await startTestServer((req, res) => {
      receivedAuth = req.headers['authorization'] as string;
      res.writeHead(200);
      res.end('ok');
    });

    await sendHttpRequest({
      url: `http://localhost:${serverPort}/test`,
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: '{}',
    });

    expect(receivedAuth).toBe('Bearer test-token');
  });

  test('should return non-2xx status codes without throwing', async () => {
    await startTestServer((_req, res) => {
      res.writeHead(500);
      res.end('Internal Server Error');
    });

    const result = await sendHttpRequest({
      url: `http://localhost:${serverPort}/fail`,
      method: 'POST',
      headers: {},
      body: '{}',
    });
    expect(result.statusCode).toBe(500);
  });

  test('should reject on connection error and retry once', async () => {
    const startTime = Date.now();

    await expect(
      sendHttpRequest({
        url: 'http://localhost:1/unreachable',
        method: 'POST',
        headers: {},
        body: '{}',
        timeoutMs: 1000,
      })
    ).rejects.toThrow();

    const elapsed = Date.now() - startTime;
    expect(elapsed).toBeGreaterThanOrEqual(1500);
  }, 10_000);
});
