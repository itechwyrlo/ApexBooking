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
