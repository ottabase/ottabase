import { languageNames, supportedLanguages, useTranslation, type SupportedLanguage } from '@ottabase/i18n/react';
import {
    Button,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { Languages } from 'lucide-react';

export interface LanguageSwitcherProps {
    /** Languages to show in the switcher. If omitted, uses package supportedLanguages. Pass e.g. i18nConfig.enabledLanguages to respect app config. */
    languages?: readonly SupportedLanguage[];
    variant?: 'default' | 'ghost' | 'outline' | 'secondary';
    size?: 'default' | 'sm' | 'lg' | 'icon';
    showIcon?: boolean;
    showLabel?: boolean;
}

/**
 * LanguageSwitcher component for changing the application language
 *
 * @example
 * ```tsx
 * // Basic usage
 * <LanguageSwitcher />
 *
 * // Customized
 * <LanguageSwitcher variant="ghost" size="sm" showLabel={false} />
 * ```
 */
export function LanguageSwitcher({
    languages,
    variant = 'ghost',
    size = 'sm',
    showIcon = true,
    showLabel = true,
}: LanguageSwitcherProps) {
    const { i18n, t } = useTranslation('common');
    const currentLanguage = i18n.language as SupportedLanguage;
    const options = languages?.length ? [...languages] : supportedLanguages;

    const handleLanguageChange = (lang: SupportedLanguage) => {
        i18n.changeLanguage(lang);
    };

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant={variant}
                    size={showLabel ? size : 'icon-sm'}
                    className="gap-2"
                    aria-label={showLabel ? undefined : t('language')}
                >
                    {showIcon && <Languages size={16} />}
                    {showLabel && (languageNames[currentLanguage] || t('language'))}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[200px]">
                <DropdownMenuLabel>{t('selectLanguage')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                    value={currentLanguage}
                    onValueChange={(lang) => handleLanguageChange(lang as SupportedLanguage)}
                >
                    {options.map((lang) => (
                        <DropdownMenuRadioItem key={lang} value={lang} lang={lang}>
                            {languageNames[lang]}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
