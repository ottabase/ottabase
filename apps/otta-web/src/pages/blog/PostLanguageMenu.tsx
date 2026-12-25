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
import { localizedPostPath } from './blogLinks';

interface TranslatedPost {
    slug: string;
    language?: string;
    baseLanguage?: string;
    baseSlug?: string;
    availableLanguages?: { code: string; name: string; nativeName?: string }[];
}

/** The languages a post can be read in. Nothing when there is only the one. */
export function PostLanguageMenu({ post, requestedLanguage }: { post: TranslatedPost; requestedLanguage: string }) {
    const languages = post.availableLanguages ?? [];
    if (languages.length <= 1) return null;

    const currentCode = post.language || requestedLanguage || post.baseLanguage || languages[0]?.code || '';
    const current = languages.find((item) => item.code === currentCode) ?? languages[0];
    const original = post.baseLanguage || languages[0]?.code;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                    aria-label={`Post language: ${current?.name ?? currentCode}`}
                >
                    <Languages className="draw-line" />
                    <span className="hidden max-w-28 truncate sm:inline">{current?.nativeName ?? current?.name}</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>Read this post in</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                    value={current?.code}
                    onValueChange={(code) =>
                        window.location.assign(localizedPostPath(post.baseSlug || post.slug, code))
                    }
                >
                    {languages.map((item) => (
                        <DropdownMenuRadioItem key={item.code} value={item.code}>
                            <span lang={item.code} className="truncate font-medium">
                                {item.nativeName ?? item.name}
                            </span>
                            <span className="ml-auto pl-3 text-xs text-muted-foreground">
                                {item.code === original
                                    ? 'Original'
                                    : item.nativeName && item.nativeName !== item.name
                                      ? item.name
                                      : ''}
                            </span>
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
