import { Avatar, AvatarFallback, AvatarImage, cn } from '@ottabase/ui';
import { getInitials } from '@ottabase/utils/string';

export interface PersonLike {
    name?: string | null;
    email?: string | null;
    image?: string | null;
}

/** The two letters that stand for a picture: of the name, or of the address where there is no name. */
export const initials = ({ name, email }: PersonLike) => getInitials(name?.trim() || email, '?');

/** What to call someone: accounts can exist without a name, and then the address is the name. */
export const personName = ({ name, email }: PersonLike) => name?.trim() || email || 'Someone without a name';

export function PersonAvatar({ person, className }: { person: PersonLike; className?: string }) {
    return (
        <Avatar className={cn('size-8', className)}>
            <AvatarImage src={person.image || undefined} alt="" />
            <AvatarFallback className="text-xs">{initials(person)}</AvatarFallback>
        </Avatar>
    );
}
