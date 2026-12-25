/** The languages a blog is written in: one is where posts begin, the others are what they can be translated into. */
import { useApiMutation } from '@ottabase/ottaorm/client';
import { COMMON_BLOG_LANGUAGES, type BlogLanguage, type BlogLanguageConfig } from '@ottabase/ottablog';
import {
    Button,
    Field,
    FieldContent,
    FieldDescription,
    FieldLabel,
    Input,
    NativeSelect,
    NativeSelectOption,
    PageSection,
    RadioGroup,
    RadioGroupItem,
    Switch,
} from '@ottabase/ui';
import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Props {
    config: BlogLanguageConfig;
    onSaved?: () => void;
}

const OWN = 'own';
/** A field that is text until it is touched: the list reads as a list and is still edited in place. */
const QUIET =
    'border-transparent bg-transparent px-2 shadow-none hover:border-input focus:bg-card placeholder:text-faint-foreground';

export function BlogLanguageSettingsCard({ config, onSaved }: Props) {
    const [languages, setLanguages] = useState<BlogLanguage[]>(config.supportedLanguages);
    const [defaultLanguage, setDefaultLanguage] = useState(config.defaultLanguage);
    const [fallbackToDefault, setFallbackToDefault] = useState(config.fallbackToDefault);
    const [saveError, setSaveError] = useState<string | null>(null);
    const mutation = useApiMutation<
        BlogLanguageConfig,
        { defaultLanguage: string; supportedLanguages: BlogLanguage[]; fallbackToDefault: boolean }
    >({
        endpoint: '/api/blog/studio/languages',
        method: 'POST',
        invalidateEntities: ['blog_settings', 'blog_translations'],
        mutationOptions: {
            onSuccess: () => {
                setSaveError(null);
                onSaved?.();
            },
            onError: (error) =>
                setSaveError(error instanceof Error ? error.message : 'It was not saved. Try again in a moment.'),
        },
    });

    const reset = () => {
        setLanguages(config.supportedLanguages);
        setDefaultLanguage(config.defaultLanguage);
        setFallbackToDefault(config.fallbackToDefault);
        setSaveError(null);
    };
    // The page above rebuilds its fallback config on every render, so what it says is compared, not which object it is
    const stored = JSON.stringify([config.supportedLanguages, config.defaultLanguage, config.fallbackToDefault]);
    useEffect(reset, [stored]); // eslint-disable-line react-hooks/exhaustive-deps

    const changed = JSON.stringify([languages, defaultLanguage, fallbackToDefault]) !== stored;
    const incomplete = languages.some((item) => !item.code.trim() || !item.name.trim());

    const add = (choice: string) => {
        if (choice === OWN) {
            setLanguages((items) => [...items, { code: '', name: '', nativeName: '' }]);
            return;
        }
        const language = COMMON_BLOG_LANGUAGES.find((item) => item.code === choice);
        if (!language || languages.some((item) => item.code === language.code)) return;
        setLanguages((items) => [...items, { ...language }]);
    };
    const update = (index: number, key: keyof BlogLanguage, value: string) => {
        if (key === 'code' && languages[index].code === defaultLanguage) setDefaultLanguage(value);
        setLanguages((items) => items.map((item, at) => (at === index ? { ...item, [key]: value } : item)));
    };
    const save = () => mutation.mutate({ defaultLanguage, supportedLanguages: languages, fallbackToDefault });

    return (
        <PageSection
            split
            title="Languages"
            description="Posts start in the one marked first. Every other one can hold a translation of each post."
        >
            <div className="flex flex-col gap-6">
                <div>
                    <RadioGroup
                        value={defaultLanguage}
                        onValueChange={setDefaultLanguage}
                        aria-label="The language posts start in"
                        className="flex flex-col gap-0 divide-y border-y"
                    >
                        {languages.map((item, index) => {
                            const first = item.code === defaultLanguage;
                            return (
                                <div key={index} className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 py-2">
                                    <RadioGroupItem
                                        value={item.code}
                                        disabled={!item.code}
                                        aria-label={`Start posts in ${item.name || 'this language'}`}
                                    />
                                    <Input
                                        aria-label={`Name of language ${index + 1}`}
                                        placeholder="Name"
                                        autoFocus={!item.code && !item.name}
                                        value={item.name}
                                        onChange={(event) => update(index, 'name', event.target.value)}
                                        className={`min-w-0 flex-1 font-medium ${QUIET}`}
                                    />
                                    <Input
                                        aria-label={`${item.name || `Language ${index + 1}`}, in its own script`}
                                        placeholder="In its own script"
                                        lang={item.code || undefined}
                                        value={item.nativeName ?? ''}
                                        onChange={(event) => update(index, 'nativeName', event.target.value)}
                                        className={`min-w-0 flex-1 text-muted-foreground max-sm:order-last max-sm:ml-6 max-sm:basis-full ${QUIET}`}
                                    />
                                    <Input
                                        aria-label={`Code of ${item.name || `language ${index + 1}`}`}
                                        placeholder="en"
                                        spellCheck={false}
                                        value={item.code}
                                        onChange={(event) => update(index, 'code', event.target.value.trim())}
                                        className={`w-20 font-mono text-[0.8125rem] ${QUIET}`}
                                    />
                                    <span className="w-9 shrink-0 text-right text-xs font-medium text-accent-foreground">
                                        {first ? (
                                            'First'
                                        ) : (
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                aria-label={`Remove ${item.name || 'this language'}`}
                                                className="text-muted-foreground"
                                                onClick={() =>
                                                    setLanguages((items) => items.filter((_, at) => at !== index))
                                                }
                                            >
                                                <Trash2 className="draw-line" />
                                            </Button>
                                        )}
                                    </span>
                                </div>
                            );
                        })}
                    </RadioGroup>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                        <NativeSelect
                            aria-label="Add a language"
                            value=""
                            onChange={(event) => add(event.target.value)}
                        >
                            <NativeSelectOption value="">Add a language</NativeSelectOption>
                            {COMMON_BLOG_LANGUAGES.filter(
                                (item) => !languages.some((current) => current.code === item.code),
                            ).map((item) => (
                                <NativeSelectOption key={item.code} value={item.code}>
                                    {item.name}
                                </NativeSelectOption>
                            ))}
                            <NativeSelectOption value={OWN}>One that is not listed</NativeSelectOption>
                        </NativeSelect>
                        <p className="text-[0.8125rem] text-muted-foreground">
                            The code goes in addresses: <code className="font-mono">en</code>,{' '}
                            <code className="font-mono">ml</code>, <code className="font-mono">pt-BR</code>.
                        </p>
                    </div>
                </div>

                <Field orientation="horizontal">
                    <FieldContent>
                        <FieldLabel htmlFor="blog-language-fallback">
                            Show the first language when there is no translation
                        </FieldLabel>
                        <FieldDescription>Off, a post without one is not found in that language.</FieldDescription>
                    </FieldContent>
                    <Switch
                        id="blog-language-fallback"
                        checked={fallbackToDefault}
                        onCheckedChange={setFallbackToDefault}
                    />
                </Field>

                {saveError && (
                    <p className="text-sm text-destructive-text" role="alert">
                        {saveError}
                    </p>
                )}
                {(changed || mutation.isPending) && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            onClick={save}
                            loading={mutation.isPending}
                            disabled={incomplete || languages.length === 0}
                        >
                            Save languages
                        </Button>
                        <Button type="button" variant="ghost" onClick={reset} disabled={mutation.isPending}>
                            Undo changes
                        </Button>
                        {incomplete && (
                            <p className="text-sm text-muted-foreground">Each language needs a name and a code.</p>
                        )}
                    </div>
                )}
            </div>
        </PageSection>
    );
}
