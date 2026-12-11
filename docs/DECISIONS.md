# AI Studio — Architectural Decisions

**Last updated**: 2026-12-11

## Decision 001 — Local-first development

Use Ollama for local coding assistance and local inference experiments.

**Implementation**: Ollama running locally with `qwen3.5:9b-48k` model loaded.

---

## Decision 002 — Separate inference from application hosting

Cloudflare hosts the application and its API. Heavy image inference runs separately.

**Implementation**:
- Cloudflare Workers proxy to backend FastAPI server
- Backend handles heavy ML operations locally or via GPU service
- R2 bucket stores generated images

---

## Decision 003 — Separate 2D and 3D workflows

Photorealistic virtual try-on and physically based 3D garment fitting are separate systems.

**Implementation**:
- 2D: FastAPI routes (`/api/generate/tryon`) for photorealistic AI generation
- 3D: Separate routes (`/api/avatar/*`) for Three.js avatar viewer
- Garment mapping is a distinct operation from try-on generation

---

## Decision 004 — Preserve user privacy

Do not commit personal photographs, generated private images, credentials or model weights.

**Implementation**:
- Images stored in R2 bucket with lifecycle rules
- `.gitignore` excludes sensitive files
- Model weights never committed to version control

---

## Decision 005 — Component-first frontend architecture

Build UI from reusable components before implementing specific features.

**Implementation**:
- `src/components/ui/` - Basic UI elements (Button, ImagePreview)
- `src/components/features/` - Feature modules (UploadPanel)
- `src/types/` - Shared TypeScript interfaces
- Composition over inheritance for React components

---

## Decision 006 — Dashboard-first user flow

Implement landing page and upload workflow before avatar editor.

**Implementation**:
- Phase 2a: Dashboard with hero, upload zone, image grid (COMPLETED)
- Phase 2b: Avatar editing and measurement input forms (PENDING)
- User flows: Upload → Preview → Generate Try-On → View in 3D

---

## Decision 007 — CSS reset strategy

Use global CSS reset + utility classes instead of CSS-in-JS.

**Implementation**:
- `src/index.css` - Global reset (box-sizing, typography, scrollbars)
- Component-specific styles in `src/App.css`
- Minimal inline styles for layout flexibility

---

## Decision 008 — TypeScript-first development

Type all interfaces upfront; use `.d.ts` for shared contracts.

**Implementation**:
- All component props typed explicitly
- Shared types in `src/types/index.d.ts`
- No any/any[] except where intentional

---

## Decision 009 — Hash-based tab routing (no router dependency)

Use the URL hash (`#/dashboard`, `#/projects`, `#/analytics`, `#/settings`) as the single source of truth for tab navigation. App owns `activeTab`; Layout → Header/Sidebar all use one `onTabChange` callback. `hashchange` drives direct links, refresh, back/forward. The CustomEvent fallback is retained for standalone/backward-compatible callers.

**Rationale**: Fixes dead header navigation without adding React Router or changing the existing single-page architecture.

---

## Decision 010 — One Layout shell; hand-written utility CSS (no Tailwind)

App renders exactly one `Layout`. Pages return content only and must not wrap themselves in Layout. This project has no Tailwind; shell layout primitives (`app-shell`, `app-header`, `app-body`, `app-main`, `app-sidebar`, drawer/overlay behavior) live in `src/design-system/main.css` with real media queries and transforms.

**Rationale**: Duplicate Layouts caused duplicate fixed headers/sidebars and content overlap; missing Tailwind classes made `md:static`/`translate-x-0`/`text-white` no-ops.

**Rule for future work**: Define any new utility class in `main.css` (or use existing design tokens) rather than assuming Tailwind provides it.

---

## Decision 011 — Extend hand-written utility CSS; do not introduce Tailwind

Phase 2 found 82 utility classes used in JSX but not defined in `main.css` (grids, colors, spacing, hover/focus, sizing). We implement them in the existing design system rather than installing Tailwind.

**Rationale**: The shell, tokens and responsive behavior are already hand-written and browser-verified; adding Tailwind would introduce a second styling system, risk overriding the established scale/tokens, and require a build/config migration with no functional benefit.

**Rules**:
- Implement missing utilities in `src/design-system/main.css`, grouped and commented, using existing `--color-*`/`--space-*` tokens.
- Keep one spacing scale (4px grid). Do not add ad-hoc pixel values.
- Escape slash-variant selectors (`.bg-white\/50`, `.hover\:bg-purple-light\/50`).
- Prefer semantic component classes (`.card`, `.page-grid`, `.growth-preview`) for page-level layout over long arbitrary utility lists.

---

## Decision 012 — Semantic `.page-grid` for content + rail layouts

All four pages use `.page-grid` (single column below 1280px; `minmax(0,1fr) minmax(0,22rem)` at ≥1280px with `align-items:start`) instead of the previous `lg:grid-cols-[repeat(2,…),_minmax(0,32rem)]` arbitrary classes.

**Rationale**: With the 280px in-flow sidebar, a 32rem rail does not fit at 1024px; the old classes were also undefined in the CSS. The 22rem rail fits at 1280px+, and tablet/mobile get full-width cards. Grid children get `min-width:0` to prevent overflow.

**Rule**: Page-level two-column layouts use `.page-grid`; card grids use `grid-cols-1 lg:grid-cols-3` (not `md:`) so cards are not compressed next to the sidebar at tablet widths.

---

## Decision 013 — Dashboard becomes the AI Studio workspace; no Figma asset reuse

The Dashboard route renders the Figma AI Studio workspace (toolbar, three synchronized Three.js mannequin views, wardrobe, measurements dialog, page-scoped footer). Header, sidebar and the other three pages stay unchanged; `Layout` gained a `showFooter` prop so only Dashboard suppresses the global shell footer.

**Rationale**: The user asked for the full Figma page interface while keeping settings, analytics and the sidebar as they are. Keeping the existing shell avoids two competing layouts and preserves the already-verified navigation.

**3D approach**: `MannequinViewer` builds one procedural mannequin scene from Three.js primitives and renders it through three cameras (back/profile/front), re-rendering on state changes and resize. One WebGL renderer per panel; no textures, models or image assets. Garments are procedural meshes with an exclusive top slot.

**Asset rule**: Figma node `1:1233` is a read-only visual reference. No image or asset URLs from Figma were fetched. Garment thumbnails are original inline SVG; the footer logo reuses the project's existing B mark path; the human photographs are replaced by procedural geometry.

**State rule**: Measurements, worn items, removed items and filters are React session state only. Dialogs explicitly state that uploads/persistence are not connected; no credits are consumed and no success is simulated.
