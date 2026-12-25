/**
 * Ottablog Initialization for Vite App
 *
 * Initialize themes, plugins, and hooks. Optionally loads studio state from API
 * and applies active theme and enabled plugins (with config).
 */

import { api } from '@/lib/api';
import {
    activatePlugin,
    blogThemeTokensToCss,
    createContentInjectorPlugin,
    deactivatePlugin,
    getTheme,
    hasPlugin,
    registerPlugin,
    registerTheme,
    setActiveTheme,
    type BlogThemeTokens,
    type StudioPluginState,
    type StudioState,
} from '@ottabase/ottablog';
import { initOttablog } from '@ottabase/ottablog/renderer';

/**
 * Style-element id shared with the edge injector (worker/lib/blog-theme-inject.ts).
 * The client REPLACES the element's content instead of adding a second tag, so the
 * edge-painted state and the client-applied state can never disagree — the same
 * contract the brand engine uses for #brand-critical.
 */
const BLOG_THEME_STYLE_ID = 'ottablog-theme-scope';

function applyBlogThemeTokens(tokens: BlogThemeTokens | null | undefined): void {
    if (typeof document === 'undefined') return;
    const css = blogThemeTokensToCss(tokens);
    let el = document.getElementById(BLOG_THEME_STYLE_ID) as HTMLStyleElement | null;
    if (!css) {
        // Sparse law: no tokens means no room CSS at all (remove any stale edge tag).
        el?.remove();
        return;
    }
    if (!el) {
        el = document.createElement('style');
        el.id = BLOG_THEME_STYLE_ID;
        document.head.appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
}

/** In-flight promise so concurrent calls (e.g. Strict Mode double effect) share one request */
let studioStateFetchPromise: Promise<StudioState | null> | null = null;

/** Delay before clearing in-flight ref so a concurrent caller (same tick / next microtask) still sees the promise */
const STUDIO_STATE_DEDUPE_CLEAR_MS = 50;

/**
 * Fetch studio state from API and apply active theme, enabled plugins, and configs.
 * Concurrent calls share the same in-flight request (avoids 2x from React Strict Mode).
 * Clear is delayed so a very fast response does not set the ref to null before a second caller checks it.
 */
export async function applyStudioStateFromApi() {
    if (studioStateFetchPromise) {
        const state = await studioStateFetchPromise;
        if (state) await applyState(state);
        return;
    }
    studioStateFetchPromise = (async () => {
        try {
            // Runtime blog state is mounted globally (public + authenticated visitors).
            // The request client is presentation-free, so this optional probe handles
            // failures locally without causing an auth redirect.
            const state = await api<StudioState>('/api/blog/studio/state');
            await applyState(state);
            return state;
        } catch (err) {
            console.warn('Could not load blog studio state:', err);
            return null;
        } finally {
            setTimeout(() => {
                studioStateFetchPromise = null;
            }, STUDIO_STATE_DEDUPE_CLEAR_MS);
        }
    })();
    await studioStateFetchPromise;
}

async function applyState(state: StudioState) {
    // Apply active theme (use activeThemeId as source of truth)
    if (state.activeThemeId) {
        setActiveTheme(state.activeThemeId);
    }

    // Apply the active theme's brand-token overrides to the blog room
    // ([data-brand-scope="blog"]). Sparse: no tokens, no CSS.
    const activeThemeRow = (state.themes || []).find((t) => t.themeId === state.activeThemeId);
    applyBlogThemeTokens((activeThemeRow?.tokens as BlogThemeTokens | null | undefined) ?? null);

    // Merge DB-stored config (classes overrides) into the active in-memory theme
    for (const t of state.themes || []) {
        const dbClasses = (t.config as Record<string, unknown> | null)?.classes as Record<string, string> | undefined;
        if (!dbClasses) continue;

        const theme = getTheme(t.themeId);
        if (!theme) continue;

        // Re-register with merged config — DB classes override built-in defaults
        registerTheme({
            ...theme,
            config: {
                ...theme.config,
                classes: { ...theme.config?.classes, ...dbClasses },
            },
        });
    }

    // Apply enabled plugins with their configurations
    for (const row of state.plugins || []) {
        const p = row as StudioPluginState;
        if (!p.enabled) continue;

        const config = (p.config || {}) as Record<string, unknown>;

        if (p.pluginId === 'content-injector-plugin') {
            if (hasPlugin(p.pluginId)) {
                await deactivatePlugin(p.pluginId);
            }
            const plugin = createContentInjectorPlugin({
                content: (config.content as string) ?? '',
                position: (config.position as 'beginning' | 'end' | 'random') ?? 'end',
                contentTypes: (config.contentTypes as string[]) ?? [],
                priority: (config.priority as number) ?? 10,
                enabled: true,
            });
            registerPlugin(plugin);
        }

        // Add similar handling for other plugins here in the future

        // Activate the plugin
        await activatePlugin(p.pluginId);
    }
}

/** Registers the themes, then loads what the studio saved and applies it. */
export async function initBlogSystem() {
    initOttablog({ defaultThemeId: 'default' });
    await applyStudioStateFromApi();
}
