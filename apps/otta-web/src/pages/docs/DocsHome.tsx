import { listPages } from '@ottabase/docs';
import { Link } from '@tanstack/react-router';
import { docsConfig } from './docs.config';
import { GUIDES, JOBS } from './docs-outline';
import './docs.css';

type Entry = ReturnType<typeof listPages>[number];

const entries = listPages(docsConfig.sources);
const guideGroups = new Set([...GUIDES.map(({ group }) => group), docsConfig.sources[0]?.label]);
const guide = new Map(entries.filter(({ group }) => guideGroups.has(group)).map((entry) => [entry.page.slug, entry]));

const jobs = JOBS.map((job) => ({ ...job, pages: job.pages.flatMap((slug) => guide.get(slug) ?? []) }));
const inJobs = new Set<string>(JOBS.flatMap(({ pages }) => pages));
const subjects = [...guide.values()].filter(({ page }) => !inJobs.has(page.slug));

const packages = new Map<string, Entry[]>();
for (const entry of entries) {
    if (!guideGroups.has(entry.group)) packages.set(entry.group, [...(packages.get(entry.group) ?? []), entry]);
}
const packageCount = [...packages.values()].flat().length;

/** The front page: three jobs on one line, in the order people do them, and then everything there is, by name. */
export function DocsHome() {
    return (
        <div className="docs-home">
            <header>
                <h1>Docs</h1>
                <p>
                    Guides to build and run an app on Ottabase, and the manual of each of its {packageCount} packages.
                </p>
            </header>

            <ol className="docs-home__jobs">
                {jobs.map(({ title, text, pages: [first, ...then] }) => (
                    <li key={title}>
                        <svg viewBox="0 0 96 48" aria-hidden="true">
                            <path d="M0 46h34c21 0 33-12 33-24S59 2 49 2 31 10 31 22s12 24 33 24h32" pathLength={1} />
                        </svg>
                        {first && (
                            <Link to={`/docs/${first.slug}`} className="docs-home__job">
                                <strong>{title}</strong>
                                <span>{text}</span>
                                <em>{first.page.title}</em>
                            </Link>
                        )}
                        <ul>
                            {then.map(({ slug, page }) => (
                                <li key={slug}>
                                    <Link to={`/docs/${slug}`}>{page.title}</Link>
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ol>

            <h2>By subject</h2>
            <Rows entries={subjects} />

            <h2>Packages</h2>
            {[...packages].map(([label, group]) => (
                <section key={label} aria-label={label} className="docs-home__group">
                    <h3>{label}</h3>
                    <Rows entries={group} code />
                </section>
            ))}
        </div>
    );
}

function Rows({ entries, code }: { entries: Entry[]; code?: boolean }) {
    return (
        <ul className="docs-home__rows" data-code={code || undefined}>
            {entries.map(({ slug, page }) => (
                <li key={slug}>
                    <Link to={`/docs/${slug}`}>
                        <strong>{page.title}</strong>
                        {page.description && <span>{page.description}</span>}
                    </Link>
                </li>
            ))}
        </ul>
    );
}
