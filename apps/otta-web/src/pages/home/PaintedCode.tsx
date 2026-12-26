type Paint = 'string' | 'keyword' | 'literal' | 'title' | 'attr' | 'comment';
type Piece = readonly [text: string, paint?: Paint];

/** In the order of the groups below: a string, a word of the language, a value, a class, a call, a field. */
const TS_PAINTS: Paint[] = ['string', 'keyword', 'literal', 'title', 'title', 'attr'];
const TS =
    /('[^']*')|\b(export|class|extends|static|protected|async|return|const)\b|\b(true|false|this)\b|\b([A-Z]\w*)|\b(\w+)(?=\()|\b(\w+)(?=:)/g;

function ts(code: string): Piece[] {
    const pieces: Piece[] = [];
    let at = 0;
    for (const match of code.matchAll(TS)) {
        pieces.push(
            [code.slice(at, match.index)],
            [match[0], TS_PAINTS[match.slice(1).findIndex((group) => group !== undefined)]],
        );
        at = match.index + match[0].length;
    }
    return [...pieces, [code.slice(at)]];
}

/** The program, what it is told to do, then where. `&&` starts the next one. */
function shell(code: string): Piece[] {
    let word = 0;
    return code.split(/(\s+)/).map((text): Piece => {
        if (!text.trim()) return [text];
        if (text === '&&') {
            word = 0;
            return [text, 'comment'];
        }
        word += 1;
        return [text, word === 1 ? 'title' : word === 2 ? 'keyword' : text.startsWith('https:') ? 'string' : undefined];
    });
}

/**
 * The few lines of code on this page, in the colours every other code block has (`--syntax-*`). Those come from the
 * highlighter; loading it, with its twelve languages, for eight short pieces would make the landing page wait.
 */
export function PaintedCode({ code, language }: { code: string; language: 'ts' | 'shell' }) {
    return (language === 'ts' ? ts(code) : shell(code)).map(([text, paint], index) =>
        paint ? (
            <span key={index} style={{ color: `var(--syntax-${paint})` }}>
                {text}
            </span>
        ) : (
            text
        ),
    );
}
