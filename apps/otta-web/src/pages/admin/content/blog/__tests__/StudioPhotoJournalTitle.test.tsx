/**
 * Typing a title into the photo journal editor, one letter at a time. A title of one or two letters
 * is too short to save, but it is on the way to a longer one: the editor must stay. Real session store
 * and real /studio route; only the network is stubbed.
 */
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderStudio, stubNetwork } from './studioSessionHarness';

const owner = {
    id: 'u_sam',
    email: 'sam@example.test',
    name: 'Sam',
    organizationId: 'ws-sam',
    activeOrganizationId: 'ws-sam',
    roles: ['owner'],
    permissions: ['posts:create', 'posts:update'],
    platformAdmin: true,
};

const titleField = () => screen.getByLabelText<HTMLInputElement>(/^Title/);

describe('the title of a photo journal', () => {
    beforeEach(() => {
        localStorage.clear();
        stubNetwork(owner);
        renderStudio(['/studio/new'], '/studio/new?contentType=photo');
    });

    it('can be typed letter by letter, and shortened again', async () => {
        await screen.findByLabelText(/^Title/, {}, { timeout: 20_000 });
        for (const value of ['K', 'Ky', 'Kyo', 'Ky', '']) {
            fireEvent.change(titleField(), { target: { value } });
            expect(titleField().value).toBe(value);
        }
    }, 30_000);

    it('shows as typed in the preview once there is a photograph', async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'From a link' }, { timeout: 20_000 }));
        const address = await screen.findByLabelText('Image address');
        fireEvent.change(address, { target: { value: 'https://images.test/one.jpg' } });
        fireEvent.submit(address.closest('form')!);
        const preview = await screen.findByRole('region', { name: 'In the timeline' });
        for (const value of ['K', 'Ky', 'Kyoto']) {
            fireEvent.change(titleField(), { target: { value } });
            expect(titleField().value).toBe(value);
            expect(preview.textContent).toContain(value);
        }
        fireEvent.change(titleField(), { target: { value: '' } });
        expect(preview.textContent).toContain('Photo journal');
    }, 30_000);
});
