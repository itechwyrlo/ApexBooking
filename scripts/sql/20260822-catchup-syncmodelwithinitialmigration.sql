/*
  Production catch-up: reconcile __EFMigrationsHistory + apply SyncModelWithInitialMigration
  ============================================================================================
  Migrations: src/backend-api/ApexBooking.Core.Persistence/Migrations/20260815153243_InitialMigration.cs
              src/backend-api/ApexBooking.Core.Persistence/Migrations/20260822123806_SyncModelWithInitialMigration.cs

  WHY THIS EXISTS
  ----------------
  Production's __EFMigrationsHistory table was found EMPTY on 2026-08-22, despite the database
  already holding InitialMigration's full schema (ApplicationUsers, tenant, etc. all present and
  in active use with real data). This means the schema was created at some point without ever
  going through `dotnet ef database update` — so EF's bookkeeping table never got its rows,
  even though the migration's actual DDL was already applied.

  main was then pushed/deployed with a second migration, SyncModelWithInitialMigration, already
  in the codebase. Because nothing in the CI/CD pipeline applies migrations (see
  docs/superpowers/plans/2026-08-15-cicd-workflow-improvement.md), production kept running the
  OLD schema against the NEW code — confirmed live via application logs:

      Invalid object name 'DataProtectionKeys'.
      Invalid column name 'next_attempt_at_utc'.

  Diagnostic query run against production (2026-08-22) confirmed the exact gap:
      HasApplicationUsers=1  HasTenant=1   (InitialMigration's schema: already present)
      HasDataProtectionKeys=0  HasProcessedPaymentEvents=0
      HasNextAttemptCol=0      HasRowVersionCol=0   (SyncModelWithInitialMigration: all missing)

  WHAT THIS SCRIPT DOES
  ----------------------
  1. Reconciliation: inserts a __EFMigrationsHistory row for InitialMigration, marking it applied
     WITHOUT re-running its CREATE TABLE statements (they'd fail — those tables already exist and
     hold real data). This is a bookkeeping-only correction, not a schema change.
  2. Applies SyncModelWithInitialMigration's actual delta (verbatim output of
     `dotnet ef migrations script 20260815153243_InitialMigration 20260822123806_SyncModelWithInitialMigration --idempotent`,
     generated 2026-08-22 against a local db with the identical InitialMigration baseline):
       - TenantPaymentCredentials.WebhookSecret / SecretKey: widened to nvarchar(1000)
       - outbox_messages: + next_attempt_at_utc (nullable)
       - bookings: + row_version (rowversion)
       - + DataProtectionKeys table
       - + processed_payment_events table (with its unique index)
     ...then inserts the matching history row for SyncModelWithInitialMigration.

  SAFE TO RE-RUN: every block is individually guarded by
  `IF NOT EXISTS (SELECT * FROM __EFMigrationsHistory WHERE MigrationId = '...')`, EF's standard
  idempotent-script pattern — running this twice is a no-op the second time.

  Run in SSMS (or `sqlcmd -i` / `Invoke-Sqlcmd`) against production. After running, re-check
  __EFMigrationsHistory (verification query at the bottom) to confirm both rows now exist.
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

-- ── Step 1: reconciliation — InitialMigration's schema already exists; record it as applied ──
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260815153243_InitialMigration'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20260815153243_InitialMigration', N'10.0.9');
END;
GO

-- ── Step 2: apply SyncModelWithInitialMigration's actual delta ──
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    DECLARE @var nvarchar(max);
    SELECT @var = QUOTENAME([d].[name])
    FROM [sys].[default_constraints] [d]
    INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
    WHERE ([d].[parent_object_id] = OBJECT_ID(N'[TenantPaymentCredentials]') AND [c].[name] = N'WebhookSecret');
    IF @var IS NOT NULL EXEC(N'ALTER TABLE [TenantPaymentCredentials] DROP CONSTRAINT ' + @var + ';');
    ALTER TABLE [TenantPaymentCredentials] ALTER COLUMN [WebhookSecret] nvarchar(1000) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    DECLARE @var1 nvarchar(max);
    SELECT @var1 = QUOTENAME([d].[name])
    FROM [sys].[default_constraints] [d]
    INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
    WHERE ([d].[parent_object_id] = OBJECT_ID(N'[TenantPaymentCredentials]') AND [c].[name] = N'SecretKey');
    IF @var1 IS NOT NULL EXEC(N'ALTER TABLE [TenantPaymentCredentials] DROP CONSTRAINT ' + @var1 + ';');
    ALTER TABLE [TenantPaymentCredentials] ALTER COLUMN [SecretKey] nvarchar(1000) NOT NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    ALTER TABLE [outbox_messages] ADD [next_attempt_at_utc] datetime2 NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    ALTER TABLE [bookings] ADD [row_version] rowversion NOT NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    CREATE TABLE [DataProtectionKeys] (
        [Id] int NOT NULL IDENTITY,
        [FriendlyName] nvarchar(max) NULL,
        [Xml] nvarchar(max) NULL,
        CONSTRAINT [PK_DataProtectionKeys] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    CREATE TABLE [processed_payment_events] (
        [Id] uniqueidentifier NOT NULL,
        [paymongo_event_id] nvarchar(100) NOT NULL,
        [tenant_id] uniqueidentifier NOT NULL,
        [booking_id] uniqueidentifier NOT NULL,
        [processed_at] datetime2 NOT NULL,
        CONSTRAINT [PK_processed_payment_events] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    CREATE UNIQUE INDEX [IX_processed_payment_events_paymongo_event_id] ON [processed_payment_events] ([paymongo_event_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260822123806_SyncModelWithInitialMigration'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20260822123806_SyncModelWithInitialMigration', N'10.0.9');
END;

COMMIT;
GO

-- Verification: expect exactly these two rows, and all six checks below to read 1.
SELECT * FROM [__EFMigrationsHistory] ORDER BY [MigrationId];

SELECT
  (SELECT COUNT(*) FROM sys.tables WHERE name = 'DataProtectionKeys') AS HasDataProtectionKeys,
  (SELECT COUNT(*) FROM sys.tables WHERE name = 'processed_payment_events') AS HasProcessedPaymentEvents,
  (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('outbox_messages') AND name = 'next_attempt_at_utc') AS HasNextAttemptCol,
  (SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID('bookings') AND name = 'row_version') AS HasRowVersionCol;
