using System.Net;
using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class WishlistThemeApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;
	private const string Path = "/api/wishlists/mine/theme";

	private static Task<HttpResponseMessage> ChooseAsync(HttpClient owner, string? themeId) =>
		owner.PutAsJsonAsync(Path, new ChooseWishlistTheme(themeId), Ct);

	private static async Task<OwnWishlist> MineAsync(HttpClient owner) =>
		(await owner.GetFromJsonAsync<OwnWishlist>("/api/wishlists/mine", Ct))!;

	/// <summary>The theme id as a gift-giver sees it on the wishlist itself and on the owner's Family card.</summary>
	private static async Task<(string? Wishlist, string? Member)> SeenByAsync(HttpClient giver, Guid ownerId, Guid wishlistId) {
		var wishlist = await giver.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct);
		var members = await giver.GetFromJsonAsync<List<Member>>("/api/members", Ct);
		return (wishlist!.ThemeId, Assert.Single(members!, x => x.Id == ownerId).WishlistThemeId);
	}

	[Fact]
	public async Task A_new_wishlist_has_no_theme() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");

		var mine = await MineAsync(ada);

		Assert.Null(mine.ThemeId);
		Assert.Equal((null, null), await SeenByAsync(bob, adaId, mine.Id));
	}

	[Fact]
	public async Task Setting_a_theme_returns_the_wishlist_and_shows_it_to_gift_givers() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");

		var response = await ChooseAsync(ada, "forest");

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		var returned = (await response.Content.ReadFromJsonAsync<OwnWishlist>(Ct))!;
		Assert.Equal("forest", returned.ThemeId);
		Assert.Equal("forest", (await MineAsync(ada)).ThemeId);
		Assert.Equal(("forest", "forest"), await SeenByAsync(bob, adaId, returned.Id));
	}

	[Fact]
	public async Task The_last_theme_replaces_earlier_ones() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");

		await ChooseAsync(ada, "forest");
		await ChooseAsync(ada, "plum");

		var mine = await MineAsync(ada);
		Assert.Equal("plum", mine.ThemeId);
		Assert.Equal(("plum", "plum"), await SeenByAsync(bob, adaId, mine.Id));
	}

	[Fact]
	public async Task Clearing_the_theme_hands_the_wishlist_back_to_each_viewers_appearance() {
		var (adaId, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");
		await ChooseAsync(ada, "forest");

		var response = await ChooseAsync(ada, null);

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.Null((await response.Content.ReadFromJsonAsync<OwnWishlist>(Ct))!.ThemeId);
		var mine = await MineAsync(ada);
		Assert.Null(mine.ThemeId);
		Assert.Equal((null, null), await SeenByAsync(bob, adaId, mine.Id));
	}

	[Fact]
	public async Task Setting_a_theme_keeps_the_title_and_items() {
		var (_, ada) = await app.JoinAsync("Ada");
		await ada.PutAsJsonAsync("/api/wishlists/mine", new RenameWishlist("Winter wants"), Ct);
		await ada.PostAsJsonAsync("/api/wishlists/mine/items", new ItemRequest("Socks", null, null, null, false), Ct);

		var returned = (await (await ChooseAsync(ada, "ocean")).Content.ReadFromJsonAsync<OwnWishlist>(Ct))!;

		Assert.Equal("Winter wants", returned.Title);
		Assert.Equal("Socks", Assert.Single(returned.Items).Name);
	}

	[Fact]
	public async Task An_unknown_but_well_formed_theme_id_is_accepted() {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ChooseAsync(ada, "neon-2");

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.Equal("neon-2", (await MineAsync(ada)).ThemeId);
	}

	[Theory]
	[InlineData("")]
	[InlineData("Forest")]
	[InlineData("forest theme")]
	[InlineData("-forest")]
	[InlineData("a-theme-id-much-longer-than-forty-characters")]
	public async Task Malformed_theme_ids_return_bad_request(string themeId) {
		var (_, ada) = await app.JoinAsync("Ada");
		await ChooseAsync(ada, "forest");

		var response = await ChooseAsync(ada, themeId);

		Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
		Assert.Equal("forest", (await MineAsync(ada)).ThemeId);
	}

	[Fact]
	public async Task Setting_my_wishlist_theme_leaves_other_wishlists_alone() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (_, bob) = await app.JoinAsync("Bob");

		await ChooseAsync(ada, "forest");

		Assert.Null((await MineAsync(bob)).ThemeId);
	}

	[Fact]
	public async Task Setting_a_wishlist_theme_needs_a_signed_in_member() {
		var response = await ChooseAsync(app.Anonymous(), "forest");

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}
}
