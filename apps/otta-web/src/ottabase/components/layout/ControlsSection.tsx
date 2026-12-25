import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { OrganizationSwitcher } from '@/components/OrganizationSwitcher';
import { useAppBrand } from '@/hooks/useAppBrand';
import { api } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { i18nConfig } from '@/ottabase/config/i18n.config';
import { organizationIdAtom } from '@/ottabase/state/appState';
import { PLATFORM_ORG_SENTINEL } from '@ottabase/config';
import { DarkModeToggle, useLocalStorage } from '@ottabase/ui';
import { useSetAtom } from 'jotai';

function useOrganizationSelection() {
    const [currentOrgId, setCurrentOrgId] = useLocalStorage<string | undefined>('ottabase.current-org-id', undefined);
    const setOrganizationId = useSetAtom(organizationIdAtom);
    const { refreshSession } = useSession();

    const setOrganization = (orgId: string) => {
        // Apply locally for instant UI feedback... (the sentinel makes the api
        // client send x-org-id: platform, which the worker honors for platform
        // admins as explicit NULL-org scope — the platform's own blog etc.)
        setCurrentOrgId(orgId);
        setOrganizationId(orgId);
        // ...and persist server-side (membership-validated) so a REAL org choice survives
        // across sessions and devices. Platform scope maps to CLEARING the active org — the
        // sentinel is not an organization and would fail membership validation — which also
        // means it has no cross-device persistence; useSession's sync effect (lib/auth.ts,
        // resolveEffectiveOrgId) keeps it sticky client-side instead, using the localStorage
        // value set above, so the session's post-clear fallback org (the earliest membership)
        // does not immediately overwrite the selection once refreshSession() re-reads it.
        // Once the server has accepted the switch, refresh the cached session snapshot:
        // org-dependent UI (e.g. the Admin link, rendered from session permissions)
        // must track the new org without requiring a /admin visit or reload.
        const activeOrganizationId = orgId === PLATFORM_ORG_SENTINEL ? null : orgId;
        void api('/api/users/me', { method: 'PATCH', body: { activeOrganizationId } })
            .then(() => refreshSession())
            .catch(() => {});
    };

    return { currentOrgId, setOrganization };
}

/** Which organization you are working in. In the header from md up; on a phone it is in the menu (`MenuControls`). */
export function WorkspaceSwitcher({ compact }: { compact?: boolean }) {
    const { isAuthenticated } = useSession();
    const { currentOrgId, setOrganization } = useOrganizationSelection();
    if (!isAuthenticated) return null;
    return <OrganizationSwitcher currentOrgId={currentOrgId} onOrgChange={setOrganization} compact={compact} />;
}

/** The same controls at the foot of the phone menu, with their words: what a narrow header has no room for is here. */
export function MenuControls() {
    const { canSwitchScheme } = useAppBrand();
    return (
        <div className="flex flex-col gap-2 border-t p-3 md:hidden">
            <div className="empty:hidden [&_button]:w-full">
                <WorkspaceSwitcher />
            </div>
            <div className="flex items-center justify-between">
                <LanguageSwitcher languages={i18nConfig.enabledLanguages} />
                {canSwitchScheme && <DarkModeToggle type="button" />}
            </div>
        </div>
    );
}

export function ControlsSection() {
    const { canSwitchScheme } = useAppBrand();
    return (
        <div className="flex items-center gap-0.5">
            {/* Each yields its place on a narrow header (BrandHeaders names the container) and is in the phone menu too */}
            {canSwitchScheme && (
                <span className="inline-flex @max-[20rem]/header:hidden">
                    <DarkModeToggle type="button" />
                </span>
            )}
            <span className="hidden sm:inline-flex">
                <LanguageSwitcher languages={i18nConfig.enabledLanguages} showLabel={false} />
            </span>
            <span className="hidden md:inline-flex">
                <WorkspaceSwitcher compact />
            </span>
        </div>
    );
}
