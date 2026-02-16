import { createServer, Server, IncomingMessage, ServerResponse } from 'http';
import { Guardian } from '../core/Guardian';
import { MetricsServerConfig } from '../types';

/**
 * HTTP server for exposing metrics endpoint
 */
export class MetricsServer {
  private server: Server | null = null;
  private guardian: Guardian;
  private config: Required<MetricsServerConfig>;
  private isRunning = false;

  constructor(guardian: Guardian, config: MetricsServerConfig = {}) {
    this.guardian = guardian;
    this.config = {
      enabled: config.enabled ?? true,
      port: config.port ?? 9090,
      path: config.path ?? '/guardian/metrics',
    };
  }

  /**
   * Start the metrics server
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    this.server = createServer((req: IncomingMessage, res: ServerResponse) => {
      this.handleRequest(req, res);
    });

    this.server.listen(this.config.port, () => {
      this.isRunning = true;
      console.log(
        `Guardian metrics server listening on port ${this.config.port}`
      );
    });

    this.server.on('error', (error: Error) => {
      console.error('Metrics server error:', error);
    });
  }

  /**
   * Stop the metrics server
   */
  stop(): void {
    if (this.server) {
      this.server.close(() => {
        this.isRunning = false;
      });
      this.server = null;
    }
  }

  /**
   * Check if server is running
   */
  getIsRunning(): boolean {
    return this.isRunning;
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse): void {
    // Only handle GET requests to the metrics path
    if (req.method !== 'GET' || req.url !== this.config.path) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    try {
      const metrics = this.guardian.getMetrics();
      const healthScore = this.guardian.getHealthScore();
      const isProtectionActive = this.guardian.isProtectionActive();

      const response = {
        ...metrics,
        healthScore,
        isProtectionActive,
      };

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      });
      res.end(JSON.stringify(response, null, 2));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Internal server error',
          message: error instanceof Error ? error.message : String(error),
        })
      );
    }
  }
}
