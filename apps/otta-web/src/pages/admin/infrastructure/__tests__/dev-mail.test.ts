import { describe, expect, it } from 'vitest';
import { linksIn, plainText } from '../DevMailPage';

describe('linksIn', () => {
    it('finds each link once, across the HTML and the text, with its query intact', () => {
        expect(
            linksIn({
                html: '<a href="https://app.test/verify?token=a&amp;email=b">Sign in</a> <a href=\'https://app.test/help\'>Help</a>',
                text: 'Sign in: https://app.test/verify?token=a&email=b',
            }),
        ).toEqual(['https://app.test/verify?token=a&email=b', 'https://app.test/help']);
    });

    it('takes http and https only', () => {
        expect(linksIn({ html: '<a href="javascript:alert(1)">x</a><a href="mailto:a@b.c">y</a>' })).toEqual([]);
    });
});

it('plainText keeps the words of neighbouring blocks apart', () => {
    expect(plainText('<h1>Sign in</h1><p>Hello  Mara.</p>')).toBe('Sign in Hello Mara.');
});
