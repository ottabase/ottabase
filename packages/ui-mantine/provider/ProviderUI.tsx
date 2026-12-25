'use client';

import {
    MantineProvider,
    mergeThemeOverrides,
    type MantineColorsTuple,
    type MantineThemeOverride,
} from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { useMemo, type ReactNode } from 'react';

import mantineArtisan from '../themes/mantine-artisan';
import mantineAurora from '../themes/mantine-aurora';
import mantineAzure from '../themes/mantine-azure';
import mantineGraphite from '../themes/mantine-graphite';
import mantineSlate from '../themes/mantine-slate';
import { appVariables, mantineApp } from './appTheme';

// Every part's own CSS, in the order Mantine ships it, and NOT '@mantine/core/styles.css': that file opens with a
// baseline (styles/baseline.css) that sets the font, the size and the colours of `body`, `button` and `input`. A
// stylesheet stays once it is loaded, so one visit to a Mantine page would restyle the whole app until a reload.
// The app already has a baseline. The list is checked against the installed Mantine in src/__tests__.
import '@mantine/core/styles/default-css-variables.css';
import '@mantine/core/styles/global.css';
import '@mantine/core/styles/ScrollArea.css';
import '@mantine/core/styles/UnstyledButton.css';
import '@mantine/core/styles/VisuallyHidden.css';
import '@mantine/core/styles/Paper.css';
import '@mantine/core/styles/Overlay.css';
import '@mantine/core/styles/Popover.css';
import '@mantine/core/styles/Loader.css';
import '@mantine/core/styles/ActionIcon.css';
import '@mantine/core/styles/CloseButton.css';
import '@mantine/core/styles/Group.css';
import '@mantine/core/styles/ModalBase.css';
import '@mantine/core/styles/Input.css';
import '@mantine/core/styles/Flex.css';
import '@mantine/core/styles/FloatingIndicator.css';
import '@mantine/core/styles/Accordion.css';
import '@mantine/core/styles/Affix.css';
import '@mantine/core/styles/Alert.css';
import '@mantine/core/styles/Text.css';
import '@mantine/core/styles/Anchor.css';
import '@mantine/core/styles/AngleSlider.css';
import '@mantine/core/styles/AppShell.css';
import '@mantine/core/styles/AspectRatio.css';
import '@mantine/core/styles/Combobox.css';
import '@mantine/core/styles/InlineInput.css';
import '@mantine/core/styles/Checkbox.css';
import '@mantine/core/styles/CheckboxCard.css';
import '@mantine/core/styles/CheckboxIndicator.css';
import '@mantine/core/styles/Avatar.css';
import '@mantine/core/styles/BackgroundImage.css';
import '@mantine/core/styles/Badge.css';
import '@mantine/core/styles/Blockquote.css';
import '@mantine/core/styles/Breadcrumbs.css';
import '@mantine/core/styles/Burger.css';
import '@mantine/core/styles/Button.css';
import '@mantine/core/styles/Card.css';
import '@mantine/core/styles/Center.css';
import '@mantine/core/styles/Chip.css';
import '@mantine/core/styles/Code.css';
import '@mantine/core/styles/ColorSwatch.css';
import '@mantine/core/styles/ColorPicker.css';
import '@mantine/core/styles/ColorInput.css';
import '@mantine/core/styles/Container.css';
import '@mantine/core/styles/Dialog.css';
import '@mantine/core/styles/Divider.css';
import '@mantine/core/styles/Drawer.css';
import '@mantine/core/styles/Fieldset.css';
import '@mantine/core/styles/Grid.css';
import '@mantine/core/styles/Mark.css';
import '@mantine/core/styles/Image.css';
import '@mantine/core/styles/Indicator.css';
import '@mantine/core/styles/Kbd.css';
import '@mantine/core/styles/List.css';
import '@mantine/core/styles/LoadingOverlay.css';
import '@mantine/core/styles/Menu.css';
import '@mantine/core/styles/Modal.css';
import '@mantine/core/styles/Pill.css';
import '@mantine/core/styles/PillsInput.css';
import '@mantine/core/styles/NavLink.css';
import '@mantine/core/styles/Notification.css';
import '@mantine/core/styles/NumberInput.css';
import '@mantine/core/styles/Pagination.css';
import '@mantine/core/styles/PasswordInput.css';
import '@mantine/core/styles/PinInput.css';
import '@mantine/core/styles/Progress.css';
import '@mantine/core/styles/Radio.css';
import '@mantine/core/styles/RadioCard.css';
import '@mantine/core/styles/RadioIndicator.css';
import '@mantine/core/styles/Rating.css';
import '@mantine/core/styles/Tooltip.css';
import '@mantine/core/styles/RingProgress.css';
import '@mantine/core/styles/SegmentedControl.css';
import '@mantine/core/styles/SemiCircleProgress.css';
import '@mantine/core/styles/SimpleGrid.css';
import '@mantine/core/styles/Skeleton.css';
import '@mantine/core/styles/Slider.css';
import '@mantine/core/styles/Spoiler.css';
import '@mantine/core/styles/Stack.css';
import '@mantine/core/styles/Stepper.css';
import '@mantine/core/styles/Switch.css';
import '@mantine/core/styles/Table.css';
import '@mantine/core/styles/TableOfContents.css';
import '@mantine/core/styles/Tabs.css';
import '@mantine/core/styles/ThemeIcon.css';
import '@mantine/core/styles/Timeline.css';
import '@mantine/core/styles/Title.css';
import '@mantine/core/styles/Tree.css';
import '@mantine/core/styles/Typography.css';
import '@mantine/carousel/styles.css';
import '@mantine/notifications/styles.css';

/** The looks that come with the package. `app` is the app's own brand; the others are whole themes of their own. */
const PRESETS = {
    app: mantineApp,
    'mantine-slate': mantineSlate,
    'mantine-graphite': mantineGraphite,
    'mantine-azure': mantineAzure,
    'mantine-aurora': mantineAurora,
    'mantine-artisan': mantineArtisan,
} as const satisfies Record<string, MantineThemeOverride>;

export type MantineThemePreset = keyof typeof PRESETS;
export type ThemeColors = Record<string, MantineColorsTuple>;

const HOUSE_RULES: MantineThemeOverride = {
    focusRing: 'auto',
    fontSmoothing: true,
    respectReducedMotion: true,
    autoContrast: true,
    luminanceThreshold: 0.35, // https://mantine.dev/theming/theme-object/#luminancethreshold
    cursorType: 'pointer',
    // Mantine's badge shouts in small capitals; the words are read as they are written
    components: {
        Badge: { styles: { root: { textTransform: 'none', letterSpacing: 'normal', fontWeight: 500 } } },
    },
};

export interface ProviderUIMantineProps {
    children: ReactNode;
    /** The app's resolved light or dark (`useTheme().resolvedTheme`). Mantine never decides it by itself. */
    colorScheme?: 'light' | 'dark';
    /** The look to start from. Left out, Mantine wears the app's brand. */
    baseTheme?: MantineThemePreset;
    /** More colours by name, for `color="..."` on a part. */
    themeColors?: ThemeColors;
    /** Which colour is the main one. Left out, it is the look's own. */
    primaryColor?: string;
    /** Mantine's rem scale. */
    scale?: number;
    /** Your own theme on top of the look. It wins over everything above. */
    themeOverride?: MantineThemeOverride;
    /**
     * A selector for the one element that carries Mantine's variables, instead of the page. For a region with tokens of its
     * own; what opens in a portal is outside it.
     */
    scope?: string;
}

const ProviderUIMantine = ({
    children,
    colorScheme,
    baseTheme = 'app',
    themeColors,
    primaryColor,
    scale,
    themeOverride,
    scope,
}: ProviderUIMantineProps) => {
    const theme = useMemo(
        () =>
            mergeThemeOverrides(
                HOUSE_RULES,
                PRESETS[baseTheme],
                {
                    ...(themeColors && { colors: themeColors }),
                    ...(primaryColor && { primaryColor }),
                    ...(scale && { scale }),
                },
                themeOverride ?? {},
            ),
        [baseTheme, themeColors, primaryColor, scale, themeOverride],
    );

    const scopeElement = useMemo(
        () => (scope ? () => document.querySelector<HTMLElement>(scope) ?? undefined : undefined),
        [scope],
    );

    return (
        <MantineProvider
            theme={theme}
            forceColorScheme={colorScheme}
            cssVariablesResolver={baseTheme === 'app' ? appVariables : undefined}
            cssVariablesSelector={scope}
            getRootElement={scopeElement}
            // `mantine-Button-root` and the like: hooks for CSS nobody here writes
            withStaticClasses={false}
        >
            <ModalsProvider>{children}</ModalsProvider>
            <Notifications position="top-right" limit={5} zIndex={10010} />
        </MantineProvider>
    );
};

export default ProviderUIMantine;
