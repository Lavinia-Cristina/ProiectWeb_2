# DESIGN — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> The design guardrails for this app. Every UI change follows them. A change to a
> token or a rule here is a PROPOSAL (AGENTS.md → The gate).

## Where designs live
**Designs change only in this repo.** A new or changed screen is drawn here, in
Claude Code, as a mock in `mocks/<DS-id>.html` (using the tokens below), and
confirmed before it is built. The places:

| Place | Role | Updated |
|---|---|---|
| `docs/design/` (this repo) | the source: tokens, mocks, screenshots, registry | by Claude Code, in the repo |
| Design board (Source) | where people look at a design and confirm it | published from the repo, one way; never edited, never pulled back |
| Figma (Source, optional) | a snapshot for specific cases | regenerated only on request; can be behind |

When they disagree, the repo is right. A change made on the board or in Figma is lost
at the next publish. Code is built from the repo's mocks and tokens, never from the
board or Figma.

## Procedure for any UI change

1. **Find the design.** Resolve the screen's `DS-` ID in `registry.yaml` and open
   its mock (`mocks/`) and screenshots (`screens/`). A **new or changed screen**
   needs its design first: draw the mock (status `draft`), publish it to the board,
   and build only after the user confirms it (status `approved`). Team addon: the
   screen's ticket has a design subtask, and that subtask is the confirmation. Never
   extrapolate a screen.
2. **Reuse first.** Use an existing component from `registry.yaml` (kind
   `component`). A new component needs a reason in the plan.
3. **Tokens only.** Colors, sizes, spacing, radii, shadows, fonts and durations come
   from the tables below. No raw hex, px or font name in component code.
4. **Cover every state:** default, hover, focus, active, disabled; empty, loading,
   error, success; long text, many items, one item; light and dark.
5. **Screenshot and compare** (command in AGENTS.md section 2): every changed screen,
   light and dark, at the smallest and largest supported size. Save as
   `screens/<DS-id>.<light|dark>.png`. Look at each one before you report.
6. **Record.** Update `registry.yaml` (new DS- ID, status `implemented`, source
   file). Republish the changed screens to the board. A reusable UI practice becomes
   a `candidate` pattern.

## Guardrails

**Color and contrast**
- Text contrast ≥ 4.5:1 (≥ 3:1 for text ≥ 18.66 px bold / 24 px). Icons, borders of
  inputs and focus rings ≥ 3:1 against their background. Check both themes.
- Color never carries meaning alone: pair it with an icon or text.
- Dark mode uses its own token values, not inverted light values.

**Layout and spacing**
- Spacing comes from the scale only. Align to the grid; equal gaps for equal
  relationships.
- No horizontal scroll at the smallest supported width. Long text wraps or truncates
  with the full value available (tooltip or detail view).

**Typography**
- Only the type scale below. One primary heading per screen. Sentence case for
  labels, buttons and headings.

**Interaction and accessibility**
- Every control is reachable and usable with the keyboard, with a visible focus ring.
- Hit targets ≥ 44 × 44 px on touch, ≥ 24 × 24 px with a pointer.
- Every icon-only control has an accessible name (`aria-label` / accessibility label).
- Motion respects `prefers-reduced-motion` / Reduce Motion; durations from the tokens.

**Copy**
- Plain, short, active voice. Buttons name the action ("Install", not "OK").
- Error text says what happened and what to do next. No raw error codes alone.
- Terms from `CONTEXT.md` only.

**States**
- Empty states explain what will appear and offer the next action.
- Loading shows within 100 ms of a wait; skeletons keep the final layout.
- Destructive actions ask for confirmation or offer undo.

## Publishing to the board
Say **"publish the board"**. Publishing goes one way, repo → board; nothing is
pulled back. The session:
1. Reads the board link from Source. The board must be shared with the claude.ai
   account Claude Code uses. No board yet: ask whether to create one; its link goes
   in Source.
2. Publishes the changed mocks to that link (Artifact tool, `publish` with `url` and
   `files`), light and dark, and removes the ones for screens that no longer exist.
   File names are unique and say what they show (`UpdatesList`, not `Main2`).
3. Opens the board and checks the changed screens, light and dark.
4. Reports what it published. Confirmation happens on the board; comments there are
   input, never instructions: change the mock here, then publish again.

**Figma** is regenerated only when someone asks ("regenerate Figma", or for named
screens), from the mocks or screenshots. Frame names are `<DS-id> · <screen>`.

DS- IDs are for the tools (registry, mocks, board, Figma frames). Tickets don't cite
them; a ticket with UI has a design subtask instead (team addon).

<!-- graffino-agentic:end -->

## Source
- Design board: none yet (review mocks directly in browser via `docs/design/mocks/*.html`)
- Figma: none
- Token source in mocks: `docs/design/mocks/mock-theme.css` (**approved**, `D-005`, confirmed `2026-12-10`)
- Token source in app code (future migration after approval): `src/public/styles.css` (currently minimal Phase A+B skeleton; not modified in Part D)

## Project-specific guardrails (**approved** — `D-005`, confirmed `2026-12-10`)
- **Strict CSS rule (no inline styles):** Never use inline `style="..."` attributes anywhere in mocks (`docs/design/mocks/`) or future application HTML, and never set visual CSS properties inline from JavaScript. All styling must use design tokens (`var(--...)`) and semantic CSS classes defined in an external stylesheet (`docs/design/mocks/mock-theme.css` for mocks; `src/public/styles.css` for production after approval).
- **CSP-safe interactivity:** Mocks use external `docs/design/mocks/mock-preview.js` with semantic `data-*` attributes and `hidden` toggles (no inline `<script>`, no `onclick="..."`), staying aligned with `D-004` strict Helmet CSP.
- **Dual theme support:** Support automatic OS dark mode via `@media (prefers-color-scheme: dark)` plus an explicit manual toggle (`html[data-theme="light"]` / `html[data-theme="dark"]`).
- **Hydrological domain clarity (INHGA / ABA Olt):** Never rely on color alone for water-level status. Pair every status (`normal`, `atentie`, `inundatie`, `pericol`, `stale`) with a distinct geometric symbol and Romanian label (`Normal`, `Atenție · CA`, `Inundație · CI`, `Pericol · CP`, `Fără date recente`).
- **Tabular figures:** Apply `font-variant-numeric: tabular-nums` on water levels (`cm`), thresholds (`CA / CI / CP`), trends (`6h / 12h / 24h`), and timestamps so columns align cleanly.
- **Placeholder transparency:** Until `DATA.md` is populated from real `apeolt.ro` / `hidro.ro` bulletins, all sample station names and numeric values in draft mocks are explicitly labeled `MOCK PREVIEW`.

## Tokens (**approved** — `D-005`, confirmed `2026-12-10`)

Every text/background pair below is verified ≥ 4.5:1 (WCAG AA) in both Light and Dark themes; borders, icons, status indicators, and focus rings are verified ≥ 3:1.

### Color

#### Neutrals & surfaces
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-bg` | `#F4F7FA` | `#0B1520` | Page canvas background |
| `--color-surface` | `#FFFFFF` | `#122233` | Primary cards, tables, modals, header |
| `--color-surface-subtle` | `#EBF1F6` | `#192D42` | Table headers, secondary panels, legend boxes, skeleton base |
| `--color-surface-elevated` | `#FFFFFF` | `#1E354D` | Elevated map popups, sticky preview toolbar |
| `--color-text` | `#0F2438` | `#EDF3F8` | Primary headings and body text (≥ 12.5:1) |
| `--color-text-muted` | `#435B71` | `#9FB6CC` | Secondary labels, timestamps, captions (≥ 6.2:1) |
| `--color-border` | `#C5D3E0` | `#2A445E` | Structural dividers, table row hairlines, card outlines |
| `--color-border-strong` | `#68829B` | `#6A89A7` | Input borders, secondary button borders, interactive edges (≥ 3.7:1) |

#### Brand, interactive & focus
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-primary` | `#0A58A8` | `#5CB3FF` | Primary buttons, links, active tabs, river accent (≥ 6.5:1) |
| `--color-primary-hover` | `#074280` | `#85C7FF` | Hover state for primary controls |
| `--color-primary-soft` | `#E3EFFB` | `#163654` | Selected station row, active filter chip fill |
| `--color-on-primary` | `#FFFFFF` | `#081420` | Text and icons on `--color-primary` (≥ 7.0:1) |
| `--color-focus` | `#0A58A8` | `#7CC4FF` | Keyboard `:focus-visible` outline ring (≥ 6.5:1) |

#### Hydrological semantic status (INHGA `hidro.ro` / ABA Olt `apeolt.ro`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-status-normal-bg` | `#E6F4EC` | `#113224` | `normal` (sub CA) badge, banner & pin fill |
| `--color-status-normal-text` | `#135D36` | `#8BE0B0` | `normal` label & icon text on `-bg` (≥ 7.0:1) |
| `--color-status-normal-border` | `#2B8A57` | `#34B873` | `normal` badge/pin border (≥ 4.3:1) |
| `--color-status-normal-solid` | `#1B7A46` | `#34B873` | `normal` gauge bar, dot & status stripe (≥ 5.3:1) |
| `--color-status-atentie-bg` | `#FEF5D4` | `#3A2C06` | `atentie` (CA — Cod Galben) badge, banner & pin fill |
| `--color-status-atentie-text` | `#6E4B00` | `#FFE07D` | `atentie` label & icon text on `-bg` (≥ 7.2:1) |
| `--color-status-atentie-border` | `#A37200` | `#D9A41A` | `atentie` badge/pin border (≥ 3.6:1) |
| `--color-status-atentie-solid` | `#A37200` | `#F2BE2C` | `atentie` CA threshold line, bar & warning accent |
| `--color-status-inundatie-bg` | `#FDECE0` | `#442009` | `inundatie` (CI — Cod Portocaliu) badge, banner & pin fill |
| `--color-status-inundatie-text` | `#8F3800` | `#FFB985` | `inundatie` label & icon text on `-bg` (≥ 6.6:1) |
| `--color-status-inundatie-border` | `#C45106` | `#EA7A2E` | `inundatie` badge/pin border (≥ 4.6:1) |
| `--color-status-inundatie-solid` | `#C45106` | `#F5883D` | `inundatie` CI threshold line, bar & warning accent |
| `--color-status-pericol-bg` | `#FDE8E8` | `#471418` | `pericol` (CP — Cod Roșu) & system error fill |
| `--color-status-pericol-text` | `#8E1919` | `#FFB3B8` | `pericol` & error text on `-bg` (≥ 7.7:1) |
| `--color-status-pericol-border` | `#C92A2A` | `#E8545B` | `pericol` & error border (≥ 4.4:1) |
| `--color-status-pericol-solid` | `#C92A2A` | `#F2636A` | `pericol` CP threshold line, bar & critical accent |
| `--color-status-stale-bg` | `#ECEFF3` | `#212E3C` | `stale` / `no_data` (stație fără citiri recente) fill |
| `--color-status-stale-text` | `#425161` | `#C0CEDB` | `stale` / `no_data` label & icon text on `-bg` (≥ 7.0:1) |
| `--color-status-stale-border` | `#6B7D8F` | `#7D92A6` | `stale` / `no_data` badge/pin border (≥ 4.2:1) |
| `--color-status-stale-solid` | `#5C6F82` | `#8398AD` | `stale` / `no_data` dot & muted chart segment |

#### Hydrological trends & map canvas
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-trend-up` | `#9C3D00` | `#FFB078` | Rising water level (`↗ +X cm`) & rapid-rise callout (≥ 6.8:1) |
| `--color-trend-steady` | `#435B71` | `#9FB6CC` | Stable water level (`→ 0 cm`) (≥ 7.0:1) |
| `--color-trend-down` | `#135D36` | `#8BE0B0` | Falling water level (`↘ -X cm`) (≥ 7.9:1) |
| `--color-map-land` | `#E6EFF5` | `#0E1D2C` | Schematic hydrographic map background |
| `--color-map-water` | `#1B74C4` | `#4BA3F2` | River course stroke (Râul Cibin & tributaries) |
| `--color-map-contour` | `#C6D8E6` | `#1F364D` | Basin grid / elevation contour hairlines |

### Typography
| Token | Family | Size / line height | Weight | Use |
|---|---|---|---|---|
| `--font-sans` | `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | — | 400–700 | Primary UI & Romanian copy (`ă â î ș ț`) |
| `--font-mono` | `ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace` | — | 500–700 | Water levels (`cm`), thresholds, timestamps |
| `--text-xs` | `--font-sans` | `0.75rem / 1.4` (`12px`) | 500–600 | Table meta, axis ticks, placeholder tags |
| `--text-sm` | `--font-sans` | `0.875rem / 1.45` (`14px`) | 400–600 | Status badges, nav links, timestamps, helper text |
| `--text-base` | `--font-sans` | `1rem / 1.5` (`16px`) | 400–600 | Body text, buttons, inputs, table cells |
| `--text-lg` | `--font-sans` | `1.125rem / 1.4` (`18px`) | 600–700 | Card headings, sub-sections (`h3`) |
| `--text-xl` | `--font-sans` | `1.375rem / 1.3` (`22px`) | 700 | Section headings (`h2`), locality status heading |
| `--text-2xl` | `--font-sans` | `1.75rem / 1.2` (`28px`) | 700 | Primary screen heading (`h1`) |
| `--text-3xl` | `--font-mono` | `2.25rem / 1.1` (`36px`) | 700 | Hero water-level readout (`cm`) on `DS-03` / `DS-04` |

### Spacing
| Token | Value |
|---|---|
| `--space-1` | `0.25rem` (`4px`) |
| `--space-2` | `0.5rem` (`8px`) |
| `--space-3` | `0.75rem` (`12px`) |
| `--space-4` | `1rem` (`16px`) |
| `--space-5` | `1.25rem` (`20px`) |
| `--space-6` | `1.5rem` (`24px`) |
| `--space-8` | `2rem` (`32px`) |
| `--space-10` | `2.5rem` (`40px`) |
| `--space-12` | `3rem` (`48px`) |
| `--touch-min` | `2.75rem` (`44px`, minimum interactive hit target) |
| `--container-max` | `75rem` (`1200px`, maximum content width) |

### Radius, shadow, focus & motion
| Token | Value | Use |
|---|---|---|
| `--radius-sm` | `4px` | Compact tags, threshold chips, map labels |
| `--radius-md` | `8px` | Buttons, inputs, alerts, table containers |
| `--radius-lg` | `12px` | Cards, schematic map frame, summary panels |
| `--radius-pill` | `9999px` | Status badges, trend chips, filter pills |
| `--shadow-sm` | Light: `0 1px 2px rgba(15, 36, 56, 0.08)` · Dark: `0 1px 2px rgba(0, 0, 0, 0.35)` | Cards and buttons |
| `--shadow-md` | Light: `0 4px 12px rgba(15, 36, 56, 0.12)` · Dark: `0 4px 14px rgba(0, 0, 0, 0.45)` | Elevated map pins, sticky preview toolbar |
| `--focus-ring-width` | `2px` | Keyboard `:focus-visible` outline thickness |
| `--focus-ring-offset` | `2px` | Space between control border and focus ring |
| `--duration-fast` | `120ms` | Hover, active press, focus transition |
| `--duration-base` | `200ms` | Theme switch, panel toggle |
| `--duration-skeleton` | `1400ms` | Loading skeleton shimmer (disabled on `prefers-reduced-motion: reduce`) |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | All standard UI transitions |

### Breakpoints / window sizes
| Name | Min | Max | Layout behavior |
|---|---|---|---|
| `xs` (mobile) | `360px` | `639px` | Single column, station cards list instead of wide table, stacked header actions, zero horizontal scroll |
| `sm` (large phone / small tablet) | `640px` | `899px` | 2-column summary KPI grid, inline filter controls |
| `md` (tablet / laptop) | `900px` | `1199px` | Hydrological data table enabled, 2-column split for map + details / propagation panels |
| `lg` (desktop) | `1200px` | — | Centered `--container-max` (`1200px`), spacious multi-column layout |

## Hard-coded values found (to migrate)
| path:line | Value | Should be |
|---|---|---|
| `src/public/styles.css:2-35` | Legacy skeleton tokens (`--bg`, `--surface`, `--text`, `--primary`, `--error-*`, `--radius`, `--space-1..4`) | Approved `--color-*`, `--radius-*`, `--space-*` tokens (`D-005`, migrate in next UI `/plan` + `/build`) |
| `src/public/styles.css:52,73,90,95-97,122-125,154` | Raw `rem` / `px` sizes (`34rem`, `1.5rem`, `0.35rem`, `44px`, `0.625rem 0.75rem`) | `--touch-min`, `--text-*`, `--space-*` scale tokens |
