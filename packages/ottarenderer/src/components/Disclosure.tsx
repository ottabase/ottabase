import type { CSSProperties } from 'react';
import type { BlockRenderer } from '../types';

// ---------------------------------------------------------------------------
// Types (mirror DisclosureTool)
// ---------------------------------------------------------------------------

export type AIDisclosureLevel = 'none' | 'slight' | 'mid' | 'high' | 'custom';

export interface DisclosureData {
    aiEnabled?: boolean;
    aiLevel?: AIDisclosureLevel;
    aiPercent?: number;
    sponsoredEnabled?: boolean;
    sponsoredType?: 'preset' | 'custom';
    sponsoredText?: string;
}

// ---------------------------------------------------------------------------
// Standard wording (kept in sync with DisclosureTool)
// ---------------------------------------------------------------------------

const AI_LEVEL_WORDING: Record<Exclude<AIDisclosureLevel, 'none' | 'custom'>, string> = {
    slight: 'AI tools were used to assist in light editing and proofreading of this content.',
    mid: 'AI tools were significantly used in drafting and editing this content.',
    high: 'This content was primarily generated with AI assistance and reviewed by a human editor.',
};

const SPONSORED_PRESET_TEXT =
    'This content was created in partnership with a sponsor. Our editorial standards remain independent.';

const percentOf = (data: DisclosureData) => Math.min(100, Math.max(1, Math.round(data.aiPercent ?? 50)));

function getAIText(data: DisclosureData): string {
    if (!data.aiEnabled || !data.aiLevel || data.aiLevel === 'none') return '';
    if (data.aiLevel === 'custom') {
        return `Approximately ${percentOf(data)}% of this content was created with AI assistance.`;
    }
    return AI_LEVEL_WORDING[data.aiLevel as keyof typeof AI_LEVEL_WORDING] || '';
}

function getSponsoredText(data: DisclosureData): string {
    if (!data.sponsoredEnabled) return '';
    if (data.sponsoredType === 'custom') return data.sponsoredText?.trim() || '';
    return SPONSORED_PRESET_TEXT;
}

/** The small print: what a machine had a hand in, and who paid. Set like a label, one line for each. */
const Disclosure: BlockRenderer<DisclosureData> = ({ data, className = '' }) => {
    const aiText = getAIText(data || {});
    const sponsoredText = getSponsoredText(data || {});
    if (!aiText && !sponsoredText) return null;

    return (
        <aside className={`${className} not-prose otta-disclosure`} aria-label="Content disclosure">
            <span className="otta-disclosure__title">
                {aiText && sponsoredText ? 'Disclosures' : aiText ? 'AI disclosure' : 'Sponsored disclosure'}
            </span>
            {aiText && (
                <div className="otta-disclosure__item" role="note" aria-label="AI usage disclosure">
                    <span className="otta-disclosure__name">
                        Made with AI
                        {/* Only when the author gave a number: a level has none, and a drawn guess would be one */}
                        {data.aiLevel === 'custom' && (
                            <span
                                className="otta-disclosure__share"
                                style={{ '--otta-share': percentOf(data) } as CSSProperties}
                                aria-hidden="true"
                            />
                        )}
                    </span>
                    <p>{aiText}</p>
                </div>
            )}
            {sponsoredText && (
                <div className="otta-disclosure__item" role="note" aria-label="Sponsored content disclosure">
                    <span className="otta-disclosure__name">Sponsored</span>
                    <p>{sponsoredText}</p>
                </div>
            )}
        </aside>
    );
};

export default Disclosure;
