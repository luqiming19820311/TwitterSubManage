# TwitterSubManage Design Kit

## 1. Visual Direction
- **Native-feeling X companion**: The injected right-rail widget (`Screen 1`) and full management modal (`Screens 2–4`) adopt X's three built-in visual themes (`dark` `#000000`, `dim` `#15202B`, `light` `#FFFFFF`) automatically by reading X's computed canvas background and syncing `data-theme` on each Shadow DOM host.
- **Calm, utility-first hierarchy**: Accent cobalt blue marks primary actions and selected states only. Danger red is reserved for destructive deletion and validation errors. Counts and empty states wear neutral ink.
- **Isolation**: Every injected UI mounts inside a Shadow Root (`src/ui/shadow-host.ts`) with `--tsm-*` prefixed custom properties so X's stylesheets cannot leak in and ours cannot leak out.

## 2. Three-Theme Palette & Verified Contrast
All pairs verified via `ui-design/scripts/color.py`:
- **Dark (`#000000` canvas, `#16181C` card)**:
  - Primary ink `#E7E9EA` on `#16181C`: `14.59:1`
  - Secondary ink `#8B98A5` on `#16181C`: `6.04:1`
  - Control border `#687280` on `#16181C`: `3.65:1`
  - Accent button `#FFFFFF` on `#1668B8`: `5.67:1`
  - Accent text `#4DA6FA` on `#16181C`: `6.90:1`; on wash `#102438`: `6.12:1`
  - Danger `#F87171` on `#16181C`: `6.43:1`; on `#2A1519`: `6.22:1`
- **Dim (`#15202B` canvas, `#1E2732` card)**:
  - Primary ink `#F7F9F9` on `#1E2732`: `14.28:1`
  - Secondary ink `#8B98A5` on `#1E2732`: `5.13:1`
  - Control border `#788594` on `#1E2732`: `4.01:1`
  - Accent text `#4DA6FA` on `#1E2732`: `5.86:1`; on wash `#172E47`: `5.37:1`
  - Danger `#F87171` on `#1E2732`: `5.46:1`; on `#351B22`: `5.70:1`
- **Light (`#FFFFFF` canvas, `#F7F9F9` card, `#FFFFFF` elevated)**:
  - Primary ink `#0F1419` on `#FFFFFF`: `18.51:1`
  - Secondary ink `#536471` on `#FFFFFF`: `6.12:1`
  - Control border `#6E7B88` on `#FFFFFF`: `4.33:1`
  - Accent button `#FFFFFF` on `#165FB3`: `6.32:1`
  - Accent text `#165FB3` on `#EBF4FF`: `5.69:1`
  - Danger `#B91C1C` on `#FFFFFF`: `6.47:1`; on `#FEF2F2`: `5.91:1`
- **Accent OKLCH hue consistency**: `#165FB3` (`255.6°`), `#1668B8` (`252.9°`), `#4DA6FA` (`249.6°`), `#EBF4FF` (`253.3°`), `#102438` (`250.1°`), `#172E47` (`251.9°`) — maximum spread `6.0°` (`<= 8°`).

## 3. Button Roles
- `.tsm-btn` (**secondary**): Boxed control with `--tsm-border-ctrl` outline. Used for Cancel, Manage, Move, and standard actions.
- `.tsm-btn-primary` (**primary**): Cobalt fill. Maximum one per action group (`+ 创建新分组`, `看本组推文`, `导入备份`).
- `.tsm-btn-danger` (**destructive**): Secondary's twin in `--tsm-danger`. Used for Delete and Confirm Delete (never styled as primary).
- `.tsm-btn-quiet` (**quiet**): Allow-listed exclusively for icon-only buttons with `aria-label` (collapse chevron, move `↑/↓`, close `×`).

## 4. Radii & Layout Conventions
- App buttons & inputs: `8px` (`--tsm-r-btn`).
- Tags, filter pills & narrow-viewport FAB: `9999px` (`--tsm-r-pill`).
- Inner cards & popovers: `12px` (`--tsm-r-card`).
- Right-rail outer card & modal shell: `16px` (`--tsm-r-lg`) — intentional match to X's native right-rail card radius.
- Supported width floor: `320px` (modal shrinks via `calc(100vw - 24px)`; note rows stack below `640px`; narrow X viewports without `[data-testid="sidebarColumn"]` render the floating pill trigger).

## 5. Automated Guards
`tests/unit/tokens.test.ts` enforces:
1. Zero raw color literals in `design/kit.css`.
2. Complete token parity across `dark`, `dim`, and `light`.
3. Root `overflow-wrap: anywhere` and native `<dialog>` resets present in `design/kit.css`.
4. Contrast floor (`>= 4.5:1` text, `>= 3.0:1` controls) on all 3 themes.
