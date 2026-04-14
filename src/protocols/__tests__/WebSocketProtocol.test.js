import { WebSocketProtocol } from '../WebSocketProtocol.js';

// Minimal mock WebSocket
class MockWS {
  constructor() {
    this.readyState = 1; // WebSocket.OPEN
    this.send = jest.fn();
  }
}

describe('WebSocketProtocol multi-subscriber behavior', () => {
  let proto;
  const POINT_ID = 'point-1';

  beforeEach(() => {
    proto = new WebSocketProtocol();
  });

  test('publishes to all subscribed clients', () => {
    const a = new MockWS();
    const b = new MockWS();
    proto.subscribeClient(a, POINT_ID);
    proto.subscribeClient(b, POINT_ID);

    proto.publishToId(POINT_ID, 42);

    expect(a.send).toHaveBeenCalledTimes(1);
    expect(b.send).toHaveBeenCalledTimes(1);

    const msgA = JSON.parse(a.send.mock.calls[0][0]);
    const msgB = JSON.parse(b.send.mock.calls[0][0]);
    expect(msgA).toMatchObject({ id: POINT_ID, payload: 42 });
    expect(msgB).toMatchObject({ id: POINT_ID, payload: 42 });
  });

  test('unsubscribe removes only that client; others still receive', () => {
    const a = new MockWS();
    const b = new MockWS();
    proto.subscribeClient(a, POINT_ID);
    proto.subscribeClient(b, POINT_ID);

    proto.unsubscribeClient(a, POINT_ID);

    proto.publishToId(POINT_ID, 'next');

    expect(a.send).toHaveBeenCalledTimes(0);
    expect(b.send).toHaveBeenCalledTimes(1);
    const msgB = JSON.parse(b.send.mock.calls[0][0]);
    expect(msgB).toMatchObject({ id: POINT_ID, payload: 'next' });
  });

  test('cleanup: when last client unsubscribes, internal set is removed', () => {
    const a = new MockWS();
    proto.subscribeClient(a, POINT_ID);
    expect(proto.subscriptions.get(POINT_ID).size).toBe(1);

    proto.unsubscribeClient(a, POINT_ID);

    expect(proto.subscriptions.has(POINT_ID)).toBe(false);
  });
});
