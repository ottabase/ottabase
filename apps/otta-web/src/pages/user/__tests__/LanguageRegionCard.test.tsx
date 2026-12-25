// The time zone picker shows today's names, and still finds the zone an account stored under its old one.
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTimezoneItems, LanguageRegionCard } from '../LanguageRegionCard';

const device = (timeZone: string) =>
    vi
        .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
        .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
const show = (timezone: string) =>
    render(<LanguageRegionCard locale="en-IN" timezone={timezone} onChange={() => undefined} />);

describe('LanguageRegionCard time zones', () => {
    afterEach(() => vi.restoreAllMocks());

    it("lists every zone once, under today's name", () => {
        const ids = buildTimezoneItems().map((item) => item.id);
        expect(ids).toEqual(expect.arrayContaining(['Asia/Kolkata', 'Europe/Kyiv', 'UTC']));
        expect(ids).not.toContain('Asia/Calcutta');
        expect(ids).not.toContain('Europe/Kiev');
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('shows a zone stored under its old name as the one in the list', () => {
        show('Asia/Calcutta');
        expect(screen.getAllByText(/^Kolkata \(UTC\+05:30\)/)[0]).toBeInTheDocument();
    });

    it('takes the old and the new name for the same place as this device', () => {
        device('Asia/Calcutta');
        const { unmount } = show('Asia/Kolkata');
        expect(screen.queryByRole('button', { name: /like this device/ })).toBeNull();
        unmount();
        show('Europe/London');
        expect(screen.getByRole('button', { name: 'Use Kolkata, like this device' })).toBeInTheDocument();
    });
});
