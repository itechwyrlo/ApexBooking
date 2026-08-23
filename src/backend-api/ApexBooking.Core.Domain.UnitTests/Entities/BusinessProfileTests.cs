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
