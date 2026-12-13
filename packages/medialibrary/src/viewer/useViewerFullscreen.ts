import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Page fullscreen for a media viewer. The button makes the whole page fullscreen, so the viewer has
 * to end it when it goes away: closing or unmounting ends a fullscreen the viewer started, and
 * leaves one the page already had.
 */
export function useViewerFullscreen(isOpen: boolean) {
    const [isFullscreen, setIsFullscreen] = useState(
        () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
    );
    // True only while a fullscreen this viewer asked for is on.
    const startedHere = useRef(false);
    // Whether the viewer is still open, for a request the browser answers after it has closed.
    const viewerOpen = useRef(isOpen);

    useEffect(() => {
        const handleFullscreenChange = () => {
            const on = Boolean(document.fullscreenElement);
            setIsFullscreen(on);
            if (!on) startedHere.current = false;
        };
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
        };
    }, []);

    const toggleFullscreen = useCallback(() => {
        if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
        } else {
            startedHere.current = true;
            document.documentElement
                .requestFullscreen()
                .then(() => {
                    // Closed while the browser was still switching: nothing is left to show fullscreen.
                    if (!viewerOpen.current && document.fullscreenElement) return document.exitFullscreen();
                    return undefined;
                })
                .catch(() => {
                    startedHere.current = false;
                });
        }
    }, []);

    // The cleanup runs when the viewer closes (isOpen turns false) and when it unmounts.
    useEffect(() => {
        if (!isOpen) return undefined;
        viewerOpen.current = true;
        return () => {
            viewerOpen.current = false;
            if (startedHere.current && document.fullscreenElement) document.exitFullscreen().catch(() => {});
            startedHere.current = false;
        };
    }, [isOpen]);

    return { isFullscreen, toggleFullscreen };
}
