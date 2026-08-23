# Profile & Business Branding Personalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a tenant upload a business logo (shown in the internal app sidebar, the public booking header, and falling back to ApexBooking branding when unset), let every tenant role (Owner/Admin/Staff) manage their own profile photo through a UI that reaches the already-built backend, and show those staff photos on the Team page — fixing a live bug along the way where saving the business profile silently wipes the logo.

**Architecture:** Two branding read-queries already load `Tenant.BusinessProfile` for theme fields (`GetAppearanceQuery` for the authenticated shell, `GetPublicThemeQuery` for the anonymous public booking page) — both get two additive fields (`BusinessName`, `LogoUrl`) rather than new endpoints. The business logo gets its own upload/remove endpoint pair mirroring the existing `POST/DELETE api/account/me/photo` self-service pattern. `LocalDiskFileStorageService`'s hardcoded `profile-photos` folder becomes a generic `uploads` root that each caller subfolders into. On the frontend, one new shared `ImageUploadField` component backs both the new business-logo section and a new self-service "My Profile" page that finally wires up the 2026-08-15 spec's orphaned backend.

**Tech Stack:** ASP.NET Core 10 / EF Core 10 / MediatR / FluentValidation (backend), React 19 + TypeScript + axios + React Router 7 (frontend). No automated test runner exists for either the Application/WebApi backend layers or the frontend — see Global Constraints.

**Spec:** `docs/superpowers/specs/2026-08-23-profile-branding-personalization-design.md`

## Global Constraints

- Photo/logo upload limits: `image/jpeg`, `image/png`, `image/webp` only; 5MB max — matches the existing `api/account/me/photo` limits exactly
- File storage: local disk under `ApexBooking.WebApi/wwwroot/uploads/{profile-photos|business-logos}/{id}/{guid}.{ext}`, served via the existing `app.UseStaticFiles()`, behind the existing `IFileStorageService` — no new storage abstraction
- Business logo endpoints use `[Authorize(Policy = "ManagementOnly")]` (Owner/Admin), matching every other `api/tenant/profile*` route. Personal photo endpoints (`api/account/me/photo`) are already any-authenticated-role and are not touched here
- No EF Core migration needed anywhere in this plan — `BusinessProfile.Logo` and `TenantMember.PhotoUrl`/`ApplicationUser.PhotoUrl` columns all already exist from prior work
- **No handler/controller-level automated backend tests** — this repo has exactly one test project (`ApexBooking.Core.Domain.UnitTests`, Domain-layer only). Automated tests in this plan are scoped to the new `BusinessProfile.SetLogo` domain method only; everything above that layer is verified by `dotnet build` succeeding and the manual end-to-end pass in the final task
- **No frontend test framework exists** — `client-app/package.json` has no `test` script and no Vitest/Jest dependency (only `@playwright/test` for e2e, unused by this plan). Do not introduce one. Frontend tasks are verified by `npm run build` (runs `tsc -b && vite build`) succeeding, plus the manual end-to-end pass in the final task
- Admin-on-behalf-of-staff photo upload is explicitly **out of scope** — a staff member's photo is self-service only, via the new My Profile page
- The new My Profile page/route is scoped to the tenant dashboard shell (Owner/Admin/Staff) only — SuperAdmin gets no UI change in this plan, even though the underlying `api/account/me` endpoints already serve them
- Cross-component staleness after a save is accepted, matching the existing precedent: `DashboardLayout`'s own `useAppearance()` call doesn't live-refresh when `AppearanceSettingsPage` (a different component instance) saves a new palette elsewhere — the shell only picks it up on the next full navigation/reload. The same applies here: after a My Profile or Business Profile save, the Topbar avatar / sidebar logo pick up the change on next reload, not instantly. No new shared context or store is introduced to avoid this — it would be new architecture the rest of the app doesn't have

---

### Task 1: Generalize `LocalDiskFileStorageService`'s storage root

**Files:**
- Modify: `src/backend-api/ApexBooking.Core.Domain/Services/IFileStorageService.cs`
- Modify: `src/backend-api/ApexBooking.Infrastructure/ExternalServices/Storage/LocalDiskFileStorageService.cs`
- Modify: `src/backend-api/ApexBooking.Core.Application/Features/Account/Commands/UpdateMyProfilePhoto/UpdateMyProfilePhotoHandler.cs:37`

**Interfaces:**
- Consumes: none new
- Produces: `LocalDiskFileStorageService` now stores under a generic `uploads/` root instead of a hardcoded `uploads/profile-photos/` one — every caller now supplies its own subfolder as part of the `fileName` it passes to `SaveAsync`. Consumed by Task 3/4's new business-logo handlers

- [ ] **Step 1: Update the interface doc comment**

In `IFileStorageService.cs`, the comment currently says "Stores arbitrary binary content (currently: profile photos)". Update it:

```csharp
namespace ApexBooking.Core.Domain.Services
{
    /// <summary>
    /// Stores arbitrary binary content (profile photos, business logos) and returns a URL the
    /// browser can load directly. <paramref name="fileName"/> may include subdirectories (e.g.
    /// "profile-photos/{userId}/{guid}.jpg") — it is the full relative path under the storage
    /// root, not just a leaf name; each caller is responsible for prefixing its own subfolder.
    /// See LocalDiskFileStorageService (Infrastructure) for the current implementation — local
    /// disk under wwwroot, chosen for a single-instance deployment (see the profile customization
    /// design spec); swap in a cloud-backed implementation behind this interface if the
    /// deployment ever needs to scale to multiple instances.
    /// </summary>
    public interface IFileStorageService
    {
        Task<string> SaveAsync(Stream content, string fileName, string contentType, CancellationToken cancellationToken = default);

        /// <summary>Best-effort delete — callers must not let a missing/already-deleted file fail
        /// the request that triggered the delete.</summary>
        Task DeleteAsync(string url, CancellationToken cancellationToken = default);
    }
}
```

- [ ] **Step 2: Generalize the storage root**

In `LocalDiskFileStorageService.cs`, change:

```csharp
        private const string RelativeRoot = "uploads/profile-photos";
```

to:

```csharp
        private const string RelativeRoot = "uploads";
```

No other change is needed in this file — `SaveAsync`'s `relativePath = $"{RelativeRoot}/{fileName}"` and `GetRelativePathFromUrl`'s `marker = $"/{RelativeRoot}/"` both already work generically once `fileName` carries its own subfolder.

- [ ] **Step 3: Make the existing photo handler supply its own subfolder**

In `UpdateMyProfilePhotoHandler.cs:37`, change:

```csharp
            var fileName = $"{userId}/{Guid.NewGuid()}{command.FileExtension}";
```

to:

```csharp
            var fileName = $"profile-photos/{userId}/{Guid.NewGuid()}{command.FileExtension}";
```

This is a pure folder rename on disk going forward — existing stored photo URLs already contain `uploads/profile-photos/...` from before this change (the old hardcoded root produced the same path), so no data migration or backfill is needed.

- [ ] **Step 4: Build to confirm it compiles**

Run: `dotnet build src/backend-api/ApexBooking.Infrastructure/ApexBooking.Infrastructure.csproj`
Expected: `Build succeeded.`

Run: `dotnet build src/backend-api/ApexBooking.Core.Application/ApexBooking.Core.Application.csproj`
Expected: `Build succeeded.`

- [ ] **Step 5: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Domain/Services/IFileStorageService.cs src/backend-api/ApexBooking.Infrastructure/ExternalServices/Storage/LocalDiskFileStorageService.cs src/backend-api/ApexBooking.Core.Application/Features/Account/Commands/UpdateMyProfilePhoto/UpdateMyProfilePhotoHandler.cs
git commit -m "refactor: generalize file storage root so callers own their subfolder"
```

---

### Task 2: `BusinessProfile.SetLogo` domain method

**Files:**
- Modify: `src/backend-api/ApexBooking.Core.Domain/Entities/BusinessProfile.cs`
- Test: `src/backend-api/ApexBooking.Core.Domain.UnitTests/Entities/BusinessProfileTests.cs` (new)

**Interfaces:**
- Consumes: `BusinessProfile.CreateDefault` (existing, `internal static`, already usable from the test project via `InternalsVisibleTo`)
- Produces: `BusinessProfile.SetLogo(string? logoUrl)` — consumed by Task 3/4's handlers

- [ ] **Step 1: Write the failing tests**

Create `src/backend-api/ApexBooking.Core.Domain.UnitTests/Entities/BusinessProfileTests.cs`:

```csharp
using ApexBooking.Core.Domain.Entities;
using ApexBooking.Core.Domain.Enums;
using Xunit;

namespace ApexBooking.Core.Domain.UnitTests.Entities;

public class BusinessProfileTests
{
    private static BusinessProfile CreateProfile() =>
        BusinessProfile.CreateDefault("Ada's Salon", BusinessType.Salon);

    [Fact]
    public void SetLogo_SetsLogoUrl()
    {
        var profile = CreateProfile();

        profile.SetLogo("https://cdn.example.com/logo.png");

        Assert.Equal("https://cdn.example.com/logo.png", profile.Logo);
    }

    [Fact]
    public void SetLogo_WithNull_ClearsLogoUrl()
    {
        var profile = CreateProfile();
        profile.SetLogo("https://cdn.example.com/logo.png");

        profile.SetLogo(null);

        Assert.Null(profile.Logo);
    }

    [Fact]
    public void SetLogo_DoesNotChangeOtherFields()
    {
        var profile = CreateProfile();

        profile.SetLogo("https://cdn.example.com/logo.png");

        Assert.Equal("Ada's Salon", profile.BusinessName);
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `dotnet test src/backend-api/ApexBooking.Core.Domain.UnitTests --filter BusinessProfileTests`
Expected: build error — `BusinessProfile` has no `SetLogo` member yet. (`BusinessType.Salon` is a confirmed member of `ApexBooking.Core.Domain.Enums.BusinessType`, which is `{ BarberShop, Salon, Spa, Clinic, FitnessStudio, AutoRepair, RetailService, Other }`.)

- [ ] **Step 3: Add `SetLogo` to `BusinessProfile`**

In `BusinessProfile.cs`, add this method after `UpdateDetails` and before `UpdateAppearance`:

```csharp
        // Separate from UpdateDetails so the upload flow (Task 3/4's handlers) can change just
        // the logo without needing the business name/description/phone on hand — mirrors
        // ApplicationUser.UpdatePhoto's split from ApplicationUser.UpdateProfile.
        public void SetLogo(string? logoUrl)
        {
            Logo = logoUrl;
        }
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `dotnet test src/backend-api/ApexBooking.Core.Domain.UnitTests --filter BusinessProfileTests`
Expected: 3 tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Domain/Entities/BusinessProfile.cs src/backend-api/ApexBooking.Core.Domain.UnitTests/Entities/BusinessProfileTests.cs
git commit -m "feat: add BusinessProfile.SetLogo domain method"
```

---

### Task 3: `UpdateBusinessLogoCommand`

**Files:**
- Create: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/UpdateBusinessLogoCommand.cs`
- Create: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/UpdateBusinessLogoHandler.cs`

**Interfaces:**
- Consumes: `IFileStorageService.SaveAsync`/`.DeleteAsync` (Task 1), `BusinessProfile.SetLogo` (Task 2), `IUnitOfWork.TenantRepository`/`ITenantEntity` (existing, same pattern as `UpdateBusinessProfileHandler`)
- Produces: `UpdateBusinessLogoCommand : ICommand<string>` — consumed by Task 5's controller

- [ ] **Step 1: Create the command**

Create `UpdateBusinessLogoCommand.cs`:

```csharp
using ApexBooking.Core.Application.Messaging.Abstractions;

namespace ApexBooking.Core.Application.Features.Tenancy.Commands.BusinessProfile
{
    // Content-type and size are validated by the controller before this command is ever
    // dispatched (see TenantController.UploadBusinessLogo), matching
    // UpdateMyProfilePhotoCommand's precedent — FluentValidation has no natural way to inspect a
    // raw Stream.
    public record UpdateBusinessLogoCommand(
        Stream Content,
        string ContentType,
        string FileExtension
    ) : ICommand<string>;
}
```

- [ ] **Step 2: Create the handler**

Create `UpdateBusinessLogoHandler.cs`:

```csharp
using ApexBooking.Core.Application.Messaging.Abstractions;
using ApexBooking.Core.Domain.Interfaces;
using ApexBooking.Core.Domain.Services;
using ApexBooking.SharedKernel.Exceptions;
using ApexBooking.SharedKernel.Services;

namespace ApexBooking.Core.Application.Features.Tenancy.Commands.BusinessProfile
{
    public class UpdateBusinessLogoHandler : ICommandHandler<UpdateBusinessLogoCommand, string>
    {
        private readonly IUnitOfWork _unitOfWork;
        private readonly ITenantEntity _tenantEntity;
        private readonly IFileStorageService _fileStorage;

        public UpdateBusinessLogoHandler(IUnitOfWork unitOfWork, ITenantEntity tenantEntity, IFileStorageService fileStorage)
        {
            _unitOfWork = unitOfWork;
            _tenantEntity = tenantEntity;
            _fileStorage = fileStorage;
        }

        public async Task<string> Handle(UpdateBusinessLogoCommand command, CancellationToken cancellationToken)
        {
            var tenantId = _tenantEntity.TenantId
                ?? throw new BusinessRuleBrokenException("Failed to update business logo. No authenticated tenant context was found.");

            var tenant = await _unitOfWork.TenantRepository.GetAsync(
                predicate: t => t.TenantId == tenantId,
                includes: t => t.BusinessProfile!
            );

            if (tenant == null || tenant.BusinessProfile == null)
                throw new BusinessRuleBrokenException("Failed to update business logo. Workspace context could not be resolved.");

            var oldLogoUrl = tenant.BusinessProfile.Logo;

            var fileName = $"business-logos/{tenantId}/{Guid.NewGuid()}{command.FileExtension}";
            var newLogoUrl = await _fileStorage.SaveAsync(command.Content, fileName, command.ContentType, cancellationToken);

            tenant.BusinessProfile.SetLogo(newLogoUrl);
            _unitOfWork.TenantRepository.Update(tenant);
            await _unitOfWork.CompleteAsync(cancellationToken);

            if (!string.IsNullOrEmpty(oldLogoUrl))
                await _fileStorage.DeleteAsync(oldLogoUrl, cancellationToken);

            return newLogoUrl;
        }
    }
}
```

- [ ] **Step 3: Build to confirm it compiles**

Run: `dotnet build src/backend-api/ApexBooking.Core.Application/ApexBooking.Core.Application.csproj`
Expected: `Build succeeded.`

- [ ] **Step 4: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/UpdateBusinessLogoCommand.cs src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/UpdateBusinessLogoHandler.cs
git commit -m "feat: add UpdateBusinessLogoCommand"
```

---

### Task 4: `RemoveBusinessLogoCommand`

**Files:**
- Create: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/RemoveBusinessLogoCommand.cs`
- Create: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/RemoveBusinessLogoHandler.cs`

**Interfaces:**
- Consumes: `IFileStorageService.DeleteAsync` (Task 1), `BusinessProfile.SetLogo` (Task 2)
- Produces: `RemoveBusinessLogoCommand : ICommand` — consumed by Task 5's controller

- [ ] **Step 1: Create the command**

Create `RemoveBusinessLogoCommand.cs`:

```csharp
using ApexBooking.Core.Application.Messaging.Abstractions;

namespace ApexBooking.Core.Application.Features.Tenancy.Commands.BusinessProfile
{
    public record RemoveBusinessLogoCommand : ICommand;
}
```

- [ ] **Step 2: Create the handler**

Create `RemoveBusinessLogoHandler.cs`:

```csharp
using ApexBooking.Core.Application.Messaging.Abstractions;
using ApexBooking.Core.Domain.Interfaces;
using ApexBooking.Core.Domain.Services;
using ApexBooking.SharedKernel.Exceptions;
using ApexBooking.SharedKernel.Services;

namespace ApexBooking.Core.Application.Features.Tenancy.Commands.BusinessProfile
{
    public class RemoveBusinessLogoHandler : ICommandHandler<RemoveBusinessLogoCommand>
    {
        private readonly IUnitOfWork _unitOfWork;
        private readonly ITenantEntity _tenantEntity;
        private readonly IFileStorageService _fileStorage;

        public RemoveBusinessLogoHandler(IUnitOfWork unitOfWork, ITenantEntity tenantEntity, IFileStorageService fileStorage)
        {
            _unitOfWork = unitOfWork;
            _tenantEntity = tenantEntity;
            _fileStorage = fileStorage;
        }

        public async Task Handle(RemoveBusinessLogoCommand command, CancellationToken cancellationToken)
        {
            var tenantId = _tenantEntity.TenantId
                ?? throw new BusinessRuleBrokenException("Failed to remove business logo. No authenticated tenant context was found.");

            var tenant = await _unitOfWork.TenantRepository.GetAsync(
                predicate: t => t.TenantId == tenantId,
                includes: t => t.BusinessProfile!
            );

            if (tenant == null || tenant.BusinessProfile == null)
                throw new BusinessRuleBrokenException("Failed to remove business logo. Workspace context could not be resolved.");

            var oldLogoUrl = tenant.BusinessProfile.Logo;

            tenant.BusinessProfile.SetLogo(null);
            _unitOfWork.TenantRepository.Update(tenant);
            await _unitOfWork.CompleteAsync(cancellationToken);

            if (!string.IsNullOrEmpty(oldLogoUrl))
                await _fileStorage.DeleteAsync(oldLogoUrl, cancellationToken);
        }
    }
}
```

- [ ] **Step 3: Build to confirm it compiles**

Run: `dotnet build src/backend-api/ApexBooking.Core.Application/ApexBooking.Core.Application.csproj`
Expected: `Build succeeded.`

- [ ] **Step 4: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/RemoveBusinessLogoCommand.cs src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Commands/BusinessProfile/RemoveBusinessLogoHandler.cs
git commit -m "feat: add RemoveBusinessLogoCommand"
```

---

### Task 5: `TenantController` logo endpoints

**Files:**
- Modify: `src/backend-api/ApexBooking.WebApi/Controllers/TenantController.cs`

**Interfaces:**
- Consumes: `UpdateBusinessLogoCommand` (Task 3), `RemoveBusinessLogoCommand` (Task 4)
- Produces: `POST/DELETE api/tenant/profile/logo` — consumed by Task 8 (frontend)

- [ ] **Step 1: Add the two endpoints**

No new `using` line is needed — `TenantController.cs:30` already imports `ApexBooking.Core.Application.Features.Tenancy.Commands.BusinessProfile` for `UpdateBusinessProfileCommand`, and `UpdateBusinessLogoCommand`/`RemoveBusinessLogoCommand` (Tasks 3–4) live in that same namespace.

In `TenantController.cs`, add these two actions immediately after the existing `UpdateBusinessProfile` action (after the closing brace that follows line 399):

```csharp
        private static readonly string[] AllowedLogoContentTypes = { "image/jpeg", "image/png", "image/webp" };
        private const long MaxLogoSizeBytes = 5 * 1024 * 1024;

        [HttpPost("profile/logo")]
        [Authorize(Policy = "ManagementOnly")]
        [ProducesResponseType(typeof(object), StatusCodes.Status200OK)] // { logoUrl: string }
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UploadBusinessLogo([FromForm] IFormFile logo, CancellationToken ct)
        {
            if (logo is null || logo.Length == 0)
                return Problem(title: "Validation Error", detail: "A logo file is required.", statusCode: StatusCodes.Status400BadRequest);

            if (logo.Length > MaxLogoSizeBytes)
                return Problem(title: "Validation Error", detail: "Logo must be 5MB or smaller.", statusCode: StatusCodes.Status400BadRequest);

            if (Array.IndexOf(AllowedLogoContentTypes, logo.ContentType) < 0)
                return Problem(title: "Validation Error", detail: "Logo must be a JPEG, PNG, or WebP image.", statusCode: StatusCodes.Status400BadRequest);

            var extension = logo.ContentType switch
            {
                "image/jpeg" => ".jpg",
                "image/png" => ".png",
                "image/webp" => ".webp",
                _ => ".jpg",
            };

            await using var stream = logo.OpenReadStream();
            var logoUrl = await _mediator.Send(new UpdateBusinessLogoCommand(stream, logo.ContentType, extension), ct);

            return Ok(new { logoUrl });
        }

        [HttpDelete("profile/logo")]
        [Authorize(Policy = "ManagementOnly")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        public async Task<IActionResult> RemoveBusinessLogo(CancellationToken ct)
        {
            await _mediator.Send(new RemoveBusinessLogoCommand(), ct);
            return NoContent();
        }
```

Note: `AllowedLogoContentTypes`/`MaxLogoSizeBytes` are declared as class-level `private static`/`private const` fields, matching `AccountController`'s existing pattern — place them right before the two new actions, not inside the class's other constant/field region, since `TenantController` doesn't have one today.

- [ ] **Step 2: Build the full solution**

Run: `dotnet build src/backend-api/ApexBooking.sln`
Expected: `Build succeeded.` (If it fails with `MSB3021`/`MSB3027` file-lock errors and no `error CS` lines, that's a locked DLL from a running debug session — stop the debug session and rebuild, or trust Tasks 1–4's per-project builds, which already isolate real compile errors from this.)

- [ ] **Step 3: Commit**

```bash
git add src/backend-api/ApexBooking.WebApi/Controllers/TenantController.cs
git commit -m "feat: add business logo upload/remove endpoints to TenantController"
```

---

### Task 6: `AppearanceDto` branding fields

**Files:**
- Modify: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Queries/GetAppearance/GetAppearanceQuery.cs`
- Modify: `src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Queries/GetAppearance/GetAppearanceHandler.cs`

**Interfaces:**
- Consumes: `BusinessProfile.BusinessName`/`.Logo` (existing)
- Produces: `AppearanceDto` now carries `BusinessName`/`LogoUrl` — consumed by Task 13 (frontend `ModuleSwitcher`)

- [ ] **Step 1: Add the two fields to the DTO**

In `GetAppearanceQuery.cs`, change:

```csharp
    public record AppearanceDto(
        string ThemePaletteId,
        bool PublicPageDarkMode,
        SubscriptionPlanType Plan
    );
```

to:

```csharp
    public record AppearanceDto(
        string ThemePaletteId,
        bool PublicPageDarkMode,
        SubscriptionPlanType Plan,
        string BusinessName,
        string? LogoUrl
    );
```

- [ ] **Step 2: Populate them in the handler**

In `GetAppearanceHandler.cs`, change:

```csharp
            return new AppearanceDto(
                tenant.BusinessProfile.ThemePaletteId,
                tenant.BusinessProfile.PublicPageDarkMode,
                tenant.Plan
            );
```

to:

```csharp
            return new AppearanceDto(
                tenant.BusinessProfile.ThemePaletteId,
                tenant.BusinessProfile.PublicPageDarkMode,
                tenant.Plan,
                tenant.BusinessProfile.BusinessName,
                tenant.BusinessProfile.Logo
            );
```

- [ ] **Step 3: Build to confirm it compiles**

Run: `dotnet build src/backend-api/ApexBooking.Core.Application/ApexBooking.Core.Application.csproj`
Expected: `Build succeeded.`

- [ ] **Step 4: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Queries/GetAppearance/GetAppearanceQuery.cs src/backend-api/ApexBooking.Core.Application/Features/Tenancy/Queries/GetAppearance/GetAppearanceHandler.cs
git commit -m "feat: surface business name and logo through GetAppearanceQuery"
```

---

### Task 7: `PublicThemeDto` branding fields

**Files:**
- Modify: `src/backend-api/ApexBooking.Core.Application/Features/PublicBookings/Queries/GetPublicTheme/GetPublicThemeQuery.cs`
- Modify: `src/backend-api/ApexBooking.Core.Application/Features/PublicBookings/Queries/GetPublicTheme/GetPublicThemeHandler.cs`

**Interfaces:**
- Consumes: `BusinessProfile.BusinessName`/`.Logo` (existing)
- Produces: `PublicThemeDto` now carries `BusinessName`/`LogoUrl` — consumed by Task 15 (frontend public booking header)

- [ ] **Step 1: Add the two fields to the DTO**

In `GetPublicThemeQuery.cs`, change:

```csharp
    // Deliberately minimal — just enough to render the correct CSS palette/mode before anything
    // else loads. Business name/logo/banner display is a separate, later piece of work.
    public record PublicThemeDto(
        string ThemePaletteId,
        bool IsDarkMode
    );
```

to:

```csharp
    public record PublicThemeDto(
        string ThemePaletteId,
        bool IsDarkMode,
        string? BusinessName,
        string? LogoUrl
    );
```

(The old comment about business name/logo being "a separate, later piece of work" is now stale — this task is that work, so it's removed rather than left misleading.)

- [ ] **Step 2: Populate them in the handler**

In `GetPublicThemeHandler.cs`, change:

```csharp
        private static readonly PublicThemeDto DefaultTheme = new("indigo", false);
```

to:

```csharp
        private static readonly PublicThemeDto DefaultTheme = new("indigo", false, null, null);
```

and change:

```csharp
            return new PublicThemeDto(tenant.BusinessProfile.ThemePaletteId, tenant.BusinessProfile.PublicPageDarkMode);
```

to:

```csharp
            return new PublicThemeDto(
                tenant.BusinessProfile.ThemePaletteId,
                tenant.BusinessProfile.PublicPageDarkMode,
                tenant.BusinessProfile.BusinessName,
                tenant.BusinessProfile.Logo
            );
```

- [ ] **Step 3: Build to confirm it compiles**

Run: `dotnet build src/backend-api/ApexBooking.Core.Application/ApexBooking.Core.Application.csproj`
Expected: `Build succeeded.`

- [ ] **Step 4: Commit**

```bash
git add src/backend-api/ApexBooking.Core.Application/Features/PublicBookings/Queries/GetPublicTheme/GetPublicThemeQuery.cs src/backend-api/ApexBooking.Core.Application/Features/PublicBookings/Queries/GetPublicTheme/GetPublicThemeHandler.cs
git commit -m "feat: surface business name and logo through GetPublicThemeQuery"
```

---

### Task 8: Fix the logo-wiping bug and add logo upload/remove to `businessProfileService`

**Files:**
- Modify: `client-app/src/interfaces/IBusinessProfile.ts`
- Modify: `client-app/src/services/businessProfileService.ts`

**Interfaces:**
- Consumes: `POST/DELETE api/tenant/profile/logo` (Task 5)
- Produces: `IBusinessProfile.logoUrl`, `uploadBusinessLogo(file: File): Promise<string>`, `removeBusinessLogo(): Promise<void>` — consumed by Task 10

- [ ] **Step 1: Add `logoUrl` to the interface**

In `IBusinessProfile.ts`, change:

```typescript
export interface IBusinessProfile {
  businessName: string
  description: string | null
  businessType: BusinessType
  contactPhoneNumber: string | null
}
```

to:

```typescript
export interface IBusinessProfile {
  businessName: string
  description: string | null
  logoUrl: string | null
  businessType: BusinessType
  contactPhoneNumber: string | null
}
```

- [ ] **Step 2: Fix the bug and add the two new functions**

In `businessProfileService.ts`, change:

```typescript
function toBusinessProfile(wire: IBusinessProfileWire): IBusinessProfile {
  return {
    businessName: wire.businessName,
    description: wire.description,
    businessType: wire.businessType,
    contactPhoneNumber: wire.contactPhoneNumber,
  }
}

export async function getBusinessProfile(): Promise<IBusinessProfile> {
  const response = await authClient.get<IBusinessProfileWire>('/api/Tenant/profile')
  return toBusinessProfile(response.data)
}

export async function updateBusinessProfile(values: IBusinessProfileValues): Promise<void> {
  await authClient.put('/api/Tenant/profile', {
    businessName: values.businessName,
    description: values.description || null,
    logoUrl: null,
    contactPhoneNumber: values.contactPhoneNumber || null,
  })
}
```

to:

```typescript
function toBusinessProfile(wire: IBusinessProfileWire): IBusinessProfile {
  return {
    businessName: wire.businessName,
    description: wire.description,
    logoUrl: wire.logoUrl,
    businessType: wire.businessType,
    contactPhoneNumber: wire.contactPhoneNumber,
  }
}

export async function getBusinessProfile(): Promise<IBusinessProfile> {
  const response = await authClient.get<IBusinessProfileWire>('/api/Tenant/profile')
  return toBusinessProfile(response.data)
}

// logoUrl is preserved from the current profile rather than sent as null — this form never
// edits the logo (that's uploadBusinessLogo/removeBusinessLogo below), so a details-only save
// must not wipe it. See the bug this fixed: every save used to hardcode logoUrl: null.
export async function updateBusinessProfile(values: IBusinessProfileValues, currentLogoUrl: string | null): Promise<void> {
  await authClient.put('/api/Tenant/profile', {
    businessName: values.businessName,
    description: values.description || null,
    logoUrl: currentLogoUrl,
    contactPhoneNumber: values.contactPhoneNumber || null,
  })
}

export async function uploadBusinessLogo(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('logo', file)
  const response = await authClient.post<{ logoUrl: string }>('/api/Tenant/profile/logo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data.logoUrl
}

export async function removeBusinessLogo(): Promise<void> {
  await authClient.delete('/api/Tenant/profile/logo')
}
```

`updateBusinessProfile` gains a second parameter (`currentLogoUrl`) rather than silently dropping the field again — Task 10 updates `BusinessProfilePage.tsx`'s one call site to pass `profile?.logoUrl ?? null`.

- [ ] **Step 3: Typecheck**

Run: `npm run build --prefix client-app`
Expected: fails at this point with a TypeScript error at `BusinessProfilePage.tsx`'s existing `updateBusinessProfile(values)` call site (missing the second argument) — this is expected and gets fixed in Task 10. Confirm the error is exactly that one call site and nothing else, then proceed; do not fix it here.

- [ ] **Step 4: Commit**

```bash
git add client-app/src/interfaces/IBusinessProfile.ts client-app/src/services/businessProfileService.ts
git commit -m "fix: stop wiping the business logo on every profile save; add logo upload/remove"
```

---

### Task 9: `ImageUploadField` shared component

**Files:**
- Create: `client-app/src/components/common/ImageUploadField.tsx`

**Interfaces:**
- Consumes: `Icon` (`components/common/Icon.tsx`, existing), `Button` (`components/common/Button.tsx`, existing)
- Produces: `<ImageUploadField label imageUrl fallback isUploading onUpload onRemove shape helpText />` — consumed by Task 10 and Task 11

- [ ] **Step 1: Create the component**

Create `client-app/src/components/common/ImageUploadField.tsx`:

```tsx
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Button } from './Button'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE_BYTES = 5 * 1024 * 1024

interface IImageUploadFieldProps {
  label: string
  imageUrl: string | null
  /** Rendered in place of the image when none is set — an icon for a business logo, initials for a person. */
  fallback: ReactNode
  isUploading?: boolean
  onUpload: (file: File) => void
  onRemove: () => void
  shape?: 'circle' | 'square'
  helpText?: string
}

export function ImageUploadField({
  label,
  imageUrl,
  fallback,
  isUploading = false,
  onUpload,
  onRemove,
  shape = 'circle',
  helpText,
}: IImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!ALLOWED_TYPES.includes(file.type)) {
      setValidationError('Image must be a JPEG, PNG, or WebP file.')
      return
    }
    if (file.size > MAX_SIZE_BYTES) {
      setValidationError('Image must be 5MB or smaller.')
      return
    }

    setValidationError(null)
    onUpload(file)
  }

  return (
    <div className="d-flex align-items-center gap-3">
      <div
        className={`d-inline-flex align-items-center justify-content-center overflow-hidden bg-light border flex-shrink-0 ${
          shape === 'circle' ? 'rounded-circle' : 'rounded-2'
        }`}
        style={{ width: 72, height: 72 }}
        aria-hidden="true"
      >
        {imageUrl ? <img src={imageUrl} alt="" width={72} height={72} style={{ objectFit: 'cover' }} /> : fallback}
      </div>
      <div>
        <div className="fw-semibold small mb-1">{label}</div>
        <div className="d-flex gap-2">
          <Button type="button" variant="outline-secondary" size="sm" isLoading={isUploading} onClick={() => inputRef.current?.click()}>
            {imageUrl ? 'Change' : 'Upload'}
          </Button>
          {imageUrl && (
            <Button type="button" variant="outline-danger" size="sm" disabled={isUploading} onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
        {validationError ? (
          <div className="text-danger small mt-1">{validationError}</div>
        ) : (
          helpText && <div className="text-muted small mt-1">{helpText}</div>
        )}
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="d-none" onChange={handleFileChange} />
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Typecheck**

Run: `npm run build --prefix client-app`
Expected: the pre-existing `businessProfileService`/`BusinessProfilePage` error from Task 8 is still the only error (this new file introduces none of its own — it has no consumers yet).

- [ ] **Step 3: Commit**

```bash
git add client-app/src/components/common/ImageUploadField.tsx
git commit -m "feat: add shared ImageUploadField component"
```

---

### Task 10: Business logo section on `BusinessProfilePage`

**Files:**
- Modify: `client-app/src/pages/booking/BusinessProfilePage.tsx`

**Interfaces:**
- Consumes: `ImageUploadField` (Task 9), `uploadBusinessLogo`/`removeBusinessLogo`/updated `updateBusinessProfile` (Task 8), `IBusinessProfile.logoUrl` (Task 8)
- Produces: fixes the Task 8 typecheck failure; no new exports

- [ ] **Step 1: Add the logo section and fix the call site**

In `BusinessProfilePage.tsx`, add to the imports:

```typescript
import { ImageUploadField } from '../../components/common/ImageUploadField'
import { updateBusinessProfile, uploadBusinessLogo, removeBusinessLogo } from '../../services/businessProfileService'
```

replacing the existing `import { updateBusinessProfile } from '../../services/businessProfileService'` line.

Add a new piece of state near the other `useState` calls:

```typescript
  const [isUploadingLogo, setIsUploadingLogo] = useState(false)
```

Add these two handlers near `handleSubmit`:

```typescript
  const handleLogoUpload = async (file: File) => {
    setIsUploadingLogo(true)
    try {
      await uploadBusinessLogo(file)
      showToast('success', 'Logo updated.')
      refetch()
    } catch {
      showToast('error', 'Failed to upload logo. Please try again.')
    } finally {
      setIsUploadingLogo(false)
    }
  }

  const handleLogoRemove = async () => {
    setIsUploadingLogo(true)
    try {
      await removeBusinessLogo()
      showToast('success', 'Logo removed.')
      refetch()
    } catch {
      showToast('error', 'Failed to remove logo. Please try again.')
    } finally {
      setIsUploadingLogo(false)
    }
  }
```

Fix the existing save call — change:

```typescript
      await updateBusinessProfile(values)
```

to:

```typescript
      await updateBusinessProfile(values, profile?.logoUrl ?? null)
```

Finally, add the logo field inside the existing `<Card>`, right before the `<form noValidate onSubmit={handleSubmit}>` that already renders when `!isLoading`:

```tsx
            <div className="mb-4">
              <ImageUploadField
                label="Business Logo"
                imageUrl={profile?.logoUrl ?? null}
                fallback={<span className="text-muted small">Logo</span>}
                shape="square"
                isUploading={isUploadingLogo}
                onUpload={handleLogoUpload}
                onRemove={handleLogoRemove}
                helpText="Shown in your dashboard sidebar and your public booking page. JPEG, PNG, or WebP, max 5MB."
              />
            </div>

```

(placed as a sibling immediately above the `<form>` element, both inside the same `) : (` branch of the `isLoading` ternary — i.e. it renders alongside the form, not instead of it.)

- [ ] **Step 2: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 3: Commit**

```bash
git add client-app/src/pages/booking/BusinessProfilePage.tsx
git commit -m "feat: add business logo upload to BusinessProfilePage"
```

---

### Task 11: My Profile page, route, and Topbar nav entry

**Files:**
- Create: `client-app/src/hooks/useMyProfile.ts`
- Create: `client-app/src/pages/booking/MyProfilePage.tsx`
- Modify: `client-app/src/routes/AppRoutes.tsx`
- Modify: `client-app/src/components/layout/Topbar.tsx`
- Modify: `client-app/src/layouts/DashboardLayout.tsx`

**Interfaces:**
- Consumes: `getMyProfile`/`updateMyProfile`/`uploadMyProfilePhoto`/`removeMyProfilePhoto` (existing `accountService.ts`), `IMyProfile`/`IUpdateMyProfileValues` (existing `IMyProfile.ts`), `ImageUploadField` (Task 9), `buildDashboardPath` (existing `dashboardRoutes.ts`)
- Produces: `useMyProfile()` hook (also consumed by Task 12), `/:slug/dashboard/profile` route, `Topbar`'s new `myProfileHref` prop

- [ ] **Step 1: Create the `useMyProfile` hook**

Create `client-app/src/hooks/useMyProfile.ts`, mirroring `useBusinessProfile.ts`/`useAppearance.ts` exactly:

```typescript
import { useCallback, useEffect, useState } from 'react'
import { getMyProfile } from '../services/accountService'
import type { IMyProfile } from '../interfaces/IMyProfile'

interface IUseMyProfileResult {
  profile: IMyProfile | null
  isLoading: boolean
  error: string | null
  refetch: () => void
}

export function useMyProfile(): IUseMyProfileResult {
  const [profile, setProfile] = useState<IMyProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)

  const refetch = useCallback(() => setRefreshToken((token) => token + 1), [])

  useEffect(() => {
    let isMounted = true
    setIsLoading(true)
    setError(null)

    getMyProfile()
      .then((result) => {
        if (isMounted) setProfile(result)
      })
      .catch(() => {
        if (isMounted) setError('Failed to load profile.')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [refreshToken])

  return { profile, isLoading, error, refetch }
}
```

- [ ] **Step 2: Create the page**

Create `client-app/src/pages/booking/MyProfilePage.tsx`, mirroring `BusinessProfilePage.tsx`'s structure:

```tsx
import { useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'
import { PageHeader } from '../../components/common/PageHeader'
import { Card } from '../../components/common/Card'
import { Button } from '../../components/common/Button'
import { FormGroup } from '../../components/common/FormGroup'
import { Skeleton } from '../../components/common/Skeleton'
import { ImageUploadField } from '../../components/common/ImageUploadField'
import { useMyProfile } from '../../hooks/useMyProfile'
import { useToast } from '../../hooks/useToast'
import { updateMyProfile, uploadMyProfilePhoto, removeMyProfilePhoto } from '../../services/accountService'
import { isRequired } from '../../utils/validators'
import type { IUpdateMyProfileValues } from '../../interfaces/IMyProfile'

type ProfileField = keyof IUpdateMyProfileValues
type IFormErrors = Partial<Record<ProfileField, string>>
type IFormTouched = Partial<Record<ProfileField, boolean>>

const ALL_FIELDS_TOUCHED: IFormTouched = { firstName: true, lastName: true, phoneNumber: true }

function validate(values: IUpdateMyProfileValues): IFormErrors {
  const errors: IFormErrors = {}
  if (!isRequired(values.firstName)) errors.firstName = 'First name is required.'
  if (!isRequired(values.lastName)) errors.lastName = 'Last name is required.'
  return errors
}

export function MyProfilePage() {
  const { profile, isLoading, refetch } = useMyProfile()
  const { showToast } = useToast()
  const [values, setValues] = useState<IUpdateMyProfileValues>({ firstName: '', lastName: '', phoneNumber: '' })
  const [errors, setErrors] = useState<IFormErrors>({})
  const [touched, setTouched] = useState<IFormTouched>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)

  useEffect(() => {
    if (profile) {
      setValues({ firstName: profile.firstName, lastName: profile.lastName, phoneNumber: profile.phoneNumber ?? '' })
    }
  }, [profile])

  const handleFieldChange = (field: ProfileField, value: string) => {
    const nextValues = { ...values, [field]: value }
    setValues(nextValues)
    setErrors(validate(nextValues))
  }

  const handleBlur = (field: ProfileField) => {
    setTouched((prev) => ({ ...prev, [field]: true }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validationErrors = validate(values)
    setErrors(validationErrors)
    setTouched(ALL_FIELDS_TOUCHED)

    if (Object.keys(validationErrors).length > 0) return

    setIsSubmitting(true)
    try {
      await updateMyProfile(values)
      showToast('success', 'Profile updated.')
      refetch()
    } catch (error) {
      const detail = axios.isAxiosError(error) ? (error.response?.data as { detail?: string } | undefined)?.detail : undefined
      showToast('error', detail ?? 'Failed to update profile. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePhotoUpload = async (file: File) => {
    setIsUploadingPhoto(true)
    try {
      await uploadMyProfilePhoto(file)
      showToast('success', 'Photo updated.')
      refetch()
    } catch {
      showToast('error', 'Failed to upload photo. Please try again.')
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  const handlePhotoRemove = async () => {
    setIsUploadingPhoto(true)
    try {
      await removeMyProfilePhoto()
      showToast('success', 'Photo removed.')
      refetch()
    } catch {
      showToast('error', 'Failed to remove photo. Please try again.')
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  return (
    <div>
      <PageHeader title="My Profile" description="Manage your personal name, contact number, and photo." />
      <Card>
        {isLoading ? (
          <div>
            <Skeleton height="4.5rem" className="mb-3" />
            <Skeleton height="2.4rem" className="mb-3" />
            <Skeleton height="2.4rem" />
          </div>
        ) : (
          <>
            <div className="mb-4">
              <ImageUploadField
                label="Photo"
                imageUrl={profile?.photoUrl ?? null}
                fallback={
                  <span className="fw-semibold fs-5 text-primary">{(profile?.firstName ?? '?').charAt(0).toUpperCase()}</span>
                }
                shape="circle"
                isUploading={isUploadingPhoto}
                onUpload={handlePhotoUpload}
                onRemove={handlePhotoRemove}
                helpText="JPEG, PNG, or WebP. Max 5MB."
              />
            </div>

            <form noValidate onSubmit={handleSubmit}>
              <FormGroup label="First Name" htmlFor="firstName" required error={touched.firstName ? errors.firstName : undefined}>
                <input
                  type="text"
                  id="firstName"
                  className={`form-control ${touched.firstName && errors.firstName ? 'is-invalid' : ''}`}
                  value={values.firstName}
                  onChange={(e) => handleFieldChange('firstName', e.target.value)}
                  onBlur={() => handleBlur('firstName')}
                  aria-invalid={touched.firstName && !!errors.firstName}
                />
              </FormGroup>

              <FormGroup label="Last Name" htmlFor="lastName" required error={touched.lastName ? errors.lastName : undefined}>
                <input
                  type="text"
                  id="lastName"
                  className={`form-control ${touched.lastName && errors.lastName ? 'is-invalid' : ''}`}
                  value={values.lastName}
                  onChange={(e) => handleFieldChange('lastName', e.target.value)}
                  onBlur={() => handleBlur('lastName')}
                  aria-invalid={touched.lastName && !!errors.lastName}
                />
              </FormGroup>

              <FormGroup label="Phone Number" htmlFor="phoneNumber">
                <input
                  type="tel"
                  id="phoneNumber"
                  className="form-control"
                  value={values.phoneNumber}
                  onChange={(e) => handleFieldChange('phoneNumber', e.target.value)}
                />
              </FormGroup>

              <div className="d-flex justify-content-end mt-4">
                <Button type="submit" isLoading={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </>
        )}
      </Card>
    </div>
  )
}
```

- [ ] **Step 3: Add the route**

In `AppRoutes.tsx`, add the import:

```typescript
import { MyProfilePage } from '../pages/booking/MyProfilePage'
```

and add a new route inside the `/:slug/dashboard` block, right after the `calendar` route (no `allowedRoles` — every authenticated tenant role reaches it, same as `calendar`/`appointments`/`time-offs`):

```tsx
        <Route path="profile" element={<MyProfilePage />} />
```

- [ ] **Step 4: Add the Topbar nav entry**

In `Topbar.tsx`, add a new prop to `ITopbarProps` (after `settingsHref`):

```typescript
  /** Self-service "My Profile" link in the account menu — shown for every authenticated role that has one. */
  myProfileHref?: string
```

and destructure it in the function signature (after `settingsHref`):

```typescript
  myProfileHref,
```

Add the menu item in the dropdown, right after the `dropdown-header`/divider block and before the conditional `settingsHref` block:

```tsx
            {myProfileHref && (
              <li>
                <Link className="dropdown-item d-flex align-items-center gap-2" to={myProfileHref}>
                  <Icon name="user-check" size={16} />
                  My Profile
                </Link>
              </li>
            )}
```

- [ ] **Step 5: Wire it up from `DashboardLayout`**

In `DashboardLayout.tsx`, add `myProfileHref={buildDashboardPath(slug, 'profile')}` to the existing `<Topbar>` element, right after `settingsHref={buildDashboardPath(slug, 'settings')}`.

- [ ] **Step 6: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add client-app/src/hooks/useMyProfile.ts client-app/src/pages/booking/MyProfilePage.tsx client-app/src/routes/AppRoutes.tsx client-app/src/components/layout/Topbar.tsx client-app/src/layouts/DashboardLayout.tsx
git commit -m "feat: add self-service My Profile page"
```

---

### Task 12: Topbar account avatar shows the uploaded photo

**Files:**
- Modify: `client-app/src/components/layout/Topbar.tsx`
- Modify: `client-app/src/layouts/DashboardLayout.tsx`

**Interfaces:**
- Consumes: `useMyProfile()` (Task 11)
- Produces: none new

- [ ] **Step 1: Add the `photoUrl` prop to Topbar**

In `Topbar.tsx`, add to `ITopbarProps` (after `myProfileHref`):

```typescript
  /** Shows the uploaded photo instead of the initial-letter circle once set. */
  photoUrl?: string | null
```

destructure it (after `myProfileHref`):

```typescript
  photoUrl,
```

and change the avatar span:

```tsx
            <span
              className="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary text-white fw-semibold"
              style={{ width: 32, height: 32, fontSize: '0.85rem' }}
              aria-hidden="true"
            >
              {initial}
            </span>
```

to:

```tsx
            <span
              className="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary text-white fw-semibold overflow-hidden"
              style={{ width: 32, height: 32, fontSize: '0.85rem' }}
              aria-hidden="true"
            >
              {photoUrl ? <img src={photoUrl} alt="" width={32} height={32} style={{ objectFit: 'cover' }} /> : initial}
            </span>
```

- [ ] **Step 2: Fetch it in `DashboardLayout` and pass it down**

In `DashboardLayout.tsx`, add the import:

```typescript
import { useMyProfile } from '../hooks/useMyProfile'
```

add the hook call near the other hooks:

```typescript
  const { profile: myProfile } = useMyProfile()
```

and add `photoUrl={myProfile?.photoUrl ?? null}` to the existing `<Topbar>` element, next to `myProfileHref`.

- [ ] **Step 3: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 4: Commit**

```bash
git add client-app/src/components/layout/Topbar.tsx client-app/src/layouts/DashboardLayout.tsx
git commit -m "feat: show uploaded photo in Topbar account avatar"
```

---

### Task 13: Sidebar brand block (`ModuleSwitcher`) shows the business logo

**Files:**
- Modify: `client-app/src/interfaces/IAppearance.ts`
- Modify: `client-app/src/components/layout/ModuleSwitcher.tsx`
- Modify: `client-app/src/layouts/DashboardLayout.tsx`

**Interfaces:**
- Consumes: `AppearanceDto.BusinessName`/`.LogoUrl` (Task 6)
- Produces: none new — `ModuleSwitcher` gains optional `businessName`/`logoUrl` props

- [ ] **Step 1: Add the two fields to `IAppearance`**

In `IAppearance.ts`, change:

```typescript
export interface IAppearance {
  themePaletteId: string
  publicPageDarkMode: boolean
  plan: SubscriptionPlanType
}
```

to:

```typescript
export interface IAppearance {
  themePaletteId: string
  publicPageDarkMode: boolean
  plan: SubscriptionPlanType
  businessName: string
  logoUrl: string | null
}
```

(`appearanceService.ts`'s `getAppearance()` casts the response body directly as `IAppearance` with no wire-mapping layer, so no other file needs to change for the new fields to flow through.)

- [ ] **Step 2: Update `ModuleSwitcher`**

Replace the full contents of `ModuleSwitcher.tsx`:

```tsx
import { MODULES } from '../../config/modules.config'

interface IModuleSwitcherProps {
  isCollapsed?: boolean
  businessName?: string
  logoUrl?: string | null
}

export function ModuleSwitcher({ isCollapsed, businessName, logoUrl }: IModuleSwitcherProps) {
  const brandImageSrc = logoUrl ?? '/favicon.svg'
  const brandLabel = businessName || 'ApexBooking'
  const brandImageStyle = logoUrl ? { objectFit: 'cover' as const } : undefined

  if (MODULES.length <= 1) {
    const activeModule = MODULES[0]

    return (
      <div className={`d-flex align-items-center gap-2 px-1${isCollapsed ? ' justify-content-center' : ''}`}>
        <img
          src={brandImageSrc}
          alt={isCollapsed ? brandLabel : ''}
          aria-hidden={isCollapsed ? undefined : true}
          width={28}
          height={28}
          className="rounded-2 flex-shrink-0"
          style={brandImageStyle}
        />
        {!isCollapsed && (
          <div>
            <p className="fw-bold mb-0 lh-sm">{brandLabel}</p>
            {activeModule && <p className="text-muted small mb-0 lh-sm">{activeModule.label}</p>}
          </div>
        )}
      </div>
    )
  }

  if (isCollapsed) {
    return (
      <div className="d-flex justify-content-center px-1">
        <img src={brandImageSrc} alt={brandLabel} width={28} height={28} className="rounded-2" style={brandImageStyle} />
      </div>
    )
  }

  return (
    <select className="form-select" defaultValue={MODULES[0]?.id} aria-label="Switch module">
      {MODULES.map((module) => (
        <option key={module.id} value={module.id}>
          {module.label}
        </option>
      ))}
    </select>
  )
}
```

- [ ] **Step 3: Wire it up from `DashboardLayout`**

In `DashboardLayout.tsx`, change:

```typescript
      renderBrand={(isCollapsed) => <ModuleSwitcher isCollapsed={isCollapsed} />}
```

to:

```typescript
      renderBrand={(isCollapsed) => (
        <ModuleSwitcher isCollapsed={isCollapsed} businessName={appearance?.businessName} logoUrl={appearance?.logoUrl} />
      )}
```

`SuperAdminLayout.tsx` is deliberately left untouched — it has its own hardcoded static brand block, not `ModuleSwitcher`, and SuperAdmin has no tenant to brand.

- [ ] **Step 4: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add client-app/src/interfaces/IAppearance.ts client-app/src/components/layout/ModuleSwitcher.tsx client-app/src/layouts/DashboardLayout.tsx
git commit -m "feat: show business logo in the dashboard sidebar brand block"
```

---

### Task 14: Team page avatar column

**Files:**
- Modify: `client-app/src/components/team/TeamMemberTable.tsx`

**Interfaces:**
- Consumes: `ITeamMember.photoUrl` (existing — already returned by the backend, no backend change needed)
- Produces: none new

- [ ] **Step 1: Add the avatar to the Team Member cell**

In `TeamMemberTable.tsx`, change:

```tsx
                <td data-label="Team Member">
                  <div className="fw-semibold">{member.fullName}</div>
                  <div className="text-muted small">{member.email}</div>
                </td>
```

to:

```tsx
                <td data-label="Team Member">
                  <div className="d-flex align-items-center gap-2">
                    <span
                      className="d-inline-flex align-items-center justify-content-center rounded-circle overflow-hidden bg-primary-subtle text-primary fw-semibold flex-shrink-0"
                      style={{ width: 36, height: 36, fontSize: '0.85rem' }}
                      aria-hidden="true"
                    >
                      {member.photoUrl ? (
                        <img src={member.photoUrl} alt="" width={36} height={36} style={{ objectFit: 'cover' }} />
                      ) : (
                        member.fullName.charAt(0).toUpperCase()
                      )}
                    </span>
                    <div>
                      <div className="fw-semibold">{member.fullName}</div>
                      <div className="text-muted small">{member.email}</div>
                    </div>
                  </div>
                </td>
```

- [ ] **Step 2: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 3: Commit**

```bash
git add client-app/src/components/team/TeamMemberTable.tsx
git commit -m "feat: show staff photo on the Team page"
```

---

### Task 15: Public booking page header shows the business logo

**Files:**
- Modify: `client-app/src/services/publicBookingService.ts`
- Modify: `client-app/src/hooks/usePublicBookingWizard.ts`
- Modify: `client-app/src/pages/public/PublicBookingPage.tsx`
- Modify: `client-app/src/layouts/PublicBookingLayout.tsx`

**Interfaces:**
- Consumes: `PublicThemeDto.BusinessName`/`.LogoUrl` (Task 7)
- Produces: none new

- [ ] **Step 1: Extend `IPublicTheme`**

In `publicBookingService.ts`, change:

```typescript
export interface IPublicTheme {
  themePaletteId: string
  isDarkMode: boolean
}
```

to:

```typescript
export interface IPublicTheme {
  themePaletteId: string
  isDarkMode: boolean
  businessName: string | null
  logoUrl: string | null
}
```

- [ ] **Step 2: Carry the new fields through the wizard's state**

In `usePublicBookingWizard.ts`, add two fields to `IWizardState` (after `pageError`):

```typescript
  businessName: string | null
  logoUrl: string | null
```

add matching defaults to `INITIAL_STATE`:

```typescript
  businessName: null,
  logoUrl: null,
```

and update the `getPublicTheme` effect's `.then` callback — change:

```typescript
    getPublicTheme(slug)
      .then((theme) => {
        if (!isMounted) return
        document.documentElement.setAttribute('data-palette', theme.themePaletteId)
        localStorage.setItem(paletteStorageKey, theme.themePaletteId)
      })
```

to:

```typescript
    getPublicTheme(slug)
      .then((theme) => {
        if (!isMounted) return
        document.documentElement.setAttribute('data-palette', theme.themePaletteId)
        localStorage.setItem(paletteStorageKey, theme.themePaletteId)
        setState((prev) => ({ ...prev, businessName: theme.businessName, logoUrl: theme.logoUrl }))
      })
```

- [ ] **Step 3: Pass the new fields into the layout**

In `PublicBookingPage.tsx`, add `businessName={wizard.businessName ?? undefined}` and `logoUrl={wizard.logoUrl}` to all three existing `<PublicBookingLayout>` call sites (the two early-return loading/error states, and the main render at the bottom).

- [ ] **Step 4: Swap the hardcoded favicon for the tenant logo**

In `PublicBookingLayout.tsx`, add a `logoUrl` prop to `IPublicBookingLayoutProps` (after `businessName`):

```typescript
  logoUrl?: string | null
```

destructure it in the function signature (after `businessName`):

```typescript
  logoUrl,
```

and change:

```tsx
            <img src="/favicon.svg" alt="" width={24} height={24} className="rounded-1 pb-brand-dot" aria-hidden="true" />
```

to:

```tsx
            <img
              src={logoUrl ?? '/favicon.svg'}
              alt=""
              width={24}
              height={24}
              className="rounded-1 pb-brand-dot"
              style={logoUrl ? { objectFit: 'cover' } : undefined}
              aria-hidden="true"
            />
```

`businessName`'s existing `?? 'Book an appointment'` fallback on the adjacent `<span>` is untouched — the two defaults (icon vs. label) are independent, matching the design spec's explicit note that they're separate concerns.

- [ ] **Step 5: Typecheck**

Run: `npm run build --prefix client-app`
Expected: completes with no TypeScript errors.

- [ ] **Step 6: Commit**

```bash
git add client-app/src/services/publicBookingService.ts client-app/src/hooks/usePublicBookingWizard.ts client-app/src/pages/public/PublicBookingPage.tsx client-app/src/layouts/PublicBookingLayout.tsx
git commit -m "feat: show business logo on the public booking page header"
```

---

### Task 16: Manual end-to-end verification

**Files:** none — verification only.

- [ ] **Step 1: Start both servers**

Use `/run` (or `dotnet run --project src/backend-api/ApexBooking.WebApi` and, separately, `npm run dev --prefix client-app`).

- [ ] **Step 2: Business logo — upload, display, remove**

Logged in as Owner:
1. Go to Business Profile. Confirm the "Business Logo" field renders with an empty-state placeholder (no image yet).
2. Upload a JPEG. Confirm it appears immediately after the upload resolves (toast + `refetch`), and reload the page to confirm it persisted.
3. Refresh the dashboard (full reload, not client-side nav — see the Global Constraints note on staleness). Confirm the sidebar brand block (`ModuleSwitcher`) now shows the uploaded logo instead of the ApexBooking favicon, both expanded and collapsed.
4. Edit the business name (not the logo) and save. Reload Business Profile and confirm the logo is still set — this is the regression check for the bug this plan fixed.
5. Open the public booking page for this tenant's slug (`/​{slug}​/book`) in a fresh tab. Confirm the header shows the same logo instead of the ApexBooking favicon.
6. Back on Business Profile, click Remove on the logo. Confirm it clears; reload the dashboard and the public booking page and confirm both fall back to the ApexBooking favicon/wordmark again.
7. Attempt to upload a `.txt` file and a >5MB image — both should show the client-side validation message from `ImageUploadField` and never reach the network tab.

- [ ] **Step 3: My Profile — self-service, all three tenant roles**

For an Owner, an Admin, and a Staff account (three separate logins):
1. Open the account-menu dropdown in the Topbar. Confirm "My Profile" appears above (Owner: "Settings"; Admin/Staff: no Settings item, since that's still Owner-gated).
2. Navigate to My Profile. Confirm the current first/last name and (initially empty) photo state render correctly.
3. Change the first name and phone number, save. Confirm the toast and that a reload shows the new values.
4. Upload a photo. Confirm it displays on the page immediately. Reload the whole dashboard (full reload) and confirm the Topbar's account-menu avatar now shows the photo instead of the initial-letter circle.
5. For any one of the three roles, go to the Team page (`Owner`/`Admin` only — Staff can't reach it, that's existing/unrelated) and confirm that role's row now shows the same photo as an avatar next to their name.
6. Remove the photo from My Profile. Reload and confirm the Topbar and Team page both fall back to the initial-letter circle again.

- [ ] **Step 4: Public booking staff selection — confirm no regression**

Run through the public booking wizard for a service with 2+ eligible staff. Confirm the Staff step still shows each staff member's photo (or initial, if unset) exactly as before — this flow wasn't touched by this plan, but it shares the same `TenantMember.PhotoUrl` data now also surfaced on the Team page, so this is a quick regression check that nothing in Task 1's storage-root generalization broke existing photo URLs.

- [ ] **Step 5: Confirm the existing self-service photo flow still works after Task 1's refactor**

Since Task 1 changed where new photos get saved on disk (`uploads/profile-photos/...` via the generalized root), re-run the basic photo upload/replace/remove cycle from `POST/DELETE api/account/me/photo` directly (or via My Profile) and confirm files still land under `ApexBooking.WebApi/wwwroot/uploads/profile-photos/{userId}/` and old files are still cleaned up on replace/remove — this is the regression check for that task specifically.
