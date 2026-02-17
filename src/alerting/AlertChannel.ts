import { sendHttpRequest } from './httpsClient';

export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface AlertPayload {
  id: string;
  type: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  metrics?: unknown;
  timestamp: number;
}

export interface AlertDeliveryResult {
  channel: string;
  success: boolean;
  error?: string;
  statusCode?: number;
}

export interface WebhookChannelConfig {
  type: 'webhook';
  name?: string;
  url: string;
  method?: 'POST' | 'PUT';
  headers?: Record<string, string>;
  severityFilter?: AlertSeverity[];
}

export interface SlackChannelConfig {
  type: 'slack';
  name?: string;
  webhookUrl: string;
  channel?: string;
  username?: string;
  iconEmoji?: string;
  severityFilter?: AlertSeverity[];
}

export interface PagerDutyChannelConfig {
  type: 'pagerduty';
  name?: string;
  routingKey: string;
  severityFilter?: AlertSeverity[];
}

export type AlertChannelConfig =
  | WebhookChannelConfig
  | SlackChannelConfig
  | PagerDutyChannelConfig;

export interface AlertChannel {
  readonly name: string;
  send(alert: AlertPayload): Promise<AlertDeliveryResult>;
  matchSeverity(severity: AlertSeverity): boolean;
}

export class WebhookChannel implements AlertChannel {
  readonly name: string;
  private config: WebhookChannelConfig;

  constructor(config: WebhookChannelConfig) {
    this.config = config;
    this.name = config.name ?? `Webhook Channel (${config.url})`;
  }
  async send(alert: AlertPayload): Promise<AlertDeliveryResult> {
    try {
      const response = await sendHttpRequest({
        url: this.config.url,
        method: this.config.method ?? 'POST',
        headers: this.config.headers,
        body: JSON.stringify(alert),
      });
      return {
        channel: this.name,
        success: response.statusCode >= 200 && response.statusCode < 300,
        statusCode: response.statusCode,
      };
    } catch (error) {
      return {
        channel: this.name,
        success: false,
        error: (error as Error).message,
      };
    }
  }

  matchSeverity(severity: AlertSeverity): boolean {
    if (!this.config.severityFilter) {
      return true;
    }
    return this.config.severityFilter.includes(severity);
  }
}

const SlACK_SEVERITY_COLORS: Record<AlertSeverity, string> = {
  low: '#36a64f',
  medium: '#ffae42',
  high: '#ff0000',
  critical: '#8b0000',
};

export class SlackChannel implements AlertChannel {
  readonly name: string;
  private config: SlackChannelConfig;

  constructor(config: SlackChannelConfig) {
    this.config = config;
    this.name = config.name ?? `Slack`;
  }
  async send(alert: AlertPayload): Promise<AlertDeliveryResult> {
    const slackPayload = {
      ...(this.config.channel && { channel: this.config.channel }),
      ...(this.config.username && { username: this.config.username }),
      ...(this.config.iconEmoji && { icon_emoji: this.config.iconEmoji }),
      text: `*${alert.title}*`,
      attachments: [
        {
          color: SlACK_SEVERITY_COLORS[alert.severity],
          fallback: `${alert.title} : ${alert.message}`,
          fields: [
            {
              title: 'Severity',
              value: alert.severity.toUpperCase(),
              short: true,
            },
            {
              title: 'Type',
              value: alert.type,
              short: true,
            },
            {
              title: 'Details',
              value: alert.message,
            },
          ],
        },
      ],
    };
    try {
      const response = await sendHttpRequest({
        url: this.config.webhookUrl,
        method: 'POST',
        body: JSON.stringify(slackPayload),
      });
      return {
        channel: this.name,
        success: response.statusCode === 200,
        statusCode: response.statusCode,
      };
    } catch (error) {
      return {
        channel: this.name,
        success: false,
        error: (error as Error).message,
      };
    }
  }

  matchSeverity(severity: AlertSeverity): boolean {
    if (!this.config.severityFilter) {
      return true;
    }
    return this.config.severityFilter.includes(severity);
  }
}

const PAGERDUTY_EVENTS_URL = 'https://events.pagerduty.com/v2/enqueue';
const PAGERDUTY_SEVERITY_MAP: Record<AlertSeverity, string> = {
  low: 'info',
  medium: 'warning',
  high: 'error',
  critical: 'critical',
};
export class PagerDutyChannel implements AlertChannel {
  readonly name: string;
  private config: PagerDutyChannelConfig;

  constructor(config: PagerDutyChannelConfig) {
    this.config = config;
    this.name = config.name ?? `PagerDuty`;
  }

  async send(alert: AlertPayload): Promise<AlertDeliveryResult> {
    const pdPayload = {
      routing_key: this.config.routingKey,
      event_action: 'trigger' as const,
      dedup_key: alert.id,
      payload: {
        summary: `[${alert.severity.toUpperCase()} - ${alert.title} : ${alert.message}]`,
        severity: PAGERDUTY_SEVERITY_MAP[alert.severity],
        source: 'Node Runtime Guardian',
        timestamp: new Date(alert.timestamp).toISOString(),
        custom_details: {
          type: alert.type,
          metrics: alert.metrics,
          message: alert.message,
        },
      },
    };
    try {
      const response = await sendHttpRequest({
        url: PAGERDUTY_EVENTS_URL,
        method: 'POST',
        body: JSON.stringify(pdPayload),
      });
      return {
        channel: this.name,
        success: response.statusCode === 202,
        statusCode: response.statusCode,
      };
    } catch (error) {
      return {
        channel: this.name,
        success: false,
        error: (error as Error).message,
      };
    }
  }
  matchSeverity(severity: AlertSeverity): boolean {
    if (!this.config.severityFilter) {
      return true;
    }
    return this.config.severityFilter.includes(severity);
  }
}

export function createChannel(config: AlertChannelConfig): AlertChannel {
  switch (config.type) {
    case 'webhook':
      return new WebhookChannel(config);
    case 'slack':
      return new SlackChannel(config);
    case 'pagerduty':
      return new PagerDutyChannel(config);
    default:
      throw new Error(
        `Unknown alert channel type: ${(config as AlertChannelConfig).type}`
      );
  }
}
