// ============================================================
// @ottabase/webhooks/react: what the panel says
// ============================================================
// Plain functions, apart from the components, so the wording is tested without rendering.
// ============================================================

import { relativeTime } from '@ottabase/utils/timezone';
import type { WebhookDeliveryView } from '../ottaorm-models/WebhookDelivery';
import type { WebhookEndpointView } from '../ottaorm-models/WebhookEndpoint';

/** What the other side said: its status, or why there was none. */
export function answered(delivery: Pick<WebhookDeliveryView, 'status' | 'statusCode' | 'error'>): string {
    if (delivery.statusCode !== null) return `Answered ${delivery.statusCode}`;
    if (delivery.error) return delivery.error.charAt(0).toUpperCase() + delivery.error.slice(1);
    return delivery.status === 'success' ? 'Delivered' : 'No answer';
}

/** How an endpoint is doing, the worst first. */
export function endpointHealth(
    endpoint: Pick<
        WebhookEndpointView,
        'enabled' | 'lastStatus' | 'lastStatusCode' | 'lastDeliveryAt' | 'consecutiveFailures'
    >,
    now = Date.now(),
): { tone: 'green' | 'red' | 'neutral'; label: string } {
    if (!endpoint.enabled) return { tone: 'neutral', label: 'Paused. Nothing is sent to it.' };
    if (!endpoint.lastStatus) return { tone: 'neutral', label: 'Nothing sent yet' };
    const when = endpoint.lastDeliveryAt ? `, ${relativeTime(endpoint.lastDeliveryAt, now)}` : '';
    const last = endpoint.lastStatusCode === null ? 'No answer' : `Answered ${endpoint.lastStatusCode}`;
    if (endpoint.lastStatus === 'success') return { tone: 'green', label: `${last}${when}` };
    const row = endpoint.consecutiveFailures > 1 ? `. ${endpoint.consecutiveFailures} failed in a row` : '';
    return { tone: 'red', label: `${last}${when}${row}` };
}

/** "Every event", or the ones it asked for. */
export const listensTo = (events: string[]) => (events.length === 0 || events.includes('*') ? null : events);
