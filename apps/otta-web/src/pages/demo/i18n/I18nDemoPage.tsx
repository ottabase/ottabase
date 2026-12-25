/**
 * Languages demo: a note that changes language as you read it, where each word of it was found, and the three places
 * that agree on the language.
 */
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import appEnglish from '@/locales/en/app.json';
import { i18nConfig } from '@/ottabase/config/i18n.config';
import { languageAtom } from '@/ottabase/state/appState';
import { languageNames, resources, Trans, useTranslation, type SupportedLanguage } from '@ottabase/i18n/react';
import { Button, Checkbox, Input, Spinner, ToggleGroup, ToggleGroupItem, cn } from '@ottabase/ui';
import { formatDateForUser, formatNumberForUser } from '@ottabase/utils/timezone';
import { useAtom } from 'jotai';
import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';

const LANGUAGES = i18nConfig.enabledLanguages;

/** The language being read: "en" also when the browser asked for "en-IN". */
function useLanguage(): [SupportedLanguage, (language: SupportedLanguage) => void] {
    const { i18n } = useTranslation('common');
    const current = LANGUAGES.find((language) => i18n.language?.startsWith(language)) ?? i18nConfig.fallbackLanguage;
    return [current, (language) => void i18n.changeLanguage(language)];
}

function LanguageChoice({
    value,
    onChange,
    codes = false,
    label,
}: {
    value: string;
    onChange: (language: SupportedLanguage) => void;
    codes?: boolean;
    label: string;
}) {
    return (
        <ToggleGroup
            type="single"
            value={value}
            onValueChange={(next) => next && onChange(next as SupportedLanguage)}
            aria-label={label}
        >
            {LANGUAGES.map((language) => (
                <ToggleGroupItem
                    key={language}
                    className="max-sm:px-2"
                    value={language}
                    lang={language}
                    aria-label={codes ? languageNames[language] : undefined}
                >
                    {codes ? language : languageNames[language]}
                </ToggleGroupItem>
            ))}
        </ToggleGroup>
    );
}

// ── A note ───────────────────────────────────────────────────

/** A sentence whose words arrive one after another when the language changes, and only then. */
function Words({ text, language, from = 0 }: { text: string; language: string; from?: number }) {
    return text.split(' ').map((word, index) => (
        <span key={`${language}-${index}`}>
            {index > 0 && ' '}
            <span
                className="inline-block duration-slow ease-theme fill-mode-backwards motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2"
                style={{ animationDelay: `${(from + index) * 28}ms` }}
            >
                {word}
            </span>
        </span>
    ));
}

type Saving = 'no' | 'busy' | 'done';

function Note() {
    const { t } = useTranslation('common');
    const [language, setLanguage] = useLanguage();
    const [name, setName] = useState('Cleopatra');
    const [count, setCount] = useState(3);
    const [agreed, setAgreed] = useState(false);
    const [saving, setSaving] = useState<Saving>('no');
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    const id = useId();

    const greeting = t('greeting', { name: name.trim() || '…' });
    const messages = t('messages', { count });
    const save = () => {
        setSaving('busy');
        timer.current = setTimeout(() => {
            setSaving('done');
            timer.current = setTimeout(() => setSaving('no'), 1800);
        }, 1100);
    };

    return (
        <Stage
            title="One note, four languages"
            description="Choose one, then take the messages down to a single one and watch the ending of the word."
            className="items-stretch"
            code={[
                "const { t } = useTranslation('common');",
                '',
                `t('greeting', { name: '${name}' }); // ${greeting}`,
                `t('messages', { count: ${count} }); // ${messages}`,
                '',
                '<Trans i18nKey="agreement" components={{ 1: <a href="/terms" /> }} />',
                '',
                `formatDateForUser(date, 'date', { locale: '${language}' });`,
                `formatNumberForUser(1284.5, { locale: '${language}', style: 'currency', currency: 'EUR' });`,
            ].join('\n')}
            controls={
                <>
                    <StageControl label="Name" htmlFor={`${id}-name`}>
                        <Input
                            id={`${id}-name`}
                            value={name}
                            maxLength={24}
                            onChange={(event) => setName(event.target.value)}
                            className="h-8 w-36"
                        />
                    </StageControl>
                    <StageControl label="Messages">
                        <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label="One less"
                            disabled={count === 0}
                            onClick={() => setCount(count - 1)}
                        >
                            <Minus />
                        </Button>
                        <span className="w-6 text-center tabular-nums" aria-live="polite">
                            {count}
                        </span>
                        <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label="One more"
                            disabled={count === 99}
                            onClick={() => setCount(count + 1)}
                        >
                            <Plus />
                        </Button>
                    </StageControl>
                </>
            }
        >
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-10">
                <div className="max-w-full self-start overflow-x-auto">
                    <LanguageChoice value={language} onChange={setLanguage} label="Language" />
                </div>
                <div lang={language} className="flex flex-col gap-8">
                    <div className="flex min-h-28 flex-col gap-3 sm:min-h-32">
                        <p className="text-balance break-words font-heading text-4xl font-semibold leading-tight tracking-[-0.045em] sm:text-5xl">
                            <Words text={greeting} language={language} />
                        </p>
                        <p className="text-pretty text-xl tracking-[-0.015em] text-muted-foreground">
                            <Words text={messages} language={language} from={3} />
                        </p>
                    </div>
                    <dl className="grid grid-cols-2 border-y text-sm">
                        <div className="flex flex-col gap-0.5 py-3 pr-4">
                            <dt className="sr-only">Date</dt>
                            <dd className="font-medium">
                                {formatDateForUser(new Date(), 'date', { locale: language })}
                            </dd>
                        </div>
                        <div className="flex flex-col gap-0.5 border-l py-3 pl-4">
                            <dt className="sr-only">Amount</dt>
                            <dd className="font-medium tabular-nums">
                                {formatNumberForUser(1284.5, { locale: language, style: 'currency', currency: 'EUR' })}
                            </dd>
                        </div>
                    </dl>
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                        <label htmlFor={`${id}-agree`} className="flex min-h-8 items-center gap-2.5 text-sm">
                            <Checkbox
                                id={`${id}-agree`}
                                checked={agreed}
                                onCheckedChange={(value) => setAgreed(value === true)}
                            />
                            <span>
                                <Trans
                                    i18nKey="agreement"
                                    components={{
                                        1: (
                                            <span className="font-medium underline decoration-input underline-offset-4" />
                                        ),
                                    }}
                                />
                            </span>
                        </label>
                        <div className="flex gap-2">
                            <Button
                                variant="ghost"
                                disabled={saving !== 'no' || !agreed}
                                onClick={() => setAgreed(false)}
                            >
                                {t('cancel')}
                            </Button>
                            <Button className="min-w-32" disabled={saving !== 'no' || !agreed} onClick={save}>
                                {saving === 'busy' ? <Spinner /> : saving === 'done' && <Check className="draw-in" />}
                                {t(saving === 'busy' ? 'loading' : saving === 'done' ? 'success' : 'save')}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </Stage>
    );
}

// ── Where a word comes from ──────────────────────────────────

const KEYS = ['save', 'welcome', 'app_title', 'dashboard.title'];

/** The text at "dashboard.title" in a file of words. */
const lookUp = (words: unknown, key: string): string | undefined => {
    const found = key
        .split('.')
        .reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], words);
    return typeof found === 'string' ? found : undefined;
};

function Sources() {
    const { t } = useTranslation('common');
    const [language, setLanguage] = useLanguage();
    const [key, setKey] = useState('welcome');
    const app = language === 'en' ? lookUp(appEnglish, key) : undefined;
    const pack = lookUp(resources[language].common, key);
    const layers = [
        { name: 'This app', file: `src/locales/${language}/app.json`, text: app },
        { name: 'The package', file: `@ottabase/i18n, ${language}/common.json`, text: pack },
        ...(language === i18nConfig.fallbackLanguage
            ? []
            : [
                  {
                      name: `${languageNames[i18nConfig.fallbackLanguage]}, to fall back on`,
                      file: 'both files again, in English',
                      text: lookUp(appEnglish, key) ?? lookUp(resources.en.common, key),
                  },
              ]),
    ];
    const winner = layers.findIndex(({ text }) => text !== undefined);

    return (
        <Stage
            title="Where a word comes from"
            description="The first place that has it wins. Your app can say one thing differently without copying the rest."
            className="items-stretch"
            language="json"
            code={`// src/locales/en/app.json\n${JSON.stringify(appEnglish, null, 4)}`}
            controls={
                <StageControl label="Read in">
                    <LanguageChoice codes value={language} onChange={setLanguage} label="Read in" />
                </StageControl>
            }
        >
            <div className="grid w-full items-start gap-x-16 gap-y-10 md:grid-cols-[14rem_minmax(0,1fr)]">
                <div role="group" aria-label="Key" className="-mx-3 flex flex-col gap-0.5">
                    {KEYS.map((name) => (
                        <button
                            key={name}
                            type="button"
                            aria-pressed={name === key}
                            onClick={() => setKey(name)}
                            className="flex h-9 items-center rounded-sm px-3 text-left font-mono text-[0.8125rem] text-muted-foreground transition duration-fast ease-theme hover:text-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-accent-foreground"
                        >
                            {name}
                        </button>
                    ))}
                </div>
                <div className="flex flex-col gap-6">
                    <p className="min-h-8 text-balance font-heading text-2xl font-semibold tracking-[-0.03em]">
                        {t(key as 'welcome')}
                    </p>
                    <ol className="flex flex-col">
                        {layers.map(({ name, file, text }, index) => {
                            const wins = index === winner;
                            const passed = index < winner;
                            return (
                                <li key={name} className="relative flex gap-4 pb-6 last:pb-0">
                                    {/* The line runs down through the places that did not have it, and stops */}
                                    {index < layers.length - 1 && (
                                        <span className="absolute bottom-0 left-[0.5625rem] top-5 w-0.5 overflow-hidden bg-border">
                                            <span
                                                className={cn(
                                                    'block h-full origin-top bg-primary transition-transform duration-slow ease-theme',
                                                    passed ? 'scale-y-100' : 'scale-y-0',
                                                )}
                                            />
                                        </span>
                                    )}
                                    <span
                                        className={cn(
                                            'relative z-10 grid size-5 shrink-0 place-items-center rounded-full border-2 bg-background transition-colors duration-normal',
                                            wins
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : passed
                                                  ? 'border-primary'
                                                  : 'border-input',
                                        )}
                                    >
                                        {wins && (
                                            <Check key={key + language} className="draw-in size-3" strokeWidth={3} />
                                        )}
                                    </span>
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                        <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                                            <span className="font-medium">{name}</span>
                                            <span className="font-mono text-xs text-muted-foreground">{file}</span>
                                        </p>
                                        <p
                                            className={cn(
                                                'text-sm',
                                                wins ? 'text-foreground' : 'text-muted-foreground',
                                            )}
                                        >
                                            {text === undefined ? 'Does not have it' : `“${text}”`}
                                            {text !== undefined && !wins && ', not needed'}
                                        </p>
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            </div>
        </Stage>
    );
}

// ── Three places that agree ──────────────────────────────────

const STORAGE_KEY = 'ottabase.language';

function Kept({ name, value, about, children }: { name: string; value: string; about: string; children?: ReactNode }) {
    return (
        <li className="grid gap-x-8 gap-y-2 border-b px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="flex min-w-0 flex-col gap-0.5">
                <p className="flex flex-wrap items-baseline gap-x-3 font-mono text-[0.8125rem]">
                    <span className="text-muted-foreground">{name}</span>
                    <span
                        key={value}
                        className="font-medium duration-normal ease-theme motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1"
                    >
                        {value}
                    </span>
                </p>
                <p className="text-sm text-muted-foreground">{about}</p>
            </div>
            {children && <div className="flex items-center sm:min-h-9 sm:justify-end">{children}</div>}
        </li>
    );
}

function Agreement() {
    const { i18n } = useTranslation('common');
    const [atomLanguage, setAtomLanguage] = useAtom(languageAtom);
    const [stored, setStored] = useState<string | null>(null);
    useEffect(() => setStored(localStorage.getItem(STORAGE_KEY)), [atomLanguage]);

    return (
        <Stage
            title="Three places that agree"
            description="Change it from either side and the others follow. Reload, and it is still the one you chose."
            bleed
            className="bg-card"
            code={[
                '// src/ottabase/config/i18n.config.ts',
                'export const i18nConfig = {',
                `    defaultLanguage: '${i18nConfig.defaultLanguage}',`,
                `    enabledLanguages: [${LANGUAGES.map((language) => `'${language}'`).join(', ')}],`,
                `    fallbackLanguage: '${i18nConfig.fallbackLanguage}',`,
                '};',
            ].join('\n')}
        >
            <ul>
                <Kept name="i18n.language" value={`'${i18n.language}'`} about="What t() answers in.">
                    <LanguageSwitcher languages={LANGUAGES} variant="outline" />
                </Kept>
                <Kept
                    name="languageAtom"
                    value={`'${atomLanguage}'`}
                    about="What the rest of the app reads, beside the theme and the person."
                >
                    <LanguageChoice
                        codes
                        value={atomLanguage}
                        onChange={setAtomLanguage}
                        label="Set it through the atom"
                    />
                </Kept>
                <Kept
                    name={`localStorage['${STORAGE_KEY}']`}
                    value={stored ? `'${stored}'` : 'null'}
                    about="What the next visit starts with."
                />
            </ul>
        </Stage>
    );
}

export function I18nDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="The common words come translated, your own go on top, and a change of language needs no reload." />
            <Note />
            <Sources />
            <Agreement />
            <Facts
                items={[
                    {
                        title: 'Plurals come right',
                        text: 'Write one key with _one and _other. The language decides which numbers are which.',
                    },
                    {
                        title: 'Links inside sentences',
                        text: 'Trans keeps a link in the right place, wherever that is in each language.',
                    },
                    {
                        title: 'Keys are typed',
                        text: 'The editor completes them, and a misspelt one fails the type check instead of the page.',
                    },
                    {
                        title: 'Asks the browser first',
                        text: 'A new visitor gets their browser’s language when you have it, and your default when you do not.',
                    },
                    {
                        title: 'The region is separate',
                        text: 'Someone can read English and still want dates the Indian way. Region only changes numbers and dates.',
                    },
                    {
                        title: 'Four to start with',
                        text: 'English, Spanish, French and German ship in the package. enabledLanguages says which of them you offer.',
                    },
                ]}
            />
        </div>
    );
}
