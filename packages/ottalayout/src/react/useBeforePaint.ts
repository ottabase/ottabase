import { useEffect, useLayoutEffect } from 'react';

/** `useLayoutEffect` in the browser. On the server it would only warn, and there is nothing to paint. */
export const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
