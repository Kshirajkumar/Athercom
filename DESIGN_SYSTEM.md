# Campus Chat Design System

A cohesive, accessible design system built on **Tailwind CSS v4** and **CSS custom properties**, combining Apple Human Interface Guidelines (HIG) visual discipline with **Meta Astryx-inspired** engineering conventions: guidance over enforcement, strong conventions, one system for humans and AI, and earned by measurement.

> **Note**: This repository does not install `@astryxdesign/cli` or StyleX. All components are implemented locally under `src/components/ui/` and `src/components/layout/`. Never assume external Astryx CLI commands exist.

---

## 1. Architecture & Tokens (`src/index.css`)

The visual system separates surfaces into two distinct layers:

1. **Content layer (solid)**: `--background`, `--background-secondary`, `--background-grouped`, `--background-elevated`, `--label`, `--label-secondary`, `--label-tertiary`, `--separator`, `--separator-strong`. Never apply backdrop blur to content lists, forms, or message feeds.
2. **Functional layer (frosted CSS glass)**: `.glass-bar`, `.glass-floating`, `.glass-popover`, `.glass-sheet`, and `.glass-clear-media`. Strictly applied **only** to navigation bars, toolbars, floating popovers, modal sheets, and controls overlaid on dark rich media.

### Accessibility & Theming Guarantees

- **Zero-flash initialization**: An inline script in `index.html` reads `localStorage.cc_theme_mode` (`system` | `light` | `dark`) and optional `localStorage.cc_dir` (`ltr` | `rtl`) before first paint.
- **Independent light & dark tokens**: Brand accent presets in `src/data/seed.ts` expose separate `fill` (white label text >= 5.47:1 AA), `lightText` (>= 5.95:1 on light surfaces), and `darkText` (>= 6.92:1 on dark surfaces).
  - Always use `--accent-fill` with `--accent-ink` (`#ffffff`) for solid buttons and active bubbles.
  - Always use `--accent-text` for inline links, icons, and tinted labels.
  - Never hardcode bright blue (`#0a84ff`) behind white text.
- **User preferences**:
  - `@media (prefers-contrast: more)` deepens borders, secondary text, and accent contrast.
  - `@media (prefers-reduced-transparency: reduce)` replaces all `.glass-*` layers with solid surfaces.
  - `@media (prefers-reduced-motion: reduce)` collapses transitions and animations.

### Customizing Brand Themes

To add or override an accent preset, update `THEME_PRESETS` in `src/data/seed.ts` and ensure:
1. `fill` achieves `>= 4.5:1` contrast against `#ffffff`.
2. `lightText` achieves `>= 4.5:1` contrast against `#ffffff` and `#f2f2f7`.
3. `darkText` achieves `>= 4.5:1` contrast against `#000000`, `#1c1c1e`, and `#242426`.

Components automatically consume the CSS variables without editing component source code.

---

## 2. Component Inventory (`src/components/ui/`)

Import from the barrel file `src/components/ui`:

```ts
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Dialog,
  EmptyState,
  ListSection,
  PageHeader,
  SearchField,
  SegmentedControl,
  Skeleton,
  TextareaField,
  TextField,
  ToggleSwitch,
} from './components/ui';
```

### `Button` (`src/components/ui/Button.tsx`)
- **Variants**: `'primary'` (default) | `'secondary'` | `'tinted'` | `'ghost'` | `'destructive'` | `'destructive-tinted'` | `'link'`.
- **Sizes**: `'sm'` (32px) | `'md'` (40px, default) | `'lg'` (44px) | `'icon'` (36×36px).
- **Props**: `loading?: boolean`, `fullWidth?: boolean`, `leadingIcon?: ReactNode`, `trailingIcon?: ReactNode`.
- **Contracts**:
  - Always defaults `type` to `'button'` unless explicitly set to `'submit'` or `'reset'`.
  - When `loading` is true, the button is disabled, sets `aria-busy="true"`, and renders a spinner instead of `leadingIcon` to prevent duplicate submissions.
  - Never render a clickable `<div>` instead of `Button`.

### `TextField`, `TextareaField`, `SearchField` (`src/components/ui/Input.tsx`)
- **Required**: `label` on `TextField` / `TextareaField`; `ariaLabel`, `value`, `onChange` on `SearchField`.
- **Optional**: `hint`, `error`, `required`, `leadingIcon`, `trailingSlot`, `mono`, `compact` (`SearchField`).
- **Contracts**:
  - When `error` is passed, the input sets `aria-invalid="true"`, renders an element with `role="alert"`, and links it via `aria-describedby`.
  - Uses logical CSS utilities (`ps-*`, `pe-*`, `start-*`, `end-*`) so icons and clear buttons mirror automatically in RTL.

### `Avatar` (`src/components/ui/Avatar.tsx`)
- **Props**: `glyph` (required), `size?: 'sm' | 'md' | 'lg' | 'xl'` (default `'md'`), `variant?: 'soft' | 'solid'` (default `'soft'`), `shape?: 'circle' | 'rounded'` (default `'circle'`), `label?: string`.
- Marked `aria-hidden="true"` unless `label` is provided.

### `Alert`, `Badge`, `Skeleton`, `EmptyState`, `Dialog` (`src/components/ui/Feedback.tsx`)
- **`Alert`**: `tone?: 'info' | 'success' | 'warning' | 'danger'`. Always pairs semantic color with an icon. Uses `role="alert"` only when `tone === 'danger'`; uses `role="status"` otherwise.
- **`Badge`**: `tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'`. Use only for short metadata/tags, never for sentences.
- **`Dialog`**: `open`, `title`, `onClose` (required); `description?`, `children`.
  - Captures initial focus when opened, restores focus to the trigger when closed, and closes on `Escape` or backdrop click.
  - On mobile, docks cleanly near the bottom with `env(safe-area-inset-bottom)`.

### `SegmentedControl`, `ToggleSwitch`, `ListSection`, `PageHeader` (`src/components/ui/Navigation.tsx`)
- **`SegmentedControl<T>`**: Implements `role="tablist"` / `role="tab"` with roving `tabIndex` and `ArrowLeft` / `ArrowRight` / `Home` / `End` keyboard navigation.
- **`ToggleSwitch`**: Implements `role="switch"` with `aria-checked` and RTL-aware knob translation.
- **`ListSection`**: Solid inset-grouped container (`content-inset-group`) with optional `title` and `footer`.
- **`PageHeader`**: Sticky frosted toolbar (`glass-bar`) with logical back button (`hideBackOnDesktop` optional), optional `leading` avatar, `subtitle`, and trailing `actions`.

---

## 3. Page Templates (`src/components/layout/PageShell.tsx`)

- **`DetailPageLayout`**: Combines a sticky frosted `PageHeader` with a scrollable, centered content column (`maxWidthClass = 'max-w-[640px]'` by default). Used by Events, Alerts, Group Details, Search, and Settings.

---

## 4. Verification Checklist

Before claiming changes are complete:
1. Confirm zero stale legacy class names or tokens remain across `src/`.
2. Run unit tests: `npx --yes tsx --test src/utils/crypto.test.ts src/utils/logic.test.ts`.
3. Run typecheck + build together (`lint_applet` and `compile_applet`).
4. Inspect running Light and Dark viewports (Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`) for overflow, alignment, contrast, and console cleanliness.
