/**
 * @ottabase/ottadate — the shell every picker lives in: a field that opens a panel, or the panel alone when inline.
 *
 * It owns what the pickers have in common: the trigger and its clear button, opening and closing, where the panel goes,
 * where the focus goes, and repainting the panel without losing the focus.
 */

import {
    clearChildren,
    createPopoverPositioner,
    div,
    el,
    iconCalendar,
    iconX,
    onClickOutside,
    onEscape,
    span,
    type PopoverPositioner,
} from './helpers';

export interface ShellOptions {
    inline?: boolean;
    /** Read when it matters, so turning `disabled` on and off reaches a live picker. */
    isDisabled: () => boolean;
    /** Name of the panel. */
    label: string;
    /** Name of the clear button. */
    clearLabel: string;
    className?: string;
    /** Get the state ready, then paint. */
    onOpen: () => void;
    onClose?: () => void;
    onClear: () => void;
}

export interface Shell {
    root: HTMLElement;
    popover: HTMLElement;
    isOpen: () => boolean;
    open: () => void;
    close: () => void;
    toggle: () => void;
    /** What the field shows; null shows the placeholder. Also where a change of `disabled` is taken in. */
    show: (text: string | null, placeholder: string) => void;
    /** Replaces the panel's content. The control that had the focus keeps it, found again by its `data-key`. */
    paint: (...content: Node[]) => void;
    destroy: () => void;
}

export function createShell(container: HTMLElement, options: ShellOptions): Shell {
    let isOpen = Boolean(options.inline);
    let release: (() => void)[] = [];
    let position: PopoverPositioner | null = null;

    const root = div(['ottadate', options.className, options.inline && 'ottadate--inline'].filter(Boolean).join(' '));
    container.appendChild(root);

    const trigger = el('button', {
        className: 'ottadate-trigger',
        type: 'button',
        'aria-haspopup': 'dialog',
        'aria-expanded': 'false',
    }) as HTMLButtonElement;
    if (options.isDisabled()) trigger.setAttribute('aria-disabled', 'true');
    const icon = span('ottadate-trigger-icon', '');
    icon.innerHTML = iconCalendar();
    const text = span('ottadate-trigger-text', '');
    trigger.append(icon, text);

    // A button of its own beside the trigger, laid over its end: a button cannot hold another
    const clear = el('button', {
        className: 'ottadate-trigger-clear',
        type: 'button',
        'aria-label': options.clearLabel,
        title: options.clearLabel,
    }) as HTMLButtonElement;
    clear.innerHTML = iconX();
    clear.style.display = 'none';

    if (!options.inline) root.append(trigger, clear);

    const popover = div('ottadate-popover');
    popover.style.display = options.inline ? '' : 'none';
    popover.setAttribute('role', options.inline ? 'group' : 'dialog');
    popover.setAttribute('aria-label', options.label);
    root.appendChild(popover);

    function open() {
        if (isOpen || options.isDisabled()) return;
        isOpen = true;
        popover.style.display = '';
        trigger.setAttribute('aria-expanded', 'true');
        options.onOpen();
        position = createPopoverPositioner(trigger, popover);
        release = [onClickOutside(root, close), onEscape(close)];
        popover.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }

    function close() {
        if (!isOpen || options.inline) return;
        const hadFocus = popover.contains(document.activeElement);
        isOpen = false;
        position?.dispose();
        position = null;
        popover.style.display = 'none';
        trigger.setAttribute('aria-expanded', 'false');
        release.forEach((stop) => stop());
        release = [];
        options.onClose?.();
        if (hadFocus) trigger.focus({ preventScroll: true });
    }

    // Tab out of the panel and it closes, instead of lying over the next field
    root.addEventListener('focusout', (e) => {
        const to = e.relatedTarget as Node | null;
        if (to && !root.contains(to)) close();
    });
    trigger.addEventListener('click', () => (isOpen ? close() : open()));
    trigger.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' || isOpen) return;
        e.preventDefault();
        open();
    });
    clear.addEventListener('click', () => {
        if (options.isDisabled()) return;
        options.onClear();
        if (!isOpen) trigger.focus({ preventScroll: true });
    });

    return {
        root,
        popover,
        isOpen: () => isOpen,
        open,
        close,
        toggle: () => (isOpen ? close() : open()),
        show(value, placeholder) {
            text.textContent = value ?? placeholder;
            text.classList.toggle('ottadate-trigger-placeholder', value === null);
            clear.style.display = value === null ? 'none' : '';
            // Inline there is no field to refuse the press, so the panel itself steps back
            root.classList.toggle('ottadate--disabled', options.isDisabled());
            popover.toggleAttribute('inert', options.isDisabled());
        },
        paint(...content) {
            const active = popover.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
            const key = active?.dataset.key;
            const caret = active instanceof HTMLInputElement && active.type === 'text' ? active.selectionStart : null;
            clearChildren(popover);
            popover.append(...content);
            const again = key ? popover.querySelector<HTMLElement>(`[data-key="${key}"]`) : null;
            again?.focus({ preventScroll: true });
            if (caret !== null && again instanceof HTMLInputElement) again.setSelectionRange(caret, caret);
            position?.update();
        },
        destroy() {
            close();
            root.remove();
        },
    };
}
