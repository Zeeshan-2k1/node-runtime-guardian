import {
  WebhookChannel,
  SlackChannel,
  PagerDutyChannel,
  AlertPayload,
  AlertSeverity,
  createChannel,
} from '../../src/alerting/AlertChannel';
import * as httpClient from '../../src/alerting/httpsClient';

jest.mock('../../src/alerting/httpsClient');
const mockSendHttpRequest = httpClient.sendHttpRequest as jest.MockedFunction<
  typeof httpClient.sendHttpRequest
>;

const mockAlert: AlertPayload = {
  id: 'eventLoopBlocked-1700000000000',
  type: 'eventLoopBlocked',
  severity: 'high',
  title: 'Event Loop Blocked',
  message: 'Event loop delay exceeded 200ms',
  metrics: { eventLoopDelay: { mean: 250 } },
  timestamp: 1700000000000,
};

describe('WebhookChannel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should POST alert payload as JSON to the configured URL', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 200, body: 'ok' });

    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com/hooks/alerts',
    });

    const result = await channel.send(mockAlert);

    expect(result.success).toBe(true);
    expect(result.statusCode).toBe(200);
    expect(mockSendHttpRequest).toHaveBeenCalledWith({
      url: 'https://example.com/hooks/alerts',
      method: 'POST',
      headers: undefined,
      body: JSON.stringify(mockAlert),
    });
  });

  test('should use custom method and headers when configured', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 200, body: '' });

    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com/api',
      method: 'PUT',
      headers: { Authorization: 'Bearer token123' },
    });

    await channel.send(mockAlert);

    expect(mockSendHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'PUT',
        headers: { Authorization: 'Bearer token123' },
      })
    );
  });

  test('should return failure on HTTP error', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 500, body: 'error' });

    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com/hooks',
    });

    const result = await channel.send(mockAlert);

    expect(result.success).toBe(false);
    expect(result.statusCode).toBe(500);
  });

  test('should return failure on network error', async () => {
    mockSendHttpRequest.mockRejectedValue(new Error('ECONNREFUSED'));

    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com/hooks',
    });

    const result = await channel.send(mockAlert);

    expect(result.success).toBe(false);
    expect(result.error).toBe('ECONNREFUSED');
  });

  test('should match all severities when no filter is set', () => {
    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com',
    });

    expect(channel.matchSeverity('low')).toBe(true);
    expect(channel.matchSeverity('critical')).toBe(true);
  });

  test('should respect severity filter', () => {
    const channel = new WebhookChannel({
      type: 'webhook',
      url: 'https://example.com',
      severityFilter: ['high', 'critical'],
    });

    expect(channel.matchSeverity('low')).toBe(false);
    expect(channel.matchSeverity('medium')).toBe(false);
    expect(channel.matchSeverity('high')).toBe(true);
    expect(channel.matchSeverity('critical')).toBe(true);
  });
});

describe('SlackChannel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should format alert as Slack attachment with correct color', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 200, body: 'ok' });

    const channel = new SlackChannel({
      type: 'slack',
      webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
      channel: '#alerts',
      username: 'Guardian Bot',
      iconEmoji: ':warning:',
    });

    await channel.send(mockAlert);
    const sentBody = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);

    expect(sentBody.channel).toBe('#alerts');
    expect(sentBody.username).toBe('Guardian Bot');
    expect(sentBody.icon_emoji).toBe(':warning:');
    expect(sentBody.attachments).toHaveLength(1);

    // 'high' severity maps to orange color
    expect(sentBody.attachments[0].color).toBe('#ff0000');
    expect(sentBody.attachments[0].fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Severity', value: 'HIGH' }),
        expect.objectContaining({ title: 'Type', value: 'eventLoopBlocked' }),
      ])
    );
  });

  test('should POST to the Slack webhook URL', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 200, body: 'ok' });

    const channel = new SlackChannel({
      type: 'slack',
      webhookUrl: 'https://hooks.slack.com/services/T00/B00/xxx',
    });

    await channel.send(mockAlert);

    expect(mockSendHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://hooks.slack.com/services/T00/B00/xxx',
        method: 'POST',
      })
    );
  });
});

describe('PagerDutyChannel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should format alert as PagerDuty Events API v2 payload', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 202, body: '{}' });

    const channel = new PagerDutyChannel({
      type: 'pagerduty',
      routingKey: 'test-routing-key-123',
    });

    await channel.send(mockAlert);

    const sentBody = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);

    expect(sentBody.routing_key).toBe('test-routing-key-123');
    expect(sentBody.event_action).toBe('trigger');
    expect(sentBody.dedup_key).toBe(mockAlert.id);
    expect(sentBody.payload.severity).toBe('error'); // 'high' → 'error'
    expect(sentBody.payload.source).toBe('Node Runtime Guardian');
  });

  test('should map severity levels correctly', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 202, body: '{}' });

    const channel = new PagerDutyChannel({
      type: 'pagerduty',
      routingKey: 'key',
    });

    // Test each severity mapping
    const cases: [AlertSeverity, string][] = [
      ['low', 'info'],
      ['medium', 'warning'],
      ['high', 'error'],
      ['critical', 'critical'],
    ];

    for (const [guardianSev, pdSev] of cases) {
      jest.clearAllMocks();
      await channel.send({ ...mockAlert, severity: guardianSev });
      const body = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);
      expect(body.payload.severity).toBe(pdSev);
    }
  });

  test('should POST to the PagerDuty Events API v2 endpoint', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 202, body: '{}' });

    const channel = new PagerDutyChannel({
      type: 'pagerduty',
      routingKey: 'key',
    });

    await channel.send(mockAlert);

    expect(mockSendHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://events.pagerduty.com/v2/enqueue',
      })
    );
  });

  test('should treat 202 as success', async () => {
    mockSendHttpRequest.mockResolvedValue({ statusCode: 202, body: '{}' });

    const channel = new PagerDutyChannel({
      type: 'pagerduty',
      routingKey: 'key',
    });

    const result = await channel.send(mockAlert);
    expect(result.success).toBe(true);
  });
});

describe('createChannel', () => {
  test('should create WebhookChannel for webhook config', () => {
    const channel = createChannel({
      type: 'webhook',
      url: 'https://example.com',
    });
    expect(channel).toBeInstanceOf(WebhookChannel);
  });

  test('should create SlackChannel for slack config', () => {
    const channel = createChannel({
      type: 'slack',
      webhookUrl: 'https://hooks.slack.com/services/x',
    });
    expect(channel).toBeInstanceOf(SlackChannel);
  });

  test('should create PagerDutyChannel for pagerduty config', () => {
    const channel = createChannel({
      type: 'pagerduty',
      routingKey: 'key',
    });
    expect(channel).toBeInstanceOf(PagerDutyChannel);
  });
});
