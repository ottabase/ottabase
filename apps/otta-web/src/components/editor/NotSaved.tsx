/** The words of a save bar, the same on every page: "Not saved yet: name, colour and shape". */
export function NotSaved({ changes }: { changes: string[] }) {
    const said = changes.length > 4 ? [...changes.slice(0, 3), `${changes.length - 3} more`] : changes;
    return (
        <>
            Not saved yet:{' '}
            <strong className="font-medium">
                {said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}
            </strong>
        </>
    );
}
