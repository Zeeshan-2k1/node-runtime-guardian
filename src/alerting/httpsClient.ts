import { request as httpRequest, IncomingMessage } from 'http';
import { request as httpsRequest } from 'https';
import { URL } from 'url';

/**
 * Options for the HTTP client
 */

export interface HttpRequestOptions {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

/**
 * Response from the HTTP client
 */

export interface HttpResponse {
  statusCode: number;
  body: string;
}

const RETRY_BACKOFF_MS = 2000; // 2 second

export function sendHttpRequest(
  options: HttpRequestOptions
): Promise<HttpResponse> {
  return attemptRequest(options).catch(() => {
    return new Promise<HttpResponse>((resolve, reject) => {
      setTimeout(() => {
        attemptRequest(options).then(resolve).catch(reject);
      }, RETRY_BACKOFF_MS);
    });
  });
}

function attemptRequest(options: HttpRequestOptions): Promise<HttpResponse> {
  return new Promise<HttpResponse>((resolve, reject) => {
    const parsedUrl = new URL(options.url);
    const timeout = options.timeoutMs ?? 10_000;
    const requestFn =
      parsedUrl.protocol === 'https:' ? httpsRequest : httpRequest;

    const req = requestFn(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        path: parsedUrl.pathname + parsedUrl.search,
        method: options.method,
        headers: {
          'Content-Type': 'application/json',
          'content-length': Buffer.byteLength(options.body ?? '').toString(),
          ...options.headers,
        },
        timeout,
      },
      (res: IncomingMessage) => {
        let body = '';
        res.on('data', (chunk: string) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });
    req.on('error', (err: Error) => {
      reject(err);
    });
    req.write(options.body ?? '');
    req.end();
  });
}
