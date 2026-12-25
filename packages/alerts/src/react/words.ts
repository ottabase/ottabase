// ============================================================
// @ottabase/alerts/react: what the console says
// ============================================================
// Plain functions, apart from the components, so the wording is tested without rendering.
// ============================================================

import { relativeTime } from '@ottabase/utils/timezone';
import type { ChannelView, DeliveryView } from '../types';

/** What a channel takes, in one line: "Warnings and critical alerts from vault, once a day at 08:00 UTC". */
export function channelTakes(channel: Pick<ChannelView, 'minSeverity' | 'sources' | 'mode' | 'digestHour'>): string {
    const which = {
        info: 'Every alert',
        warning: 'Warnings and critical alerts',
        critical: 'Critical alerts',
    }[channel.minSeverity];
    const from = channel.sources?.length ? ` from ${channel.sources.join(', ')}` : '';
    const when =
        channel.mode === 'digest' ? `once a day at ${String(channel.digestHour).padStart(2, '0')}:00 UTC` : 'at once';
    return `${which}${from}, ${when}`;
}

/** Why a send failed, once: "no mailer configured: No mail provider is set" says it as a code and then in words. */
export function reasonOf(error: string | null): string {
    if (!error) return 'No reason was given.';
    const said = error.replace(/^[a-z][\w ./-]{0,40}: (?=[A-Z])/, '');
    // An address or a setting's name keeps its own spelling
    const sentence = said.replace(/^[a-z]+(?=[\s,.]|$)/, (word) => word.charAt(0).toUpperCase() + word.slice(1));
    return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

type Health = { tone: 'green' | 'red' | 'neutral'; label: string };

export function channelHealth(channel: ChannelView): Health {
    if (!channel.enabled) return { tone: 'neutral', label: 'Off' };
    if (!channel.readable) return { tone: 'red', label: 'Its address can no longer be read. Enter it again.' };
    if (channel.fromEnv && channel.lastError) return { tone: 'red', label: reasonOf(channel.lastError) };
    if (channel.failures >= 3) {
        return { tone: 'red', label: `Not getting through. ${reasonOf(channel.lastError)}` };
    }
    if (channel.failures > 0)
        return { tone: 'red', label: `The last one was not sent. ${reasonOf(channel.lastError)}` };
    return {
        tone: 'green',
        label: channel.lastSentAt ? `Last sent ${relativeTime(channel.lastSentAt)}` : 'Nothing sent yet',
    };
}

/** Where one alert went, in a few words: "Front desk inbox", "2 channels", "Not sent to On-call". */
export function whereItWent(deliveries: DeliveryView[]): { text: string; bad: boolean } {
    if (deliveries.length === 0) return { text: 'Written down only', bad: false };
    const dead = deliveries.filter((delivery) => delivery.status === 'dead');
    if (dead.length > 0)
        return { text: `Not sent to ${dead.map((delivery) => delivery.channelName).join(', ')}`, bad: true };
    return {
        text: deliveries.length === 1 ? deliveries[0].channelName : `${deliveries.length} channels`,
        bad: false,
    };
}
