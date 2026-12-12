using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class VersionTests(AppFixture app)
{
	[Fact]
	public async Task Anyone_on_any_origin_can_read_the_version() {
		using var response = await app.Anonymous().GetAsync("/api/version", CancellationToken.None);
		var version = await response.Content.ReadFromJsonAsync<AppVersion>(CancellationToken.None);

		response.EnsureSuccessStatusCode();
		Assert.Matches(@"^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$", version?.Version);
		Assert.Equal("*", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
	}

	[Fact]
	public async Task Other_anonymous_endpoints_send_no_CORS_header() {
		using var response = await app.Anonymous().GetAsync("/api/status-page", CancellationToken.None);

		response.EnsureSuccessStatusCode();
		Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
	}
}
