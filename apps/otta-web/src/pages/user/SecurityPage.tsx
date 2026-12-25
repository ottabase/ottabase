/**
 * /security: everything about how this person signs in, as a short checklist on one line. The headline is the verdict;
 * under it the password, an authenticator app, passkeys, recovery codes and the way to the signed-in devices. The line is
 * solid past what is in place and dashed past what is missing.
 * Changing a factor needs a recent sign-in (the server answers REAUTH_REQUIRED otherwise); the
 * page says so up front and offers to sign in again. "Two-factor on" means an authenticator app
 * OR at least one passkey, so the last of either is what an organization's policy protects.
 */
import { QrCode } from '@/components/auth/QrCode';
import { SixDigitCode } from '@/components/auth/SixDigitCode';
import { InlineName } from '@/components/InlineName';
import { RelativeTime } from '@/components/RelativeTime';
import { SettingsPage } from '@/components/SettingsPage';
import { useSession } from '@/lib/auth';
import {
    addPasskey,
    confirmTotpSetup,
    disableTotp,
    isPasskeySupported,
    regenerateRecoveryCodes,
    removePasskey,
    renamePasskey,
    startTotpSetup,
    type PasskeySummary,
} from '@/lib/auth-api';
import { rememberReturnPath } from '@/lib/auth-redirect';
import { APP_META } from '@/ottabase/config';
import { useFactors } from '@ottabase/auth/react';
import {
    Alert,
    AlertDescription,
    Button,
    ConfirmDialog,
    CopyButton,
    LoadFailed,
    Skeleton,
    StatusChip,
    cn,
    toast,
} from '@ottabase/ui';
import { formatDateForUser } from '@ottabase/utils/timezone';
import { Link, useNavigate } from '@tanstack/react-router';
import {
    Download,
    Fingerprint,
    Info,
    KeyRound,
    LifeBuoy,
    LockKeyhole,
    MonitorSmartphone,
    ShieldAlert,
    Smartphone,
    Trash2,
    type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { ChangePassword } from './PasswordCard';

type Setup = { secret: string; uri: string } | null;
type Pending = null | 'disable' | 'regenerate' | { remove: PasskeySummary };

const REQUIRED_BY_ORG = 'Required by your organization';

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
    const heading = useRef<HTMLHeadingElement>(null);
    const text = codes.join('\n');
    // The codes appear after a click elsewhere on the page: take focus there so it is heard and seen.
    useEffect(() => heading.current?.focus(), []);

    const download = () => {
        const url = URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/plain' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${APP_META.appName}-recovery-codes.txt`;
        link.click();
        // Some browsers start the download after this tick; revoking now can cancel it.
        setTimeout(() => URL.revokeObjectURL(url), 0);
    };

    return (
        <section role="region" aria-labelledby="recovery-codes-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <h2
                    id="recovery-codes-title"
                    ref={heading}
                    tabIndex={-1}
                    className="text-lg font-semibold tracking-[-0.025em] outline-hidden"
                >
                    Save your recovery codes
                </h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    Each one signs you in once when you cannot use your authenticator app or a passkey. This is the only
                    time they are shown.
                </p>
            </div>
            {/* The terminal: these are for copying, not for reading */}
            <div
                data-brand-scope="terminal"
                className="overflow-hidden rounded-xl border bg-background font-mono text-foreground"
            >
                <div className="flex items-center justify-between gap-3 border-b py-1.5 pl-4 pr-2">
                    <span className="truncate text-xs text-muted-foreground">recovery-codes.txt</span>
                    <span className="flex shrink-0 items-center font-sans">
                        <CopyButton value={text} label="recovery codes" notify>
                            Copy
                        </CopyButton>
                        <Button variant="ghost" size="sm" onClick={download}>
                            <Download className="draw-line size-3.5" />
                            Download
                        </Button>
                    </span>
                </div>
                <ol className="grid gap-x-8 gap-y-2 p-4 text-sm tabular-nums sm:grid-cols-2 sm:p-5 sm:text-[0.9375rem]">
                    {codes.map((code, index) => (
                        <li key={code} className="flex gap-4">
                            <span aria-hidden="true" className="w-5 select-none text-right text-muted-foreground">
                                {index + 1}
                            </span>
                            <span>{code}</span>
                        </li>
                    ))}
                </ol>
            </div>
            <Button className="w-fit" onClick={onDone}>
                I have saved them
            </Button>
        </section>
    );
}

/** In place, missing, or neither: something with nothing to complete. */
type StepState = 'done' | 'missing' | 'plain';

/** One thing on the line: its mark, what it is, what can be done, and whatever belongs under it. */
function Step({
    icon: Icon,
    state,
    title,
    chip,
    description,
    action,
    last = false,
    children,
}: {
    icon: LucideIcon;
    state: StepState;
    title: string;
    chip?: ReactNode;
    description: ReactNode;
    action?: ReactNode;
    last?: boolean;
    children?: ReactNode;
}) {
    return (
        <li className="relative flex gap-4 pb-10 last:pb-0 sm:gap-5">
            {!last && (
                <span
                    aria-hidden="true"
                    className={cn(
                        'absolute bottom-1.5 left-[calc(1.25rem-1px)] top-[2.875rem] border-l-2 transition-colors duration-slow ease-theme',
                        state === 'done' ? 'border-success' : 'border-input',
                        state === 'missing' && 'border-dashed',
                    )}
                />
            )}
            <span
                aria-hidden="true"
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-slow ease-theme',
                    state === 'done' && 'border-success bg-success-soft text-success-text',
                    state === 'missing' && 'border-dashed border-input text-muted-foreground',
                    state === 'plain' && 'border-input text-subtle-foreground',
                )}
            >
                <Icon className="size-[1.125rem]" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-4 pt-1.5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                        <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base font-semibold leading-snug tracking-[-0.02em]">
                            {title}
                            {chip && <span className="inline-flex tracking-normal">{chip}</span>}
                        </h2>
                        <p className="max-w-[56ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
                    </div>
                    {action && <div className="shrink-0">{action}</div>}
                </div>
                {children}
            </div>
        </li>
    );
}

const Muted = ({ children }: { children: ReactNode }) => (
    <span className="text-sm text-muted-foreground">{children}</span>
);

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function SecurityPage() {
    const navigate = useNavigate();
    const { user, logout, refreshSession } = useSession();
    const { data: factors, error: loadError, pending: loading, reload } = useFactors();
    const [setup, setSetup] = useState<Setup>(null);
    const [setupError, setSetupError] = useState<string | null>(null);
    const [code, setCode] = useState('');
    const [codes, setCodes] = useState<string[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [renaming, setRenaming] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<Pending>(null);
    const codeInput = useRef<HTMLInputElement>(null);
    const checking = useRef(false);
    const [confirming, setConfirming] = useState(false);

    /**
     * Show a failure. A stale session re-reads (the alert at the top then says what to do).
     * `reread` re-reads the factors too, for a failure after which the page may no longer match
     * the server (a setup step that failed midway).
     */
    const failed = (result: { error: string; code?: string }, reread = false) => {
        if (result.code === 'REAUTH_REQUIRED') {
            void reload();
            return;
        }
        toast.error(result.error);
        if (reread || result.code === 'TWO_FACTOR_REQUIRED') void reload();
    };

    const afterChange = () => Promise.all([reload(), refreshSession()]);

    const signInAgain = async () => {
        rememberReturnPath('/security');
        await logout();
        navigate({ to: '/login', replace: true });
    };

    const beginSetup = async () => {
        setBusy(true);
        const result = await startTotpSetup();
        setBusy(false);
        if (!result.success) return failed(result, true);
        setSetup({ secret: result.secret, uri: result.uri });
        setSetupError(null);
        setCode('');
    };

    const finishSetup = async (value: string) => {
        if (checking.current) return;
        checking.current = true;
        setConfirming(true);
        setSetupError(null);
        const result = await confirmTotpSetup(value);
        checking.current = false;
        setConfirming(false);
        if (!result.success) {
            setCode('');
            codeInput.current?.focus();
            if (result.code === 'REAUTH_REQUIRED') failed(result);
            else {
                setSetupError(result.error);
                // Read the factors again: the page must show what the server now holds.
                void reload();
            }
            return;
        }
        setSetup(null);
        if (result.recoveryCodes?.length) setCodes(result.recoveryCodes);
        toast.success('Your authenticator app is on');
        await afterChange();
    };

    const runConfirmed = async () => {
        const action = confirm;
        setConfirm(null);
        if (!action) return;
        setBusy(true);
        if (action === 'disable') {
            const result = await disableTotp();
            if (result.success) {
                setCodes(null);
                toast.success('Your authenticator app is off');
            } else failed(result);
        } else if (action === 'regenerate') {
            const result = await regenerateRecoveryCodes();
            if (result.success) setCodes(result.recoveryCodes);
            else failed(result);
        } else {
            const result = await removePasskey(action.remove.id);
            if (result.success) {
                setCodes(null);
                toast.success(`Removed ${action.remove.name}`);
            } else failed(result);
        }
        setBusy(false);
        await afterChange();
    };

    const newPasskey = async () => {
        setBusy(true);
        const result = await addPasskey();
        setBusy(false);
        if ('cancelled' in result) return;
        if (!result.success) return failed(result, true);
        // The first passkey of an account with no authenticator app turns two-factor on.
        if (result.recoveryCodes?.length) setCodes(result.recoveryCodes);
        toast.success('Passkey added');
        await afterChange();
    };

    const rename = async (passkey: PasskeySummary, name: string) => {
        setRenaming(passkey.id);
        const result = await renamePasskey(passkey.id, name);
        setRenaming(null);
        if (!result.success) {
            failed(result);
            // The field opens again with what was typed
            throw new Error(result.error);
        }
        await reload();
    };

    if (!factors) {
        return (
            <SettingsPage title="Security" description="How you sign in, and what else has to agree.">
                {loadError && !loading ? (
                    <LoadFailed what="Your sign-in settings" reason={loadError} onRetry={() => void reload()} />
                ) : (
                    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Loading">
                        {[0, 1, 2, 3].map((index) => (
                            <div key={index} className="flex gap-5">
                                <Skeleton className="size-10 shrink-0 rounded-full" />
                                <div className="flex flex-1 flex-col gap-2.5 pt-2">
                                    <Skeleton className="h-4 w-40" />
                                    <Skeleton className="h-4 w-3/4" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </SettingsPage>
        );
    }

    const twoFactor = factors.twoFactor;
    const now = Date.now();
    const requiredNow = twoFactor.requiredFrom !== null && twoFactor.requiredFrom <= now;
    const requiredLater = twoFactor.requiredFrom !== null && twoFactor.requiredFrom > now;
    // Under a policy in force, the last factor cannot go: an app with no passkeys, or one passkey and no app.
    const lastFactorKept = requiredNow && (twoFactor.totp ? 1 : 0) + twoFactor.passkeys <= 1;
    // While new recovery codes are on screen, nothing else competes with saving them.
    const showingCodes = codes !== null;
    // What the server would refuse is not offered: the line at the top says what to do first.
    const stale = !factors.recentSignIn;
    const locked = stale || busy || showingCodes;
    const confined = user?.twoFactorSetupRequired === true;

    // A second step that is missing is dashed only while there is none at all: one of the two is enough.
    const missing: StepState = twoFactor.enabled ? 'plain' : 'missing';
    const codesLeft = twoFactor.recoveryCodesLeft;
    const lowOnCodes = twoFactor.enabled && codesLeft <= 2;

    const secondSteps = [
        twoFactor.totp && 'your authenticator app',
        twoFactor.passkeys > 0 && (twoFactor.passkeys === 1 ? 'your passkey' : 'one of your passkeys'),
    ].filter((step) => step !== false);
    const verdict = twoFactor.enabled
        ? {
              title: 'Two steps protect your account',
              // A passkey signs in alone (it is something you have, opened by something you are), so "only one of the two
              // stays out" is true of an account without one.
              text: twoFactor.passkeys
                  ? `After a password, a link or a social sign-in, ${secondSteps.join(' or ')} has to agree. A passkey on its own does both steps.`
                  : `After you sign in, ${secondSteps.join(' or ') || 'a second step'} has to agree. Somebody with only one of the two stays out.`,
          }
        : {
              title: 'One step protects your account',
              text: `Whoever gets past it is in. An authenticator app${factors.passkeysAvailable ? ' or a passkey' : ''} adds a second, and takes about a minute.`,
          };

    return (
        <SettingsPage title={verdict.title} description={verdict.text}>
            {(confined && !twoFactor.enabled) || requiredLater || stale ? (
                <div className="flex flex-col gap-3">
                    {confined && !twoFactor.enabled && (
                        <Alert variant="warning">
                            <ShieldAlert />
                            <AlertDescription>
                                Your organization requires a second step. Turn one on below to get back to work.
                            </AlertDescription>
                        </Alert>
                    )}

                    {requiredLater && twoFactor.requiredFrom !== null && (
                        <Alert variant="info" role="status">
                            <Info />
                            <AlertDescription>
                                Two-factor sign-in will be required from {formatDateForUser(twoFactor.requiredFrom)}.
                            </AlertDescription>
                        </Alert>
                    )}

                    {stale && (
                        <Alert variant="info" role="status">
                            <Info className="self-center" />
                            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                                <span>To add or remove a second step, sign in again first.</span>
                                <Button size="sm" variant="outline" onClick={() => void signInAgain()}>
                                    Sign in again
                                </Button>
                            </AlertDescription>
                        </Alert>
                    )}
                </div>
            ) : null}

            {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}

            <ol className={cn('flex flex-col', codes && 'border-t pt-8')}>
                <Step
                    icon={LockKeyhole}
                    state="plain"
                    title="Password"
                    description="The first step, unless you sign in with Google, a link or a passkey."
                    action={<ChangePassword />}
                />

                <Step
                    icon={Smartphone}
                    state={twoFactor.totp ? 'done' : missing}
                    title="Authenticator app"
                    chip={
                        <StatusChip tone={twoFactor.totp ? 'green' : 'smoke'}>
                            {twoFactor.totp ? 'On' : 'Off'}
                        </StatusChip>
                    }
                    description="A six-digit code from an app on your phone, asked for after your password, an email link or a social sign-in."
                    action={
                        setup || showingCodes ? null : twoFactor.totp && lastFactorKept ? (
                            <Muted>{REQUIRED_BY_ORG}</Muted>
                        ) : stale ? null : twoFactor.totp ? (
                            <Button variant="outline" size="sm" disabled={locked} onClick={() => setConfirm('disable')}>
                                Turn off
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                variant={twoFactor.enabled ? 'outline' : 'default'}
                                disabled={locked}
                                onClick={() => void beginSetup()}
                            >
                                Set up
                            </Button>
                        )
                    }
                >
                    {setup && (
                        <TotpSetup
                            setup={setup}
                            code={code}
                            onCode={(value) => {
                                setCode(value);
                                if (value) setSetupError(null);
                            }}
                            onComplete={(value) => void finishSetup(value)}
                            checking={confirming}
                            error={setupError}
                            inputRef={codeInput}
                            onCancel={() => setSetup(null)}
                        />
                    )}
                </Step>

                <Step
                    icon={Fingerprint}
                    // Not missing where the site cannot do them
                    state={factors.passkeys.length > 0 ? 'done' : factors.passkeysAvailable ? missing : 'plain'}
                    title="Passkeys"
                    chip={
                        factors.passkeys.length > 0 ? (
                            <StatusChip tone="green">
                                {plural(factors.passkeys.length, 'passkey', 'passkeys')}
                            </StatusChip>
                        ) : undefined
                    }
                    description="Your fingerprint, face or device PIN. A passkey signs you in on its own, and counts as the second step."
                    action={
                        !factors.passkeysAvailable || !isPasskeySupported() || showingCodes || stale ? null : (
                            <Button variant="outline" size="sm" disabled={locked} onClick={() => void newPasskey()}>
                                Add a passkey
                            </Button>
                        )
                    }
                >
                    {!factors.passkeysAvailable ? (
                        <Muted>
                            They need a real address: a domain over https, or localhost. This site has neither.
                        </Muted>
                    ) : (
                        !isPasskeySupported() && <Muted>This browser cannot do passkeys. Try another one.</Muted>
                    )}
                    {factors.passkeys.length > 0 && (
                        <ul className="divide-y border-y">
                            {factors.passkeys.map((passkey) => (
                                <li key={passkey.id} className="flex items-center gap-3 py-2.5">
                                    <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    <div className="min-w-0 flex-1 pl-2">
                                        <InlineName
                                            value={passkey.name}
                                            placeholder="Passkey"
                                            label="Passkey name"
                                            disabled={locked}
                                            pending={renaming === passkey.id}
                                            onSave={(name) => rename(passkey, name)}
                                        />
                                        <p className="text-[0.8125rem] text-muted-foreground">
                                            Added <RelativeTime value={passkey.createdAt} />,{' '}
                                            {passkey.lastUsedAt ? (
                                                <>
                                                    used <RelativeTime value={passkey.lastUsedAt} />
                                                </>
                                            ) : (
                                                'not used yet'
                                            )}
                                        </p>
                                    </div>
                                    {lastFactorKept && !twoFactor.totp ? (
                                        <Muted>{REQUIRED_BY_ORG}</Muted>
                                    ) : stale ? null : (
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label={`Remove ${passkey.name}`}
                                            disabled={locked}
                                            onClick={() => setConfirm({ remove: passkey })}
                                        >
                                            <Trash2 className="draw-line" />
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </Step>

                {twoFactor.enabled && (
                    <Step
                        icon={LifeBuoy}
                        state={lowOnCodes ? 'missing' : 'done'}
                        title="Recovery codes"
                        chip={
                            <StatusChip tone={lowOnCodes ? 'amber' : 'green'}>
                                {codesLeft === 0 ? 'None left' : `${codesLeft} left`}
                            </StatusChip>
                        }
                        description={
                            lowOnCodes
                                ? 'Make new ones before these run out. Each works once, when you cannot use your app or a passkey.'
                                : 'Each one works once, when you cannot use your app or a passkey. Keep them somewhere other than your phone.'
                        }
                        action={
                            showingCodes || stale ? null : (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={locked}
                                    onClick={() => setConfirm('regenerate')}
                                >
                                    New codes
                                </Button>
                            )
                        }
                    />
                )}

                {!confined && (
                    <Step
                        icon={MonitorSmartphone}
                        state="plain"
                        last
                        title="Signed-in devices"
                        description="See where you are signed in, and sign out of the ones you do not know."
                        action={
                            <Button variant="outline" size="sm" asChild>
                                <Link to="/sessions">Review</Link>
                            </Button>
                        }
                    />
                )}
            </ol>

            <ConfirmDialog
                open={confirm !== null}
                onOpenChange={(open) => !open && setConfirm(null)}
                title={
                    confirm === 'disable'
                        ? 'Turn off the authenticator app?'
                        : confirm === 'regenerate'
                          ? 'Make new recovery codes?'
                          : 'Remove this passkey?'
                }
                description={
                    confirm === 'disable'
                        ? 'It will no longer be asked for. If it is your only second step, two-factor sign-in turns off and your recovery codes stop working.'
                        : confirm === 'regenerate'
                          ? 'Your current recovery codes stop working at once.'
                          : 'It will no longer sign you in. You can add it again later.'
                }
                confirmLabel={
                    confirm === 'disable' ? 'Turn off' : confirm === 'regenerate' ? 'Make new codes' : 'Remove'
                }
                tone="destructive"
                onConfirm={() => void runConfirmed()}
            />
        </SettingsPage>
    );
}

/** Pairing an authenticator app: scan, or type the key, then prove it with the first code. */
function TotpSetup({
    setup,
    code,
    onCode,
    onComplete,
    checking,
    error,
    inputRef,
    onCancel,
}: {
    setup: { secret: string; uri: string };
    code: string;
    onCode: (value: string) => void;
    onComplete: (value: string) => void;
    checking: boolean;
    error: string | null;
    inputRef: Ref<HTMLInputElement>;
    onCancel: () => void;
}) {
    return (
        <div className="flex flex-col gap-6 rounded-xl border bg-background p-5 sm:flex-row sm:gap-8 sm:p-6">
            <div className="flex shrink-0 flex-col items-start gap-3">
                <QrCode value={setup.uri} label="QR code for your authenticator app" />
                {/* On a phone the app is on this device: open it instead of scanning. */}
                <a
                    href={setup.uri}
                    className="rounded-sm text-sm font-medium text-foreground underline decoration-input underline-offset-4 md:hidden"
                >
                    Open in authenticator app
                </a>
            </div>
            <ol className="flex min-w-0 flex-1 flex-col gap-6">
                <li className="flex flex-col gap-1.5">
                    <h3 className="text-sm font-semibold">1. Scan the square</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                        Add an account in Google Authenticator, 1Password, Authy or another app, and point it here.
                    </p>
                    <details className="group text-sm">
                        <summary className="w-fit cursor-pointer rounded-sm font-medium text-muted-foreground hover:text-foreground">
                            Cannot scan it?
                        </summary>
                        <div className="mt-2 flex flex-col gap-1.5">
                            <span className="text-muted-foreground">Type this key into the app instead:</span>
                            <span className="inline-flex w-fit max-w-full items-center gap-1 rounded-md border bg-card pl-2.5">
                                <code className="break-all py-1.5 font-mono text-[0.8125rem]">
                                    {setup.secret.replace(/(.{4})/g, '$1 ').trim()}
                                </code>
                                <CopyButton value={setup.secret} label="setup key" className="size-8 shrink-0" />
                            </span>
                        </div>
                    </details>
                </li>
                <li className="flex flex-col gap-2.5">
                    <h3 className="text-sm font-semibold">2. Type the code it shows</h3>
                    <SixDigitCode
                        value={code}
                        onChange={onCode}
                        onComplete={onComplete}
                        inputRef={inputRef}
                        errorId={error ? 'setup-code-error' : undefined}
                        busy={checking}
                        autoFocus
                    />
                    {error && (
                        <p id="setup-code-error" role="alert" className="text-sm text-destructive-text">
                            {error}
                        </p>
                    )}
                </li>
                <Button variant="ghost" size="sm" className="-ml-3 w-fit" onClick={onCancel}>
                    Cancel
                </Button>
            </ol>
        </div>
    );
}
