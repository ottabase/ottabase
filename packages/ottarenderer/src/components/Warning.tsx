import { Inline } from '../inline';
import type { BlockRenderer } from '../types';

export interface WarningData {
    title?: string;
    message?: string;
}

/** A callout the reader should not skip: a notice whose top edge rises into a peak around the mark. */
const Warning: BlockRenderer<WarningData> = ({ data }) => {
    if (!data?.title && !data?.message) return null;
    return (
        <aside className="otta-warning not-prose" role="note">
            <span className="otta-warning__icon" aria-hidden="true">
                <svg viewBox="0 0 60 38">
                    {/* Closed 3px lower than its feet: that part covers the notice's own border */}
                    <path
                        stroke="none"
                        d="M0 36C9 36 12 33.5 14.5 29L26.5 7C28 4.3 32 4.3 33.5 7L45.5 29C48 33.5 51 36 60 36V39H0Z"
                    />
                    <path
                        fill="none"
                        d="M0 36C9 36 12 33.5 14.5 29L26.5 7C28 4.3 32 4.3 33.5 7L45.5 29C48 33.5 51 36 60 36"
                    />
                    <path data-mark="" d="M30 15V23.5" />
                    <path data-mark="" d="M30 29.6V29.65" />
                </svg>
            </span>
            <div className="otta-warning__body">
                {data.title && (
                    <p className="otta-warning__title">
                        <Inline html={data.title} />
                    </p>
                )}
                {data.message && (
                    <p className="otta-warning__text">
                        <Inline html={data.message} />
                    </p>
                )}
            </div>
        </aside>
    );
};

export default Warning;
