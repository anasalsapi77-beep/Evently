# Evently interface design

The interface uses one shared visual language across discovery, attendee, organizer, and admin routes.

## Visual tokens

- Primary action: violet gradient (`#8067ed` → `#6045d0`).
- Main ink: deep plum (`#211d35`).
- Page canvas: soft lavender-grey (`#f8f7fc`).
- Surfaces: white with a subtle lavender border (`#ebe7f3`).
- Supporting accent: warm coral (`#f27c76`).
- Typography: DM Sans for interface copy and Manrope for display headings.

The token layer and shared components are maintained in `src/ui-polish.css` and `src/design-system.css`. Existing page-specific styles remain close to their pages so route-level CSS can be maintained without changing application behavior.

## Pages covered

- Discovery home: sticky glass header, event discovery, search, category chips, responsive event cards, organizer call-to-action, and footer navigation.
- Event details: editorial event hero, details and fact panels, sticky desktop booking card, and stacked mobile layout.
- Authentication: split-panel sign-in, registration, password recovery, and password reset experience.
- Attendee profile: account details and organizer payment connection settings.
- My bookings: reservation cards, ticket and payment status, cancellation and refund actions, and empty/loading/error states.
- Organizer workspace: KPI cards, event cards, ticket occupancy, event editor, and per-event booking table.
- Administration: metrics, searchable data tables, role controls, moderation actions, and payment-readiness indicators.
- Payment result and 404: focused result state and consistent recovery action.

## Responsive and interaction standards

- Layouts collapse to a single column on narrow screens; data tables remain horizontally scrollable rather than clipping columns.
- Interactive controls have visible focus states and minimum touch-friendly sizing.
- Hover motion is restrained and disabled for users who request reduced motion.
- Loading, empty, success, and error messages remain visible and use clear semantic colors.
- The UI layer does not invent user counts, event ratings, organizer testimonials, or payment capabilities. Payment readiness labels come from the existing Supabase/Stripe state.

## Styling ownership

`src/index.css` provides original structural styles. `src/design-system.css` provides the first shared design pass. `src/ui-polish.css` is the final shared visual layer. Route-specific CSS files include scoped overrides so independently loaded routes retain the same finish when opened directly.
