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
