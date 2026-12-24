/**
 * @ottabase/ottadate — what the two fuzzy pickers share: the selection, the shell around it, when a change is reported,
 * and the fields for the time.
 */

import { resolutionIndex } from '../core/fuzzy';
import { createFuzzySelection, type FuzzySelection } from '../core/fuzzy-selection';
import type { FuzzyDateTime, FuzzyDateTimePickerInstance, FuzzyDateTimePickerOptions } from '../core/types';
import { pad2, resolveConfig } from '../core/utils';
import { el, span } from './helpers';
import { createShell, type Shell } from './shell';

export interface FuzzyPicker {
    config: () => FuzzyDateTimePickerOptions;
    sel: () => FuzzySelection;
    shell: () => Shell;
    /** Runs a change and reports the result: every partial state is a fuzzy date of its own. Paints the panel again. */
    change: (edit: (sel: FuzzySelection) => void) => void;
    /** The same without painting, for a field being typed in: the control pressed next must still be there. */
    settle: (edit: (sel: FuzzySelection) => void) => void;
}

export interface FuzzyView {
    className?: string;
    /** The panel's content. */
    content: (picker: FuzzyPicker) => Node[];
    /** Bring what shows the value up to date in place. */
    refresh: (picker: FuzzyPicker) => void;
}

export function createFuzzyPicker(
    container: HTMLElement,
    options: FuzzyDateTimePickerOptions,
    view: FuzzyView,
): FuzzyDateTimePickerInstance {
    const withDefaults = (given: FuzzyDateTimePickerOptions) =>
        resolveConfig({ placeholder: 'Select an approximate date', ...given });
    let config = withDefaults(options);

    const buildSelection = (value: FuzzyDateTime | null) =>
        createFuzzySelection({
            resolutions: config.resolutions,
            parts: config.parts,
            hemisphere: config.hemisphere,
            formatLabel: config.formatLabel,
            value,
        });

    let sel = buildSelection(config.value ?? null);
    let current: FuzzyDateTime | null = config.value ?? null;

    const picker: FuzzyPicker = {
        config: () => config,
        sel: () => sel,
        shell: () => shell,
        change(edit) {
            if (config.disabled) return;
            edit(sel);
            current = sel.build();
            update();
            config.onChange?.(current);
        },
        settle(edit) {
            if (config.disabled) return;
            edit(sel);
            current = sel.build();
            showValue();
            view.refresh(picker);
            config.onChange?.(current);
        },
    };

    const shell = createShell(container, {
        inline: config.inline,
        isDisabled: () => Boolean(config.disabled),
        label: 'Choose a time',
        clearLabel: 'Clear',
        className: view.className,
        onOpen: () => shell.paint(...view.content(picker)),
        onClear: () => picker.change((s) => s.clear()),
    });

    const showValue = () => shell.show(current ? current.label : null, config.placeholder!);

    function update() {
        showValue();
        if (shell.isOpen()) shell.paint(...view.content(picker));
    }

    function set(value: FuzzyDateTime | null) {
        if (value) sel.load(value);
        else sel.clear();
        current = value;
    }

    update();

    return {
        open: shell.open,
        close: shell.close,
        toggle: shell.toggle,
        setValue(value) {
            set(value);
            update();
        },
        getValue: () => current,
        setOptions(next) {
            config = resolveConfig({ ...config, ...next });
            // Constraint changes need a fresh selection controller
            if (['resolutions', 'parts', 'hemisphere', 'formatLabel'].some((key) => key in next)) {
                sel = buildSelection(current);
            }
            if (next.value !== undefined) set(next.value);
            update();
        },
        destroy: shell.destroy,
        isOpen: shell.isOpen,
        element: shell.root,
    };
}

/**
 * Hour, minute and second, as deep as the picker goes. A blank one is "not sure", and the next one waits for it. They
 * report as they are typed and never repaint the panel, so moving on to the next field or button just works.
 */
export function fuzzyTimeFields(picker: FuzzyPicker, onChange?: () => void): HTMLElement[] {
    const { state, levelAllowed } = picker.sel();
    const levels = [
        { name: 'Hour', level: 'hour', max: 23, set: picker.sel().setHour, on: () => true },
        { name: 'Minute', level: 'minute', max: 59, set: picker.sel().setMinute, on: () => state.hour != null },
        { name: 'Second', level: 'second', max: 59, set: picker.sel().setSecond, on: () => state.minute != null },
    ] as const;
    const fields = levels
        .filter(({ level }) => levelAllowed(level))
        .map(({ name, level, max, set, on }) => {
            const input = el('input', {
                className: 'ottadate-time-input',
                type: 'text',
                inputmode: 'numeric',
                maxlength: '2',
                placeholder: '––',
                'aria-label': name,
                autocomplete: 'off',
            }) as HTMLInputElement;
            input.dataset.key = `time-${level}`;
            const apply = (value: number | null) => {
                if (value === state[level]) return;
                picker.settle(() => set(value));
                sync();
                onChange?.();
            };
            input.addEventListener('focus', () => input.select());
            input.addEventListener('input', () => {
                input.value = input.value.replace(/\D/g, '');
                apply(input.value ? Math.min(max, Number(input.value)) : null);
            });
            input.addEventListener('blur', () => {
                input.value = state[level] != null ? pad2(state[level]!) : '';
            });
            input.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const by = e.key === 'ArrowUp' ? 1 : -1;
                const value = state[level];
                apply(value == null ? (level === 'hour' ? 12 : 0) : (value + by + max + 1) % (max + 1));
                input.value = pad2(state[level]!);
                input.select();
            });
            return { input, level, on };
        });

    function sync() {
        for (const { input, level, on } of fields) {
            input.disabled = Boolean(picker.config().disabled) || !on();
            if (input !== document.activeElement) input.value = state[level] != null ? pad2(state[level]!) : '';
        }
    }
    sync();
    return fields.flatMap(({ input }, index) => (index ? [span('ottadate-time-separator', ':'), input] : [input]));
}

/** Whether a typed value is one this picker can hold: a decade does not fit a picker that starts at the year. */
export const isTooCoarse = (value: FuzzyDateTime, sel: FuzzySelection) =>
    resolutionIndex(value.resolution) < resolutionIndex(sel.base);
