import { getThemeMode, isDark, setThemeMode, subscribeTheme, type ThemeMode } from '@estante/shared/theme-mode';
import { CheckIcon, DesktopIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useSyncExternalStore } from 'react';

const OPTIONS: { value: ThemeMode; label: string; icon: typeof SunIcon }[] = [
  { value: 'system', label: 'Como el sistema', icon: DesktopIcon },
  { value: 'light', label: 'Claro', icon: SunIcon },
  { value: 'dark', label: 'Oscuro', icon: MoonIcon },
];

/** Selector de tema (claro / oscuro / sistema) para la barra superior. */
export function ThemeMenu() {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode);
  const Icon = isDark(mode) ? MoonIcon : SunIcon;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label="Tema"
        title="Tema"
        className="grid size-[34px] place-items-center rounded text-ink/60 outline-none hover:bg-ink/[.05] hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/20"
      >
        <Icon size={17} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={6} className="menu">
          {OPTIONS.map(({ value, label, icon: I }) => (
            <Menu.Item key={value} className="menu-item" onSelect={() => setThemeMode(value)}>
              <I size={15} className="text-ink/55" />
              {label}
              {mode === value && <CheckIcon size={13} className="ml-auto" />}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
