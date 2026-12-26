import {
  buildOrderTimeline,
  isOrderActive,
  isOrderTerminated,
  ORDER_STATUS_META,
  ORDER_TIMELINE_STEPS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '@/features/orders/orderStatus';

describe('orderStatus helpers', () => {
  it('marks in-progress statuses as active and terminal statuses as inactive', () => {
    expect(isOrderActive('placed')).toBe(true);
    expect(isOrderActive('accepted')).toBe(true);
    expect(isOrderActive('preparing')).toBe(true);
    expect(isOrderActive('ready_for_pickup')).toBe(true);
    expect(isOrderActive('out_for_delivery')).toBe(true);
    expect(isOrderActive('delivered')).toBe(false);
    expect(isOrderActive('cancelled')).toBe(false);
    expect(isOrderActive('rejected')).toBe(false);
    expect(isOrderActive('payment_failed')).toBe(false);

    expect(isOrderTerminated('cancelled')).toBe(true);
    expect(isOrderTerminated('rejected')).toBe(true);
    expect(isOrderTerminated('delivered')).toBe(false);
  });

  it('defines labels for all 6 tracking stages, payment methods, and statuses', () => {
    expect(ORDER_TIMELINE_STEPS.map((s) => s.label)).toEqual([
      'Order Placed',
      'Order Accepted',
      'Preparing',
      'Ready for Pickup',
      'Out for Delivery',
      'Delivered',
    ]);
    expect(ORDER_STATUS_META.refund_pending.label).toBe('Refund Pending');
    expect(PAYMENT_METHOD_LABELS.cod).toBe('Cash on Delivery');
    expect(PAYMENT_STATUS_LABELS.cod_pending).toBe('Cash on Delivery');
    expect(PAYMENT_STATUS_LABELS.captured).toBe('Paid');
  });

  it('builds timeline accurately for in-progress and cancelled orders', () => {
    const cancelledResult = buildOrderTimeline(
      {
        status: 'cancelled',
        placed_at: '2026-12-26T09:00:00.000Z',
        accepted_at: '2026-12-26T09:02:00.000Z',
        preparing_at: null,
        ready_at: null,
        out_for_delivery_at: null,
        delivered_at: null,
        cancelled_at: '2026-12-26T09:05:00.000Z',
        cancellation_reason: 'Customer requested cancellation',
        rejection_reason: null,
        updated_at: '2026-12-26T09:05:00.000Z',
      },
      [
        {
          new_status: 'placed',
          created_at: '2026-12-26T09:00:00.000Z',
          note: 'Order placed',
        },
        {
          new_status: 'accepted',
          created_at: '2026-12-26T09:02:00.000Z',
          note: 'Kitchen accepted',
        },
        {
          new_status: 'cancelled',
          created_at: '2026-12-26T09:05:00.000Z',
          note: 'Customer requested cancellation',
        },
      ],
    );

    expect(cancelledResult.stages[0].completed).toBe(true);
    expect(cancelledResult.stages[1].completed).toBe(true);
    expect(cancelledResult.stages[2].completed).toBe(false);
    expect(cancelledResult.terminalEvent).toEqual({
      status: 'cancelled',
      label: 'Cancelled',
      timestamp: '2026-12-26T09:05:00.000Z',
      reason: 'Customer requested cancellation',
    });
  });
});
