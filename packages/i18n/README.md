# @ottabase/i18n

Shows the app's words in the reader's language. It is i18next, set up with English, Spanish, French and German, and with
the most common words already translated.

Dates, numbers and time zones are not part of it. See the [time zone guide](../../docs/TIMEZONE_GUIDE.md).

## Install

```bash
pnpm --filter ./apps/my-app add "@ottabase/i18n@workspace:*"
```

otta-web already has it, with the provider in `src/providers/Providers.tsx`.

## Quick example

```tsx
import { useTranslation } from '@ottabase/i18n/react';

export function SaveButton() {
    const { t, i18n } = useTranslation();
    return (
        <button lang={i18n.language} type="submit">
            {t('save')}
        </button>
    );
}
```

## Add words of your own

Write a file for each language, such as `src/locales/en/app.json`, and give them to the provider:

```tsx
import { I18nProvider } from '@ottabase/i18n/react';
import type { ReactNode } from 'react';

const resources = {
    en: { common: { invoice: { sent: 'Sent to {{name}}' } } },
    es: { common: { invoice: { sent: 'Enviada a {{name}}' } } },
};

export const Languages = ({ children }: { children: ReactNode }) => (
    <I18nProvider defaultLanguage="en" resources={resources}>
        {children}
    </I18nProvider>
);
```

They are laid over the package's own, so a word with the same name replaces it. Tell TypeScript about them once, in the
same file, and `t('invoice.sent', { name: 'Acme' })` is checked like the rest:

```typescript
type Words = (typeof resources)['en']['common'];

declare module '@ottabase/i18n/react' {
    interface AppWords extends Words {}
}
```

A word that is not there in the reader's language is shown in the fallback language.

## Choose the languages

The language is the one the reader chose before, or else that of their browser, or else `defaultLanguage`.
`supportedLngs={['en', 'es']}` leaves the others out. In otta-web both come from `ottabase/locale.ts`, which the Worker
uses too.

Let people change it with `i18n.changeLanguage('es')`. The choice is kept in the browser, under `ottabase.language`.
otta-web has a `LanguageSwitcher`, and keeps the choice with the person's account.

## Use it outside React

```typescript
import { i18n, initI18n } from '@ottabase/i18n';

await initI18n({ defaultLanguage: 'en' });
console.log(i18n.t('welcome'));
```

## Add a language to the package

In `packages/i18n/src`, add `locales/it/common.json` with every key of the English file, then list it in `resources`,
`supportedLanguages` and `languageNames` in `config.ts`.

## Reference

### Entry points

| Import                 | Holds                                                                  |
| ---------------------- | ---------------------------------------------------------------------- |
| `@ottabase/i18n`       | `initI18n`, `i18n`, `supportedLanguages`, `languageNames`, `resources` |
| `@ottabase/i18n/react` | `I18nProvider`, `useTranslation`, `Trans`, and most of the above       |

### Options of `I18nProvider` and `initI18n`

| Option               | Meaning                                                  | Default                    |
| -------------------- | -------------------------------------------------------- | -------------------------- |
| `defaultLanguage`    | When neither the reader nor the browser says one we have | None                       |
| `supportedLngs`      | The languages of this app                                | All four                   |
| `fallbackLng`        | For words that are missing                               | `defaultLanguage`, or `en` |
| `resources`          | Your own words                                           | None                       |
| `lookupLocalStorage` | Where the choice is kept                                 | `ottabase.language`        |
| `debug`              | Tells in the console what it does                        | `false`                    |
| `fallback`           | What to show until it is ready. Provider only            | Nothing                    |

## Limits

- `resources` are read once, at the start. A later change does nothing.
- The components of the other packages speak English.
