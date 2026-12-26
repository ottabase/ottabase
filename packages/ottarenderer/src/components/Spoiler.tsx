import { useId, useState } from 'react';
import { Icon } from '../parts';
import type { BlockRenderer } from '../types';

/**
 * Blurred words. The one button covers them until it is pressed, then sits under them to blur them again. The text
 * is always in the page, for search engines and for readers without scripts; screen readers get it once it is shown.
 */
const Spoiler: BlockRenderer<{ text?: string }> = ({ data, className = '' }) => {
    const [shown, setShown] = useState(false);
    const id = useId();
    const text = data?.text?.trim();
    if (!text) return null;
    return (
        <div
            className={`${className} otta-hidden`}
            data-state={shown ? 'revealed' : 'hidden'}
            itemScope
            itemType="https://schema.org/CreativeWork"
        >
            <p id={id} className="otta-hidden__text" aria-hidden={!shown} itemProp="text">
                <span className="otta-hidden__words">{text}</span>
            </p>
            <button
                type="button"
                className="otta-hidden__toggle"
                aria-expanded={shown}
                aria-controls={id}
                onClick={() => setShown((value) => !value)}
            >
                <Icon className="draw-line">
                    {shown ? (
                        <path d="M2.5 12C6 6 18 6 21.5 12 18 18 6 18 2.5 12zM4 4l16 16" />
                    ) : (
                        <>
                            <path d="M2.5 12C6 6 18 6 21.5 12 18 18 6 18 2.5 12z" />
                            <circle cx="12" cy="12" r="2.5" />
                        </>
                    )}
                </Icon>
                {shown ? 'Hide it again' : 'Show the spoiler'}
            </button>
            <noscript>
                <p className="otta-paragraph">{text}</p>
            </noscript>
        </div>
    );
};

export default Spoiler;
