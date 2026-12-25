import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from '@ottabase/ui';

const TEAM = ['MC', 'AE', 'JG', 'IB', 'JA', 'KH', 'AL'];

/** A portrait, drawn here so the example needs no file. */
const PORTRAIT = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#cfe6da"/><path d="M12 80c2-20 14-28 28-28s26 8 28 28" fill="#0c7951"/><circle cx="40" cy="34" r="15" fill="#f0c9a8"/><path d="M24 34c-2-18 8-24 18-23 10 0 16 8 14 20-6-2-10-6-12-11-4 6-12 9-20 14" fill="#2a1c14"/></svg>`,
)}`;

export default function AvatarExample() {
    return (
        <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-8">
            <div className="flex items-center gap-4">
                <Avatar className="size-16">
                    <AvatarImage src={PORTRAIT} alt="Marie Curie" />
                    <AvatarFallback className="text-lg">MC</AvatarFallback>
                </Avatar>
                <Avatar className="size-11">
                    <AvatarFallback className="text-sm">AE</AvatarFallback>
                </Avatar>
                <Avatar>
                    <AvatarFallback>JG</AvatarFallback>
                </Avatar>
            </div>
            <div className="flex flex-col items-start gap-4 [--card:var(--background)]">
                {(['lg', 'default', 'sm'] as const).map((size) => (
                    <AvatarGroup key={size} max={5} size={size} total={size === 'sm' ? 128 : undefined}>
                        {TEAM.map((initials) => (
                            <Avatar key={initials}>
                                <AvatarFallback>{initials}</AvatarFallback>
                            </Avatar>
                        ))}
                    </AvatarGroup>
                ))}
            </div>
        </div>
    );
}
