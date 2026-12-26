type UnsubscribeState =
    | { state: 'ask' | 'back' | 'kept'; address: string; /** The list, or `*` for every mail. */ list: string }
    | {
          state: 'done';
          address: string;
          list: string;
          /** They left by this link, so they may undo it. */ undo: boolean;
      }
    | { state: 'invalid' };

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** "a…@example.com": enough for its owner to recognise, not enough for someone the mail was forwarded to. */
function shorten(address: string): string {
    const at = address.lastIndexOf('@');
    return at < 1 ? address : `${address[0]}…${address.slice(at)}`;
}

/** "campaigns:product-news" reads "product news": what stands before the colon is the package that keeps the list. */
const nameOf = (list: string) => list.replace(/^[^:]+:/, '').replace(/[-_]+/g, ' ');

const LEAVE = '<form method="post"><button type="submit">Unsubscribe</button></form>';
const UNDO =
    '<form method="post"><input type="hidden" name="undo" value="1"><button type="submit" class="quiet">It was a mistake, keep them coming</button></form>';

function wordsFor(page: UnsubscribeState): { title: string; text: string; form?: string } {
    if (page.state === 'invalid') {
        return {
            title: 'This link does not work',
            text: 'It may be cut off or come from another app. Use the link at the end of a newer email.',
        };
    }
    const who = `<b>${escape(shorten(page.address))}</b>`;
    const what = page.list === '*' ? 'emails like this' : `${escape(nameOf(page.list))} emails`;
    switch (page.state) {
        case 'ask':
            return { title: 'Stop these emails?', text: `${who} will get no more ${what}.`, form: LEAVE };
        case 'done':
            return {
                title: 'You are unsubscribed',
                text: `${who} gets no more ${what}. You can close this page.`,
                form: page.undo ? UNDO : undefined,
            };
        case 'back':
            return { title: 'You are back on the list', text: `${who} gets ${what} again.` };
        case 'kept':
            return {
                title: 'This page cannot put you back',
                text: `${who} was also taken off for another reason, such as an email that came back. Write to the sender to get ${what} again.`,
            };
    }
}

const STYLE = `
:root{color-scheme:light dark;--page:hsl(150 14% 95.6%);--sheet:#fff;--ink:hsl(158 30% 7%);--quiet:hsl(154 8% 36%);--line:hsl(150 13% 87%);--brand:hsl(157 82% 26%);--press:hsl(158 84% 21%);--on:#fff}
@media(prefers-color-scheme:dark){:root{--page:hsl(156 22% 5.2%);--sheet:hsl(154 18% 8.4%);--ink:hsl(150 20% 93%);--quiet:hsl(152 7% 62%);--line:hsl(154 12% 16%);--brand:hsl(155 54% 47%);--press:hsl(154 62% 57%);--on:hsl(157 70% 6%)}}
*{box-sizing:border-box;margin:0}
body{min-height:100dvh;display:grid;place-items:center;padding:1.5rem;background:var(--page);color:var(--ink);font:1rem/1.6 Inter,ui-sans-serif,system-ui,sans-serif}
main{width:100%;max-width:27rem;padding:2rem 2rem 2.25rem;background:var(--sheet);border:1px solid var(--line);border-radius:1rem}
h1{font:600 1.75rem/1.15 Sora,Inter,ui-sans-serif,system-ui,sans-serif;letter-spacing:-.035em;text-wrap:balance}
p{margin-top:.75rem;color:var(--quiet);overflow-wrap:anywhere}
b{font-weight:600;color:var(--ink)}
button{margin-top:1.5rem;min-height:2.75rem;padding:0 1.25rem;border:0;border-radius:.5rem;background:var(--brand);color:var(--on);font:inherit;font-weight:600;font-size:.9375rem;line-height:1;cursor:pointer;transition:background 120ms,transform 120ms}
button:hover{background:var(--press)}button:active{transform:scale(.975)}
.quiet{background:none;color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)}.quiet:hover{background:var(--page)}
button:focus-visible{outline:2px solid var(--brand);outline-offset:3px}
@media(prefers-reduced-motion:reduce){button{transition:none}}
`;

/** What a person sees at the unsubscribe link. It carries its own style, runs no script and posts to itself only. */
export function unsubscribePage(page: UnsubscribeState): Response {
    const { title, text, form = '' } = wordsFor(page);
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p>${text}</p>
${form}
</main>
</body>
</html>`;
    return new Response(html, {
        status: page.state === 'invalid' ? 400 : 200,
        headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'referrer-policy': 'no-referrer',
            'x-content-type-options': 'nosniff',
            'content-security-policy':
                "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        },
    });
}
