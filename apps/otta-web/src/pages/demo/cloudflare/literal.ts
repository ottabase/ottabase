/** Text as a string in the code beside a demo, whatever quotes it has in it. */
export const literal = (text: string) =>
    `'${JSON.stringify(text).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
