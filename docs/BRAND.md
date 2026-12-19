# New Opening Radar — Brand Identity & Design System (`Signal Intelligence`)

> **Tagline:** *See what’s opening. Before everyone else.*  
> **Pillar Motto:** `DISCOVER · ANALYZE · ACT`

## 1. Logo System — *The Signal Sweep*

All production SVG logo assets live under [`assets/brand/`](../assets/brand/):

| File | Format | Usage |
|---|---|---|
| [`logo-horizontal.svg`](../assets/brand/logo-horizontal.svg) | Full horizontal lockup (`640×220`) | Presentations, reports, dark hero headers |
| [`app-icon-dark.svg`](../assets/brand/app-icon-dark.svg) | Square app icon (`512×512`, Midnight Ink) | PWA / Apple Touch Icon / dark launcher |
| [`app-icon-light.svg`](../assets/brand/app-icon-light.svg) | Square app icon (`512×512`, Light Neutral) | Light backgrounds, partner directories |
| [`logo-mono-light.svg`](../assets/brand/logo-mono-light.svg) | Monochrome white emblem (`180×180`) | Watermarks, dark slides, embroidery |
| [`logo-mono-dark.svg`](../assets/brand/logo-mono-dark.svg) | Monochrome dark emblem (`180×180`) | Print reports, invoices, light monochrome |
| [`favicon.svg`](../assets/brand/favicon.svg) | Browser favicon (`32×32`, legible at `16px`) | Browser tabs & bookmarks |
| [`og-card.svg`](../assets/brand/og-card.svg) | Open Graph / Social Card (`1200×630`) | Link previews (LinkedIn, X, Slack) |

## 2. Color System — 60 / 30 / 10 Rule

| Role | Token | Hex | Application |
|---|---|---|---|
| **60% Canvas** | `--brand-midnight` | `#0B1220` | Primary dark canvas (`Midnight Ink`) |
| **30% Structure** | `--brand-slate` | `#263449` | Borders, panels, navigation pills (`Slate Blue`) |
| **10% Signal** | `--brand-lime` | `#C7F36B` | Primary CTAs (`#0B1220` ink text), `RADAR` wordmark accent, active territory bounds, key signals |
| Positive / Observed | `--emerald-text` | `#42D6A4` | Live feed dot, observed parcel rings, contacted/positive indicators |
| Warning / Warm | `--amber-text` | `#FFBF69` | Warm score tier (`55–74`), buildout/qualified chips |
| Critical / Hot | `--rose-text` | `#FF647C` | Hot priority signals (`≥75`), Full Liquor category, heat cores |
| Primary Text | `--text-primary` | `#F4F7FC` | High-contrast dark-mode primary copy (`#0B1220` in light companion) |
| Secondary Text | `--text-muted` | `#9BAAC0` | Technical labels, timestamps, muted metadata |

**Restraint Rule:** Reserve Signal Lime (`#C7F36B`) strictly for primary actions, active states, and high-priority signals—never wash secondary chrome in lime, and avoid purple gradients or generic AI-neon clichés.

## 3. Typography

- **Primary UI & Headlines:** `Space Grotesk` (weights `400`, `500`, `600`, `700`) — wordmark, navigation, buttons, and KPI numerals (`tabular-nums`).
- **Data & Telemetry:** `IBM Plex Mono` (weights `400`, `500`, `600`) — coordinates, license codes, filing dates, source IDs, quality scores, and bounding-box summaries.
