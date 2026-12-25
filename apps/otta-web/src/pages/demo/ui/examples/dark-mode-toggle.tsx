import { DarkModeToggle } from '@ottabase/ui';

export default function DarkModeToggleExample() {
    return (
        <div className="flex items-center gap-8">
            <DarkModeToggle type="button" />
            <DarkModeToggle type="toggle-switch" title="Dark mode" />
        </div>
    );
}
