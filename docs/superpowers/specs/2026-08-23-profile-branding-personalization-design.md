# Profile & Business Branding Personalization — Design Spec

**Date:** 2026-08-23
**Status:** Approved design, ready for implementation planning
**Builds on:** [2026-08-15-profile-customization-design.md](2026-08-15-profile-customization-design.md) (backend self-service profile capability — built, never wired to UI)

## Background

An audit (2026-08-23) of every actor's profile settings — Tenant (business), Tenant
Admin, Tenant Staff — across both frontend and backend found:

- The 2026-08-15 spec's backend (self-service `GET/PUT/POST/DELETE api/account/me[/photo]`,
  `ApplicationUser.PhotoUrl`, sync to `TenantMember.PhotoUrl`) is fully built and correct,
  but has **zero frontend consumers** — no page, no menu entry, dead code from the UI's
  perspective.
- The business's own logo/branding (`BusinessProfile.Logo`, exposed as `LogoUrl` on
  `GetBusinessProfileQuery`/`UpdateBusinessProfileCommand`) only accepts a pre-hosted URL
  string — there is no file-upload path for it, and no UI field for it at all on
  `BusinessProfilePage.tsx`.
- **Live bug:** `businessProfileService.ts`'s `updateBusinessProfile()` hardcodes
  `logoUrl: null` on every save, silently wiping any server-side logo value.
- The only fully working photo display anywhere in the app is the public booking
  staff-selection step (`StaffStep.tsx`), which already renders `TenantMember.PhotoUrl`
  with an initials fallback.
- Four branding display surfaces exist but show no tenant-specific branding at all today:
  internal app sidebar brand block (`ModuleSwitcher.tsx`), Team page member rows
  (`TeamMemberTable.tsx`), Topbar account avatar, and the public booking page header
  (`PublicBookingLayout.tsx`, which doesn't even fetch a tenant name — `businessName` is
  wired nowhere and always falls back to literal text).

Full audit findings are in the conversation this spec originated from; this document
covers only what's being built.

## Scope

**In scope:**
- Business logo upload/removal (new capability — file upload, not just the existing
  URL-string field)
- Fixing the `logoUrl: null` regression in `businessProfileService.ts`
- A self-service "My Profile" page (all roles) wiring up the already-built 2026-08-15
  backend — photo upload/removal, name/phone edit
- A shared `ImageUploadField` component (preview, validation, remove) used by both the
  business-logo section and the My Profile page — no reusable uploader exists today
- Wiring tenant branding (business name + logo, with ApexBooking-default fallback) into:
  internal app sidebar brand block, Topbar account avatar, Team page member rows, public
  booking page header
- Backend: new business-logo upload/remove endpoints, `BusinessProfile.SetLogo()`,
  generalizing `LocalDiskFileStorageService`'s hardcoded folder, extending
  `AppearanceDto` and `PublicThemeDto` with `BusinessName`/`LogoUrl`

**Out of scope (explicit):**
- Admin uploading a photo on a staff member's behalf — user decision: self-service only,
  staff manage their own photo via My Profile
- Workspace/location photos (distinct from a person's profile photo) — not requested
  beyond the original "photo of each workspace for every member" framing, which this
  spec interprets as *staff profile photos*, not a separate workspace-photo concept; if a
  literal per-branch workspace photo is wanted later, that's a new spec
- Cloud blob storage — local disk remains sufficient per the 2026-08-15 spec's reasoning;
  unchanged here
- `bannerImageUrl` on `PublicBookingLayout` (an existing unused "reserved for future"
  prop) — left untouched
- `ChangeMyPassword` UI — already out of scope in the prior spec's UI gap; not pulled in
  here since it's orthogonal to branding/photos

## Architecture

Two branding queries already exist and already load `Tenant.BusinessProfile` for theme
fields — `GetAppearanceQuery` (authenticated, all roles, consumed shell-wide by
`DashboardLayout`) and `GetPublicThemeQuery` (anonymous, consumed by the public booking
wizard's bootstrap fetch). Rather than introducing new branding endpoints, both get two
additive fields: `BusinessName`, `LogoUrl`. This keeps branding data flowing through the
same fetch every consuming component already performs, with no new round-trip.

The business logo gets its own upload endpoint pair (`POST`/`DELETE
api/tenant/profile/logo`) rather than a generic parameterized upload endpoint — mirrors
the existing `me/photo` pattern exactly, keeps auth rules (`ManagementOnly` vs.
any-authenticated-role) explicit per route instead of parameterized, and avoids
introducing an abstraction with only two call sites.

## Backend changes

### File storage generalization

`LocalDiskFileStorageService.RelativeRoot` (`Infrastructure/ExternalServices/Storage/LocalDiskFileStorageService.cs:16`)
is hardcoded to `"uploads/profile-photos"`. Change it to `"uploads"`; each caller now
prefixes its own subfolder into the `fileName` argument it builds (already documented as
supporting subdirectories):
- `UpdateMyProfilePhotoHandler` builds `"profile-photos/{userId}/{guid}.{ext}"` (was
  implicit via the old hardcoded root — now explicit)
- New `UpdateBusinessLogoHandler` builds `"business-logos/{tenantId}/{guid}.{ext}"`

No interface change to `IFileStorageService`. `GetRelativePathFromUrl`'s marker logic in
the same file needs the same generalization (match on `"uploads/"`, not the old
`RelativeRoot` constant) so `DeleteAsync` still resolves both photo and logo URLs.

### Business logo upload/removal

- `BusinessProfile` (`Core.Domain/Entities/BusinessProfile.cs`) gets `SetLogo(string?
  logoUrl)`, mirroring `ApplicationUser.UpdatePhoto` — a focused method instead of
  routing logo changes through the general-purpose `UpdateDetails`.
- New commands: `UpdateBusinessLogoCommand(Stream, ContentType, Extension) :
  ICommand<string>`, `RemoveBusinessLogoCommand : ICommand`, handlers following
  `UpdateMyProfilePhotoHandler`'s shape — save/delete via `IFileStorageService`, best-effort
  delete of the old file, `ManagementOnly` scoping via the ambient tenant context.
- New `TenantController` routes, both `[Authorize(Policy = "ManagementOnly")]`:
  - `POST api/tenant/profile/logo` (`[FromForm] IFormFile logo`) — same validation as
    `AccountController.UploadMyProfilePhoto` (≤5MB, jpeg/png/webp only). Returns `{
    logoUrl }`.
  - `DELETE api/tenant/profile/logo`
- `BusinessProfileDto`/`UpdateBusinessProfileCommand` keep their existing `LogoUrl`
  field unchanged (still round-trips the current value on non-logo edits) — only the
  *upload mechanism* is new, the read/write-a-URL-string contract stays as-is.

### Branding data for display surfaces

- `AppearanceDto` (`Features/Tenancy/Queries/GetAppearance/AppearanceDto.cs`) gains
  `BusinessName`, `LogoUrl`. `GetAppearanceHandler.cs:34-38` already has
  `tenant.BusinessProfile` loaded — passes the two new fields through.
- `PublicThemeDto` (`Features/PublicBookings/Queries/GetPublicTheme/PublicThemeDto.cs`)
  gains the same two fields; `GetPublicThemeHandler.cs:37` already loads
  `tenant.BusinessProfile` via the same tenant-scoped lookup — same treatment. Falls back
  to `null` (not "ApexBooking" — that default lives in the frontend component, matching
  how `DefaultTheme` already works in this handler) when `BusinessProfile` is absent.

### No backend change needed for

Team page (`TeamMemberSummary` already returns `PhotoUrl`), staff self-service photo
(already correctly implemented and synced), public booking staff selection (already
works end-to-end).

## Frontend changes

### Bug fix

`businessProfileService.ts`: remove the hardcoded `logoUrl: null` in
`updateBusinessProfile()`; add `logoUrl: string | null` to `IBusinessProfile.ts`; thread
it through `toBusinessProfile()`.

### Shared upload component

New `ImageUploadField` (`components/common/ImageUploadField.tsx`, matching where other
shared form primitives already live): file picker + drag-drop, client-side type/size validation
matching the backend's limits (jpeg/png/webp, ≤5MB), image preview, remove button,
loading/error states. No prior art to extend — this is new.

### My Profile page (self-service, all roles)

- New route (e.g. `/profile`), reachable by every authenticated role — unlike `/settings`
  which is `allowedRoles={[Role.Owner]}`-gated.
- New "My Profile" entry in `Topbar.tsx`'s account dropdown, placed above the existing
  conditional "Settings" item (which stays Owner-only).
- Wires up the already-built `accountService.ts` (`getMyProfile`, `updateMyProfile`,
  `uploadMyProfilePhoto`, `removeMyProfilePhoto`) — no new frontend service code, only
  the page/UI consuming it.
- Uses `ImageUploadField` for the photo section.

### Topbar avatar

New `useMyProfile` hook: fetches `GET api/account/me` once per session (simple
fetch-on-mount + cache, no new state-management library), exposes `photoUrl`. `Topbar.tsx`
swaps its initial-circle for `<img src={photoUrl}>` when set, keeping the initial circle
as fallback. Re-fetched after a successful upload/remove on the My Profile page so the
Topbar reflects changes without a full page reload.

### Business logo section (BusinessProfilePage)

New section using `ImageUploadField`, calling new `uploadBusinessLogo`/
`removeBusinessLogo` functions added to `businessProfileService.ts` (multipart POST to
`api/tenant/profile/logo`, DELETE to the same route) — same shape as
`accountService.ts`'s existing photo functions.

### Internal app sidebar brand (ModuleSwitcher)

`DashboardLayout.tsx:21` already calls `useAppearance()`. Thread `appearance.businessName`
/`appearance.logoUrl` into `ModuleSwitcher` as new optional props. When `logoUrl` is set,
render it (with `businessName` as alt text and label) in place of the hardcoded
`/favicon.svg` + "ApexBooking" text; when unset, keep today's exact ApexBooking
wordmark/icon behavior unchanged (per your explicit default-branding answer). Applies to
all three of `ModuleSwitcher`'s render branches (single-module, collapsed, multi-module
switcher).

### Team page

`TeamMemberTable.tsx` gets an avatar cell: `member.photoUrl` → `<img>`, else an initials
circle. Match the existing visual pattern from `StaffStep.tsx`/`MasterVisualGrid.tsx`
(same size conventions where reasonable) rather than inventing a new avatar style.

### Public booking header

`usePublicBookingWizard.ts`'s `getPublicTheme(slug)` call picks up the two new fields;
the hook's returned state gains `businessName`/`logoUrl`. `PublicBookingPage.tsx` passes
both into `PublicBookingLayout`, which swaps its hardcoded `<img src="/favicon.svg">` for
the tenant logo when `logoUrl` is set, else keeps today's ApexBooking favicon (per your
default-branding answer). `businessName` text keeps its existing `?? 'Book an
appointment'` fallback pattern — the "Book an appointment" default and the "ApexBooking
favicon" default are independent, since one is about the *label* and the other about the
*icon*.

## Testing

- Backend: handler unit tests for `UpdateBusinessLogoCommand`/`RemoveBusinessLogoCommand`
  (mirror whatever pattern `UpdateMyProfilePhotoHandler`'s tests use, if any exist —
  otherwise new tests following the domain-layer test project's existing conventions),
  and assertions that `GetAppearanceHandler`/`GetPublicThemeHandler` correctly surface
  the new fields (including the "no `BusinessProfile`" fallback path).
- Frontend: component tests for `ImageUploadField` (validation rejects oversized/wrong-type
  files, preview renders, remove clears state), and fallback-rendering tests for
  `ModuleSwitcher`/`PublicBookingLayout`/`TeamMemberTable` (logo/photo set vs. unset).
- Manual in-browser verification of all four display surfaces (internal sidebar, Topbar,
  Team page, public booking header) with and without a logo/photo set, per this
  project's UI-testing requirement — this cannot be confirmed by type-checking or unit
  tests alone.

## Rollout note

Every new field is nullable and every new endpoint is additive — no migration data
backfill, no feature flag needed. The one EF Core migration required is for
`BusinessProfile`'s existing `Logo` column, which already exists (no schema change here,
since the upload endpoint writes to the same existing column the URL-string path already
used).
