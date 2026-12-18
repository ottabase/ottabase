// react-i18next 15 subscribes to `languageChanged` in a `useEffect` and does not check, when it
// subscribes, whether the language moved in the meantime. A switch that lands after a component's
// first text is on the page but before React ran its passive effects is never shown: a slow CI
// machine did exactly that to the language-switch tests now and then. Awaiting the first render in
// `act` flushes the commit and its effects together, so the hook listens before any click.
//
// The gap is forced here, not waited for: a MutationObserver clicks the moment the first text
// lands, which with a bare `render()` is always before the effects run. Real libraries throughout.

import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { i18n } from '../config';
import { I18nProvider, useTranslation } from '../react';

const EN = 'Welcome to Ottabase';
const ES = 'Bienvenido a Ottabase';

/** How many `languageChanged` listeners i18next holds right now. */
function languageListeners(): number {
    const observers = (i18n as unknown as { observers: Record<string, Map<unknown, number>> }).observers;
    return [...(observers.languageChanged?.values() ?? [])].reduce((sum, n) => sum + n, 0);
}

function Switcher() {
    const { t, i18n: instance } = useTranslation('common');
    return (
        <div>
            <div data-testid="greeting">{t('welcome')}</div>
            <button onClick={() => instance.changeLanguage('es')} data-testid="switch-btn">
                Switch
            </button>
        </div>
    );
}

beforeEach(() => {
    if (i18n.isInitialized) {
        // @ts-expect-error reset for test isolation (as the sibling suites do)
        i18n.isInitialized = false;
    }
    localStorage.clear();
});

afterEach(async () => {
    await i18n.changeLanguage('en');
});

/** Click "Switch" the moment the English greeting first lands in the DOM. */
function clickOnFirstText() {
    const state = { clicked: false, listenersAtClick: -1, disconnect: () => observer.disconnect() };
    const observer = new MutationObserver(() => {
        const greeting = document.querySelector('[data-testid="greeting"]');
        if (state.clicked || greeting?.textContent !== EN) return;
        state.clicked = true;
        state.listenersAtClick = languageListeners();
        (document.querySelector('[data-testid="switch-btn"]') as HTMLButtonElement).click();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return state;
}

describe('a language switch right after the first paint', () => {
    it('control: with a bare render the forced click lands before the hook listens', async () => {
        const click = clickOnFirstText();

        render(
            <I18nProvider defaultLanguage="en">
                <Switcher />
            </I18nProvider>,
        );

        await waitFor(() => expect(click.clicked).toBe(true));
        click.disconnect();
        // The gap the awaited render closes: nothing listened for languageChanged at the click.
        expect(click.listenersAtClick).toBe(0);
    });

    it('is shown when the first render is awaited in act, as the language-switch tests do', async () => {
        const click = clickOnFirstText();

        await act(async () => {
            render(
                <I18nProvider defaultLanguage="en">
                    <Switcher />
                </I18nProvider>,
            );
        });

        await waitFor(() => expect(click.clicked).toBe(true));
        click.disconnect();
        // Inside act, commit and effects were flushed together: the hook listened before the click.
        expect(click.listenersAtClick).toBeGreaterThan(0);
        expect(i18n.language).toBe('es');
        await waitFor(() => expect(screen.getByTestId('greeting')).toHaveTextContent(ES), { timeout: 3000 });
    });
});
