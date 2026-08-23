using ApexBooking.Core.Application.Messaging.Abstractions;

namespace ApexBooking.Core.Application.Features.PublicBookings.Queries.GetPublicTheme
{
    public record PublicThemeDto(
        string ThemePaletteId,
        bool IsDarkMode,
        string? BusinessName,
        string? LogoUrl
    );

    public record GetPublicThemeQuery() : IQuery<PublicThemeDto>;
}
