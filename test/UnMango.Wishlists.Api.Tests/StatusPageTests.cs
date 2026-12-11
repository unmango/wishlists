using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class StatusPageTests(AppFixture app)
{
	[Fact]
	public void Status_page_builds_the_Gatus_badge_for_the_endpoint() {
		var page = StatusPage.From("https://status.example.com/", "apps_wishlists");

		Assert.Equal("https://status.example.com/", page.Url);
		Assert.Equal("https://status.example.com/api/v1/endpoints/apps_wishlists/health/badge.svg", page.Badge);
	}

	[Fact]
	public void Status_page_leaves_the_badge_out_without_an_endpoint_key() {
		Assert.Equal(new StatusPage("https://status.example.com", null), StatusPage.From("https://status.example.com", ""));
		Assert.Equal(new StatusPage(null, null), StatusPage.From(null, "apps_wishlists"));
	}

	[Fact]
	public async Task Anyone_can_read_the_status_page_settings() {
		var page = await app.Anonymous().GetFromJsonAsync<StatusPage>("/api/status-page", CancellationToken.None);

		Assert.Equal(new StatusPage(null, null), page);
	}
}
