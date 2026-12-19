using System.Net;
using System.Net.Http.Json;
using UnMango.Wishlists.Api.Api;

namespace UnMango.Wishlists.Api.Tests;

public sealed class SurpriseMeApiTests(AppFixture app)
{
	private static readonly CancellationToken Ct = CancellationToken.None;
	private const string Path = "/api/me/surprise-me";

	private static async Task<Me> MeAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<Me>("/api/me", Ct))!;

	private static Task<HttpResponseMessage> ChooseAsync(HttpClient client, bool on) =>
		client.PutAsJsonAsync(Path, new ChooseSurpriseMe(on), Ct);

	private static async Task<GiftWishlist> WishlistSeenByAsync(HttpClient client, Guid wishlistId) =>
		(await client.GetFromJsonAsync<GiftWishlist>($"/api/wishlists/{wishlistId}", Ct))!;

	private static async Task<List<MyPurchase>> PurchasesOfAsync(HttpClient client) =>
		(await client.GetFromJsonAsync<List<MyPurchase>>("/api/purchases/mine", Ct))!;

	private static async Task<OwnItem> AddAsync(HttpClient owner, string name, bool goodForGroupGift = false) =>
		(await (await owner.PostAsJsonAsync(
				"/api/wishlists/mine/items", new ItemRequest(name, null, 60m, null, false, 1, goodForGroupGift), Ct))
			.Content.ReadFromJsonAsync<OwnItem>(Ct))!;

	/// <summary>
	/// Ada owns the wishlist. Bob marks the socks bought, and starts a group gift on the board game with a share of 20.
	/// Cy chips in to the group gift with a share of 15.
	/// </summary>
	private async Task<(Guid WishlistId, Guid BobId, Guid CyId, HttpClient Ada, HttpClient Bob, HttpClient Cy)> MarkedAsync() {
		var (_, ada) = await app.JoinAsync("Ada");
		var (bobId, bob) = await app.JoinAsync("Bob");
		var (cyId, cy) = await app.JoinAsync("Cy");
		var wishlistId = (await MeAsync(ada)).WishlistId;
		var socks = await AddAsync(ada, "Socks");
		var game = await AddAsync(ada, "Board game", goodForGroupGift: true);
		var item = $"/api/wishlists/{wishlistId}/items";

		await bob.PutAsync($"{item}/{socks.Id}/bought", null, Ct);
		await bob.PostAsJsonAsync($"{item}/{game.Id}/group-gifts", new StartGroupGift(), Ct);
		var groupGiftId = (await WishlistSeenByAsync(cy, wishlistId)).Items
			.Single(x => x.Id == game.Id).Copies.Single().GroupGiftId;
		var groupGift = $"{item}/{game.Id}/group-gifts/{groupGiftId}";
		await bob.PutAsJsonAsync($"{groupGift}/share", new SetShare(20m), Ct);
		await cy.PutAsync(groupGift, null, Ct);
		await cy.PutAsJsonAsync($"{groupGift}/share", new SetShare(15m), Ct);

		return (wishlistId, bobId, cyId, ada, bob, cy);
	}

	[Fact]
	public async Task A_new_member_has_Surprise_me_off() {
		var (_, ada) = await app.JoinAsync("Ada");

		Assert.False((await MeAsync(ada)).SurpriseMe);
	}

	[Fact]
	public async Task Turning_Surprise_me_on_saves_it_on_the_member() {
		var (_, ada) = await app.JoinAsync("Ada");

		var response = await ChooseAsync(ada, true);

		Assert.Equal(HttpStatusCode.OK, response.StatusCode);
		Assert.True((await response.Content.ReadFromJsonAsync<Me>(Ct))!.SurpriseMe);
		Assert.True((await MeAsync(ada)).SurpriseMe);
	}

	[Fact]
	public async Task Choosing_Surprise_me_needs_a_signed_in_member() {
		var response = await ChooseAsync(app.Anonymous(), true);

		Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
	}

	[Fact]
	public async Task Surprise_me_strips_other_gift_givers_from_their_wishlist_and_keeps_shares() {
		var (wishlistId, _, cyId, _, _, cy) = await MarkedAsync();

		await ChooseAsync(cy, true);

		var items = (await WishlistSeenByAsync(cy, wishlistId)).Items.ToDictionary(x => x.Name);
		var bought = Assert.Single(Assert.Single(items["Socks"].Copies).Givers);
		Assert.Equal(new Giver(null, null), bought);
		Assert.Equal(
			[new Giver(null, null, 20m), new Giver(cyId, "Cy Test", 15m)],
			Assert.Single(items["Board game"].Copies).Givers);
	}

	[Fact]
	public async Task Surprise_me_strips_other_gift_givers_from_What_Im_buying() {
		var (_, _, _, _, _, cy) = await MarkedAsync();

		await ChooseAsync(cy, true);

		var purchase = Assert.Single(await PurchasesOfAsync(cy));
		Assert.Empty(purchase.Others);
		Assert.Equal(1, purchase.OtherCount);
	}

	[Fact]
	public async Task Surprise_me_changes_nothing_for_other_gift_givers() {
		var (wishlistId, _, cyId, _, bob, cy) = await MarkedAsync();

		await ChooseAsync(cy, true);

		var givers = (await WishlistSeenByAsync(bob, wishlistId)).Items.SelectMany(x => x.Copies).SelectMany(x => x.Givers);
		Assert.Contains(new Giver(cyId, "Cy Test", 15m), givers);
	}

	[Fact]
	public async Task Turning_Surprise_me_off_brings_back_the_names() {
		var (wishlistId, bobId, _, _, _, cy) = await MarkedAsync();
		await ChooseAsync(cy, true);

		var response = await ChooseAsync(cy, false);

		Assert.False((await response.Content.ReadFromJsonAsync<Me>(Ct))!.SurpriseMe);
		var givers = (await WishlistSeenByAsync(cy, wishlistId)).Items.SelectMany(x => x.Copies).SelectMany(x => x.Givers).ToList();
		Assert.All(givers, x => Assert.NotNull(x.Name));
		Assert.Equal(2, givers.Count(x => x.Id == bobId));
		var purchase = Assert.Single(await PurchasesOfAsync(cy));
		Assert.Equal(["Bob Test"], purchase.Others);
		Assert.Equal(1, purchase.OtherCount);
	}
}
