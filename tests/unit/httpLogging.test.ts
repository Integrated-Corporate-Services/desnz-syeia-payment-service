import { EventEmitter } from 'events';

const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

jest.mock('../../src/utils/loggerHelper', () => jest.fn(() => mockLogger));

import { httpLoggingMiddleware } from '../../src/middlewares/httpLogging';

function fakeExchange(url: string, statusCode: number, writableFinished: boolean) {
  const req = { method: 'POST', path: url.split('?')[0], originalUrl: url };
  const res = Object.assign(new EventEmitter(), { statusCode, writableFinished });
  const next = jest.fn();
  httpLoggingMiddleware(req as never, res as never, next);
  return { res, next };
}

describe('httpLoggingMiddleware', () => {
  beforeEach(() => jest.clearAllMocks());

  it('logs one completed line with the flow prefix and without the query string', () => {
    const { res, next } = fakeExchange('/webhooks/bacs/payments?attempt=1', 202, true);
    res.emit('close');

    expect(next).toHaveBeenCalled();
    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    expect(mockLogger.info.mock.calls[0][0]).toMatch(
      /^\[BACS\]\[HTTP\]\[REQUEST_COMPLETED\].* method=POST path=\/webhooks\/bacs\/payments HttpStatus=202 durationMs=\d+$/,
    );
  });

  it.each([
    [400, 'warn'],
    [503, 'error'],
  ] as const)('logs a %s response at %s', (statusCode, level) => {
    const { res } = fakeExchange('/callback/payment', statusCode, true);
    res.emit('close');

    expect(mockLogger[level]).toHaveBeenCalledTimes(1);
    expect(mockLogger[level].mock.calls[0][0]).toContain(`[GOVPAY][HTTP][REQUEST_COMPLETED]`);
  });

  it('logs an aborted request when the client disconnects before the response is sent', () => {
    const { res } = fakeExchange('/callback/payment', 200, false);
    res.emit('close');

    expect(mockLogger.info).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    expect(mockLogger.warn.mock.calls[0][0]).toContain('[GOVPAY][HTTP][REQUEST_ABORTED]');
  });

  it.each(['/callback/health', '/webhooks/bacs/health', '/health'])('does not log health check requests (%s)', (url) => {
    const { res, next } = fakeExchange(url, 200, true);
    res.emit('close');

    expect(next).toHaveBeenCalled();
    expect(mockLogger.info).not.toHaveBeenCalled();
  });
});
