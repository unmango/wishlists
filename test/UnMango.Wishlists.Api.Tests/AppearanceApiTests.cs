using System.Net;
using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class AppearanceApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;
	private const string Path = "/api/me/appearance";

	private static async Task<Me> MeAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<Me>("/api/me", Ct))!;

	[Fact]
	public async Task A_new_member_has_no_appearance() {
		var (_, ada) = await app.JoinAsync("Ada");

		Assert.Null((await MeAsync(ada)).Appearance);
	}

	[Fact]
	public async Task Setting_an_appearance_saves_it_on_the_member() {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ada.PutAsJsonAsync(Path, new Appearance("indigo", "dark"), Ct);

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.Equal(new Appearance("indigo", "dark"), (await response.Content.ReadFromJsonAsync<Me>(Ct))!.Appearance);
		Assert.Equal(new Appearance("indigo", "dark"), (await MeAsync(ada)).Appearance);
	}

	[Fact]
	public async Task The_last_appearance_replaces_earlier_ones() {
		var (_, ada) = await app.JoinAsync("Ada");

		await ada.PutAsJsonAsync(Path, new Appearance("indigo", "dark"), Ct);
		await ada.PutAsJsonAsync(Path, new Appearance("forest", "phone"), Ct);

		Assert.Equal(new Appearance("forest", "phone"), (await MeAsync(ada)).Appearance);
	}

	[Fact]
	public async Task Setting_my_appearance_leaves_other_members_alone() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");

		await ada.PutAsJsonAsync(Path, new Appearance("indigo", "light"), Ct);

		Assert.Null((await MeAsync(bob)).Appearance);
	}

	[Theory]
	[InlineData("indigo", "sepia")]
	[InlineData("indigo", "")]
	[InlineData("indigo", "Dark")]
	[InlineData("", "dark")]
	[InlineData("Indigo", "dark")]
	[InlineData("indigo theme", "dark")]
	[InlineData("-indigo", "dark")]
	[InlineData("a-theme-id-much-longer-than-forty-characters", "dark")]
	public async Task Bad_modes_and_malformed_theme_ids_return_bad_request(string themeId, string mode) {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ada.PutAsJsonAsync(Path, new Appearance(themeId, mode), Ct);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Null((await MeAsync(ada)).Appearance);
	}

	[Fact]
	public async Task Setting_an_appearance_needs_a_signed_in_member() {
		var response = await app.Anonymous().PutAsJsonAsync(Path, new Appearance("indigo", "dark"), Ct);

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}
}
